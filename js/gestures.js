/**
 * MediaPipe 6 大手势交互引擎（含摄像头容错状态机 + GPU→CPU 自动回落 + 手机限频）
 *
 * 支持 6 种手势：
 *   1. ✊ Fist          : 握拳 → 收拢圣诞树 (COMPACT / Expansion 0%)
 *   2. 🖐 Open Palm    : 张开手掌 → 展开星环星系 (GALAXY / Expansion 100%)，掌心移动控制视角
 *   3. 🤚 Back of Hand : 手背朝前 → 涡轮加速旋转 (TURBO SPIN)
 *   4. 🤏 Pinch        : 拇指食指捏合 → 记忆聚焦 (MEMORY MODE) 拉近拍立得
 *   5. 👋 Swipe        : 左右挥手 → 切换上一张 / 下一张拍立得
 *   6. ✌️ V-Sign       : 比耶手势 → 祝福模式 (GREETINGS MODE) 全屏暖金贺卡
 */
import { CONFIG, STATE } from './config.js';
import { stepActivePhoto } from './photos.js';
import { playChime } from './audio.js';

const WASM_PATH = './vendor/mediapipe/wasm';
const MODEL_PATH = './vendor/mediapipe/hand_landmarker.task';

const IS_MOBILE_DEVICE =
    (window.matchMedia &&
        (window.matchMedia('(max-width: 760px)').matches ||
            window.matchMedia('(hover: none) and (pointer: coarse)').matches)) ||
    /Android|iPhone|iPad|iPod|HarmonyOS|Mobile/i.test(navigator.userAgent);

let handLandmarker = null;
let video = null;
let camStream = null;
let camState = 'idle'; // idle | requesting | live | denied | busy | no-device | ended | error
let camStarting = false;
let lastVideoTime = -1;
let lastDetectMs = 0;
let consecutiveErrors = 0;
let running = false;
let busyRetryTimer = null;

// 防抖状态缓存
let candidateGesture = 'none';
let candidateFrames = 0;
let confirmedGesture = 'none';

// 挥手速度跟踪
let prevPalmX = null;
let lastSwipeTime = 0;

let callbacks = {
    onStatus: () => {},
    onDebug: () => {},
    onGestureChange: () => {},
    onCameraState: () => {},
};

const CAM_STATE_LABELS = {
    idle: '鼠标与快捷键模式',
    requesting: '摄像头连接中…',
    live: '摄像头已连接 · 伸手控树',
    denied: '权限被拒：请在地址栏允许摄像头',
    busy: '摄像头被其他页面占用（4秒后自动重试）',
    'no-device': '未检测到可用摄像头',
    ended: '摄像头已断开，请点击重试',
    error: '摄像头异常，请点击重试',
};

export function setGestureCallbacks(cbs) {
    callbacks = { ...callbacks, ...cbs };
}

function updateCamState(nextState, extra = '') {
    camState = nextState;
    const baseText = CAM_STATE_LABELS[nextState] || nextState;
    callbacks.onStatus(extra ? `${baseText} (${extra})` : baseText);
    callbacks.onCameraState({
        on: nextState === 'live',
        state: nextState,
        canRetry: ['denied', 'busy', 'ended', 'error'].includes(nextState),
    });
}

async function ensureModelLoaded() {
    if (handLandmarker) return true;
    // 手势引擎体积较大，只在用户主动开启手势时按需加载，避免拖慢首屏。
    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
    const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
    const makeOpts = (delegate) => ({
        baseOptions: { modelAssetPath: MODEL_PATH, delegate },
        runningMode: 'VIDEO',
        numHands: 1,
    });

    try {
        handLandmarker = await HandLandmarker.createFromOptions(vision, makeOpts('GPU'));
        return true;
    } catch (gpuErr) {
        console.warn('[NoelStudio] MediaPipe GPU 委托不可用，自动回落 CPU 推理', gpuErr);
        handLandmarker = await HandLandmarker.createFromOptions(vision, makeOpts('CPU'));
        return true;
    }
}

async function withDeadline(task, ms) {
    let timer;
    try {
        return await Promise.race([task, new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('超时')), ms);
        })]);
    } finally { clearTimeout(timer); }
}

export async function initGestures() {
    if (camStarting) return false;
    video = document.getElementById('webcam');
    if (!video) return false;

    if (!navigator.mediaDevices?.getUserMedia) {
        updateCamState('no-device');
        return false;
    }

    let stage = '';
    camStarting = true;
    if (busyRetryTimer) {
        clearTimeout(busyRetryTimer);
        busyRetryTimer = null;
    }

    try {
        stopStreamOnly();
        updateCamState('requesting');

        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: 'user',
                width: { ideal: 640 },
                height: { ideal: 480 },
                frameRate: { ideal: IS_MOBILE_DEVICE ? 24 : 30 },
            },
            audio: false,
        });

        camStream = stream;
        video.srcObject = stream;
        stage = '摄像头画面';
        callbacks.onStatus('已授权 · 正在启动画面…');
        video.muted = true;
        video.playsInline = true;
        await withDeadline(video.play(), 10000);

        const track = stream.getVideoTracks()[0];
        if (track) {
            track.addEventListener('ended', () => {
                running = false;
                STATE.cameraEnabled = false;
                updateCamState('ended');
            });
        }

        callbacks.onStatus('正在加载 AI 手势模型…');
        stage = '手势模型';
        await withDeadline(ensureModelLoaded(), 60000);
        if (!track || track.readyState !== 'live' || video.srcObject !== stream) {
            throw new Error('视频已断开');
        }
        lastVideoTime = -1;
        confirmedGesture = candidateGesture = 'none';
        candidateFrames = consecutiveErrors = 0;

        STATE.cameraEnabled = true;
        running = true;
        updateCamState('live');
        predictLoop();
        return true;
    } catch (err) {
        stopStreamOnly();
        STATE.cameraEnabled = running = false;
        if (stage) {
            updateCamState('error', stage + (err.message === '超时' ? '超时' : '启动失败') + '，请用系统浏览器重试');
            console.warn(stage, err);
            return false;
        }
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
            updateCamState('denied');
        } else if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
            updateCamState('busy');
            busyRetryTimer = setTimeout(() => {
                if (camState === 'busy') initGestures();
            }, 4000);
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
            updateCamState('no-device');
        } else {
            updateCamState('error', name || '模型或设备异常');
        }
        console.warn('[NoelStudio] 手势启动失败，已保留键鼠/触控全功能', err);
        return false;
    } finally {
        camStarting = false;
    }
}

function stopStreamOnly() {
    if (camStream) {
        camStream.getTracks().forEach((t) => {
            try {
                t.stop();
            } catch {
                // ignore
            }
        });
        camStream = null;
    }
    if (video) video.srcObject = null;
}

export function stopGestures() {
    running = false;
    STATE.cameraEnabled = false;
    STATE.hand.detected = false;
    STATE.hand.gesture = 'none';
    if (busyRetryTimer) {
        clearTimeout(busyRetryTimer);
        busyRetryTimer = null;
    }
    stopStreamOnly();
    updateCamState('idle');
}

// 页面隐藏/离开时主动释放摄像头硬件占用
window.addEventListener('pagehide', () => {
    stopStreamOnly();
});

function predictLoop() {
    if (!running) return;
    requestAnimationFrame(predictLoop);

    if (!handLandmarker || !video || video.readyState < 2 || video.currentTime === lastVideoTime) return;

    // 手机端限频 ~14fps (70ms)，桌面 ~30fps (33ms)，大幅降功耗防发烫
    const now = performance.now();
    const minInterval = IS_MOBILE_DEVICE ? 70 : 33;
    if (now - lastDetectMs < minInterval) return;

    lastDetectMs = now;
    lastVideoTime = video.currentTime;

    try {
        const result = handLandmarker.detectForVideo(video, now);
        processHandResult(result);
        consecutiveErrors = 0;
    } catch (err) {
        if (++consecutiveErrors === 30) {
            console.warn('[NoelStudio] 手势推理异常，降级为键鼠/触控模式', err);
            callbacks.onStatus('手势推理异常 · 键鼠触控照常可用');
        }
    }
}

function dist2D(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function classifyGesture(lm, handednessLabel) {
    const wrist = lm[0];
    const indexMCP = lm[5];
    const middleMCP = lm[9];
    const pinkyMCP = lm[17];

    const handSize = dist2D(wrist, middleMCP);
    if (handSize < CONFIG.gestures.minHandSize) {
        return { gesture: 'none', handSize, extRatio: 0, pinchRatio: 9, isBack: false };
    }

    const tips = [lm[8], lm[12], lm[16], lm[20]];
    const pips = [lm[6], lm[10], lm[14], lm[18]];
    const extended = tips.map((tip, i) => dist2D(tip, wrist) > dist2D(pips[i], wrist) * 1.12);
    const [indexUp, middleUp, ringUp, pinkyUp] = extended;

    const avgTipDist = tips.reduce((acc, t) => acc + dist2D(t, wrist), 0) / 4;
    const extRatio = avgTipDist / handSize;
    const pinchRatio = dist2D(lm[4], lm[8]) / handSize;

    const v1x = indexMCP.x - wrist.x;
    const v1y = indexMCP.y - wrist.y;
    const v2x = pinkyMCP.x - wrist.x;
    const v2y = pinkyMCP.y - wrist.y;
    const crossZ = v1x * v2y - v1y * v2x;
    const isRight = handednessLabel === 'Right';
    const isBack = isRight ? crossZ < -0.0025 : crossZ > 0.0025;

    const g = CONFIG.gestures;
    let gesture = 'none';

    const vSpread = dist2D(lm[8], lm[12]) / handSize;
    if (indexUp && middleUp && !ringUp && !pinkyUp && vSpread > 0.36) {
        gesture = 'vsign';
    } else if (extRatio < g.fistExtensionRatio && !indexUp && !middleUp) {
        gesture = 'fist';
    } else if (pinchRatio < g.pinchRatio) {
        gesture = 'pinch';
    } else if (extRatio > g.openExtensionRatio) {
        gesture = isBack ? 'back' : 'open';
    }

    return { gesture, handSize, extRatio, pinchRatio, isBack };
}

function processHandResult(result) {
    if (!result.landmarks?.length) {
        STATE.hand.detected = false;
        STATE.hand.gesture = 'none';
        STATE.turboSpin = false;
        prevPalmX = null;
        callbacks.onStatus('等待手势（建议距镜头 25–45cm）');
        callbacks.onDebug('—');
        callbacks.onGestureChange('none');
        return;
    }

    const lm = result.landmarks[0];
    const handedness = result.handednesses?.[0]?.[0]?.categoryName || 'Right';
    const info = classifyGesture(lm, handedness);

    if (info.handSize < CONFIG.gestures.minHandSize) {
        STATE.hand.detected = false;
        return;
    }

    STATE.hand.detected = true;
    STATE.hand.handedness = handedness;

    const palmX = -(lm[9].x - 0.5) * 2;
    const palmY = (lm[9].y - 0.5) * 2;
    STATE.hand.x = palmX;
    STATE.hand.y = palmY;

    callbacks.onDebug(
        `${handedness} · size ${info.handSize.toFixed(3)} · ext ${info.extRatio.toFixed(2)} · pinch ${info.pinchRatio.toFixed(2)} · back ${info.isBack ? 'Y' : 'N'}`
    );

    const now = performance.now();
    if (prevPalmX !== null && (info.gesture === 'open' || info.gesture === 'none')) {
        const vx = palmX - prevPalmX;
        if (
            Math.abs(vx) > CONFIG.gestures.swipeVelocityThreshold &&
            now - lastSwipeTime > CONFIG.gestures.swipeCooldownMs &&
            (STATE.mode === 'MEMORY' || STATE.expansion > 0.4)
        ) {
            lastSwipeTime = now;
            stepActivePhoto(vx > 0 ? 1 : -1);
            playChime('swipe');
            STATE.hand.gesture = 'swipe';
            callbacks.onGestureChange('swipe');
            prevPalmX = palmX;
            return;
        }
    }
    prevPalmX = palmX;

    if (STATE.introRunning) {
        callbacks.onStatus('开场结束后，请张开手掌');
        return;
    }
    if (info.gesture === candidateGesture) {
        candidateFrames++;
    } else {
        candidateGesture = info.gesture;
        candidateFrames = 1;
    }

    if (candidateFrames >= CONFIG.gestures.debounceFrames && candidateGesture !== 'none') {
        if (confirmedGesture !== candidateGesture) {
            confirmedGesture = candidateGesture;
            applyConfirmedGesture(confirmedGesture);
        }
        STATE.hand.gesture = confirmedGesture;
        callbacks.onStatus(`已识别：${gestureLabel(confirmedGesture)}`);
        callbacks.onGestureChange(confirmedGesture);
    }
}

function gestureLabel(g) {
    const map = {
        fist: '握拳 · 收拢树',
        open: '张手 · 星环展开',
        back: '手背 · 涡轮旋转',
        pinch: '捏合 · 查看拍立得',
        vsign: '比耶 · 全屏祝福',
        swipe: '挥手 · 切换照片',
    };
    return map[g] || '识别中';
}

function applyConfirmedGesture(gesture) {
    if (STATE.introRunning) return;

    if (gesture === 'fist') {
        STATE.mode = 'TREE';
        STATE.targetExpansion = 0;
        STATE.turboSpin = false;
        playChime('compact');
    } else if (gesture === 'open') {
        STATE.mode = 'GALAXY';
        STATE.targetExpansion = 1;
        STATE.turboSpin = false;
        playChime('expand');
    } else if (gesture === 'back') {
        STATE.mode = 'GALAXY';
        STATE.targetExpansion = 1;
        STATE.turboSpin = true;
        playChime('sparkle');
    } else if (gesture === 'pinch') {
        STATE.mode = 'MEMORY';
        STATE.targetExpansion = 1;
        STATE.turboSpin = false;
        playChime('swipe');
    } else if (gesture === 'vsign') {
        STATE.mode = 'GREETINGS';
        STATE.turboSpin = false;
        playChime('greeting');
    }
}

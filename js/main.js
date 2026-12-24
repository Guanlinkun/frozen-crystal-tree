/**
 * Noel Studio 主入口：场景启动、导演开场、主渲染循环、自动演示模式与手势状态联动
 */
import { CONFIG, STATE, applyQuality, parseInitialParams, getTheme, getEffectiveEffects } from './config.js';
import { initScene, composer, controls, mainGroup, clock, updateScene } from './scene.js';
import { createTreeSystem, updateTreeSystem } from './tree.js';
import { createSnowAndStars, updateSnowAndStars } from './snow.js';
import { initPhotos, updatePhotos, setPhotoCountCallback } from './photos.js';
import { restoreSavedMusic, unlockAudioOnFirstGesture } from './audio.js';
import {
    setDirectorCallbacks,
    startDirectorIntro,
    finishDirectorImmediately,
    updateDirector,
} from './director.js';
import { setGestureCallbacks } from './gestures.js';
import { initFrostButterflies, updateFrostButterflies } from './frost-butterflies.js';
import {
    initUI,
    syncThemeUI,
    syncModeUI,
    renderLiveCode,
    setGestureStatus,
    setGestureDebug,
    setCameraVisualState,
    switchTheme,
    applyAllVisualEffects,
    syncCrystalTitleReveal,
} from './ui.js';

let demoMode = false;
let demoTimer = 0;
let demoStep = 0;
let lastUiSync = 0;

function damp(k, dt) {
    return 1 - Math.exp(-k * dt);
}

function boot() {
    const tier = applyQuality();
    const opts = parseInitialParams();
    demoMode = opts.demo;

    const theme = getTheme();
    STATE.showCode = theme.defaultShowCode;
    STATE.showLetter = theme.defaultShowLetter;

    console.info(
        `[NoelStudio] 画质档位: ${tier} | 松针粒子: ${CONFIG.particles.treeParticles} | 主题: ${theme.id}`
    );

    initScene();
    initFrostButterflies();
    createTreeSystem();
    createSnowAndStars();
    initUI();
    unlockAudioOnFirstGesture();
    setPhotoCountCallback(() => syncModeUI());

    // 异步恢复 IndexedDB 照片与自定义 MP3，不阻塞首屏 WebGL 启动
    initPhotos();
    restoreSavedMusic();

    setDirectorCallbacks({
        onCodeUpdate: (lines, activeIdx) => renderLiveCode(lines, activeIdx),
        onStageChange: () => syncModeUI(),
        onIntroComplete: () => syncModeUI(),
    });

    setGestureCallbacks({
        onStatus: setGestureStatus,
        onDebug: setGestureDebug,
        onCameraState: setCameraVisualState,
        onGestureChange: () => syncModeUI(),
    });

    if (demoMode) {
        document.body.classList.add('ui-hidden');
    }

    if (opts.autoIntro) {
        startDirectorIntro(getEffectiveEffects().introStyle);
    } else {
        finishDirectorImmediately();
    }

    // 开放全局编程接口，支持开发者在浏览器控制台或二次开发中直接驱动全部视觉效果
    window.NOEL_STUDIO = {
        state: STATE,
        getConfig: () => getEffectiveEffects(),
        setTheme: (id, replay = true) => switchTheme(id, replay),
        patchEffects: (patch) => {
            Object.assign(STATE.customEffects, patch || {});
            applyAllVisualEffects(true);
        },
        setExpansion: (v) => {
            if (STATE.introRunning) finishDirectorImmediately();
            STATE.targetExpansion = Math.max(0, Math.min(1, Number(v)));
            STATE.mode = STATE.targetExpansion > 0.15 ? 'GALAXY' : 'TREE';
            syncModeUI();
        },
        setMode: (mode) => {
            if (STATE.introRunning) finishDirectorImmediately();
            STATE.mode = mode;
            if (mode === 'GALAXY' || mode === 'MEMORY') STATE.targetExpansion = 1;
            if (mode === 'TREE') STATE.targetExpansion = 0;
            syncModeUI();
        },
        replayIntro: (style) => {
            startDirectorIntro(style || getEffectiveEffects().introStyle);
            syncModeUI();
        },
    };

    syncThemeUI();
    syncModeUI();
    animate();
}

let touchBoost = false;
function updateRotation(dt) {
    const fx = getEffectiveEffects();
    if (STATE.mode === 'GALAXY' && STATE.hand.detected && !STATE.turboSpin && !touchBoost) {
        const targetY = STATE.hand.x * Math.PI * 1.1;
        const targetX = STATE.hand.y * Math.PI * 0.22;
        STATE.rotation.y += (targetY - STATE.rotation.y) * damp(3.2, dt);
        STATE.rotation.x += (targetX - STATE.rotation.x) * damp(3.2, dt);
    } else if (touchBoost || !STATE.userControllingCamera) {
        const baseSpin = touchBoost || STATE.turboSpin
            ? 2.15
            : STATE.mode === 'MEMORY'
              ? 0.06
              : STATE.introRunning
                ? 0.42
                : STATE.expansion > 0.4
                  ? 0.16
                  : 0.28;
        STATE.rotation.y += baseSpin * fx.spinSpeedScale * dt;
        STATE.rotation.x += (0 - STATE.rotation.x) * damp(2.2, dt);
    }

    mainGroup.rotation.y = STATE.rotation.y;
    mainGroup.rotation.x = STATE.rotation.x;
}

function updateDemoSequence(dt) {
    if (!demoMode || STATE.introRunning) return;
    demoTimer += dt;
    if (demoTimer < 4.5) return;
    demoTimer = 0;

    const steps = [
        () => {
            STATE.targetExpansion = 1;
            STATE.mode = 'GALAXY';
        },
        () => {
            STATE.mode = 'MEMORY';
        },
        () => {
            switchTheme('crystal', true);
        },
        () => {
            switchTheme('sakura', true);
        },
        () => {
            switchTheme('emerald', true);
        },
    ];
    steps[demoStep % steps.length]();
    demoStep++;
    syncModeUI();
}

function animate() {
    requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.08);
    const elapsed = clock.elapsedTime;

    updateDirector(dt);
    if (packet) {
        const hide = STATE.introRunning || STATE.mode !== 'TREE' || STATE.targetExpansion > 0.5;
        if (packet.hidden !== hide) packet.hidden = hide;
    }
    syncCrystalTitleReveal();
    updateDemoSequence(dt);
    updateFrostButterflies(dt, elapsed);

    // 平滑插值星环展开百分比
    const prevExp = STATE.expansion;
    STATE.expansion += (STATE.targetExpansion - STATE.expansion) * damp(4.2, dt);
    if (Math.abs(STATE.expansion - STATE.targetExpansion) < 0.001) {
        STATE.expansion = STATE.targetExpansion;
    }

    updateRotation(dt);
    mainGroup.updateMatrixWorld(true);

    updateScene(elapsed);
    updateTreeSystem(dt, elapsed);
    updatePhotos(dt, elapsed);
    updateSnowAndStars(dt, elapsed);

    controls.update();
    composer.render();

    // 节流同步展开百分比与阶段文案（每 100ms 更新一次 DOM）
    if (elapsed - lastUiSync > 0.1 && (Math.abs(STATE.expansion - prevExp) > 0.002 || STATE.introRunning)) {
        lastUiSync = elapsed;
        syncModeUI();
    }
}

function openTree() {
    boot();
    const canvas = document.querySelector('#canvas-container canvas');
    if (canvas) bindTreeGestures(canvas);
}

function bindTreeGestures(canvas) {
    let start, last, timer;
    function reset() {
        clearTimeout(timer);
        start = last = null;
        touchBoost = false;
    }
    function distance(e, origin) {
        return Math.hypot(e.clientX - origin.clientX, e.clientY - origin.clientY);
    }
    canvas.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0 || start) return reset();
        start = e;
        if (e.pointerType !== 'touch') return;
        timer = setTimeout(() => {
            if (STATE.introRunning) finishDirectorImmediately();
            touchBoost = true;
            last = null;
        }, 550);
    });
    canvas.addEventListener('pointermove', e => {
        if (!start || start.pointerId !== e.pointerId) return;
        if (distance(e, start) > 14) {
            clearTimeout(timer);
            start.dragged = true;
            last = null;
            if (touchBoost) reset();
        }
    });
    canvas.addEventListener('pointerup', e => {
        if (!start || start.pointerId !== e.pointerId || touchBoost) return reset();
        clearTimeout(timer);
        const origin = start;
        start = null;
        const elapsed = e.timeStamp - origin.timeStamp;
        const dy = origin.clientY - e.clientY;
        if (e.pointerType === 'touch' && elapsed < 600 && dy > 85 &&
            dy > 2 * Math.abs(e.clientX - origin.clientX)) {
            reset();
            window.NOEL_STUDIO.setMode('GREETINGS');
            return;
        }
        if (origin.dragged || distance(e, origin) > 14 || elapsed > 350) return reset();
        if (last && last.pointerType === e.pointerType && e.timeStamp-last.timeStamp < 350 && distance(e,last)<32) {
            STATE.turboSpin = false;
            window.NOEL_STUDIO.setMode(STATE.targetExpansion > 0.5 ? 'TREE' : 'GALAXY');
            last = null;
        } else last = e;
    });
    canvas.addEventListener('pointercancel', reset);
    canvas.addEventListener('lostpointercapture', () => { if (start) reset(); });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
}

let packet;
function setupPacket() {
    packet = document.createElement('button');
    packet.hidden = true;
    packet.id = 'snow-packet';
    packet.innerHTML = '<i aria-hidden="true">福</i> 陪陪，拆开看看';
    const card = document.createElement('dialog');
    card.id = 'snow-card';
    card.setAttribute('aria-label', '哥哥给陪陪的圣诞红包');
    card.innerHTML = `
        <button class="dismiss" aria-label="关闭红包">×</button>
        <small>✦　圣 诞 快 乐　✦</small>
        <h2>陪陪发现啦！</h2>
        <p>树下还藏着一个小红包，<br>哥哥给你留的。</p>
        <button class="seal" aria-label="拆开红包">開</button>
        <section hidden>
          <p>回微信把这句话发给哥哥，<br>哥哥亲自给你发红包～</p>
          <input aria-label="微信口令" readonly value="哥哥哥哥，圣诞快乐呀～">
          <button class="copy">复制口令</button>
          <footer aria-live="polite">复制后记得回微信粘贴发送哦</footer>
        </section>`;
    document.body.append(packet, card);
    packet.onclick = () => card.showModal();
    card.querySelector('.dismiss').onclick = () => card.close();
    const input = card.querySelector('input');
    const copy = card.querySelector('.copy');
    card.querySelector('.seal').onclick = e => {
        e.currentTarget.hidden = true;
        card.querySelector('h2').textContent = '陪陪专属圣诞红包';
        card.querySelector('p').hidden = true;
        card.querySelector('section').hidden = false;
        copy.focus();
    };
    copy.onclick = async () => {
        const hint = card.querySelector('footer');
        try {
            await navigator.clipboard.writeText(input.value);
            hint.textContent = '已复制，回微信粘贴给哥哥吧';
        } catch {
            input.focus();
            input.select();
            hint.textContent = '请长按上面的口令，选择复制';
        }
    };
}

const gift = window.__NOEL_EXPORT_BUNDLE__;
if (gift?.interactive || (new URLSearchParams(location.search).has('previewGift') || (location.hostname === 'guanlinkun.github.io' && !new URLSearchParams(location.search).has('editor')))) {
    const cover = document.createElement('dialog');
    cover.id = 'gift-cover';
    cover.innerHTML = '<small>❄　 MERRY CHRISTMAS　 ❄</small><h1></h1><p></p><button>开启圣诞树</button><footer>左右拖动旋转 · 双指缩放<br>双击切换星环 · 长按加速 · 上滑看祝福</footer>';
    const letter = gift?.customLetter || getTheme();
    cover.querySelector('h1').textContent = letter.to || letter.letterTo;
    cover.querySelector('p').textContent = (letter.lines || letter.letterLines || []).join('\n');
    document.body.append(cover);
    cover.oncancel = e => e.preventDefault();
    cover.showModal();
    cover.querySelector('button').onclick = () => {
        cover.close();
        cover.remove();
        if (!gift) setupPacket();
        openTree();
    };
} else openTree();

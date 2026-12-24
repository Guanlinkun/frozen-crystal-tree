/**
 * 双模音频引擎：
 *   1. 内置零依赖 Web Audio API 圣诞八音盒 + 星尘交互音效（免版权、开箱有声）
 *   2. 支持用户上传自定义 MP3/音频 BGM + IndexedDB 持久化 + 音量滑杆 + 重播 + iOS 首次触摸解锁
 */
import { STATE } from './config.js';
import { saveCustomMusic, loadCustomMusic, clearCustomMusic } from './storage.js';

let ctx = null;
let masterGain = null;
let bgmTimer = null;
let noteCursor = 0;
let volumeLevel = 0.65; // 0..1

// 自定义 MP3 播放器
const customAudio = new Audio();
customAudio.loop = true;
customAudio.volume = volumeLevel;
let customAudioUrl = null;
let customAudioBlob = null;
let customTrackName = '';

let onAudioStateCb = null;

const MELODY_MIDI = [
    62, 67, 67, 69, 67, 66, 64, 64,
    64, 69, 69, 71, 69, 67, 66, 62,
    62, 71, 71, 72, 71, 69, 67, 64,
    62, 62, 64, 69, 66, 67, 0, 0,
];

function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
}

function ensureContext() {
    if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = 0.28 * volumeLevel;
        masterGain.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
    }
    return ctx;
}

export function setAudioStateCallback(cb) {
    onAudioStateCb = cb;
}

function emitAudioState() {
    if (onAudioStateCb) {
        onAudioStateCb({
            playing: STATE.audioEnabled,
            hasCustomTrack: Boolean(customAudioUrl),
            trackName: customTrackName || '内置八音盒',
            volume: Math.round(volumeLevel * 100),
        });
    }
}

export async function restoreSavedMusic() {
    // 独立导出礼物页优先加载内嵌音乐
    const embeddedMusic = window.__NOEL_EXPORT_BUNDLE__?.music;
    if (embeddedMusic?.dataUrl) {
        try {
            const blob = dataUrlToBlob(embeddedMusic.dataUrl);
            attachCustomBlob(blob, embeddedMusic.name || '专属背景音乐');
            emitAudioState();
            return;
        } catch {
            // 忽略异常
        }
    }

    const saved = await loadCustomMusic();
    if (saved?.blob) {
        attachCustomBlob(saved.blob, saved.name || '已保存音乐');
    }
    emitAudioState();
}

function attachCustomBlob(blob, name) {
    if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    customAudioBlob = blob;
    customAudioUrl = URL.createObjectURL(blob);
    customTrackName = name || '自定义音乐';
    customAudio.src = customAudioUrl;
    customAudio.volume = volumeLevel;
}

export function getCustomMusicInfo() {
    return {
        hasCustom: Boolean(customAudioBlob),
        name: customTrackName,
        size: customAudioBlob ? customAudioBlob.size : 0,
    };
}

export async function exportCustomMusicDataUrl() {
    if (!customAudioBlob) return null;
    const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = (e) => reject(e);
        reader.readAsDataURL(customAudioBlob);
    });
    return { name: customTrackName || '专属背景音乐', dataUrl };
}

function dataUrlToBlob(dataUrl) {
    const [head, body] = dataUrl.split(',');
    const mimeMatch = head.match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'audio/mpeg';
    const bin = atob(body);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
}

export async function handleMusicUpload(file) {
    if (!file) return false;
    attachCustomBlob(file, file.name.replace(/\.[^.]+$/, ''));
    await saveCustomMusic(file, customTrackName);
    setAudioEnabled(true);
    return true;
}

export async function resetToBuiltInMusic() {
    customAudio.pause();
    if (customAudioUrl) {
        URL.revokeObjectURL(customAudioUrl);
        customAudioUrl = null;
    }
    customAudioBlob = null;
    customTrackName = '';
    customAudio.removeAttribute('src');
    await clearCustomMusic();
    if (STATE.audioEnabled) {
        startMusicBox();
    }
    emitAudioState();
}

export function setVolume(pct) {
    volumeLevel = Math.max(0, Math.min(1, Number(pct) / 100));
    customAudio.volume = volumeLevel;
    if (masterGain) masterGain.gain.value = 0.28 * volumeLevel;
    emitAudioState();
}

export function replayAudio() {
    if (customAudioUrl) {
        customAudio.currentTime = 0;
        if (!STATE.audioEnabled) setAudioEnabled(true);
        else customAudio.play().catch(() => {});
    } else {
        noteCursor = 0;
        if (!STATE.audioEnabled) setAudioEnabled(true);
    }
}

/** iOS / Safari 首次触摸自动解锁音频上下文 */
export function unlockAudioOnFirstGesture() {
    const unlock = () => {
        if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
        if (STATE.audioEnabled && customAudioUrl && customAudio.paused) {
            customAudio.play().catch(() => {});
        }
        document.removeEventListener('pointerdown', unlock);
    };
    document.addEventListener('pointerdown', unlock, { passive: true });
}

function playBell(freq, duration = 1.4, volume = 0.16, delay = 0) {
    const audio = ensureContext();
    if (!audio || !STATE.audioEnabled) return;

    const now = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const overtone = audio.createOscillator();
    const gain = audio.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.0, now);

    const overtoneGain = audio.createGain();
    overtoneGain.gain.setValueAtTime(0.18, now);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);

    osc.connect(gain);
    gain.connect(masterGain);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + duration + 0.05);
    overtone.stop(now + duration + 0.05);
}

export function setAudioEnabled(enabled) {
    STATE.audioEnabled = Boolean(enabled);
    if (STATE.audioEnabled) {
        ensureContext();
        if (customAudioUrl) {
            stopMusicBox();
            customAudio.play().catch(() => {});
        } else {
            startMusicBox();
            playChime('sparkle');
        }
    } else {
        stopMusicBox();
        customAudio.pause();
    }
    emitAudioState();
    return STATE.audioEnabled;
}

export function toggleAudio() {
    return setAudioEnabled(!STATE.audioEnabled);
}

function startMusicBox() {
    stopMusicBox();
    bgmTimer = setInterval(() => {
        if (!STATE.audioEnabled || customAudioUrl) return;
        const midi = MELODY_MIDI[noteCursor % MELODY_MIDI.length];
        noteCursor++;
        if (midi > 0) {
            playBell(midiToFreq(midi + 12), 1.6, 0.12, 0);
            if (noteCursor % 4 === 1) {
                playBell(midiToFreq(midi - 5), 2.2, 0.07, 0.02);
            }
        }
    }, 460);
}

function stopMusicBox() {
    if (bgmTimer) {
        clearInterval(bgmTimer);
        bgmTimer = null;
    }
}

export function playChime(kind = 'sparkle') {
    if (!STATE.audioEnabled) return;

    if (kind === 'bloom') {
        [72, 76, 79, 84, 88].forEach((m, i) => playBell(midiToFreq(m), 1.9, 0.14, i * 0.065));
    } else if (kind === 'expand') {
        [67, 71, 74, 79].forEach((m, i) => playBell(midiToFreq(m), 1.2, 0.12, i * 0.045));
    } else if (kind === 'compact') {
        [79, 74, 71, 67].forEach((m, i) => playBell(midiToFreq(m), 1.0, 0.1, i * 0.04));
    } else if (kind === 'swipe') {
        playBell(midiToFreq(81), 0.55, 0.1, 0);
        playBell(midiToFreq(86), 0.65, 0.09, 0.05);
    } else if (kind === 'greeting') {
        [69, 73, 76, 81, 85].forEach((m, i) => playBell(midiToFreq(m), 2.1, 0.13, i * 0.08));
    } else {
        playBell(midiToFreq(84), 0.9, 0.11, 0);
    }
}

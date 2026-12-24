/**
 * UI HUD 交互控制（全中文界面 + 开放式「效果工坊」实时调参 + 配方导入导出 + 手机适配）
 */
import {
    STATE,
    THEMES,
    THEME_ORDER,
    CREATIVE_RECIPES,
    getTheme,
    getEffectiveEffects,
    saveCustomEffectsToLocal,
    clearSavedCustomEffects,
} from './config.js';
import { applySceneTheme } from './scene.js';
import { applyTreeTheme } from './tree.js';
import { applySnowTheme } from './snow.js';
import { startDirectorIntro, finishDirectorImmediately } from './director.js';
import {
    handlePhotoUpload,
    getActivePhotoMeta,
    stepActivePhoto,
    getPhotoCount,
    listPhotosMeta,
    removePhotoById,
    clearAllPhotos,
    restoreBuiltInPhotos,
    importPhotosFromBundle,
} from './photos.js';
import { initGestures, stopGestures } from './gestures.js';
import {
    toggleAudio,
    playChime,
    handleMusicUpload,
    resetToBuiltInMusic,
    setVolume,
    replayAudio,
    setAudioStateCallback,
    getCustomMusicInfo,
} from './audio.js';
import { saveSnapshot } from './capture.js';
import { collectProjectBundle, exportStandaloneHtml, exportProjectJson, formatBytes } from './exporter.js';

const GREETINGS_COPY = {
    zh: {
        headline: '愿这个冬天的星光与温暖，始终落在你温柔的眉眼间。',
        subline: '祝你 Merry Christmas，平安喜乐，岁岁常欢愉，万事皆胜意。',
        toggleBtn: '切换英文',
    },
    en: {
        headline: 'May your Christmas be filled with joy, happiness, and warm holiday cheer.',
        subline: 'A season of peace, love, and beautiful memories.',
        toggleBtn: '切换中文',
    },
};

const STAGE_LABEL_ZH = {
    START: '启幕准备',
    GIFT_OPEN: '礼盒开启',
    SPIRAL: '星光螺旋',
    SCATTER: '星尘银河',
    GATHER: '光柱汇聚',
    FORM_TREE: '编织松树',
    TRACE_RIBBON: '丝带缠绕',
    TOPPER: '点亮树顶',
    WRITE: '书写祝福',
    SNOW_SWOOP: '雪花点水',
    FROST_AWAKEN: '冰晶凝蝶',
    FROST_DANCE: '幻蝶翩飞',
    FROST_SWIRL: '群蝶旋舞',
    FROST_RISE: '化星归顶',
    CRYSTAL_SPIRAL: '冰晶攀升',
    CRYSTAL_CROWN: '冰晶绽放',
    CRYSTAL_BLOOM: '星尘聚树',
    CRYSTAL_TITLE: '冰晶定型',
    EMERALD_RISE: '金芒点亮',
    EMERALD_CROWN: '金星绽放',
    DONE: '演出完成',
};

const els = {};
let mobileDrawerOpen = false;
let workshopOpen = false;

export function initUI() {
    cacheElements();
    bindThemeButtons();
    bindTopActions();
    bindWorkshopPanel();
    bindShareModal();
    bindAudioControls();
    bindPhotoManager();
    bindExpansionControls();
    bindMemoryControls();
    bindGreetingsControls();
    bindGestureGuideClicks();
    bindMobileDockAndDrawer();
    bindCustomModal();
    bindKeyboard();

    setAudioStateCallback(syncAudioUI);
    syncThemeUI();
    syncWorkshopInputs();
    syncModeUI();
}

function cacheElements() {
    els.brandTitle = document.getElementById('brand-title');
    els.brandSub = document.getElementById('brand-sub');
    els.modeLabel = document.getElementById('mode-label');
    els.memoryCount = document.getElementById('memory-count');
    els.expansionPct = document.getElementById('expansion-pct');
    els.expansionSlider = document.getElementById('expansion-slider');
    els.mobileExpansionSlider = document.getElementById('mobile-expansion-slider');
    els.mobileExpansionPct = document.getElementById('mobile-expansion-pct');
    els.codeTerminal = document.getElementById('code-terminal');
    els.codeBody = document.getElementById('code-body');
    els.poeticLetter = document.getElementById('poetic-letter');
    els.letterTitle = document.getElementById('letter-title');
    els.letterTo = document.getElementById('letter-to');
    els.letterLines = document.getElementById('letter-lines');
    els.crystalTitle = document.getElementById('crystal-script-title');
    els.memoryControls = document.getElementById('memory-controls');
    els.memIndex = document.getElementById('mem-index');
    els.greetingsOverlay = document.getElementById('greetings-overlay');
    els.greetHeadline = document.getElementById('greet-headline');
    els.greetSubline = document.getElementById('greet-subline');
    els.btnGreetLang = document.getElementById('btn-greet-lang');
    els.webcamWrapper = document.getElementById('webcam-wrapper');
    els.camRetryBtn = document.getElementById('btn-cam-retry');
    els.statusInfo = document.getElementById('status-info');
    els.debugInfo = document.getElementById('debug-info');
    els.btnCode = document.getElementById('btn-code');
    els.btnCamera = document.getElementById('btn-camera');
    els.btnWorkshop = document.getElementById('btn-workshop');
    els.workshopPanel = document.getElementById('workshop-panel');
    els.wsToast = document.getElementById('ws-toast');
    els.btnAudioPanel = document.getElementById('btn-audio-panel');
    els.audioPopover = document.getElementById('audio-popover');
    els.audioTrackName = document.getElementById('audio-track-name');
    els.btnAudioToggle = document.getElementById('btn-audio-toggle');
    els.btnResetMusic = document.getElementById('btn-reset-music');
    els.volumeSlider = document.getElementById('volume-slider');
    els.volumePct = document.getElementById('volume-pct');
    els.mobileVolumeSlider = document.getElementById('mobile-volume-slider');
    els.mobileVolumePct = document.getElementById('mobile-volume-pct');
    els.btnToggleExpand = document.getElementById('btn-toggle-expand');
    els.btnToggleTurbo = document.getElementById('btn-toggle-turbo');
    els.photoManagerModal = document.getElementById('photo-manager-modal');
    els.photoManagerGrid = document.getElementById('photo-manager-grid');
    els.pmCount = document.getElementById('pm-count');
    els.customModal = document.getElementById('custom-modal');
    els.shareModal = document.getElementById('share-modal');
    els.shareSummary = document.getElementById('share-summary');
    els.shareExportStatus = document.getElementById('share-export-status');
    els.inputTo = document.getElementById('input-letter-to');
    els.inputBody = document.getElementById('input-letter-body');
    els.shareFeedback = document.getElementById('share-feedback');
    els.mobileDrawer = document.getElementById('mobile-drawer');
    els.mbExpandLabel = document.getElementById('mb-expand-label');
    els.mbExpand = document.getElementById('mb-expand');
    els.mbCam = document.getElementById('mb-cam');
    els.mbDrawer = document.getElementById('mb-drawer');
    els.mdMusicToggle = document.getElementById('md-music-toggle');
    els.mdCode = document.getElementById('md-code');
}

/** 统一刷新整个 3D 场景与 UI 主题（供工坊实时滑杆/取色器/外部脚本调用） */
export function applyAllVisualEffects(persist = true) {
    applySceneTheme();
    applyTreeTheme();
    applySnowTheme();
    syncThemeUI();
    syncWorkshopInputs();
    if (persist) saveCustomEffectsToLocal();
}

export function switchTheme(themeId, replayIntro = true) {
    if (!THEMES[themeId]) return;
    STATE.themeId = themeId;
    STATE.customEffects = {};
    const theme = getTheme();

    STATE.showCode = theme.defaultShowCode;
    STATE.showLetter = theme.defaultShowLetter;
    STATE.mode = 'TREE';
    STATE.targetExpansion = 0;
    STATE.turboSpin = false;

    applyAllVisualEffects(true);

    if (replayIntro) {
        startDirectorIntro(theme.introStyle);
    } else {
        finishDirectorImmediately();
    }
    syncModeUI();
}

export function syncThemeUI() {
    const theme = getTheme();
    const fx = getEffectiveEffects();
    document.body.setAttribute('data-theme', theme.id);
    if (els.brandTitle) els.brandTitle.textContent = fx.brandTitle;
    if (els.brandSub) els.brandSub.textContent = fx.brandSub;

    document.querySelectorAll('[data-theme-btn]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.themeBtn === theme.id);
    });

    if (els.btnCode) els.btnCode.classList.toggle('active', STATE.showCode);
    if (els.mdCode) els.mdCode.classList.toggle('active', STATE.showCode);
    if (els.codeTerminal) els.codeTerminal.classList.toggle('hidden', !STATE.showCode);

    renderLetterContent();
    syncStageOverlays();
}

export function renderLetterContent() {
    const theme = getTheme();
    if (els.letterTitle) els.letterTitle.textContent = theme.letterTitle;
    if (els.letterTo) els.letterTo.textContent = STATE.customLetter.to || theme.letterTo;
    const lines = STATE.customLetter.lines?.length ? STATE.customLetter.lines : theme.letterLines;
    if (els.letterLines) {
        els.letterLines.innerHTML = lines.map((line) => `<div>${escapeHtml(line)}</div>`).join('');
    }
}

export function syncStageOverlays() {
    const theme = getTheme();
    const inNormalTree = STATE.mode === 'TREE' && STATE.expansion < 0.25;
    const showSakuraLetter =
        (STATE.showLetter || STATE.director.letterVisible) &&
        theme.id === 'sakura' &&
        inNormalTree &&
        STATE.director.buildProgress > 0.95;

    const showCrystalBanner =
        theme.id === 'crystal' &&
        inNormalTree &&
        ((!STATE.introRunning && STATE.director.buildProgress > 0.92) ||
            (STATE.introRunning && STATE.director.titleProgress > 0.001));

    if (els.poeticLetter) els.poeticLetter.classList.toggle('hidden', !showSakuraLetter);
    updateCrystalTitleElement(showCrystalBanner);
}

function updateCrystalTitleElement(show) {
    if (!els.crystalTitle) return;
    els.crystalTitle.classList.toggle('hidden', !show);
    if (!show) return;
    const p = STATE.introRunning ? STATE.director.titleProgress : 1;
    els.crystalTitle.style.clipPath = `inset(-25% ${Math.max(0, (1 - p) * 112)}% -25% -8%)`;
    els.crystalTitle.style.opacity = p > 0.003 ? '1' : '0';
}

/** 主循环逐帧调用：让 Merry Christmas 以连贯的书写遮罩逐字显现 */
export function syncCrystalTitleReveal() {
    const theme = getTheme();
    const inNormalTree = STATE.mode === 'TREE' && STATE.expansion < 0.25;
    const show =
        theme.id === 'crystal' &&
        inNormalTree &&
        ((!STATE.introRunning && STATE.director.buildProgress > 0.92) ||
            (STATE.introRunning && STATE.director.titleProgress > 0.001));
    updateCrystalTitleElement(show);
}

export function renderLiveCode(lines, activeIndex) {
    if (!els.codeBody) return;
    const html = lines
        .map((src, i) => {
            const isActive = i === activeIndex;
            const cursor = isActive && STATE.introRunning ? '<span class="code-cursor"></span>' : '';
            return `<div class="code-line${isActive ? ' active' : ''}"><span class="code-ln">${i + 1}</span><span class="code-src">${escapeHtml(src)}${cursor}</span></div>`;
        })
        .join('');
    els.codeBody.innerHTML = html;
}

export function syncModeUI() {
    const pct = Math.round(STATE.expansion * 100);
    if (els.expansionPct) els.expansionPct.textContent = `${pct}%`;
    if (els.mobileExpansionPct) els.mobileExpansionPct.textContent = `${pct}%`;
    if (els.expansionSlider && document.activeElement !== els.expansionSlider) {
        els.expansionSlider.value = String(pct);
    }
    if (els.mobileExpansionSlider && document.activeElement !== els.mobileExpansionSlider) {
        els.mobileExpansionSlider.value = String(pct);
    }

    let label = '圣诞树形态';
    if (STATE.introRunning) {
        const st = STAGE_LABEL_ZH[STATE.director.stage] || '演出中';
        label = `开场演出 · ${st}`;
    } else if (STATE.mode === 'GREETINGS') label = '祝福贺卡模式';
    else if (STATE.mode === 'MEMORY') label = '拍立得回忆模式';
    else if (STATE.turboSpin) label = '星环涡轮旋转';
    else if (STATE.expansion > 0.15) label = '璀璨星环模式';

    if (els.modeLabel) els.modeLabel.textContent = label;
    if (els.memoryCount) els.memoryCount.textContent = `${getPhotoCount()} 张回忆`;

    const isExpanded = STATE.targetExpansion > 0.5;
    if (els.btnToggleExpand) {
        const label = els.btnToggleExpand.querySelector('b');
        if (label) label.textContent = isExpanded ? '收拢成树' : '展开星环相册';
        else els.btnToggleExpand.textContent = isExpanded ? '✦ 收拢成树' : '✦ 展开星环';
        els.btnToggleExpand.classList.toggle('active', isExpanded);
    }
    if (els.mbExpandLabel) els.mbExpandLabel.textContent = isExpanded ? '聚合成树' : '展开星环';
    if (els.mbExpand) els.mbExpand.classList.toggle('active', isExpanded);
    if (els.btnToggleTurbo) els.btnToggleTurbo.classList.toggle('active', STATE.turboSpin);

    const showMem = STATE.mode === 'MEMORY';
    if (els.memoryControls) els.memoryControls.classList.toggle('hidden', !showMem);
    if (showMem) {
        const meta = getActivePhotoMeta();
        if (els.memIndex) els.memIndex.textContent = `${meta.index + 1} / ${meta.total}`;
    }

    if (els.greetingsOverlay) {
        els.greetingsOverlay.classList.toggle('hidden', STATE.mode !== 'GREETINGS');
        els.greetingsOverlay.setAttribute('data-variant', STATE.greetingVariant);
    }

    const activeGuide = resolveHighlightedGesture();
    document.querySelectorAll('[data-sim-gesture]').forEach((el) => {
        el.classList.toggle('active', el.dataset.simGesture === activeGuide);
    });

    syncStageOverlays();
}

function resolveHighlightedGesture() {
    if (STATE.hand.detected && STATE.hand.gesture !== 'none') return STATE.hand.gesture;
    if (STATE.mode === 'GREETINGS') return 'vsign';
    if (STATE.mode === 'MEMORY') return 'pinch';
    if (STATE.turboSpin) return 'back';
    if (STATE.targetExpansion > 0.5) return 'open';
    return 'fist';
}

function syncAudioUI({ playing, hasCustomTrack, trackName, volume }) {
    if (els.audioTrackName) els.audioTrackName.textContent = trackName;
    if (els.btnAudioToggle) els.btnAudioToggle.textContent = playing ? '⏸ 暂停' : '▶ 播放';
    if (els.btnAudioPanel) {
        els.btnAudioPanel.classList.toggle('active', playing);
        const label = els.btnAudioPanel.querySelector('b');
        if (label) label.textContent = playing ? '音乐播放中' : '圣诞八音盒';
        else els.btnAudioPanel.textContent = playing ? '♪ 播放中' : '♪ 音乐';
    }
    if (els.mdMusicToggle) {
        els.mdMusicToggle.classList.toggle('active', playing);
        els.mdMusicToggle.textContent = playing ? '⏸ 暂停音乐' : '♪ 播放音乐';
    }
    if (els.btnResetMusic) els.btnResetMusic.classList.toggle('hidden', !hasCustomTrack);
    if (els.volumePct) els.volumePct.textContent = `${volume}%`;
    if (els.mobileVolumePct) els.mobileVolumePct.textContent = `${volume}%`;
    if (els.volumeSlider) els.volumeSlider.value = String(volume);
    if (els.mobileVolumeSlider) els.mobileVolumeSlider.value = String(volume);
}

export function setGestureStatus(text) {
    if (els.statusInfo) els.statusInfo.textContent = text;
}

export function setGestureDebug(text) {
    if (els.debugInfo) els.debugInfo.textContent = text;
}

export function setCameraVisualState({ on, canRetry, state }) {
    els.webcamWrapper?.classList.toggle('show-camera', state !== 'idle');
    if (els.webcamWrapper) els.webcamWrapper.classList.toggle('camera-off', !on);
    if (els.camRetryBtn) els.camRetryBtn.classList.toggle('hidden', !canRetry);
    if (els.btnCamera) {
        els.btnCamera.classList.toggle('active', on);
        els.btnCamera.textContent = on ? '✋ 手势已开' : '✋ 手势';
    }
    if (els.mbCam) els.mbCam.classList.toggle('active', on);
}

/* ============================================================================
 * 开放式「效果工坊」面板绑定与双向同步
 * ========================================================================== */

function setWorkshopOpen(open) {
    workshopOpen = Boolean(open);
    els.workshopPanel?.classList.toggle('open', workshopOpen);
    els.btnWorkshop?.classList.toggle('active', workshopOpen);
    if (workshopOpen) {
        syncWorkshopInputs();
        els.audioPopover?.classList.add('hidden');
    }
}

function setWsToast(msg) {
    if (els.wsToast) els.wsToast.textContent = msg;
}

function syncWorkshopInputs() {
    const fx = getEffectiveEffects();
    const setVal = (id, v) => {
        const el = document.getElementById(id);
        if (el && document.activeElement !== el) el.value = v;
    };
    const setChk = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.checked = Boolean(v);
    };
    const setText = (id, txt) => {
        const el = document.getElementById(id);
        if (el) el.textContent = txt;
    };

    document.querySelectorAll('[data-ws-topper]').forEach((b) =>
        b.classList.toggle('active', b.dataset.wsTopper === fx.topper)
    );
    document.querySelectorAll('[data-ws-intro]').forEach((b) =>
        b.classList.toggle('active', b.dataset.wsIntro === fx.introStyle)
    );

    setVal('ws-bg-center', fx.bgCenter);
    setVal('ws-bg-edge', fx.bgEdge);
    setVal('ws-tree-core', fx.treeCore);
    setVal('ws-tree-mid', fx.treeMid);
    setVal('ws-tree-tip', fx.treeTip);
    setVal('ws-ribbon-1', fx.ribbonPrimary);
    setVal('ws-ribbon-2', fx.ribbonSecondary);

    setChk('ws-show-ribbon2', fx.ribbonSecondaryVisible);
    setChk('ws-show-ornaments', fx.ornamentsVisible);
    setChk('ws-show-gifts', fx.giftsVisible);
    setChk('ws-always-photos', fx.alwaysShowPhotos);

    const bloomPct = Math.round(fx.bloomStrength * 100);
    const psizePct = Math.round(fx.particleSizeScale * 100);
    const sSpeedPct = Math.round(fx.snowSpeedScale * 100);
    const sOpPct = Math.round(fx.snowOpacity * 100);
    const spinPct = Math.round(fx.spinSpeedScale * 100);

    setVal('ws-bloom', String(bloomPct));
    setText('ws-bloom-val', `${bloomPct}%`);
    setVal('ws-psize', String(psizePct));
    setText('ws-psize-val', `${psizePct}%`);
    setVal('ws-snow-speed', String(sSpeedPct));
    setText('ws-snow-speed-val', `${sSpeedPct}%`);
    setVal('ws-snow-opacity', String(sOpPct));
    setText('ws-snow-opacity-val', `${sOpPct}%`);
    setVal('ws-spin-speed', String(spinPct));
    setText('ws-spin-speed-val', `${spinPct}%`);

    setVal('ws-orbit-words', (fx.orbitWords || []).join(', '));
    setVal('ws-brand-title', fx.brandTitle);
    setVal('ws-brand-sub', fx.brandSub);
}

function patchCustomEffect(patch) {
    Object.assign(STATE.customEffects, patch);
    applyAllVisualEffects(true);
}

function bindWorkshopPanel() {
    els.btnWorkshop?.addEventListener('click', () => setWorkshopOpen(!workshopOpen));
    document.getElementById('btn-workshop-close')?.addEventListener('click', () => setWorkshopOpen(false));

    // 一键创意配方
    document.querySelectorAll('[data-recipe]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const recipe = CREATIVE_RECIPES[btn.dataset.recipe];
            if (!recipe) return;
            STATE.customEffects = { ...STATE.customEffects, ...recipe.overrides };
            applyAllVisualEffects(true);
            playChime('bloom');
            setWsToast(`✓ 已应用创意配方「${recipe.label}」，你可以继续微调任意参数`);
        });
    });

    // 树顶混搭
    document.querySelectorAll('[data-ws-topper]').forEach((btn) => {
        btn.addEventListener('click', () => {
            patchCustomEffect({ topper: btn.dataset.wsTopper });
            playChime('sparkle');
        });
    });

    // 开场剧本混搭并立即重播预览
    document.querySelectorAll('[data-ws-intro]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const style = btn.dataset.wsIntro;
            patchCustomEffect({ introStyle: style });
            startDirectorIntro(style);
            syncModeUI();
        });
    });

    // 7 组实时调色盘
    const colorMap = [
        ['ws-bg-center', 'bgCenter'],
        ['ws-bg-edge', 'bgEdge'],
        ['ws-tree-core', 'treeCore'],
        ['ws-tree-mid', 'treeMid'],
        ['ws-tree-tip', 'treeTip'],
        ['ws-ribbon-1', 'ribbonPrimary'],
        ['ws-ribbon-2', 'ribbonSecondary'],
    ];
    colorMap.forEach(([id, key]) => {
        document.getElementById(id)?.addEventListener('input', (e) => {
            patchCustomEffect({ [key]: e.target.value });
        });
    });

    // 4 组元素自由组合开关
    const toggleMap = [
        ['ws-show-ribbon2', 'ribbonSecondaryVisible'],
        ['ws-show-ornaments', 'ornamentsVisible'],
        ['ws-show-gifts', 'giftsVisible'],
        ['ws-always-photos', 'alwaysShowPhotos'],
    ];
    toggleMap.forEach(([id, key]) => {
        document.getElementById(id)?.addEventListener('change', (e) => {
            patchCustomEffect({ [key]: e.target.checked });
        });
    });

    // 5 组光效与物理滑杆
    const bindSlider = (id, valId, key) => {
        document.getElementById(id)?.addEventListener('input', (e) => {
            const pct = Number(e.target.value);
            const valEl = document.getElementById(valId);
            if (valEl) valEl.textContent = `${pct}%`;
            patchCustomEffect({ [key]: pct / 100 });
        });
    };
    bindSlider('ws-bloom', 'ws-bloom-val', 'bloomStrength');
    bindSlider('ws-psize', 'ws-psize-val', 'particleSizeScale');
    bindSlider('ws-snow-speed', 'ws-snow-speed-val', 'snowSpeedScale');
    bindSlider('ws-snow-opacity', 'ws-snow-opacity-val', 'snowOpacity');
    bindSlider('ws-spin-speed', 'ws-spin-speed-val', 'spinSpeedScale');

    // 星环漂浮词 & 标题实时生效
    document.getElementById('ws-orbit-words')?.addEventListener('input', (e) => {
        const list = e.target.value
            .split(/[,，、\s]+/)
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 6);
        if (list.length) patchCustomEffect({ orbitWords: list });
    });
    document.getElementById('ws-brand-title')?.addEventListener('input', (e) => {
        patchCustomEffect({ brandTitle: e.target.value.trim() || getTheme().brandTitle });
    });
    document.getElementById('ws-brand-sub')?.addEventListener('input', (e) => {
        patchCustomEffect({ brandSub: e.target.value.trim() || getTheme().brandSub });
    });

    // 复制带完整效果配方的分享链接
    document.getElementById('btn-ws-share')?.addEventListener('click', async () => {
        const url = new URL(location.href);
        url.searchParams.set('theme', STATE.themeId);
        if (Object.keys(STATE.customEffects).length > 0) {
            const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(STATE.customEffects))));
            url.searchParams.set('fx', encoded);
        } else {
            url.searchParams.delete('fx');
        }
        try {
            await navigator.clipboard.writeText(url.toString());
            setWsToast('✓ 已复制带完整配方的专属链接，发给好友即可还原你的同款效果！');
        } catch {
            setWsToast(url.toString());
        }
    });

    // 导出 JSON 效果配方文件
    document.getElementById('btn-ws-export')?.addEventListener('click', () => {
        const payload = {
            version: '2.0',
            themeId: STATE.themeId,
            customEffects: STATE.customEffects,
            customLetter: STATE.customLetter,
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `christmas-tree-preset-${STATE.themeId}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        setWsToast('✓ 已导出 JSON 配方文件，可分享或随时重新导入');
    });

    // 导入 JSON 效果配方或完整作品包（自动还原照片 + 文字 + 视觉参数）
    document.getElementById('btn-ws-import')?.addEventListener('click', () => {
        document.getElementById('preset-input')?.click();
    });
    document.getElementById('preset-input')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
            const data = JSON.parse(await file.text());
            if (data.themeId && THEMES[data.themeId]) STATE.themeId = data.themeId;
            if (data.customEffects && typeof data.customEffects === 'object') {
                STATE.customEffects = { ...data.customEffects };
            }
            if (data.customLetter && typeof data.customLetter === 'object') {
                STATE.customLetter = {
                    to: data.customLetter.to || '',
                    lines: Array.isArray(data.customLetter.lines) ? data.customLetter.lines : null,
                };
            }
            let importedPhotos = 0;
            if (Array.isArray(data.photos) && data.photos.length > 0) {
                importedPhotos = await importPhotosFromBundle(data.photos, true);
            }
            applyAllVisualEffects(true);
            syncModeUI();
            playChime('bloom');
            const summary = importedPhotos
                ? `✓ 已导入完整作品包「${file.name}」（含 ${importedPhotos} 张照片与定制文字）`
                : `✓ 已导入效果配方：${file.name}`;
            setWsToast(summary);
            if (els.shareExportStatus) els.shareExportStatus.textContent = summary;
        } catch {
            setWsToast('导入失败：请确认是有效的 JSON 配方或作品包文件');
            if (els.shareExportStatus) els.shareExportStatus.textContent = '导入失败：请确认是有效的 .json 作品包';
        }
    });

    // 恢复当前主题默认
    document.getElementById('btn-ws-reset')?.addEventListener('click', () => {
        clearSavedCustomEffects();
        applyAllVisualEffects(false);
        setWsToast('已恢复当前主题默认视觉参数');
    });
}

/* ============================================================================
 * 导出与分享专属礼物弹窗（独立单文件 HTML + 完整作品包 JSON + 短链接）
 * ========================================================================== */

function openShareModal() {
    const fx = getEffectiveEffects();
    const theme = getTheme();
    const photoTotal = getPhotoCount();
    const letterTo = STATE.customLetter.to || theme.letterTo;
    const musicInfo = getCustomMusicInfo();

    if (els.shareSummary) {
        const musicDesc = musicInfo.hasCustom
            ? `自定义音乐「${musicInfo.name}」(${formatBytes(musicInfo.size)})`
            : '内置圣诞八音盒（零体积）';
        els.shareSummary.textContent = `当前作品内容：主题「${fx.themeName}」 · ${photoTotal} 张拍立得照片 · 祝福信「${letterTo}」 · 音乐：${musicDesc}`;
    }

    const musicChk = document.getElementById('opt-share-music');
    const musicLbl = document.getElementById('opt-share-music-label');
    if (musicChk && musicLbl) {
        musicChk.disabled = !musicInfo.hasCustom;
        if (!musicInfo.hasCustom) {
            musicChk.checked = false;
            musicLbl.textContent = '内嵌自定义 MP3 音乐（当前未上传 MP3，将自动使用免版权内置八音盒）';
        } else {
            musicChk.checked = musicInfo.size <= 5 * 1024 * 1024;
            musicLbl.textContent = `内嵌自定义音乐「${musicInfo.name}」（约 ${formatBytes(musicInfo.size)}）`;
        }
    }

    els.shareModal?.classList.remove('hidden');
}

function getShareOptions() {
    return {
        includePhotos: Boolean(document.getElementById('opt-share-photos')?.checked),
        giftMode: Boolean(document.getElementById('opt-share-giftmode')?.checked),
        includeMusic: Boolean(document.getElementById('opt-share-music')?.checked),
    };
}

function bindShareModal() {
    document.getElementById('save-gift')?.addEventListener('click', async ({currentTarget: button}) => {
        button.disabled = true;
        const status = els.shareExportStatus;
        try {
            const response = await fetch('./index.html', { cache: 'no-store' });
            if (!response.ok) throw new Error('请从本地服务器或网站打开制作页');
            const template = await response.text();
            if (!template.includes('id="save-gift"')) throw new Error('请更新制作页');
            const gift = await collectProjectBundle({...getShareOptions(), giftMode:false});
            gift.interactive = true;
            const data = JSON.stringify(gift).replace(/</g, '\\u003c');
            const html = template.replace('</head>', () =>
                '<script>window.__NOEL_EXPORT_BUNDLE__=' + data + ';</script></head>');
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([html], {type:'text/html;charset=utf-8'}));
            a.download = 'gift.html';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 60000);
            status.textContent = '已请求下载 gift.html（' + gift.photos.length + ' 张照片）。如微信未下载，请在系统浏览器中制作。';
        } catch (error) {
            status.textContent = '生成失败：' + error.message;
        } finally { button.disabled = false; }
    });
    document.getElementById('btn-share-export')?.addEventListener('click', openShareModal);
    document.getElementById('btn-share-close')?.addEventListener('click', () => {
        els.shareModal?.classList.add('hidden');
    });

    document.getElementById('btn-export-html')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        const orig = btn.textContent;
        btn.disabled = true;
        btn.textContent = '正在打包专属网页…';
        try {
            const res = await exportStandaloneHtml(getShareOptions());
            if (els.shareExportStatus) {
                els.shareExportStatus.textContent = `✓ 已导出独立专属礼物页（${formatBytes(res.size)}，内含 ${res.photoCount} 张照片与祝福文字），直接发给好友双击即可打开！`;
            }
            playChime('bloom');
        } catch (err) {
            console.error('[星愿圣诞工坊] 导出独立网页失败', err);
            if (els.shareExportStatus) {
                els.shareExportStatus.textContent = `导出失败：${err?.message || '请通过本地服务器或在线版打开后重试'}`;
            }
        } finally {
            btn.disabled = false;
            btn.textContent = orig;
        }
    });

    document.getElementById('btn-export-bundle-json')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        const orig = btn.textContent;
        btn.disabled = true;
        btn.textContent = '正在导出…';
        try {
            const res = await exportProjectJson(getShareOptions());
            if (els.shareExportStatus) {
                els.shareExportStatus.textContent = `✓ 已导出完整作品包（${formatBytes(res.size)}，含 ${res.photoCount} 张照片），好友可在本站导入还原！`;
            }
            playChime('sparkle');
        } catch (err) {
            if (els.shareExportStatus) els.shareExportStatus.textContent = `导出失败：${err?.message || ''}`;
        } finally {
            btn.disabled = false;
            btn.textContent = orig;
        }
    });

    document.getElementById('btn-import-bundle-json')?.addEventListener('click', () => {
        document.getElementById('preset-input')?.click();
    });

    document.getElementById('btn-share-link-only')?.addEventListener('click', async () => {
        const theme = getTheme();
        const url = new URL(location.href);
        url.searchParams.set('theme', STATE.themeId);
        const to = STATE.customLetter.to || theme.letterTo;
        if (to) url.searchParams.set('to', to);
        const lines = STATE.customLetter.lines?.length ? STATE.customLetter.lines : theme.letterLines;
        if (lines?.length) url.searchParams.set('msg', lines.join('|'));
        if (Object.keys(STATE.customEffects).length > 0) {
            url.searchParams.set(
                'fx',
                btoa(unescape(encodeURIComponent(JSON.stringify(STATE.customEffects))))
            );
        }
        try {
            await navigator.clipboard.writeText(url.toString());
            if (els.shareExportStatus) {
                els.shareExportStatus.textContent = '✓ 已复制文字与配色短链接（不含本地照片）！';
            }
        } catch {
            if (els.shareExportStatus) els.shareExportStatus.textContent = url.toString();
        }
    });
}

/* ============================================================================
 * 照片库管理弹窗
 * ========================================================================== */

function openPhotoManager() {
    renderPhotoManagerGrid();
    els.photoManagerModal?.classList.remove('hidden');
}

function renderPhotoManagerGrid() {
    if (!els.photoManagerGrid) return;
    const list = listPhotosMeta();
    if (els.pmCount) els.pmCount.textContent = `(${list.length} 张)`;
    if (!list.length) {
        els.photoManagerGrid.innerHTML =
            '<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:24px;">暂无照片，点击下方按钮添加或恢复内置插画</div>';
        return;
    }

    els.photoManagerGrid.innerHTML = '';
    list.forEach((item) => {
        const card = document.createElement('div');
        card.className = 'pm-card';
        card.innerHTML = `<img src="${item.thumbUrl}" alt=""><div class="pm-card-title">${escapeHtml(item.title)}</div>`;
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'pm-del-btn';
        delBtn.textContent = '×';
        delBtn.title = '删除这张照片';
        delBtn.addEventListener('click', async () => {
            await removePhotoById(item.id);
            renderPhotoManagerGrid();
            syncModeUI();
        });
        card.appendChild(delBtn);
        els.photoManagerGrid.appendChild(card);
    });
}

function bindPhotoManager() {
    document.getElementById('btn-photo-manager')?.addEventListener('click', openPhotoManager);
    document.getElementById('btn-pm-close')?.addEventListener('click', () => {
        els.photoManagerModal?.classList.add('hidden');
    });
    document.getElementById('btn-pm-add-files')?.addEventListener('click', () => {
        document.getElementById('file-input')?.click();
    });
    document.getElementById('btn-pm-add-folder')?.addEventListener('click', () => {
        document.getElementById('folder-input')?.click();
    });
    document.getElementById('btn-pm-restore')?.addEventListener('click', async () => {
        await restoreBuiltInPhotos();
        renderPhotoManagerGrid();
        syncModeUI();
    });
    document.getElementById('btn-pm-clear')?.addEventListener('click', async () => {
        await clearAllPhotos(true);
        renderPhotoManagerGrid();
        syncModeUI();
    });
}

/* ============================================================================
 * 顶部、音频、手势与移动端控制绑定
 * ========================================================================== */

function bindThemeButtons() {
    document.querySelectorAll('[data-theme-btn]').forEach((btn) => {
        btn.addEventListener('click', () => switchTheme(btn.dataset.themeBtn, true));
    });
}

function bindTopActions() {
    document.getElementById('btn-upload-files')?.addEventListener('click', () => {
        document.getElementById('file-input')?.click();
    });

    document.getElementById('file-input')?.addEventListener('change', async (e) => {
        const n = await handlePhotoUpload(e, false);
        if (n > 0) {
            playChime('sparkle');
            renderPhotoManagerGrid();
            syncModeUI();
        }
    });

    document.getElementById('folder-input')?.addEventListener('change', async (e) => {
        const n = await handlePhotoUpload(e, true);
        if (n > 0) {
            playChime('bloom');
            renderPhotoManagerGrid();
            syncModeUI();
        }
    });

    els.btnCode?.addEventListener('click', () => {
        STATE.showCode = !STATE.showCode;
        syncThemeUI();
    });

    document.getElementById('btn-replay')?.addEventListener('click', () => {
        startDirectorIntro(getEffectiveEffects().introStyle);
        syncModeUI();
    });

    const toggleCam = async () => {
        if (STATE.cameraEnabled) stopGestures();
        else await initGestures();
    };
    els.btnCamera?.addEventListener('click', toggleCam);
    els.camRetryBtn?.addEventListener('click', () => initGestures());

    document.getElementById('btn-save')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        const orig = btn.textContent;
        btn.textContent = '导出中…';
        try {
            await saveSnapshot();
            btn.textContent = '✓ 已导出';
        } catch {
            btn.textContent = '导出失败';
        }
        setTimeout(() => {
            btn.textContent = orig;
        }, 1500);
    });

    document.getElementById('btn-fullscreen')?.addEventListener('click', toggleFullscreen);
}

function toggleFullscreen() {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    const active = document.fullscreenElement || document.webkitFullscreenElement;
    if (!active) {
        if (!req) {
            document.body.classList.toggle('ui-hidden');
            return;
        }
        try {
            const p = req.call(el);
            if (p && p.catch) p.catch(() => document.body.classList.toggle('ui-hidden'));
        } catch {
            document.body.classList.toggle('ui-hidden');
        }
    } else if (exit) {
        try {
            exit.call(document);
        } catch {
            // ignore
        }
    }
}

function bindAudioControls() {
    els.btnAudioPanel?.addEventListener('click', () => {
        setWorkshopOpen(false);
        els.audioPopover?.classList.toggle('hidden');
    });
    document.getElementById('btn-audio-close')?.addEventListener('click', () => {
        els.audioPopover?.classList.add('hidden');
    });
    els.btnAudioToggle?.addEventListener('click', () => toggleAudio());
    document.getElementById('btn-audio-replay')?.addEventListener('click', () => replayAudio());
    document.getElementById('btn-upload-music')?.addEventListener('click', () => {
        document.getElementById('music-input')?.click();
    });
    els.btnResetMusic?.addEventListener('click', () => resetToBuiltInMusic());

    document.getElementById('music-input')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) await handleMusicUpload(file);
    });

    els.volumeSlider?.addEventListener('input', (e) => setVolume(e.target.value));
    els.mobileVolumeSlider?.addEventListener('input', (e) => setVolume(e.target.value));
}

function bindExpansionControls() {
    const onExpandRange = (val) => {
        if (STATE.introRunning) finishDirectorImmediately();
        const v = Number(val) / 100;
        STATE.targetExpansion = v;
        STATE.mode = v > 0.15 ? 'GALAXY' : 'TREE';
        if (v < 0.1) STATE.turboSpin = false;
        syncModeUI();
    };
    els.expansionSlider?.addEventListener('input', (e) => onExpandRange(e.target.value));
    els.mobileExpansionSlider?.addEventListener('input', (e) => onExpandRange(e.target.value));

    els.btnToggleExpand?.addEventListener('click', toggleExpand);
    document.getElementById('btn-view-memory')?.addEventListener('click', toggleMemoryMode);
    els.btnToggleTurbo?.addEventListener('click', toggleTurboMode);
    document.getElementById('btn-open-greetings')?.addEventListener('click', toggleGreetingsMode);
    document.getElementById('btn-hide-ui')?.addEventListener('click', () => {
        document.body.classList.toggle('ui-hidden');
    });
}

function toggleExpand() {
    if (STATE.introRunning) finishDirectorImmediately();
    const expand = STATE.targetExpansion <= 0.5;
    STATE.targetExpansion = expand ? 1 : 0;
    STATE.mode = expand ? 'GALAXY' : 'TREE';
    if (!expand) STATE.turboSpin = false;
    playChime(expand ? 'expand' : 'compact');
    syncModeUI();
}

function toggleMemoryMode() {
    if (STATE.introRunning) finishDirectorImmediately();
    if (STATE.mode === 'MEMORY') {
        STATE.mode = STATE.targetExpansion > 0.5 ? 'GALAXY' : 'TREE';
    } else {
        STATE.mode = 'MEMORY';
        STATE.targetExpansion = 1;
        STATE.photoZoom = 1;
        playChime('swipe');
    }
    syncModeUI();
}

function toggleTurboMode() {
    if (STATE.introRunning) finishDirectorImmediately();
    STATE.turboSpin = !STATE.turboSpin;
    if (STATE.turboSpin) {
        STATE.mode = 'GALAXY';
        STATE.targetExpansion = 1;
    }
    playChime('sparkle');
    syncModeUI();
}

function toggleGreetingsMode() {
    if (STATE.introRunning) finishDirectorImmediately();
    STATE.mode = STATE.mode === 'GREETINGS' ? 'TREE' : 'GREETINGS';
    playChime('greeting');
    syncModeUI();
}

function setMobileDrawer(open) {
    mobileDrawerOpen = Boolean(open);
    els.mobileDrawer?.classList.toggle('open', mobileDrawerOpen);
    els.mbDrawer?.classList.toggle('active', mobileDrawerOpen);
}

function bindMobileDockAndDrawer() {
    els.mbExpand?.addEventListener('click', () => {
        setMobileDrawer(false);
        toggleExpand();
    });
    document.getElementById('mb-memory')?.addEventListener('click', () => {
        setMobileDrawer(false);
        toggleMemoryMode();
    });
    document.getElementById('mb-theme')?.addEventListener('click', () => {
        setMobileDrawer(false);
        const idx = THEME_ORDER.indexOf(STATE.themeId);
        switchTheme(THEME_ORDER[(idx + 1) % THEME_ORDER.length], true);
    });
    els.mbCam?.addEventListener('click', async () => {
        setMobileDrawer(false);
        if (STATE.cameraEnabled) stopGestures();
        else await initGestures();
    });
    els.mbDrawer?.addEventListener('click', () => {
        setWorkshopOpen(false);
        setMobileDrawer(!mobileDrawerOpen);
    });

    document.getElementById('md-share-export')?.addEventListener('click', () => {
        setMobileDrawer(false);
        openShareModal();
    });
    document.getElementById('md-workshop')?.addEventListener('click', () => {
        setMobileDrawer(false);
        setWorkshopOpen(true);
    });
    document.getElementById('md-upload-photo')?.addEventListener('click', () => {
        document.getElementById('file-input')?.click();
    });
    document.getElementById('md-photo-mgr')?.addEventListener('click', () => {
        setMobileDrawer(false);
        openPhotoManager();
    });
    els.mdMusicToggle?.addEventListener('click', () => toggleAudio());
    document.getElementById('md-upload-mp3')?.addEventListener('click', () => {
        document.getElementById('music-input')?.click();
    });
    document.getElementById('md-replay')?.addEventListener('click', () => {
        setMobileDrawer(false);
        startDirectorIntro(getEffectiveEffects().introStyle);
        syncModeUI();
    });
    els.mdCode?.addEventListener('click', () => {
        STATE.showCode = !STATE.showCode;
        syncThemeUI();
    });
    document.getElementById('md-greetings')?.addEventListener('click', () => {
        setMobileDrawer(false);
        toggleGreetingsMode();
    });
    document.getElementById('md-letter')?.addEventListener('click', () => {
        setMobileDrawer(false);
        openCustomModal();
    });
    document.getElementById('md-save')?.addEventListener('click', async () => {
        setMobileDrawer(false);
        await saveSnapshot();
    });

    document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
}

function bindMemoryControls() {
    document.getElementById('mem-prev')?.addEventListener('click', () => {
        stepActivePhoto(-1);
        playChime('swipe');
        syncModeUI();
    });
    document.getElementById('mem-next')?.addEventListener('click', () => {
        stepActivePhoto(1);
        playChime('swipe');
        syncModeUI();
    });
    document.getElementById('mem-zoom-out')?.addEventListener('click', () => {
        STATE.photoZoom = Math.max(0.7, STATE.photoZoom - 0.15);
    });
    document.getElementById('mem-zoom-in')?.addEventListener('click', () => {
        STATE.photoZoom = Math.min(1.55, STATE.photoZoom + 0.15);
    });
    document.getElementById('mem-close')?.addEventListener('click', () => {
        STATE.mode = 'GALAXY';
        STATE.photoZoom = 1;
        syncModeUI();
    });
}

function bindGreetingsControls() {
    document.querySelectorAll('[data-gvariant]').forEach((btn) => {
        btn.addEventListener('click', () => {
            STATE.greetingVariant = btn.dataset.gvariant;
            document.querySelectorAll('[data-gvariant]').forEach((b) =>
                b.classList.toggle('active', b === btn)
            );
            syncModeUI();
        });
    });

    els.btnGreetLang?.addEventListener('click', () => {
        STATE.greetingLang = STATE.greetingLang === 'zh' ? 'en' : 'zh';
        const copy = GREETINGS_COPY[STATE.greetingLang];
        if (els.greetHeadline) els.greetHeadline.textContent = copy.headline;
        if (els.greetSubline) els.greetSubline.textContent = copy.subline;
        els.btnGreetLang.textContent = copy.toggleBtn;
    });

    document.getElementById('btn-greet-exit')?.addEventListener('click', () => {
        STATE.mode = STATE.targetExpansion > 0.5 ? 'GALAXY' : 'TREE';
        syncModeUI();
    });
}

function bindGestureGuideClicks() {
    document.querySelectorAll('[data-sim-gesture]').forEach((btn) => {
        btn.addEventListener('click', () => {
            if (STATE.introRunning) finishDirectorImmediately();
            const g = btn.dataset.simGesture;
            if (g === 'open') {
                STATE.mode = 'GALAXY';
                STATE.targetExpansion = 1;
                STATE.turboSpin = false;
                playChime('expand');
            } else if (g === 'fist') {
                STATE.mode = 'TREE';
                STATE.targetExpansion = 0;
                STATE.turboSpin = false;
                playChime('compact');
            } else if (g === 'back') {
                toggleTurboMode();
                return;
            } else if (g === 'vsign') {
                toggleGreetingsMode();
                return;
            } else if (g === 'pinch') {
                STATE.mode = 'MEMORY';
                STATE.targetExpansion = 1;
                STATE.photoZoom = 1;
                playChime('swipe');
            } else if (g === 'swipe') {
                stepActivePhoto(1);
                if (STATE.mode !== 'MEMORY') {
                    STATE.mode = 'MEMORY';
                    STATE.targetExpansion = 1;
                }
                playChime('swipe');
            }
            syncModeUI();
        });
    });
}

function openCustomModal() {
    const theme = getTheme();
    if (els.inputTo) els.inputTo.value = STATE.customLetter.to || theme.letterTo;
    const lines = STATE.customLetter.lines?.length ? STATE.customLetter.lines : theme.letterLines;
    if (els.inputBody) els.inputBody.value = lines.join('\n');
    els.customModal?.classList.remove('hidden');
}

function bindCustomModal() {
    document.getElementById('btn-letter-edit')?.addEventListener('click', openCustomModal);
    document.getElementById('btn-close-modal')?.addEventListener('click', () => {
        els.customModal?.classList.add('hidden');
    });

    document.getElementById('btn-apply-custom')?.addEventListener('click', () => {
        STATE.customLetter.to = (els.inputTo?.value || '').trim();
        const lines = (els.inputBody?.value || '')
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 6);
        STATE.customLetter.lines = lines.length ? lines : null;
        STATE.showLetter = true;
        saveCustomEffectsToLocal();
        renderLetterContent();
        els.customModal?.classList.add('hidden');
        if (STATE.themeId !== 'sakura') {
            switchTheme('sakura', true);
        } else {
            startDirectorIntro('sakura');
        }
    });

    document.getElementById('btn-copy-share')?.addEventListener('click', async () => {
        const url = new URL(location.href);
        url.searchParams.set('theme', STATE.themeId);
        const to = (els.inputTo?.value || '').trim();
        if (to) url.searchParams.set('to', to);
        const body = (els.inputBody?.value || '')
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 6)
            .join('|');
        if (body) url.searchParams.set('msg', body);
        if (Object.keys(STATE.customEffects).length > 0) {
            url.searchParams.set(
                'fx',
                btoa(unescape(encodeURIComponent(JSON.stringify(STATE.customEffects))))
            );
        }
        try {
            await navigator.clipboard.writeText(url.toString());
            if (els.shareFeedback) els.shareFeedback.textContent = '✓ 已复制专属定制分享链接，发给好友即可打开！';
        } catch {
            if (els.shareFeedback) els.shareFeedback.textContent = url.toString();
        }
    });
}

function bindKeyboard() {
    window.addEventListener('keydown', (e) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        if (e.metaKey || e.ctrlKey || e.altKey) return;

        const key = e.key.toLowerCase();
        if (key === '1') switchTheme(THEME_ORDER[0], true);
        else if (key === '2') switchTheme(THEME_ORDER[1], true);
        else if (key === '3') switchTheme(THEME_ORDER[2], true);
        else if (key === 'e') setWorkshopOpen(!workshopOpen);
        else if (key === 'r') {
            startDirectorIntro(getEffectiveEffects().introStyle);
            syncModeUI();
        } else if (key === 'c') {
            STATE.showCode = !STATE.showCode;
            syncThemeUI();
        } else if (key === 'g' || key === 's') {
            toggleExpand();
        } else if (key === 't' || e.code === 'Space') {
            if (e.code === 'Space') e.preventDefault();
            if (STATE.introRunning) finishDirectorImmediately();
            STATE.targetExpansion = 0;
            STATE.mode = 'TREE';
            STATE.turboSpin = false;
            syncModeUI();
        } else if (key === 'v') {
            toggleGreetingsMode();
        } else if (key === 'm') {
            toggleAudio();
        } else if (key === 'h') {
            document.body.classList.toggle('ui-hidden');
        } else if (key === 'd') {
            document.body.classList.toggle('debug-visible');
        } else if (key === 'arrowright') {
            stepActivePhoto(1);
            syncModeUI();
        } else if (key === 'arrowleft') {
            stepActivePhoto(-1);
            syncModeUI();
        } else if (key === 'escape') {
            els.customModal?.classList.add('hidden');
            els.photoManagerModal?.classList.add('hidden');
            els.shareModal?.classList.add('hidden');
            els.audioPopover?.classList.add('hidden');
            setWorkshopOpen(false);
            setMobileDrawer(false);
            if (STATE.mode === 'GREETINGS' || STATE.mode === 'MEMORY') {
                STATE.mode = STATE.targetExpansion > 0.5 ? 'GALAXY' : 'TREE';
                syncModeUI();
            }
        }
    });
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

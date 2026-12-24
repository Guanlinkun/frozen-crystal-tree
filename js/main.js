/**
 * Noel Studio 主入口：场景启动、导演开场、主渲染循环、自动演示模式与鼠标交互
 */
import { CONFIG, STATE, applyQuality, parseInitialParams, getTheme, getEffectiveEffects } from './config.js';
import { camera, initScene, composer, controls, mainGroup, clock, updateScene } from './scene.js';
import { createTreeSystem, updateTreeSystem } from './tree.js';
import { createSnowAndStars, updateSnowAndStars } from './snow.js';
import { initPhotos, getPhotoCount, stepActivePhoto, updatePhotos, setPhotoCountCallback } from './photos.js';
import { restoreSavedMusic, unlockAudioOnFirstGesture } from './audio.js';
import {
    setDirectorCallbacks,
    startDirectorIntro,
    finishDirectorImmediately,
    updateDirector,
} from './director.js';
import { initFrostButterflies, updateFrostButterflies } from './frost-butterflies.js';
import {
    initUI,
    syncThemeUI,
    syncModeUI,
    renderLiveCode,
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
    if (!packet) restoreSavedMusic();

    setDirectorCallbacks({
        onCodeUpdate: (lines, activeIdx) => renderLiveCode(lines, activeIdx),
        onStageChange: () => syncModeUI(),
        onIntroComplete: () => syncModeUI(),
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

let holdBoost = false;
function updateRotation(dt) {
    const fx = getEffectiveEffects();
    if (holdBoost || !STATE.userControllingCamera) {
        const baseSpin = holdBoost || STATE.turboSpin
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
    if (canvas) bindTreeControls(canvas);
}

function bindTreeControls(canvas) {
    let lastFlip = -Infinity;
    canvas.addEventListener('wheel', e => {
        if (STATE.mode !== 'MEMORY' || !getPhotoCount() || !e.deltaY) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.timeStamp - lastFlip < 220) return;
        lastFlip = e.timeStamp;
        stepActivePhoto(Math.sign(e.deltaY));
        syncModeUI();
    }, { capture: true, passive: false });
    let hits = 0, hitTime = 0, playing = false;
    function tapStar(e) {
        if (!packet || STATE.introRunning || STATE.mode !== 'TREE' || playing) return false;
        const rect = canvas.getBoundingClientRect();
        const pt = mainGroup.position.clone().set(0, CONFIG.tree.height / 2 + 1.35, 0);
        mainGroup.localToWorld(pt).project(camera);
        const dx = e.clientX - rect.left - (1 + pt.x) * rect.width / 2;
        const dy = e.clientY - rect.top - (1 - pt.y) * rect.height / 2;
        if (Math.hypot(dx, dy) > Math.max(34, rect.height * .06)) {
            hits = 0;
            return false;
        }
        hits = e.timeStamp - hitTime < 850 ? hits + 1 : 1;
        hitTime = e.timeStamp;
        if (hits === 3) {
            hits = 0;
            playing = true;
            const sky = document.createElement('div');
            sky.id = 'star-secret';
            sky.innerHTML = '<span>干嘛一直戳星星呀？</span><span>想哥哥了就直说嘛～</span>';
            document.body.append(sky);
            window.NOEL_STUDIO.setMode('GALAXY');
            setTimeout(() => {
                if (STATE.mode === 'GALAXY' && !STATE.introRunning) window.NOEL_STUDIO.setMode('TREE');
                sky.remove();
                playing = false;
            }, 5600);
        }
        return true;
    }
    let start, last, timer;
    function reset() {
        clearTimeout(timer);
        start = last = null;
        holdBoost = false;
    }
    function distance(e, origin) {
        return Math.hypot(e.clientX - origin.clientX, e.clientY - origin.clientY);
    }
    canvas.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0 || start) return reset();
        start = e;

        timer = setTimeout(() => {
            if (STATE.introRunning) finishDirectorImmediately();
            holdBoost = true;
            last = null;
        }, 550);
    });
    canvas.addEventListener('pointermove', e => {
        if (!start || start.pointerId !== e.pointerId) return;
        if (distance(e, start) > 14) {
            clearTimeout(timer);
            start.dragged = true;
            last = null;
            if (holdBoost) reset();
        }
    });
    canvas.addEventListener('pointerup', e => {
        if (!start || start.pointerId !== e.pointerId || holdBoost) return reset();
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
        if (tapStar(e)) { last = null; return; }
        if (last && last.pointerType === e.pointerType && e.timeStamp-last.timeStamp < 350 && distance(e,last)<32) {
            STATE.turboSpin = false;
            window.NOEL_STUDIO.setMode(STATE.targetExpansion > 0.5 ? 'TREE' : 'GALAXY');
            last = null;
        } else last = e;
    });
    canvas.addEventListener('pointercancel', reset);
    canvas.addEventListener('lostpointercapture', () => { if (start) reset(); });
    canvas.addEventListener('contextmenu', e => {
        e.preventDefault();
        if (e.button !== 2 || e.pointerType === 'touch') return;
        reset();
        window.NOEL_STUDIO.setMode('GREETINGS');
    });
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
}

let packet;
function setupPacket() {
    document.body.classList.add('peipei');
    const note = document.getElementById('greetings-overlay');
    const exit = document.getElementById('btn-greet-exit');
    exit.textContent = '收好小纸条';
    note.innerHTML = `<article class="winter-note"><h2>陪陪：</h2>
        <p>本来想给你买一棵圣诞树的，<br>后来想想，还是哥哥亲手给你做一棵吧。</p>
        <p>别人有的圣诞树，<br>我们陪陪也得有呀。</p>
        <p>希望陪陪每天都能开开心心的，<br>好好吃饭，好好睡觉，少一点烦恼。</p>
        <p>天冷了记得多穿点衣服，<br>虽然哥哥知道你不一定听话。</p>
        <p>还有就是……</p>
        <p>以后想叫哥哥的时候就叫，<br>不用非得有事。</p>
        <p>圣诞快乐呀，陪陪。🎄</p><p style="text-align:right">—— 哥哥</p></article>`;
    note.append(exit);
    exit.addEventListener('click', () => note.firstElementChild.scrollTop = 0);
    document.getElementById('crystal-script-title').insertAdjacentHTML('beforeend','<span>陪陪，圣诞快乐呀～</span>');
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
    const music = gift ? null : new Audio('./assets/winter-bells.mp3');
    if (music) {
        music.loop = true;
        music.volume = 0.32;
        music.preload = 'auto';
    }
    const cover = document.createElement('dialog');
    cover.id = 'gift-cover';
    cover.innerHTML = '<small>❄　 MERRY CHRISTMAS　 ❄</small><h1></h1><p></p><button>开启圣诞树</button><footer>左右拖动旋转 · 双指缩放<br>双击切换星环 · 长按加速 · 上滑看祝福</footer>';
    if (matchMedia('(pointer: fine)').matches) {
        cover.querySelector('footer').innerHTML = '拖动旋转 · 滚轮缩放 · 双击切换星环<br>按住左键加速 · 右键看祝福 · M 键开关音乐';
    }
    const letter = gift?.customLetter || {to:'To：陪陪', lines:['叮咚～','陪陪有一份来自哥哥的圣诞礼物待查收。']};
    if (!gift) {
        cover.querySelector('small').textContent = '❄️ Merry Christmas ❄️';
        cover.querySelector('button').textContent = '🎁 拆开看看';
    }
    cover.querySelector('h1').textContent = letter.to || letter.letterTo;
    cover.querySelector('p').textContent = (letter.lines || letter.letterLines || []).join('\n');
    document.body.append(cover);
    cover.oncancel = e => e.preventDefault();
    cover.showModal();
    cover.querySelector('button').onclick = () => {
        cover.close();
        cover.remove();
        if (music) {
            const play = () => music.play().catch(() => {
                if (music.paused) console.info('按 M 重试播放');
            });
            play();
            window.addEventListener('keydown', e => {
                if (e.key.toLowerCase() !== 'm' || e.metaKey || e.altKey || e.ctrlKey ||
                    e.target.matches?.('input,textarea,[contenteditable]')) return;
                e.stopImmediatePropagation();
                if (!e.repeat) music.paused ? play() : music.pause();
            }, true);
            setupPacket();
        }
        openTree();
    };
} else openTree();

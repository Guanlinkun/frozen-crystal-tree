/**
 * Frozen Crystal Tree · 视频同款极简 HUD 的交互胶水
 * 负责「功能」菜单、DEBUG 读数、提示条以及摄像头状态反馈。
 */
(() => {
    const $ = (id) => document.getElementById(id);
    const featuresBtn = $('btn-features');
    const featuresPanel = $('features-panel');
    const debugBtn = $('btn-debug');
    const cameraBtn = $('btn-camera');
    const toastEl = $('noel-toast');
    let toastTimer = 0;
    let cameraPending = false;
    let statusWasRequesting = false;
    let lastStatus = '';
    let frames = 0;
    let lastFpsAt = performance.now();
    let fps = 0;

    function toast(message, duration = 2300) {
        if (!toastEl || !message) return;
        toastEl.textContent = message;
        toastEl.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toastEl.classList.remove('show'), duration);
    }
    window.FROZEN_UI = { toast };

    function setFeatures(open) {
        if (!featuresPanel || !featuresBtn) return;
        featuresPanel.classList.toggle('hidden', !open);
        featuresBtn.setAttribute('aria-expanded', String(open));
        featuresBtn.classList.toggle('active', open);
    }

    featuresBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        setFeatures(featuresPanel.classList.contains('hidden'));
    });

    document.addEventListener('pointerdown', (e) => {
        if (!featuresPanel || featuresPanel.classList.contains('hidden')) return;
        if (featuresPanel.contains(e.target) || featuresBtn?.contains(e.target)) return;
        setFeatures(false);
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            setFeatures(false);
            document.body.classList.remove('debug-open');
        }
    });

    featuresPanel?.addEventListener('click', (e) => {
        const themeBtn = e.target.closest('[data-theme-btn]');
        if (themeBtn) {
            const name = themeBtn.textContent.trim();
            setTimeout(() => {
                toast(`已切换 · ${name}`);
                setFeatures(false);
            }, 20);
            return;
        }
        const action = e.target.closest('button');
        if (!action || action.id === 'btn-fullscreen') return;
        setTimeout(() => setFeatures(false), 40);
    });

    // 若其它面板打开，自动收起小菜单
    const observer = new MutationObserver(() => {
        const workshopOpen = $('workshop-panel') && !$('workshop-panel').classList.contains('hidden');
        const audioOpen = $('audio-popover') && !$('audio-popover').classList.contains('hidden');
        const photoOpen = $('photo-manager-modal') && !$('photo-manager-modal').classList.contains('hidden');
        if (workshopOpen || audioOpen || photoOpen) setFeatures(false);
    });
    ['workshop-panel', 'audio-popover', 'photo-manager-modal'].forEach((id) => {
        const el = $(id);
        if (el) observer.observe(el, { attributes: true, attributeFilter: ['class'] });
    });

    // 右下角 DEBUG 读数
    const readout = document.createElement('div');
    readout.id = 'debug-readout';
    readout.className = 'debug-readout hud-el';
    document.body.appendChild(readout);
    debugBtn?.addEventListener('click', () => document.body.classList.toggle('debug-open'));

    $('btn-replay')?.addEventListener('click', () => toast('正在重播 · 冰晶花开场', 1300));
    $('btn-upload-files')?.addEventListener('click', () => toast('照片只保存在你的浏览器本地，不会上传', 2600));
    $('btn-toggle-expand')?.addEventListener('click', () => setTimeout(() => {
        const expanded = (window.NOEL_STUDIO?.state.expansion || 0) > 0.25;
        toast(expanded ? '星环已展开 · 拖动画面可旋转视角' : '星尘已收拢回圣诞树');
    }, 480));
    $('btn-view-memory')?.addEventListener('click', () => toast('拍立得回忆 · 用 ← → 翻看照片，拖动缩放', 2600));

    cameraBtn?.addEventListener('click', () => {
        cameraPending = true;
        if (window.NOEL_STUDIO?.state.cameraEnabled) {
            toast('手势已关闭 · 可继续用鼠标与键盘体验', 1800);
        } else {
            toast('正在连接摄像头与手势模型…', 1600);
        }
    });

    function tick() {
        requestAnimationFrame(tick);
        frames++;
        const now = performance.now();
        if (now - lastFpsAt >= 500) {
            fps = Math.round((frames * 1000) / (now - lastFpsAt));
            frames = 0;
            lastFpsAt = now;
        }
    }
    requestAnimationFrame(tick);

    setInterval(() => {
        const st = window.NOEL_STUDIO?.state;
        if (!st) return;
        const status = $('status-info')?.textContent?.trim() || '';
        const camOn = Boolean(st.cameraEnabled);
        cameraBtn?.classList.toggle('active', camOn);
        cameraBtn?.setAttribute('aria-pressed', String(camOn));

        if (status && status !== lastStatus) {
            lastStatus = status;
            if (cameraPending) {
                if (status.includes('正在')) {
                    statusWasRequesting = true;
                } else if (status.includes('已连接') || status.includes('已开启') || status.includes('等待手势')) {
                    toast('手势已开启 · 张开手掌展开星环，握拳聚拢', 2800);
                    cameraPending = false;
                    statusWasRequesting = false;
                } else if (status.includes('权限') || status.includes('未检测') || status.includes('异常') || status.includes('失败') || statusWasRequesting) {
                    toast(status, 3200);
                    cameraPending = false;
                    statusWasRequesting = false;
                }
            }
        }
        if (!camOn && cameraPending && status.includes('被占用')) {
            toast('摄像头正被其他程序占用，4 秒后自动重试', 3000);
        }

        if (document.body.classList.contains('debug-open')) {
            const d = st.director || {};
            const canvas = document.querySelector('#canvas-container canvas');
            const count = '30,000';
            readout.innerHTML = [
                `<b>NOEL.JS</b> / Frozen Crystal Tree`,
                `主题  ${st.themeId}  ·  ${st.mode}`,
                `开场  ${d.stage}  ·  ${st.introRunning ? 'RUNNING' : 'IDLE'}`,
                `展开  ${Math.round((st.expansion || 0) * 100)}%  ·  ${fps} FPS`,
                `渲染  WebGL2 · UnrealBloom · ${count} particles`,
                `画质  ${canvas?.width || 0} × ${canvas?.height || 0}`,
            ].join('\n');
        }
    }, 280);
})();

/**
 * 专属圣诞树导出与分享引擎（纯前端零后端）
 *
 * 支持两种包含「自己的照片 + 祝福文字 + 自定义视觉效果 + 可选自定义音乐」的完整分享格式：
 *   1. 导出独立单文件专属网页 (.html)：
 *      将样式、全部 JS 模块（以 data: URI importmap 封装，彻底避开 file:// CORS 限制）、
 *      用户上传的照片、定制祝福信、效果工坊配方及可选 MP3 全部内嵌进一个 .html 文件。
 *      发给好友后，对方直接双击或用浏览器打开即可零配置观赏！
 *   2. 导出完整作品包 (.noel.json)：
 *      包含照片 + 文字 + 效果配方，可在网页版随时一键导入还原并继续编辑。
 */
import { STATE, getTheme, getEffectiveEffects } from './config.js';
import { exportPhotosForBundle } from './photos.js';
import { exportCustomMusicDataUrl } from './audio.js';

const MODULE_FILES = [
    'config.js',
    'storage.js',
    'audio.js',
    'scene.js',
    'snow.js',
    'tree.js',
    'director.js',
    'photos.js',
    'gestures.js',
    'capture.js',
    'exporter.js',
    'ui.js',
    'main.js',
];

function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
}

/** 收集当前作品的完整数据包（含照片 + 祝福信 + 效果参数 + 可选 MP3） */
export async function collectProjectBundle({
    includePhotos = true,
    includeMusic = false,
    giftMode = true,
    photoMaxEdge = 768,
    photoQuality = 0.82,
} = {}) {
    const theme = getTheme();
    const fx = getEffectiveEffects();

    const photos = includePhotos
        ? await exportPhotosForBundle({ maxEdge: photoMaxEdge, quality: photoQuality })
        : [];

    const music = includeMusic ? await exportCustomMusicDataUrl() : null;

    return {
        format: 'noel-studio-bundle',
        version: '2.1',
        exportedAt: new Date().toISOString(),
        giftMode: Boolean(giftMode),
        themeId: STATE.themeId,
        customEffects: { ...STATE.customEffects },
        customLetter: {
            to: STATE.customLetter.to || theme.letterTo,
            lines:
                STATE.customLetter.lines?.length
                    ? [...STATE.customLetter.lines]
                    : [...theme.letterLines],
        },
        brandTitle: fx.brandTitle,
        photos, // [{ title, dataUrl, isBuiltIn }]
        music, // { name, dataUrl } | null
    };
}

/** 预估导出包大小（用于弹窗里直观提示用户） */
export function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** 导出完整作品包 (.json)，包含图片、文字、配色配方，支持导入继续编辑 */
export async function exportProjectJson(options = {}) {
    const bundle = await collectProjectBundle(options);
    const json = JSON.stringify(bundle);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const safeTo = sanitizeFilename(bundle.customLetter.to || bundle.brandTitle || '圣诞树');
    triggerDownload(blob, `专属圣诞树作品包-${safeTo}.noel.json`);
    return { size: blob.size, photoCount: bundle.photos.length };
}

/**
 * 导出独立单文件专属礼物页 (.html)：
 *   - 内嵌全部 CSS + 全部 JS 模块（通过 data: URI importmap，双击 file:// 也能直接跑）
 *   - 内嵌用户照片、祝福信、自定义效果与可选 MP3
 */
export async function exportStandaloneHtml(options = {}) {
    const bundle = await collectProjectBundle(options);

    // 如果本身已在独立导出页里再次导出，直接从当前页面内嵌 importmap/style 复用
    const isAlreadyBundled = Boolean(window.__NOEL_EXPORT_BUNDLE__);
    let cssText = '';
    const moduleDataUrls = {};

    if (isAlreadyBundled) {
        const inlineStyle = document.querySelector('style[data-noel-inline-css]');
        cssText = inlineStyle ? inlineStyle.textContent : '';
        const impMapEl = document.querySelector('script[type="importmap"]');
        if (impMapEl) {
            const parsed = JSON.parse(impMapEl.textContent || '{}');
            Object.entries(parsed.imports || {}).forEach(([k, v]) => {
                if (k.startsWith('@app/')) moduleDataUrls[k] = v;
            });
        }
    } else {
        // 并发读取当前站点的 css 与全部 js 模块源码
        const [cssRes, ...jsResList] = await Promise.all([
            fetch('./css/style.css', { cache: 'no-cache' }),
            ...MODULE_FILES.map((f) => fetch(`./js/${f}`, { cache: 'no-cache' })),
        ]);
        if (!cssRes.ok) throw new Error('无法读取样式文件 css/style.css');
        cssText = await cssRes.text();

        for (let i = 0; i < MODULE_FILES.length; i++) {
            const file = MODULE_FILES[i];
            const res = jsResList[i];
            if (!res.ok) throw new Error(`无法读取模块 js/${file}`);
            const rawCode = await res.text();
            // 将内部相对引用 './xxx.js' 改写为虚拟模块名 '@app/xxx.js'，兼容 file:// 与任意路径
            const rewritten = rawCode.replace(
                /(from\s+['"]|import\s+['"])\.\/([a-zA-Z0-9_-]+\.js)(['"])/g,
                '$1@app/$2$3'
            );
            moduleDataUrls[`@app/${file}`] = `data:text/javascript;base64,${utf8ToBase64(rewritten)}`;
        }
    }

    const importMapObj = {
        imports: {
            three: 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js',
            'three/addons/': 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/',
            '@mediapipe/tasks-vision': 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/+esm',
            ...moduleDataUrls,
        },
    };

    // 提取干净的 <body> 内部 DOM 结构（去掉实时运行期动态生成的 WebGL canvas）
    const bodyClone = document.body.cloneNode(true);
    const canvasHost = bodyClone.querySelector('#canvas-container');
    if (canvasHost) canvasHost.innerHTML = '';
    bodyClone.querySelectorAll('script').forEach((s) => s.remove());
    // 清理打开中的弹窗/抽屉状态，确保好友打开时画面干净
    bodyClone.querySelectorAll('.modal-backdrop').forEach((el) => el.classList.add('hidden'));
    bodyClone.querySelector('#workshop-panel')?.classList.remove('open');
    bodyClone.querySelector('#mobile-drawer')?.classList.remove('open');
    bodyClone.querySelector('#audio-popover')?.classList.add('hidden');

    const titleText = escapeHtmlAttr(`${bundle.brandTitle || '奇幻圣诞'} · 专属 3D 圣诞树礼物`);
    // 防 </script> 注入转义
    const safeBundleJson = JSON.stringify(bundle).replace(/<\//g, '<\\/');
    const safeImportMapJson = JSON.stringify(importMapObj).replace(/<\//g, '<\\/');
    const safeCss = cssText.replace(/<\/style>/gi, '<\\/style>');

    const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
    <title>${titleText}</title>
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="mobile-web-app-capable" content="yes">
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Ctext y='52' font-size='52'%3E%F0%9F%8E%84%3C/text%3E%3C/svg%3E">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600&family=Great+Vibes&family=JetBrains+Mono:wght@400;500&family=Playfair+Display:ital,wght@0,400;0,600;1,400&family=Noto+Serif+SC:wght@300;500&display=swap">
    <style data-noel-inline-css>${safeCss}</style>
    <script>window.__NOEL_EXPORT_BUNDLE__ = ${safeBundleJson};</script>
    <script type="importmap">${safeImportMapJson}</script>
</head>
<body data-theme="${escapeHtmlAttr(bundle.themeId)}" class="${bundle.giftMode ? 'gift-viewer-mode' : ''}">
${bodyClone.innerHTML}
<script type="module">import '@app/main.js';</script>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const safeTo = sanitizeFilename(bundle.customLetter.to || bundle.brandTitle || '礼物');
    triggerDownload(blob, `专属圣诞树-${safeTo}.html`);
    return { size: blob.size, photoCount: bundle.photos.length, hasMusic: Boolean(bundle.music) };
}

function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function sanitizeFilename(name) {
    return String(name)
        .replace(/[\\/:*?"<>|\s]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 24) || '圣诞树';
}

function escapeHtmlAttr(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

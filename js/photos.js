/**
 * 拍立得记忆碎片系统（sRGB 色彩保真 + IndexedDB 持久化 + 相机相对居中聚焦修复）：
 *   - 修复在任意相机旋转/缩放角度下查看拍立得时偏离屏幕中心的问题：
 *     每帧基于 camera.position + camera.getWorldDirection 实时计算相机正前方居中坐标与朝向，
 *     无论鼠标如何旋转或缩放、桌面或手机竖屏，聚焦拍立得始终稳稳居中且尺寸恰到好处。
 */
import * as THREE from 'three';
import { CONFIG, STATE, getEffectiveEffects } from './config.js';
import { mainGroup, camera, controls, renderer } from './scene.js';
import {
    savePhotoRecord,
    loadPhotoRecords,
    deletePhotoRecord,
    clearPhotoRecords,
} from './storage.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const _invMatrix = new THREE.Matrix4();
const _camForward = new THREE.Vector3();
const _focusWorld = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();
const _parentQuat = new THREE.Quaternion();
const _targetLocalQuat = new THREE.Quaternion();

const photoGroup = new THREE.Group();

/** @type {Array<{ id: string, isBuiltIn: boolean, thumbUrl: string, group: THREE.Group, title: string, posTree: THREE.Vector3, posGalaxy: THREE.Vector3, baseScale: number, orbitAngle: number, orbitRadius: number, orbitY: number }>} */
export const photoItems = [];

let onCountChangeCb = null;

export function setPhotoCountCallback(cb) {
    onCountChangeCb = cb;
}

export async function initPhotos() {
    mainGroup.add(photoGroup);

    // 独立导出礼物页优先加载内嵌照片包
    const embeddedPhotos = window.__NOEL_EXPORT_BUNDLE__?.photos;
    if ((new URLSearchParams(location.search).has('previewGift') || (location.hostname === 'guanlinkun.github.io' && !new URLSearchParams(location.search).has('editor'))) && !window.__NOEL_EXPORT_BUNDLE__) return;
    // 空数组表示明确不带照片，不回退到本地相册或示例图。
    if (Array.isArray(embeddedPhotos)) {
        for (let i = 0; i < embeddedPhotos.length; i++) {
            const p = embeddedPhotos[i];
            if (p?.dataUrl) {
                await addPhotoFromDataUrl(p.dataUrl, p.title || `回忆 #${i + 1}`, `gift-${i}`, false);
            }
        }
        return;
    }

    const saved = await loadPhotoRecords();
    if (saved.length > 0) {
        for (const rec of saved) {
            await addPhotoFromDataUrl(rec.dataUrl, rec.title, rec.id, false);
        }
    } else {
        loadBuiltInMemories();
    }
}

/** 导出当前全部拍立得原图（重压缩为轻量化 sRGB JPEG，便于内嵌进独立 HTML 或作品包） */
export async function exportPhotosForBundle({ maxEdge = 768, quality = 0.82 } = {}) {
    const out = [];
    for (const item of photoItems) {
        if (!item.thumbUrl) continue;
        try {
            const img = await loadImageElement(item.thumbUrl);
            const canvas = bakeToSrgbCanvas(img, maxEdge);
            const dataUrl = canvas.toDataURL('image/jpeg', quality);
            out.push({
                title: item.title,
                dataUrl,
                isBuiltIn: item.isBuiltIn,
            });
        } catch {
            out.push({
                title: item.title,
                dataUrl: item.thumbUrl,
                isBuiltIn: item.isBuiltIn,
            });
        }
    }
    return out;
}

/** 从导入的 .noel.json 作品包批量还原照片与标题 */
export async function importPhotosFromBundle(photosArray, persist = true) {
    if (!Array.isArray(photosArray) || photosArray.length === 0) return 0;
    await clearAllPhotos(persist);
    let count = 0;
    const batch = photosArray.slice(0, CONFIG.photos.maxCount);
    for (let i = 0; i < batch.length; i++) {
        const p = batch[i];
        if (!p?.dataUrl) continue;
        const id = `import-${Date.now()}-${i}`;
        const ok = await addPhotoFromDataUrl(p.dataUrl, p.title || `回忆 #${i + 1}`, id, persist);
        if (ok) count++;
    }
    return count;
}

export function getPhotoCount() {
    return photoItems.length;
}

export function listPhotosMeta() {
    return photoItems.map((item) => ({
        id: item.id,
        title: item.title,
        thumbUrl: item.thumbUrl,
        isBuiltIn: item.isBuiltIn,
    }));
}

export function getActivePhotoMeta() {
    if (!photoItems.length) return { index: 0, total: 0, title: '' };
    const idx = ((STATE.activePhotoIndex % photoItems.length) + photoItems.length) % photoItems.length;
    STATE.activePhotoIndex = idx;
    return { index: idx, total: photoItems.length, title: photoItems[idx].title };
}

export function stepActivePhoto(delta) {
    if (!photoItems.length) return getActivePhotoMeta();
    STATE.activePhotoIndex =
        (((STATE.activePhotoIndex + delta) % photoItems.length) + photoItems.length) % photoItems.length;
    return getActivePhotoMeta();
}

/* ============================================================================
 * sRGB 规范化重采样管线（防 P3 偏色、防超大原图卡顿）
 * ========================================================================== */

function bakeToSrgbCanvas(img, maxEdge = 1024) {
    const ow = img.naturalWidth || img.width || 512;
    const oh = img.naturalHeight || img.height || 512;
    const scale = Math.min(1, maxEdge / Math.max(ow, oh));
    const w = Math.max(2, Math.round(ow * scale));
    const h = Math.max(2, Math.round(oh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { colorSpace: 'srgb', alpha: false });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#0e0e0e';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas;
}

function loadImageElement(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = (e) => reject(e);
        img.src = src;
    });
}

/* ============================================================================
 * 程序化生成 8 张精致冬日圣诞插画拍立得（全中文标题，零外链离线高颜值）
 * ========================================================================== */

const BUILTIN_SCENES = [
    { title: '雪夜木屋', palette: ['#0b1e2d', '#1c3f57', '#f7b955'], kind: 'cabin' },
    { title: '圣诞集市', palette: ['#1b1326', '#4a243b', '#ffcf70'], kind: 'market' },
    { title: '松林极光', palette: ['#071821', '#14594c', '#7ef2c8'], kind: 'aurora' },
    { title: '炉火热可可', palette: ['#24110c', '#632818', '#ffb35c'], kind: 'cocoa' },
    { title: '午夜冰湖', palette: ['#091a30', '#1f4e78', '#b8e8ff'], kind: 'rink' },
    { title: '雪山列车', palette: ['#10182b', '#2b3d63', '#ffd88a'], kind: 'train' },
    { title: '平安夜烟火', palette: ['#120c21', '#2c1d4a', '#ffe082'], kind: 'fireworks' },
    { title: '雪夜提灯', palette: ['#0c201d', '#1f473e', '#ffcf7d'], kind: 'lantern' },
];

function createIllustrationCanvas(spec) {
    const W = 512;
    const H = 384;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { colorSpace: 'srgb' });

    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, spec.palette[0]);
    sky.addColorStop(0.68, spec.palette[1]);
    sky.addColorStop(1, '#091018');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < 65; i++) {
        const sx = (Math.sin(i * 127.1 + spec.title.length) * 0.5 + 0.5) * W;
        const sy = (Math.cos(i * 311.7) * 0.5 + 0.5) * H * 0.65;
        const r = 0.7 + (i % 3) * 0.65;
        ctx.fillStyle = `rgba(255,250,235,${0.35 + (i % 5) * 0.13})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
    }

    if (spec.kind === 'aurora') {
        const ag = ctx.createLinearGradient(0, 40, W, 190);
        ag.addColorStop(0, 'rgba(72,245,190,0)');
        ag.addColorStop(0.35, 'rgba(72,245,190,0.48)');
        ag.addColorStop(0.7, 'rgba(130,210,255,0.42)');
        ag.addColorStop(1, 'rgba(130,210,255,0)');
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.moveTo(0, 170);
        ctx.bezierCurveTo(140, 40, 320, 190, W, 80);
        ctx.lineTo(W, 210);
        ctx.bezierCurveTo(320, 260, 160, 130, 0, 230);
        ctx.closePath();
        ctx.fill();
    } else if (spec.kind === 'fireworks') {
        [
            [150, 120, 68],
            [335, 95, 82],
            [245, 165, 52],
        ].forEach(([cx, cy, rad]) => {
            for (let a = 0; a < 24; a++) {
                const ang = (a / 24) * Math.PI * 2;
                ctx.strokeStyle = a % 2 === 0 ? 'rgba(255,226,138,0.85)' : 'rgba(255,176,198,0.75)';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(cx, cy);
                ctx.lineTo(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad);
                ctx.stroke();
            }
        });
    } else {
        const glow = ctx.createRadialGradient(W * 0.5, H * 0.58, 10, W * 0.5, H * 0.58, 180);
        glow.addColorStop(0, spec.palette[2] + 'aa');
        glow.addColorStop(0.5, spec.palette[2] + '26');
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);
    }

    ctx.fillStyle = '#0e1d26';
    ctx.beginPath();
    ctx.moveTo(0, 285);
    ctx.quadraticCurveTo(130, 215, 255, 270);
    ctx.quadraticCurveTo(385, 200, W, 265);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    const snowGrad = ctx.createLinearGradient(0, 275, 0, H);
    snowGrad.addColorStop(0, '#c8dce8');
    snowGrad.addColorStop(1, '#8ea9bd');
    ctx.fillStyle = snowGrad;
    ctx.beginPath();
    ctx.moveTo(0, 295);
    ctx.quadraticCurveTo(256, 265, W, 300);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    const drawPine = (x, baseY, h) => {
        ctx.fillStyle = '#0a1e1c';
        for (let k = 0; k < 3; k++) {
            const topY = baseY - h + k * (h * 0.24);
            const botY = topY + h * 0.44;
            const halfW = (k + 1.1) * h * 0.16;
            ctx.beginPath();
            ctx.moveTo(x, topY);
            ctx.lineTo(x - halfW, botY);
            ctx.lineTo(x + halfW, botY);
            ctx.closePath();
            ctx.fill();
        }
    };
    [45, 92, 130, 395, 442, 478].forEach((px, idx) => drawPine(px, 312 + (idx % 2) * 8, 72 + (idx % 3) * 26));

    if (spec.kind === 'cabin' || spec.kind === 'cocoa' || spec.kind === 'market') {
        const cx = 256;
        const cy = 296;
        ctx.fillStyle = '#2d1c16';
        ctx.fillRect(cx - 72, cy - 58, 144, 62);
        ctx.fillStyle = '#eef5fa';
        ctx.beginPath();
        ctx.moveTo(cx - 88, cy - 56);
        ctx.lineTo(cx, cy - 112);
        ctx.lineTo(cx + 88, cy - 56);
        ctx.closePath();
        ctx.fill();
        ctx.shadowColor = '#ffb74d';
        ctx.shadowBlur = 24;
        ctx.fillStyle = '#ffe082';
        ctx.fillRect(cx - 46, cy - 38, 28, 26);
        ctx.fillRect(cx + 18, cy - 38, 28, 26);
        ctx.fillRect(cx - 10, cy - 32, 20, 36);
        ctx.shadowBlur = 0;
    } else if (spec.kind === 'train') {
        ctx.fillStyle = '#1b2638';
        ctx.fillRect(96, 254, 310, 42);
        ctx.shadowColor = '#ffd573';
        ctx.shadowBlur = 18;
        ctx.fillStyle = '#ffe599';
        for (let wx = 112; wx < 385; wx += 36) {
            ctx.fillRect(wx, 264, 22, 16);
        }
        ctx.shadowBlur = 0;
    } else {
        drawPine(256, 318, 155);
        ctx.shadowColor = '#ffd670';
        ctx.shadowBlur = 16;
        ctx.fillStyle = '#ffec9e';
        for (let k = 0; k < 22; k++) {
            const p = k / 22;
            const ly = 304 - p * 126;
            const lx = 256 + Math.sin(p * 18) * (44 * (1 - p));
            ctx.beginPath();
            ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.shadowBlur = 0;
    }

    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 42; i++) {
        const fx = (Math.sin(i * 89.3 + 4) * 0.5 + 0.5) * W;
        const fy = (Math.cos(i * 41.7 + 2) * 0.5 + 0.5) * H;
        ctx.beginPath();
        ctx.arc(fx, fy, 1.3 + (i % 3) * 0.9, 0, Math.PI * 2);
        ctx.fill();
    }

    return canvas;
}

/** 合成暖米美术相纸拍立得贴图（支持中文宋体 + 8x 各向异性 + mipmap） */
function createPolaroidCardTexture(sourceImage, title) {
    const W = 540;
    const H = 640;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { colorSpace: 'srgb' });

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#ebe3d3');
    bg.addColorStop(1, '#dbd1bc');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(168, 134, 68, 0.52)';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, W - 16, H - 16);

    const padX = 28;
    const padTop = 28;
    const boxW = W - padX * 2;
    const boxH = 472;

    ctx.save();
    ctx.beginPath();
    ctx.rect(padX, padTop, boxW, boxH);
    ctx.clip();

    if (sourceImage && sourceImage.width && sourceImage.height) {
        const imgAspect = sourceImage.width / sourceImage.height;
        const boxAspect = boxW / boxH;
        let dw = boxW;
        let dh = boxH;
        let dx = padX;
        let dy = padTop;
        if (imgAspect > boxAspect) {
            dh = boxH;
            dw = dh * imgAspect;
            dx = padX - (dw - boxW) * 0.5;
        } else {
            dw = boxW;
            dh = dw / imgAspect;
            dy = padTop - (dh - boxH) * 0.5;
        }
        ctx.drawImage(sourceImage, dx, dy, dw, dh);
    }
    ctx.restore();

    ctx.fillStyle = '#2a2118';
    ctx.font = '500 30px "Noto Serif SC", "Songti SC", "Playfair Display", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = (title || '圣诞回忆').slice(0, 18);
    ctx.fillText(label, W * 0.5, padTop + boxH + (H - padTop - boxH) * 0.52);

    const cardTex = new THREE.CanvasTexture(canvas);
    cardTex.colorSpace = THREE.SRGBColorSpace;
    cardTex.magFilter = THREE.LinearFilter;
    cardTex.minFilter = THREE.LinearMipmapLinearFilter;
    cardTex.generateMipmaps = true;
    cardTex.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 4);
    cardTex.needsUpdate = true;
    return cardTex;
}

function addPolaroidMesh(sourceCanvas, title, id, isBuiltIn, thumbUrl) {
    if (photoItems.length >= CONFIG.photos.maxCount) return false;

    const cardTex = createPolaroidCardTexture(sourceCanvas, title);
    const cardW = 1.85;
    const cardH = 2.18;

    const group = new THREE.Group();

    const frontMat = new THREE.MeshBasicMaterial({ map: cardTex, toneMapped: false });
    frontMat.color.setRGB(0.86, 0.86, 0.86);

    const edgeMat = new THREE.MeshStandardMaterial({
        color: 0xc9ae70,
        roughness: 0.4,
        metalness: 0.55,
    });

    const body = new THREE.Mesh(
        new THREE.BoxGeometry(cardW, cardH, 0.055),
        [edgeMat, edgeMat, edgeMat, edgeMat, frontMat, frontMat]
    );
    group.add(body);
    group.scale.setScalar(0.85);

    photoGroup.add(group);
    photoItems.push({
        id,
        isBuiltIn,
        thumbUrl,
        group,
        title: title || `回忆 #${photoItems.length + 1}`,
        posTree: new THREE.Vector3(),
        posGalaxy: new THREE.Vector3(),
        baseScale: 0.85,
        orbitAngle: 0,
        orbitRadius: 15,
        orbitY: 0,
    });

    layoutPhotos();
    if (onCountChangeCb) onCountChangeCb(photoItems.length);
    return true;
}

async function addPhotoFromDataUrl(dataUrl, title, id, persist = false) {
    try {
        const img = await loadImageElement(dataUrl);
        const srgbCanvas = bakeToSrgbCanvas(img, 1024);
        const normalizedUrl = persist ? srgbCanvas.toDataURL('image/jpeg', 0.88) : dataUrl;
        if (persist) {
            await savePhotoRecord({ id, dataUrl: normalizedUrl, title });
        }
        addPolaroidMesh(srgbCanvas, title, id, false, normalizedUrl);
        return true;
    } catch (err) {
        console.warn('[星愿圣诞工坊] 照片解码失败', title, err);
        return false;
    }
}

export function loadBuiltInMemories() {
    BUILTIN_SCENES.forEach((spec, idx) => {
        const cv = createIllustrationCanvas(spec);
        const thumbUrl = cv.toDataURL('image/jpeg', 0.72);
        addPolaroidMesh(cv, spec.title, `builtin-${idx}`, true, thumbUrl);
    });
}

function layoutPhotos() {
    const total = photoItems.length;
    if (!total) return;

    const H = CONFIG.tree.height;
    const R = CONFIG.tree.radius;
    const usableH = H * 0.78;
    const stepY = usableH / total;

    photoItems.forEach((item, i) => {
        const y = -usableH * 0.5 + stepY * i + stepY * 0.5;
        const normH = (y + H * 0.5) / H;
        const r = Math.max(R * (1 - normH), 1.4) + 1.55;
        const angle = normH * Math.PI * 2 * CONFIG.photos.loops + i * GOLDEN_ANGLE;
        item.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);

        const orbitAngle = (i / total) * Math.PI * 2;
        const orbitRadius = 14.5 + (i % 3) * 2.6;
        const orbitY = Math.sin(orbitAngle * 2 + i) * 4.8;
        item.orbitAngle = orbitAngle;
        item.orbitRadius = orbitRadius;
        item.orbitY = orbitY;
        item.posGalaxy.set(Math.cos(orbitAngle) * orbitRadius, orbitY, Math.sin(orbitAngle) * orbitRadius);
    });
}

export async function handlePhotoUpload(event, replaceAll = false) {
    const files = Array.from(event.target.files || []).filter((f) => f.type.startsWith('image/'));
    event.target.value = '';
    if (!files.length) return 0;

    const onlyBuiltIns = photoItems.length > 0 && photoItems.every((p) => p.isBuiltIn);
    if (replaceAll || onlyBuiltIns) {
        await clearAllPhotos(replaceAll);
    }

    const room = CONFIG.photos.maxCount - photoItems.length;
    const batch = files.slice(0, Math.max(0, room));

    let added = 0;
    for (const file of batch) {
        const objUrl = URL.createObjectURL(file);
        const cleanTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        const id = `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const ok = await addPhotoFromDataUrl(objUrl, cleanTitle, id, true);
        URL.revokeObjectURL(objUrl);
        if (ok) added++;
    }

    return added;
}

export async function removePhotoById(id) {
    const idx = photoItems.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    const item = photoItems[idx];
    photoGroup.remove(item.group);
    photoItems.splice(idx, 1);

    if (!item.isBuiltIn) {
        await deletePhotoRecord(id);
    }

    if (STATE.activePhotoIndex >= photoItems.length) {
        STATE.activePhotoIndex = Math.max(0, photoItems.length - 1);
    }
    layoutPhotos();
    if (onCountChangeCb) onCountChangeCb(photoItems.length);
    return true;
}

export async function clearAllPhotos(wipeDB = true) {
    while (photoGroup.children.length) {
        photoGroup.remove(photoGroup.children[0]);
    }
    photoItems.length = 0;
    STATE.activePhotoIndex = 0;
    if (wipeDB) await clearPhotoRecords();
    if (onCountChangeCb) onCountChangeCb(0);
}

export async function restoreBuiltInPhotos() {
    await clearAllPhotos(true);
    loadBuiltInMemories();
}

/* ============================================================================
 * 每帧拍立得位置、朝向与缩放更新（相机相对坐标严格居中！）
 * ========================================================================== */

function damp(k, dt) {
    return 1 - Math.exp(-k * dt);
}

export function updatePhotos(dt, elapsed) {
    const d = STATE.director;
    const fx = getEffectiveEffects();
    const isMemory = STATE.mode === 'MEMORY';
    const themePhotoFactor =
        fx.alwaysShowPhotos || isMemory
            ? 1.0
            : THREE.MathUtils.smoothstep(STATE.expansion, 0.08, 0.45);
    const vis =
        THREE.MathUtils.clamp((d.buildProgress - 0.35) * 1.6, 0, 1) *
        (1 - d.scatterMix) *
        themePhotoFactor;
    photoGroup.visible = vis > 0.01;
    if (!photoGroup.visible) return;

    const smoothExp = STATE.expansion * STATE.expansion * (3 - 2 * STATE.expansion);
    const activeIdx =
        ((STATE.activePhotoIndex % Math.max(1, photoItems.length)) + Math.max(1, photoItems.length)) %
        Math.max(1, photoItems.length);

    if (isMemory) {
        // 关键修复：实时计算相机正前方的世界坐标与朝向，彻底解决旋转/缩放后拍立得偏到屏幕边缘的 Bug
        camera.updateMatrixWorld();
        camera.getWorldDirection(_camForward);
        const camDistToCenter = controls
            ? camera.position.distanceTo(controls.target)
            : camera.position.length();
        const isPortrait = camera.aspect < 0.78;
        const desiredDist = isPortrait ? 15.5 : 13.0;
        const safeDist = Math.max(7.5, Math.min(desiredDist, camDistToCenter * 0.55));

        _focusWorld.copy(camera.position).addScaledVector(_camForward, safeDist);

        // 稍微上移一点避开底部翻页控制条（沿相机上方向偏移）
        const upShift = isPortrait ? 0.45 : 0.35;
        _focusWorld.addScaledVector(camera.up, upShift);

        _invMatrix.copy(mainGroup.matrixWorld).invert();
        mainGroup.getWorldQuaternion(_parentQuat);
        _targetLocalQuat.copy(_parentQuat).invert().multiply(camera.quaternion);
    }

    for (let i = 0; i < photoItems.length; i++) {
        const item = photoItems[i];
        const isFocused = isMemory && i === activeIdx;

        if (isFocused) {
            _tmpTarget.copy(_focusWorld).applyMatrix4(_invMatrix);
            // 高响应阻尼，即使在旋转或快速切换时也稳稳钉在镜头正中央
            item.group.position.lerp(_tmpTarget, damp(14.0, dt));
            item.group.quaternion.slerp(_targetLocalQuat, damp(16.0, dt));

            // 按竖屏/横屏自动适配聚焦卡片尺寸，永不超出屏幕边界
            const baseFocusScale = camera.aspect < 0.78 ? 2.15 : 2.55;
            const focusScale = baseFocusScale * STATE.photoZoom;
            item.group.scale.lerp(_tmpScale.setScalar(focusScale), damp(12.0, dt));
            item.group.renderOrder = 20;
        } else {
            item.group.renderOrder = 0;
            const a = item.orbitAngle + elapsed * 0.08 * smoothExp;
            const gx = Math.cos(a) * item.orbitRadius;
            const gz = Math.sin(a) * item.orbitRadius;
            const gy = item.orbitY + Math.sin(elapsed * 1.1 + i) * 0.45 * smoothExp;

            _tmpTarget.set(
                THREE.MathUtils.lerp(item.posTree.x, gx, smoothExp),
                THREE.MathUtils.lerp(item.posTree.y, gy, smoothExp),
                THREE.MathUtils.lerp(item.posTree.z, gz, smoothExp)
            );
            item.group.position.lerp(_tmpTarget, damp(4.8, dt));

            if (smoothExp < 0.25) {
                item.group.lookAt(0, item.group.position.y, 0);
                item.group.rotateY(Math.PI);
            } else {
                item.group.lookAt(camera.position);
            }

            const baseS = item.baseScale * vis * (1.0 + smoothExp * 0.72) * (isMemory ? 0.65 : 1.0);
            item.group.scale.lerp(_tmpScale.setScalar(Math.max(0.0001, baseS)), damp(5.0, dt));
        }
    }
}

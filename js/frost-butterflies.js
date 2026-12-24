/**
 * Frozen Crystal Tree · 冰晶幻蝶开场（2D 叠加层）
 *
 * 对齐参考视频的 0–4.66s：
 *  - 两只由冰晶粒子构成的大型幻蝶自星海结晶、分飞、回旋
 *  - 2.2s 起三只稍小的冰蝶加入，在画面下方形成旋舞星尘
 *  - 4.6s 左右所有冰蝶向树顶收束，随后交给 WebGL 的冰晶花冠爆开、聚合成树
 *
 * 使用离屏预渲染的冰晶蝶翼贴图 + 实时粒子/轨迹；不干扰 Three.js 场景与相机。
 */
import { STATE } from './config.js';

const V_W = 1280;
const V_H = 720;
const TEX_W = 960;
const TEX_H = 560;
const SPAN_PX = 2.07 * 390; // sprite bright wingspan in texture pixels
const SPRITE_CENTER = [480, 286];

let canvas = null;
let ctx = null;
let sparkCanvas = null;
let textures = [];
let width = 0;
let height = 0;
let dpr = 1;
let lastElapsed = -1;
let lastRunning = false;
let wasCrystalIntro = false;
let generated = false;

const dust = [];
const rand = mulberry32(20261224);

function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const smooth = (t) => {
    const x = clamp(t);
    return x * x * (3 - 2 * x);
};

/* ----------------------------------------------------------------------------
 * 关键帧插值（Catmull-Rom）
 * -------------------------------------------------------------------------- */

function sampleKeys(keys, t, channel) {
    if (t <= keys[0].t) return keys[0][channel];
    const last = keys[keys.length - 1];
    if (t >= last.t) return last[channel];
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const p0 = keys[Math.max(0, i - 1)][channel];
    const p1 = keys[i][channel];
    const p2 = keys[i + 1][channel];
    const p3 = keys[Math.min(keys.length - 1, i + 2)][channel];
    const u = (t - keys[i].t) / (keys[i + 1].t - keys[i].t);
    // Hermite with finite-difference tangents (time-aware to avoid overshoot)
    const m1 =
        (i === 0 ? p2 - p1 : ((p2 - p0) * (keys[i + 1].t - keys[i].t)) / Math.max(0.001, keys[i + 1].t - keys[i - 1].t));
    const m2 =
        (i + 2 > keys.length - 1
            ? p2 - p1
            : ((p3 - p1) * (keys[i + 1].t - keys[i].t)) / Math.max(0.001, keys[i + 2].t - keys[i].t));
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2 + (u3 - u2) * m2;
}

/* ----------------------------------------------------------------------------
 * 离屏冰晶蝶翼贴图
 * -------------------------------------------------------------------------- */

function forePath() {
    const p = new Path2D();
    p.moveTo(0.04, -0.06);
    p.bezierCurveTo(0.15, -0.22, 0.36, -0.4, 0.64, -0.49);
    p.bezierCurveTo(0.8, -0.53, 0.99, -0.5, 1.06, -0.37);
    p.bezierCurveTo(1.07, -0.25, 0.99, -0.1, 0.94, -0.02);
    p.bezierCurveTo(0.8, 0.09, 0.55, 0.13, 0.3, 0.09);
    p.bezierCurveTo(0.15, 0.07, 0.07, 0.02, 0.04, -0.06);
    p.closePath();
    return p;
}

function hindPath() {
    const p = new Path2D();
    p.moveTo(0.03, 0.02);
    p.bezierCurveTo(0.23, 0.03, 0.46, 0.09, 0.68, 0.1);
    p.bezierCurveTo(0.86, 0.1, 0.93, 0.22, 0.86, 0.34);
    p.bezierCurveTo(0.78, 0.48, 0.61, 0.58, 0.42, 0.55);
    p.bezierCurveTo(0.22, 0.5, 0.08, 0.28, 0.03, 0.02);
    p.closePath();
    return p;
}

function glowStroke(g, path, width, core = 0.84, glow = 0.14) {
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = `rgba(71,153,242,${glow * 0.26})`;
    g.lineWidth = width * 5.2;
    g.stroke(path);
    g.strokeStyle = `rgba(144,212,255,${glow * 0.48})`;
    g.lineWidth = width * 2.4;
    g.stroke(path);
    g.strokeStyle = `rgba(235,249,255,${core * 0.7})`;
    g.lineWidth = width;
    g.stroke(path);
}

function polyline(points, close = false) {
    const p = new Path2D();
    points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
    if (close) p.closePath();
    return p;
}

function starDiamond(g, x, y, r, alpha = 1) {
    g.save();
    g.translate(x, y);
    g.fillStyle = `rgba(250,254,255,${alpha})`;
    g.beginPath();
    g.moveTo(0, -r);
    g.quadraticCurveTo(r * 0.12, -r * 0.12, r, 0);
    g.quadraticCurveTo(r * 0.12, r * 0.12, 0, r);
    g.quadraticCurveTo(-r * 0.12, r * 0.12, -r, 0);
    g.quadraticCurveTo(-r * 0.12, -r * 0.12, 0, -r);
    g.fill();
    g.restore();
}

/**
 * Draw one half-wing in normalized local coordinates (origin = butterfly centre,
 * +x = wing tip, -y = forward/up). The caller mirrors the context for the left wing.
 */
function drawWingHalf(g, variant) {
    const rng = mulberry32(1000 + variant * 97);
    const fore = forePath();
    const hind = hindPath();

    // Translucent crystal membrane with a pearl-blue gradient
    const grad = g.createRadialGradient(0.1, 0.0, 0.02, 0.55, 0.02, 1.05);
    if (variant === 0) {
        grad.addColorStop(0, 'rgba(225,246,255,0.105)');
        grad.addColorStop(0.28, 'rgba(158,220,255,0.06)');
        grad.addColorStop(0.64, 'rgba(118,194,249,0.038)');
        grad.addColorStop(1, 'rgba(204,240,255,0.072)');
    } else {
        grad.addColorStop(0, 'rgba(220,244,255,0.098)');
        grad.addColorStop(0.3, 'rgba(184,228,255,0.056)');
        grad.addColorStop(0.68, 'rgba(134,200,250,0.036)');
        grad.addColorStop(1, 'rgba(218,245,255,0.068)');
    }
    g.fillStyle = grad;
    g.fill(fore);
    g.fill(hind);

    // Forewing fan: filigree veins, concentric ribs and pearl nodes
    const foreRoot = [0.075, -0.012];
    const foreRim = [
        [0.3, -0.36], [0.44, -0.445], [0.6, -0.495], [0.76, -0.515], [0.92, -0.475],
        [1.035, -0.395], [1.055, -0.3], [0.985, -0.16], [0.92, -0.04], [0.8, 0.06],
        [0.62, 0.095], [0.42, 0.075], [0.24, 0.04],
    ];
    const hindRoot = [0.065, 0.035];
    const hindRim = [
        [0.23, 0.08], [0.38, 0.135], [0.55, 0.13], [0.7, 0.115], [0.82, 0.15],
        [0.9, 0.24], [0.875, 0.35], [0.78, 0.46], [0.62, 0.54], [0.47, 0.55],
        [0.33, 0.48], [0.2, 0.36], [0.11, 0.23],
    ];

    // Stained-glass crystal cells (alternating faint overlays)
    for (const [rim, root, rings] of [
        [foreRim, foreRoot, [0.22, 0.4, 0.58, 0.76, 0.9, 1]],
        [hindRim, hindRoot, [0.26, 0.46, 0.66, 0.84, 1]],
    ]) {
        for (let ri = 0; ri < rings.length - 1; ri++) {
            const r0 = rings[ri];
            const r1 = rings[ri + 1];
            for (let i = 0; i < rim.length - 1; i++) {
                const a0 = rim[i];
                const a1 = rim[i + 1];
                const cell = polyline(
                    [
                        [root[0] + (a0[0] - root[0]) * r0, root[1] + (a0[1] - root[1]) * r0],
                        [root[0] + (a1[0] - root[0]) * r0, root[1] + (a1[1] - root[1]) * r0],
                        [root[0] + (a1[0] - root[0]) * r1, root[1] + (a1[1] - root[1]) * r1],
                        [root[0] + (a0[0] - root[0]) * r1, root[1] + (a0[1] - root[1]) * r1],
                    ],
                    true
                );
                const light = 0.006 + rng() * 0.017 + (rng() < 0.14 ? 0.012 : 0);
                g.fillStyle = rng() < 0.7 ? `rgba(176,229,255,${light})` : `rgba(232,249,255,${light})`;
                g.fill(cell);
            }
        }
    }

    // Rays
    for (let i = 0; i < foreRim.length; i++) {
        const rim = foreRim[i];
        const ray = polyline([foreRoot, [foreRoot[0] + (rim[0] - foreRoot[0]) * 0.99, foreRoot[1] + (rim[1] - foreRoot[1]) * 0.99]]);
        glowStroke(g, ray, 0.0072 + (i === 4 || i === 5 || i === 6 ? 0.002 : 0), 0.82, 0.11);
    }
    for (let i = 0; i < hindRim.length; i++) {
        const rim = hindRim[i];
        const ray = polyline([hindRoot, rim]);
        glowStroke(g, ray, 0.006, 0.76, 0.09);
    }

    // Ribs / concentric lace
    for (const [rim, root, rings] of [
        [foreRim, foreRoot, [0.24, 0.43, 0.61, 0.78, 0.92, 1.0]],
        [hindRim, hindRoot, [0.3, 0.5, 0.69, 0.86, 1.0]],
    ]) {
        for (const r of rings) {
            const pts = rim.map((p) => [root[0] + (p[0] - root[0]) * r, root[1] + (p[1] - root[1]) * r]);
            glowStroke(g, polyline(pts), r === 1 ? 0.009 : 0.0053, r === 1 ? 0.95 : 0.67, r === 1 ? 0.15 : 0.075);
        }
    }

    // Frost dendrites along the outer rim: small 3-pronged crystal needles
    for (const [rim, root, rings] of [
        [foreRim, foreRoot, [0.24, 0.43, 0.61, 0.78, 0.92]],
        [hindRim, hindRoot, [0.3, 0.5, 0.69, 0.86]],
    ]) {
        for (let ri = 0; ri < rings.length; ri++) {
            const r = rings[ri];
            for (let i = 0; i < rim.length; i++) {
                if ((i + ri + variant) % 2 !== 0) continue;
                const p = rim[i];
                const x = root[0] + (p[0] - root[0]) * r;
                const y = root[1] + (p[1] - root[1]) * r;
                const dx = p[0] - root[0];
                const dy = p[1] - root[1];
                const len = Math.hypot(dx, dy) || 1;
                const ux = dx / len;
                const uy = dy / len;
                const s = 0.022 + r * 0.023;
                const path = new Path2D();
                path.moveTo(x + ux * s, y + uy * s);
                path.lineTo(x, y);
                path.lineTo(x + (-uy) * s * 0.62 + ux * s * 0.18, y + ux * s * 0.62 + uy * s * 0.18);
                path.moveTo(x, y);
                path.lineTo(x + uy * s * 0.62 + ux * s * 0.18, y - ux * s * 0.62 + uy * s * 0.18);
                glowStroke(g, path, 0.0036, 0.82, 0.1);
            }
        }
    }

    // Glowing pearl nodes at intersections and sparkling diamonds along the rim
    for (const [rim, root, rings] of [
        [foreRim, foreRoot, [0.24, 0.43, 0.61, 0.78, 0.92, 1.0]],
        [hindRim, hindRoot, [0.3, 0.5, 0.69, 0.86, 1.0]],
    ]) {
        for (let ri = 0; ri < rings.length; ri++) {
            const r = rings[ri];
            for (let i = 0; i < rim.length; i++) {
                const p = rim[i];
                const x = root[0] + (p[0] - root[0]) * r;
                const y = root[1] + (p[1] - root[1]) * r;
                if ((i + ri + variant) % 2 !== 0) continue;
                const rad = ri === rings.length - 1 ? 0.0036 + rng() * 0.0052 : 0.0024 + rng() * 0.0034;
                const halo = g.createRadialGradient(x, y, 0, x, y, rad * 2.5);
                halo.addColorStop(0, 'rgba(252,254,255,0.78)');
                halo.addColorStop(0.3, 'rgba(206,240,255,0.58)');
                halo.addColorStop(1, 'rgba(129,206,255,0)');
                g.fillStyle = halo;
                g.beginPath();
                g.arc(x, y, rad * 2.5, 0, Math.PI * 2);
                g.fill();
                if ((i + ri + variant) % 4 === 0) starDiamond(g, x, y, rad * 2.1, 0.8);
            }
        }
    }

    // Fine ice crystal stardust inside the wing membrane
    for (const [path, n, box] of [
        [fore, 950, [0.04, -0.52, 1.07, 0.14]],
        [hind, 760, [0.03, 0.02, 0.94, 0.58]],
    ]) {
        g.save();
        g.clip(path);
        for (let i = 0; i < n; i++) {
            const x = box[0] + rng() * (box[2] - box[0]);
            const y = box[1] + rng() * (box[3] - box[1]);
            const rad = 0.0018 + Math.pow(rng(), 2.3) * 0.0062;
            const a = 0.05 + rng() * 0.26;
            g.fillStyle = rng() < 0.7 ? `rgba(225,246,255,${a})` : `rgba(154,214,255,${a * 0.9})`;
            g.beginPath();
            g.arc(x, y, rad, 0, Math.PI * 2);
            g.fill();
            if (rng() < 0.02) starDiamond(g, x, y, rad * 2.8, a);
        }
        g.restore();
    }

    // Bright outer contour with glow
    glowStroke(g, fore, 0.0098, 0.98, 0.17);
    glowStroke(g, hind, 0.0088, 0.92, 0.14);
}

function drawBody(g, variant) {
    // Slim crystal thorax + tapered abdomen
    const bodyGrad = g.createLinearGradient(0, -0.2, 0, 0.36);
    bodyGrad.addColorStop(0, 'rgba(255,255,255,0.9)');
    bodyGrad.addColorStop(0.5, 'rgba(211,242,255,0.72)');
    bodyGrad.addColorStop(1, 'rgba(162,220,255,0.2)');
    g.fillStyle = bodyGrad;
    const body = new Path2D();
    body.moveTo(0, -0.2);
    body.bezierCurveTo(0.048, -0.16, 0.058, -0.07, 0.036, -0.01);
    body.bezierCurveTo(0.055, 0.07, 0.042, 0.25, 0.0, 0.35);
    body.bezierCurveTo(-0.042, 0.25, -0.055, 0.07, -0.036, -0.01);
    body.bezierCurveTo(-0.058, -0.07, -0.048, -0.16, 0, -0.2);
    g.fill(body);
    glowStroke(g, body, 0.008, 0.99, 0.15);

    // sparkle segments on abdomen
    for (let i = 0; i < 5; i++) {
        const y = 0.025 + i * 0.052;
        g.fillStyle = `rgba(255,255,255,${0.85 - i * 0.1})`;
        g.beginPath();
        g.ellipse(0, y, 0.026 - i * 0.003, 0.012, 0, 0, Math.PI * 2);
        g.fill();
    }

    // Curled antennae on both sides
    for (const s of [-1, 1]) {
        const a = new Path2D();
        a.moveTo(s * 0.022, -0.17);
        a.bezierCurveTo(s * 0.07, -0.27, s * 0.16, -0.36, s * 0.215, -0.305);
        a.bezierCurveTo(s * 0.232, -0.285, s * 0.228, -0.262, s * 0.206, -0.255);
        glowStroke(g, a, 0.0044, 0.86, 0.1);
        const halo = g.createRadialGradient(s * 0.222, -0.3, 0, s * 0.222, -0.3, 0.027);
        halo.addColorStop(0, 'rgba(255,255,255,1)');
        halo.addColorStop(0.4, 'rgba(190,236,255,0.8)');
        halo.addColorStop(1, 'rgba(130,208,255,0)');
        g.fillStyle = halo;
        g.beginPath();
        g.arc(s * 0.222, -0.3, 0.027, 0, Math.PI * 2);
        g.fill();
    }
}

function buildTexture(variant = 0) {
    const S = 390;
    const cx = SPRITE_CENTER[0];
    const cy = SPRITE_CENTER[1];
    const crisp = document.createElement('canvas');
    crisp.width = TEX_W;
    crisp.height = TEX_H;
    const g = crisp.getContext('2d');
    g.globalCompositeOperation = 'lighter';

    for (const side of [1, -1]) {
        g.save();
        g.setTransform(side * S, 0, 0, S, cx, cy);
        drawWingHalf(g, variant);
        g.restore();
    }
    g.save();
    g.setTransform(S, 0, 0, S, cx, cy);
    drawBody(g, variant);
    g.restore();

    // Bake a soft double-halo bloom around the crisp filigree
    const final = document.createElement('canvas');
    final.width = TEX_W;
    final.height = TEX_H;
    const f = final.getContext('2d');
    f.globalCompositeOperation = 'lighter';
    try {
        f.filter = 'blur(16px)';
        f.globalAlpha = 0.12;
        f.drawImage(crisp, 0, 0);
        f.filter = 'blur(6px)';
        f.globalAlpha = 0.22;
        f.drawImage(crisp, 0, 0);
        f.filter = 'none';
    } catch {
        // Canvas filter is optional; crisp texture still works.
    }
    f.globalAlpha = 1;
    f.drawImage(crisp, 0, 0);
    return final;
}

function buildSpark() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.12, 'rgba(228,247,255,0.95)');
    grad.addColorStop(0.3, 'rgba(159,223,255,0.48)');
    grad.addColorStop(0.6, 'rgba(90,177,255,0.14)');
    grad.addColorStop(1, 'rgba(60,140,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    // tiny four-point glint
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.moveTo(32, 8);
    g.quadraticCurveTo(33, 31, 56, 32);
    g.quadraticCurveTo(33, 33, 32, 56);
    g.quadraticCurveTo(31, 33, 8, 32);
    g.quadraticCurveTo(31, 31, 32, 8);
    g.fill();
    return c;
}

/* ----------------------------------------------------------------------------
 * 开场编排：两只主蝶 + 三只加入旋舞的冰蝶
 * -------------------------------------------------------------------------- */

// Butterfly A — large, sweeping to the left then spiralling back down.
const FLY_A = [
    { t: 0.0, x: 680, y: 252, s: 0.48, a: 0.36 },
    { t: 0.12, x: 714, y: 266, s: 0.56, a: 0.5 },
    { t: 0.25, x: 752, y: 302, s: 0.68, a: 0.68 },
    { t: 0.36, x: 757, y: 355, s: 0.83, a: 0.86 },
    { t: 0.44, x: 737, y: 398, s: 0.94, a: 0.96 },
    { t: 0.52, x: 709, y: 403, s: 0.98, a: 1.0 },
    { t: 0.62, x: 658, y: 398, s: 1.02, a: 1 },
    { t: 0.72, x: 562, y: 432, s: 1.0, a: 1 },
    { t: 0.82, x: 486, y: 444, s: 0.98, a: 1 },
    { t: 0.92, x: 410, y: 459, s: 0.97, a: 1 },
    { t: 1.0, x: 339, y: 470, s: 0.95, a: 1 },
    { t: 1.1, x: 262, y: 472, s: 0.95, a: 1 },
    { t: 1.2, x: 190, y: 469, s: 0.94, a: 1 },
    { t: 1.3, x: 154, y: 452, s: 0.9, a: 0.98 },
    { t: 1.4, x: 163, y: 470, s: 0.88, a: 1.0 },
    { t: 1.5, x: 200, y: 491, s: 0.86, a: 1.0 },
    { t: 1.6, x: 236, y: 518, s: 0.78, a: 0.9 },
    { t: 1.7, x: 315, y: 560, s: 0.55, a: 0.42 },
    { t: 1.8, x: 380, y: 585, s: 0.24, a: 0.1 },
    { t: 1.86, x: 408, y: 592, s: 0.02, a: 0.0 },
];

// Butterfly B — hovers high, drifts down to the right, then dissolves into the swirl.
const FLY_B = [
    { t: 0.0, x: 660, y: 270, s: 0.24, a: 0.0 },
    { t: 0.32, x: 642, y: 300, s: 0.18, a: 0.0 },
    { t: 0.42, x: 646, y: 300, s: 0.25, a: 0.25 },
    { t: 0.52, x: 660, y: 290, s: 0.4, a: 0.55 },
    { t: 0.62, x: 735, y: 282, s: 0.58, a: 0.78 },
    { t: 0.72, x: 765, y: 295, s: 0.7, a: 0.86 },
    { t: 0.82, x: 737, y: 293, s: 0.84, a: 0.93 },
    { t: 0.92, x: 720, y: 293, s: 0.93, a: 0.97 },
    { t: 1.0, x: 727, y: 296, s: 0.95, a: 1 },
    { t: 1.1, x: 728, y: 308, s: 0.92, a: 1 },
    { t: 1.2, x: 742, y: 338, s: 0.86, a: 1 },
    { t: 1.3, x: 752, y: 375, s: 0.8, a: 1 },
    { t: 1.4, x: 795, y: 419, s: 0.74, a: 1 },
    { t: 1.5, x: 824, y: 440, s: 0.7, a: 1 },
    { t: 1.6, x: 848, y: 458, s: 0.66, a: 1 },
    { t: 1.7, x: 871, y: 481, s: 0.7, a: 1 },
    { t: 1.8, x: 878, y: 494, s: 0.79, a: 0.95 },
    { t: 1.9, x: 882, y: 507, s: 0.88, a: 0.88 },
    { t: 2.0, x: 883, y: 520, s: 0.96, a: 0.8 },
    { t: 2.1, x: 875, y: 537, s: 1.0, a: 0.72 },
    { t: 2.2, x: 887, y: 539, s: 0.98, a: 0.65 },
    { t: 2.35, x: 892, y: 543, s: 0.94, a: 0.52 },
    { t: 2.5, x: 900, y: 548, s: 0.8, a: 0.38 },
    { t: 2.62, x: 898, y: 540, s: 0.58, a: 0.24 },
    { t: 2.74, x: 880, y: 520, s: 0.38, a: 0.1 },
    { t: 2.86, x: 860, y: 500, s: 0.2, a: 0.02 },
    { t: 2.92, x: 850, y: 492, s: 0.02, a: 0 },
];

// Swirling dancers: positions are generated around a moving convergence point.
const SWIRL_CENTER = [
    { t: 2.1, x: 875, y: 520 },
    { t: 2.25, x: 800, y: 535 },
    { t: 2.4, x: 660, y: 540 },
    { t: 2.55, x: 610, y: 520 },
    { t: 2.7, x: 600, y: 495 },
    { t: 2.85, x: 610, y: 470 },
    { t: 3.0, x: 620, y: 455 },
    { t: 3.15, x: 660, y: 445 },
    { t: 3.3, x: 680, y: 440 },
    { t: 3.45, x: 640, y: 425 },
    { t: 3.6, x: 610, y: 405 },
    { t: 3.75, x: 650, y: 375 },
    { t: 3.9, x: 660, y: 345 },
    { t: 4.05, x: 625, y: 310 },
    { t: 4.2, x: 625, y: 270 },
    { t: 4.35, x: 620, y: 225 },
    { t: 4.5, x: 640, y: 175 },
    { t: 4.6, x: 640, y: 140 },
    { t: 4.66, x: 640, y: 112 },
];
const SWIRL_RADIUS = [
    { t: 2.1, r: 16 }, { t: 2.25, r: 105 }, { t: 2.4, r: 190 }, { t: 2.55, r: 170 },
    { t: 2.7, r: 125 }, { t: 2.85, r: 100 }, { t: 3.0, r: 88 }, { t: 3.15, r: 76 },
    { t: 3.3, r: 68 }, { t: 3.45, r: 58 }, { t: 3.6, r: 48 }, { t: 3.75, r: 42 },
    { t: 3.9, r: 35 }, { t: 4.05, r: 28 }, { t: 4.2, r: 22 }, { t: 4.35, r: 16 },
    { t: 4.5, r: 10 }, { t: 4.6, r: 5 }, { t: 4.66, r: 0 },
];
const DANCERS = [
    { base: 0.0, speed: 2.38, span: 296, freq: 1.28, ph: 0.1, bank: 0.24, variant: 0, dust: 36 },
    { base: 2.62, speed: 2.38, span: 244, freq: 1.06, ph: 1.9, bank: -0.28, variant: 1, dust: 28 },
];

function makeStateFn(id) {
    // Per-buffer trail records and emission timers
    return { trail: [], emit: 0, prevX: null, prevY: null, id };
}

const runtime = new Map();

function getDancerState(t) {
    const out = [];
    // A and B
    const ax = sampleKeys(FLY_A, t, 'x');
    const ay = sampleKeys(FLY_A, t, 'y');
    const as = sampleKeys(FLY_A, t, 's');
    const aa = clamp(sampleKeys(FLY_A, t, 'a'));
    if (aa > 0.004) {
        const flapA = 0.81 + 0.19 * (0.5 + 0.5 * Math.cos(2 * Math.PI * 1.08 * t + 0.2));
        out.push({ id: 'A', x: ax, y: ay, span: 330, scale: as, alpha: aa, flap: flapA, freq: 1.08, tilt: -0.15 + 0.12 * Math.sin(t * 5.3), dustRate: 62, variant: 0 });
    }
    const bx = sampleKeys(FLY_B, t, 'x');
    const by = sampleKeys(FLY_B, t, 'y');
    const bs = sampleKeys(FLY_B, t, 's');
    const ba = clamp(sampleKeys(FLY_B, t, 'a'));
    if (ba > 0.004) {
        const flapB = 0.81 + 0.19 * (0.5 + 0.5 * Math.cos(2 * Math.PI * (t / 1.4) + 2.244));
        out.push({ id: 'B', x: bx, y: by, span: 336, scale: bs, alpha: ba, flap: flapB, freq: 1 / 1.4, tilt: 0.18 + 0.18 * Math.sin(t * 4.2 + 0.8), dustRate: 56, variant: 1 });
    }
    // Swirling dancers
    if (t >= 2.08 && t <= 4.67) {
        const cx = sampleKeys(SWIRL_CENTER, t, 'x');
        const cy = sampleKeys(SWIRL_CENTER, t, 'y');
        const rr = Math.max(0, sampleKeys(SWIRL_RADIUS, t, 'r'));
        const fadeIn = smooth((t - 2.1) / 0.28);
        const fadeOut = t < 4.62 ? 1 : 1 - smooth((t - 4.62) / 0.06);
        DANCERS.forEach((d, i) => {
            const phi = d.base + d.speed * t + 0.25 * Math.sin(1.7 * t + i * 2.1);
            const x = cx + Math.cos(phi) * rr;
            const y = cy + Math.sin(phi) * rr * 0.36;
            const flap = 0.6 + 0.4 * (0.5 + 0.5 * Math.cos(2 * Math.PI * d.freq * t + d.ph));
            out.push({
                id: 'D' + i, x, y, span: d.span, scale: 0.82, alpha: clamp(fadeIn * fadeOut * 0.42),
                flap, freq: d.freq, tilt: d.bank * Math.cos(phi + 0.7), dustRate: d.dust, variant: d.variant,
            });
        });
    }
    return out;
}

/* ----------------------------------------------------------------------------
 * 画布管理 & 主更新
 * -------------------------------------------------------------------------- */

function resize() {
    if (!canvas) return;
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function initFrostButterflies() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.id = 'frost-butterflies';
    canvas.setAttribute('aria-hidden', 'true');
    document.getElementById('canvas-container').appendChild(canvas);
    ctx = canvas.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
    if (!generated) {
        textures = [buildTexture(0), buildTexture(1)];
        sparkCanvas = buildSpark();
        generated = true;
    }
}

function spawnDust(b, dt, now) {
    if (b.alpha < 0.02) return;
    let state = runtime.get(b.id);
    if (!state) {
        state = makeStateFn(b.id);
        runtime.set(b.id, state);
    }
    state.emit += dt * b.dustRate * (0.4 + 0.6 * b.alpha);
    const halfSpan = (b.span * b.scale * b.flap) / 2;
    const c = Math.cos(b.tilt);
    const s = Math.sin(b.tilt);
    while (state.emit >= 1) {
        state.emit -= 1;
        // emission from wing edges and body with slight upward drift
        const side = rand() < 0.5 ? -1 : 1;
        const lx = side * halfSpan * (0.35 + rand() * 0.68);
        const ly = (rand() - 0.5) * b.span * b.scale * 0.44;
        const px = b.x + lx * c - ly * s;
        const py = b.y + lx * s + ly * c;
        const life = 0.45 + rand() * 1.25;
        dust.push({
            x: px, y: py, vx: (rand() - 0.5) * 15 + (rand() < 0.15 ? side * 7 : 0), vy: -4 + rand() * 14 - (rand() < 0.35 ? 9 : 0),
            age: 0, life, size: 1.5 + rand() * 3.6, tone: rand(), glint: rand() < 0.09, phase: rand() * 6.28,
            born: now,
        });
    }
}

function updateDust(dt, now) {
    for (let i = dust.length - 1; i >= 0; i--) {
        const p = dust[i];
        p.age += dt;
        if (p.age >= p.life) {
            dust.splice(i, 1);
            continue;
        }
        p.x += p.vx * dt + Math.sin(p.age * 4.1 + p.phase) * 7 * dt;
        p.y += p.vy * dt;
        p.vx *= 1 - 0.5 * dt;
        p.vy += 4 * dt;
    }
}

function drawDust() {
    if (!dust.length) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const p of dust) {
        const u = p.age / p.life;
        const a = Math.sin(Math.PI * Math.min(1, Math.sqrt(u))) * (1 - u) * 0.58;
        if (a <= 0.01) continue;
        const sz = p.size * (0.7 + u * 0.55) * 2.2;
        ctx.globalAlpha = a;
        const img = sparkCanvas;
        if (p.glint) {
            ctx.drawImage(img, p.x - sz * 1.25, p.y - sz * 1.25, sz * 2.5, sz * 2.5);
        } else {
            ctx.drawImage(img, p.x - sz, p.y - sz, sz * 2, sz * 2);
        }
    }
    ctx.globalAlpha = 1;
}

function drawTrail(b, state) {
    const h = state.trail;
    if (h.length < 2) return;
    const now = h[h.length - 1].t;
    // A silk-like tapered luminous wake
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 1; i < h.length - 1; i++) {
        const p0 = h[i];
        const p1 = h[i + 1];
        if (p0.id !== b.id) continue;
        const age = now - p0.t;
        const life = 0.72;
        if (age > life) continue;
        const k = 1 - age / life;
        ctx.strokeStyle = `rgba(154,219,255,${0.04 * k * k})`;
        ctx.lineWidth = (0.7 + 2.6 * k) * Math.max(0.5, b.scale);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
        ctx.strokeStyle = `rgba(224,247,255,${0.04 * k * k})`;
        ctx.lineWidth = (0.3 + 0.9 * k) * Math.max(0.5, b.scale);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
    }
}

export function updateFrostButterflies(dt, elapsed) {
    if (!canvas) return;
    const d = STATE.director;
    const crystalIntro = STATE.introRunning && d.activeIntroStyle === 'crystal';
    if (!crystalIntro) {
        if (wasCrystalIntro) {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            dust.length = 0;
            runtime.forEach((s) => (s.trail.length = 0));
            wasCrystalIntro = false;
        }
        lastRunning = false;
        return;
    }
    wasCrystalIntro = true;
    const t = Number.isFinite(d.elapsed) ? d.elapsed : 0;
    if (lastRunning && t < lastElapsed - 0.02) {
        // Replay was requested: restart particles/trails
        dust.length = 0;
        runtime.forEach((s) => (s.trail.length = 0));
    }
    lastElapsed = t;
    lastRunning = true;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // End of overlay: the WebGL crown takes over at 4.62s; stop drawing immediately.
    if (t >= 4.65) {
        return;
    }
    if (t > 4.67) return;

    const s = viewScale();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const states = getDancerState(t);
    for (const b of states) {
        b.x = b.x * s.x + s.ox;
        b.y = b.y * s.y + s.oy;
        b.span *= s.x;
        let st = runtime.get(b.id);
        if (!st) {
            st = makeStateFn(b.id);
            runtime.set(b.id, st);
        }
        // Update continuous trail history for this butterfly
        const prev = st.trail[st.trail.length - 1];
        if (!prev || Math.hypot(prev.x - b.x, prev.y - b.y) > 0.35 || t - prev.t > 0.02) {
            st.trail.push({ x: b.x, y: b.y, t, tilt: b.tilt, flap: b.flap, scale: b.scale, alpha: b.alpha, span: b.span, id: b.id });
        }
        while (st.trail.length && t - st.trail[0].t > 0.75) st.trail.shift();
        // Keep only short buffer
        if (st.trail.length > 90) st.trail.splice(0, st.trail.length - 90);

        drawTrail(b, st);
        // Soft ghost wings along the trail for the silk/filigree wake
        const ghostAlpha = 0.014 * b.alpha;
        for (let i = 0; i < st.trail.length - 1; i += 3) {
            const g = st.trail[i];
            const age = t - g.t;
            const k = clamp(1 - age / 0.75);
            if (k <= 0.01) continue;
            drawSprite(g.x, g.y, g.span, g.scale, g.flap, g.tilt, ghostAlpha * k * k, b.variant);
        }
        spawnDust(b, dt, t);
        drawSprite(b.x, b.y, b.span, b.scale, b.flap, b.tilt, b.alpha, b.variant);
    }
    updateDust(dt, t);
    drawDust();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
}

function viewScale() {
    // Desktop reference 1280x720 maps 1:1; narrow screens keep butterflies proportional
    const sx = Math.min(width / (width < 760 ? 1040 : V_W), (height / V_H) * 1.22);
    const sy = Math.min(height / V_H, sx * (V_H / V_W) * 1.15 + 0.55);
    return { x: sx, y: sy, ox: (width - V_W * sx) / 2, oy: (height - V_H * sy) / 2 };
}

function drawSprite(x, y, span, scale, flap, tilt, alpha, variant) {
    if (alpha <= 0.004) return;
    const tex = textures[variant % textures.length];
    const k = (span * scale) / SPAN_PX;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(k * flap, k);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(alpha);
    ctx.drawImage(tex, -SPRITE_CENTER[0], -SPRITE_CENTER[1]);
    ctx.restore();
}

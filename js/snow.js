/**
 * 飘雪与深空星海背景（自定义 Shader Points，不随树自转，营造景深与柔和散景）
 */
import * as THREE from 'three';
import { CONFIG, getEffectiveEffects } from './config.js';
import { scene } from './scene.js';

let snowPoints = null;
let snowMaterial = null;
let starPoints = null;
let starMaterial = null;
let snowSpeeds = null;
let snowSway = null;
let snowBurstBoost = 0;

const SNOW_AREA = { x: 88, y: 58, z: 62 };

const SNOW_VERT = /* glsl */ `
    attribute float aSize;
    attribute float aPhase;
    uniform float uTime;
    uniform float uPixelRatio;
    varying float vAlpha;
    void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mvPosition.z);
        gl_PointSize = aSize * uPixelRatio * (156.0 / dist);
        gl_PointSize = clamp(gl_PointSize, 1.0, 9.5);
        vAlpha = 0.34 + 0.46 * sin(uTime * 1.8 + aPhase);
        gl_Position = projectionMatrix * mvPosition;
    }
`;

const SNOW_FRAG = /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;
    varying float vAlpha;
    void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float box = max(abs(uv.x), abs(uv.y));
        float flake = 1.0 - smoothstep(0.33, 0.49, box);
        float core = exp(-d * d * 26.0) * 0.24;
        float alpha = (flake + core) * vAlpha * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
    }
`;

const STAR_VERT = /* glsl */ `
    attribute float aSize;
    attribute float aPhase;
    uniform float uTime;
    uniform float uPixelRatio;
    varying float vTwinkle;
    void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mvPosition.z);
        gl_PointSize = aSize * uPixelRatio * (260.0 / dist);
        gl_PointSize = clamp(gl_PointSize, 0.9, 7.2);
        vTwinkle = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.4 + aPhase));
        gl_Position = projectionMatrix * mvPosition;
    }
`;

const STAR_FRAG = /* glsl */ `
    uniform vec3 uColor;
    varying float vTwinkle;
    void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float glow = exp(-d * d * 24.0);
        float crossH = exp(-abs(uv.y) * 28.0) * exp(-abs(uv.x) * 7.0) * 0.55;
        float crossV = exp(-abs(uv.x) * 28.0) * exp(-abs(uv.y) * 7.0) * 0.55;
        float a = clamp(glow + crossH + crossV, 0.0, 1.0) * vTwinkle;
        gl_FragColor = vec4(uColor, a * 0.85);
    }
`;

export function createSnowAndStars() {
    createStars();
    createSnow();
    applySnowTheme();
}

function createStars() {
    const count = CONFIG.particles.starCount || 700;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i++) {
        // 分布在远景球壳上，留出树的前景干净空间
        const r = 55 + Math.random() * 85;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.cos(phi) * 0.72 + 4;
        positions[i * 3 + 2] = -Math.abs(r * Math.sin(phi) * Math.sin(theta)) - 12;

        sizes[i] = 0.42 + Math.random() * 1.2;
        phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    starMaterial = new THREE.ShaderMaterial({
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        uniforms: {
            uTime: { value: 0 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio || 2) },
            uColor: { value: new THREE.Color(0xfff5dc) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });

    starPoints = new THREE.Points(geo, starMaterial);
    starPoints.frustumCulled = false;
    scene.add(starPoints);
}

function createSnow() {
    const count = CONFIG.particles.snowCount || 1000;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    snowSpeeds = new Float32Array(count);
    snowSway = new Float32Array(count);

    for (let i = 0; i < count; i++) {
        positions[i * 3] = THREE.MathUtils.randFloatSpread(SNOW_AREA.x);
        positions[i * 3 + 1] = THREE.MathUtils.randFloatSpread(SNOW_AREA.y);
        positions[i * 3 + 2] = THREE.MathUtils.randFloatSpread(SNOW_AREA.z);
        sizes[i] = 0.32 + Math.random() * 1.05;
        phases[i] = Math.random() * Math.PI * 2;
        snowSpeeds[i] = 2.2 + Math.random() * 4.8;
        snowSway[i] = 0.35 + Math.random() * 1.1;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    snowMaterial = new THREE.ShaderMaterial({
        vertexShader: SNOW_VERT,
        fragmentShader: SNOW_FRAG,
        uniforms: {
            uTime: { value: 0 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio || 2) },
            uColor: { value: new THREE.Color(0xffffff) },
            uOpacity: { value: 1.0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });

    snowPoints = new THREE.Points(geo, snowMaterial);
    snowPoints.frustumCulled = false;
    scene.add(snowPoints);
}

export function triggerSnowBurst() {
    snowBurstBoost = 2.8;
}

export function applySnowTheme() {
    const fx = getEffectiveEffects();
    if (snowMaterial) {
        snowMaterial.uniforms.uColor.value.set(fx.snowTint);
        snowMaterial.uniforms.uOpacity.value = fx.snowOpacity;
    }
    if (starMaterial) starMaterial.uniforms.uColor.value.set(fx.snowTint);
}

export function updateSnowAndStars(dt, elapsed) {
    if (starMaterial) {
        starMaterial.uniforms.uTime.value = elapsed;
    }
    if (!snowPoints) return;

    const fx = getEffectiveEffects();
    snowMaterial.uniforms.uTime.value = elapsed;
    snowMaterial.uniforms.uOpacity.value = fx.snowOpacity;
    if (snowBurstBoost > 0) {
        snowBurstBoost = Math.max(0, snowBurstBoost - dt * 1.6);
    }

    const pos = snowPoints.geometry.attributes.position.array;
    const count = snowSpeeds.length;
    const speedScale = (1 + snowBurstBoost) * fx.snowSpeedScale;

    for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        pos[i3 + 1] -= snowSpeeds[i] * speedScale * dt;
        pos[i3] += Math.sin(elapsed * 0.9 + i * 0.37) * snowSway[i] * dt;
        pos[i3 + 2] += Math.cos(elapsed * 0.7 + i * 0.23) * snowSway[i] * 0.4 * dt;

        if (pos[i3 + 1] < -SNOW_AREA.y * 0.5) {
            pos[i3] = THREE.MathUtils.randFloatSpread(SNOW_AREA.x);
            pos[i3 + 1] = SNOW_AREA.y * 0.5;
            pos[i3 + 2] = THREE.MathUtils.randFloatSpread(SNOW_AREA.z);
        }
    }
    snowPoints.geometry.attributes.position.needsUpdate = true;
}

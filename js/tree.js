/**
 * 核心 3D 圣诞树引擎：
 *   1. GPU 着色器多层垂枝松针点云（支持 24,000+ 柔和发光星尘、自底向上编织、银河散落聚合、树核保留展开）
 *   2. 可形变双色发光螺旋丝带（紧凑时紧贴树身螺旋，展开时丝滑拉展为多层倾斜星环轨道）
 *   3. InstancedMesh 精致装饰层（金属球、珍珠球、丝带蝴蝶结）+ 树底精致礼盒 + 开场中央发光礼盒
 *   4. 三种可切换发光树顶：星芒五角星 / 3D 冰晶雪花 / 粒子汇聚 3D 爱心
 *   5. 星环 3D 漂浮衬线文字 (MAGIC / JOY / LOVE / MEMORIES)
 *   6. 导演开场彗星光球 + 星尘拖尾 + 电影横向光晕
 */
import * as THREE from 'three';
import { CONFIG, STATE, getEffectiveEffects } from './config.js';
import { mainGroup, camera, scene } from './scene.js';

let pineMaterial = null;
let pinePoints = null;

let ribbonPrimaryMat = null;
let ribbonSecondaryMat = null;
let ribbonPrimaryMesh = null;
let ribbonSecondaryMesh = null;
let ribbonDustMat = null;
let ribbonDustPoints = null;

let topperGroup = null;
let toppers = { star: null, snowflake: null, heart: null };
let topperFlare = null;

let ornamentGroup = null;
const ornamentEntries = []; // { instanced, index, treePos, galaxyPos, baseScale, rotSpeed, holder }
const ornamentMeshes = [];

let giftGroup = null;
const giftEntries = []; // { mesh, treePos, galaxyPos, baseRotY, spinSpeed }

let orbitWordGroup = null;
const orbitWords = []; // { sprite, angleOffset, radius, tiltX, tiltZ, yOffset }

// 导演开场专用道具：中央礼盒 + 飞行彗星光球 + 拖尾 + 横向光晕
let introGiftGroup = null;
let introGiftLid = null;
let introFlareSprite = null;
let introOrbGroup = null;
let introOrbCore = null;
let introOrbSnowflake = null;
let trailPoints = null;
let trailHistory = [];
const TRAIL_COUNT = 240;
let introCrownPoints = null;
const CROWN_COUNT = 6500;

const _tmpVec = new THREE.Vector3();

/* ============================================================================
 * 1. 多层垂枝松针点云 Shader
 * ========================================================================== */

const PINE_VERT = /* glsl */ `
    attribute vec3 aTreePos;
    attribute vec3 aGalaxyPos;
    attribute vec3 aDiskPos;
    attribute float aHeightNorm;
    attribute float aColorMix;
    attribute float aSize;
    attribute float aPhase;
    attribute float aRole;

    uniform float uTime;
    uniform float uPixelRatio;
    uniform float uParticleSizeScale;
    uniform float uExpansion;
    uniform float uBuildProgress;
    uniform float uBuildFromTop;
    uniform float uScatterMix;
    uniform float uGatherMix;
    uniform float uTreeOpacity;

    varying float vColorMix;
    varying float vTwinkle;
    varying float vAlpha;
    varying float vSparkle;
    varying float vEdgeGlow;

    mat2 rot2(float a) {
        float c = cos(a), s = sin(a);
        return mat2(c, -s, s, c);
    }

    void main() {
        // 基础树形 <-> 树核保留星环展开
        vec3 basePos = mix(aTreePos, aGalaxyPos, smoothstep(0.0, 1.0, uExpansion));

        // 展开态下外圈星尘轻盈绕轨漂浮
        if (uExpansion > 0.01 && aRole > 0.5) {
            float orbitAngle = uTime * 0.22 * uExpansion;
            basePos.xz = rot2(orbitAngle) * basePos.xz;
            basePos.y += sin(uTime * 1.4 + aPhase) * 0.55 * uExpansion;
        }

        // 导演阶段 1：水平旋转银河星盘 (light.scatter)
        vec3 diskPos = aDiskPos;
        float diskSpin = uTime * 0.85 + (1.0 - clamp(length(diskPos.xz) / 22.0, 0.0, 1.0)) * 1.8;
        diskPos.xz = rot2(diskSpin) * diskPos.xz;
        diskPos.y += sin(uTime * 2.5 + aPhase) * 0.35;

        // 导演阶段 2：高能光柱收束 (dust.gather)
        vec3 pillarPos = vec3(
            diskPos.x * 0.16,
            (aHeightNorm - 0.5) * 14.0 + sin(aPhase + uTime * 4.0) * 1.4,
            diskPos.z * 0.16
        );

        vec3 pos = mix(basePos, diskPos, uScatterMix);
        pos = mix(pos, pillarPos, uGatherMix);

        // 树形呼吸微动
        float breathe = sin(uTime * 1.7 + aPhase) * 0.075;
        pos.x += breathe * (0.4 + aColorMix);
        pos.z += cos(uTime * 1.5 + aPhase) * 0.075 * (0.4 + aColorMix);

        // 自底向上编织曲线 (tree.formFrom(dust))
        float buildNorm = mix(aHeightNorm, 1.0 - aHeightNorm, uBuildFromTop);
        float buildMask = smoothstep(buildNorm - 0.08, buildNorm + 0.03, uBuildProgress * 1.12);
        // 银河或光柱阶段全量显示，只在编织成树时受 buildMask 控制
        float stageAlpha = max(buildMask, max(uScatterMix, uGatherMix));

        // 编织前沿的亮环高光
        float frontDist = abs(buildNorm - uBuildProgress);
        float weaveFront = exp(-frontDist * frontDist * 95.0) * step(0.01, uBuildProgress) * step(uBuildProgress, 0.99);
        if (weaveFront > 0.02 && uScatterMix < 0.2) {
            pos.xz = rot2(weaveFront * 0.9) * pos.xz;
        }

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(1.0, -mvPosition.z);

        float twinkle = 0.55 + 0.45 * sin(uTime * (2.2 + aRole * 1.6) + aPhase * 6.283);
        float sizeBoost = 1.0 + weaveFront * 1.05 + uScatterMix * 0.22;
        gl_PointSize = aSize * sizeBoost * uParticleSizeScale * uPixelRatio * (112.0 / dist);
        gl_PointSize = clamp(gl_PointSize, 0.9, 14.0);

        vColorMix = aColorMix;
        vTwinkle = twinkle;
        vSparkle = step(0.89, fract(aPhase * 13.7));
        vEdgeGlow = weaveFront;
        vAlpha = stageAlpha * uTreeOpacity * (0.45 + 0.35 * twinkle);

        gl_Position = projectionMatrix * mvPosition;
    }
`;

const PINE_FRAG = /* glsl */ `
    uniform vec3 uColorCore;
    uniform vec3 uColorMid;
    uniform vec3 uColorTip;
    uniform vec3 uColorSparkle;

    varying float vColorMix;
    varying float vTwinkle;
    varying float vAlpha;
    varying float vSparkle;
    varying float vEdgeGlow;

    void main() {
        if (vAlpha < 0.01) discard;
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;

        float core = exp(-d * d * 24.0);
        float halo = smoothstep(0.5, 0.04, d) * 0.55;

        // 给高光星尘粒子叠加柔和十字星芒
        float crossStar = 0.0;
        if (vSparkle > 0.5 || vEdgeGlow > 0.2) {
            float h = exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 7.5);
            float v = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 7.5);
            crossStar = (h + v) * 0.55 * (0.5 + 0.5 * vTwinkle);
        }

        vec3 col = mix(uColorCore, uColorMid, smoothstep(0.0, 0.58, vColorMix));
        col = mix(col, uColorTip, smoothstep(0.55, 1.0, vColorMix));
        col = mix(col, uColorSparkle, clamp(vSparkle * 0.72 * vTwinkle + core * 0.16 + vEdgeGlow * 0.85, 0.0, 1.0));

        // 精细控制单颗粒子叠加能量，保证 24,000 颗粒子层次分明而不白片过曝
        float densityGain = mix(0.24, 0.58, vSparkle) + vEdgeGlow * 0.45;
        float intensity = clamp(core * 0.88 + halo * 0.28 + crossStar, 0.0, 1.15);
        gl_FragColor = vec4(col * (0.72 + 0.42 * vTwinkle + vEdgeGlow * 0.85), intensity * vAlpha * densityGain);
    }
`;

/* ============================================================================
 * 2. 可形变螺旋发光丝带 Shader（树身紧贴 <-> 多层星环轨道）
 * ========================================================================== */

const RIBBON_VERT = /* glsl */ `
    attribute vec3 aGalaxyPos;
    attribute float aProgress;

    uniform float uExpansion;
    uniform float uTime;

    varying vec2 vUv;
    varying float vProgress;

    void main() {
        vUv = uv;
        vProgress = aProgress;
        float e = smoothstep(0.0, 1.0, uExpansion);
        vec3 pos = mix(position, aGalaxyPos, e);
        // 丝带轻微起伏律动
        pos.y += sin(aProgress * 18.0 - uTime * 2.1) * (0.08 + 0.28 * e);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    }
`;

const RIBBON_FRAG = /* glsl */ `
    uniform vec3 uColor;
    uniform float uTime;
    uniform float uRibbonProgress;
    uniform float uOpacity;

    varying vec2 vUv;
    varying float vProgress;

    void main() {
        if (vProgress > uRibbonProgress) discard;

        // 横向丝带边缘柔化 + 中心高光条
        float edge = 1.0 - abs(vUv.y - 0.5) * 2.0;
        float softEdge = smoothstep(0.0, 0.42, edge);
        float centerSheen = pow(max(0.0, edge), 2.5);

        // 流动光波
        float flow = 0.65 + 0.35 * sin(vProgress * 32.0 - uTime * 3.8);
        // 绘制笔触头部的高亮尾焰
        float tipHead = exp(-pow((uRibbonProgress - vProgress) * 26.0, 2.0)) * step(uRibbonProgress, 0.995);

        vec3 col = uColor * (0.72 + 0.38 * flow + 0.32 * centerSheen) + vec3(1.0) * (centerSheen * 0.22 + tipHead * 0.75);
        float headFade = smoothstep(0.0, 0.03, vProgress) * smoothstep(uRibbonProgress, max(0.0, uRibbonProgress - 0.035), vProgress);
        float alpha = softEdge * (0.64 + 0.22 * flow) * uOpacity * clamp(headFade + tipHead, 0.0, 1.0);

        gl_FragColor = vec4(col, alpha);
    }
`;

/* ============================================================================
 * 公共初始化入口
 * ========================================================================== */

export function createTreeSystem() {
    createPineParticles();
    createRibbons();
    createOrnamentsAndGifts();
    createToppers();
    createOrbitWords();
    createIntroProps();
    applyTreeTheme();
}

/* ============================================================================
 * 构建多层垂枝松针点云
 * ========================================================================== */

function createPineParticles() {
    const count = CONFIG.particles.treeParticles || 20000;
    const H = CONFIG.tree.height;
    const R = CONFIG.tree.radius;
    const tiers = CONFIG.tree.tiers;

    const positions = new Float32Array(count * 3);
    const treePos = new Float32Array(count * 3);
    const galaxyPos = new Float32Array(count * 3);
    const diskPos = new Float32Array(count * 3);
    const heightNorm = new Float32Array(count);
    const colorMix = new Float32Array(count);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const roles = new Float32Array(count);

    for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        // 底部粒子稍密，顶部自然收尖
        const u = Math.pow(Math.random(), 0.82);
        const hNorm = u; // 0=底, 1=顶
        const baseY = hNorm * H - H * 0.5;

        // 多层松枝伞裙数学轮廓：每层往外张开并柔和下垂
        const tierPos = hNorm * tiers;
        const tierFrac = tierPos - Math.floor(tierPos);
        const tierEnvelope = 1.0 - 0.24 * Math.pow(tierFrac, 0.85);
        const coneMaxR = Math.max(0.28, R * Math.pow(1.0 - hNorm, 0.94) * tierEnvelope);

        // 区分内部树核 (32%) 与外层垂枝松针 (68%)
        const isCore = Math.random() < 0.32;
        const boughsInTier = Math.max(5, Math.round(9 - hNorm * 4));
        const boughIdx = Math.floor(Math.random() * boughsInTier);
        const boughBaseAngle =
            (boughIdx / boughsInTier) * Math.PI * 2 + Math.floor(tierPos) * 0.618 * Math.PI;

        let radialFrac;
        let angle;
        let droopY;

        if (isCore) {
            radialFrac = Math.pow(Math.random(), 0.7) * 0.58;
            angle = Math.random() * Math.PI * 2;
            droopY = (Math.random() - 0.5) * 0.5;
        } else {
            radialFrac = 0.36 + 0.64 * Math.pow(Math.random(), 0.62);
            const angularSpread = (Math.random() - 0.5) * (0.48 + 0.35 * (1.0 - radialFrac));
            angle = boughBaseAngle + angularSpread;
            // 枝条越靠外越自然下垂，塑造真实多层松枝伞裙轮廓
            droopY = -Math.pow(radialFrac, 1.55) * (1.15 * (1.0 - hNorm * 0.55)) + (Math.random() - 0.5) * 0.38;
        }

        const r = coneMaxR * radialFrac;
        const tx = Math.cos(angle) * r;
        const ty = baseY + droopY;
        const tz = Math.sin(angle) * r;

        positions[i3] = tx;
        positions[i3 + 1] = ty;
        positions[i3 + 2] = tz;

        treePos[i3] = tx;
        treePos[i3 + 1] = ty;
        treePos[i3 + 2] = tz;

        // 树核保留星环展开：62% 粒子留在树核维持圣诞树主视觉，38% 舒展为旋臂星海
        const staysInCore = isCore || Math.random() < 0.44;
        if (staysInCore) {
            roles[i] = 0.0;
            galaxyPos[i3] = tx * 0.95;
            galaxyPos[i3 + 1] = ty * 0.96;
            galaxyPos[i3 + 2] = tz * 0.95;
        } else {
            roles[i] = 1.0;
            const arm = i % 3;
            const gr = 10.5 + Math.pow(Math.random(), 0.85) * 16.5;
            const ga = arm * ((Math.PI * 2) / 3) + gr * 0.24 + (Math.random() - 0.5) * 1.1;
            const gy = (Math.random() - 0.5) * 14.0 * (1.0 - gr / 36.0);
            galaxyPos[i3] = Math.cos(ga) * gr;
            galaxyPos[i3 + 1] = gy;
            galaxyPos[i3 + 2] = Math.sin(ga) * gr;
        }

        // 导演开场用：水平旋转银河星盘 (const dust = light.scatter())
        const diskR = 1.5 + Math.pow(Math.random(), 0.72) * 19.0;
        const diskArm = (i % 4) * (Math.PI * 0.5);
        const diskAngle = diskArm + diskR * 0.28 + (Math.random() - 0.5) * 0.95;
        diskPos[i3] = Math.cos(diskAngle) * diskR;
        diskPos[i3 + 1] = -H * 0.34 + (Math.random() - 0.5) * (2.6 * Math.exp(-diskR * 0.07) + 0.55);
        diskPos[i3 + 2] = Math.sin(diskAngle) * diskR;

        heightNorm[i] = hNorm;
        colorMix[i] = THREE.MathUtils.clamp(radialFrac * 0.85 + hNorm * 0.22, 0, 1);
        sizes[i] = isCore ? 0.55 + Math.random() * 0.85 : 0.65 + Math.random() * 1.45;
        phases[i] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aTreePos', new THREE.BufferAttribute(treePos, 3));
    geo.setAttribute('aGalaxyPos', new THREE.BufferAttribute(galaxyPos, 3));
    geo.setAttribute('aDiskPos', new THREE.BufferAttribute(diskPos, 3));
    geo.setAttribute('aHeightNorm', new THREE.BufferAttribute(heightNorm, 1));
    geo.setAttribute('aColorMix', new THREE.BufferAttribute(colorMix, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aRole', new THREE.BufferAttribute(roles, 1));

    pineMaterial = new THREE.ShaderMaterial({
        vertexShader: PINE_VERT,
        fragmentShader: PINE_FRAG,
        uniforms: {
            uTime: { value: 0 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio || 2) },
            uParticleSizeScale: { value: 1.0 },
            uExpansion: { value: 0 },
            uBuildProgress: { value: 1 },
            uBuildFromTop: { value: 0 },
            uScatterMix: { value: 0 },
            uGatherMix: { value: 0 },
            uTreeOpacity: { value: 1 },
            uColorCore: { value: new THREE.Color(0x0c4a32) },
            uColorMid: { value: new THREE.Color(0x1d8a5c) },
            uColorTip: { value: new THREE.Color(0xaef2c9) },
            uColorSparkle: { value: new THREE.Color(0xffe49e) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });

    pinePoints = new THREE.Points(geo, pineMaterial);
    pinePoints.frustumCulled = false;
    mainGroup.add(pinePoints);
}

/* ============================================================================
 * 构建双色可形变发光螺旋丝带 + 丝带伴生星尘
 * ========================================================================== */

function buildRibbonGeometry({ phaseOffset, width, turns, orbitRadius, tiltX, tiltZ }) {
    const segs = 320;
    const H = CONFIG.tree.height;
    const R = CONFIG.tree.radius;

    const positions = new Float32Array((segs + 1) * 2 * 3);
    const galaxyPos = new Float32Array((segs + 1) * 2 * 3);
    const uvs = new Float32Array((segs + 1) * 2 * 2);
    const progress = new Float32Array((segs + 1) * 2);
    const indices = [];

    const euler = new THREE.Euler(tiltX, 0, tiltZ, 'XYZ');
    const qTilt = new THREE.Quaternion().setFromEuler(euler);
    const vOrb = new THREE.Vector3();
    const vNorm = new THREE.Vector3();

    for (let i = 0; i <= segs; i++) {
        const t = i / segs; // 0 = 底, 1 = 顶
        const y = t * (H * 0.94) - H * 0.48;
        const radius = Math.max(0.42, (R + 0.65) * Math.pow(1.0 - t, 0.92));
        const angle = t * turns * Math.PI * 2 + phaseOffset;

        const cx = Math.cos(angle) * radius;
        const cz = Math.sin(angle) * radius;

        // 沿树面切线微倾展宽丝带
        const w = width * (1.0 - t * 0.45);
        const halfH = w * 0.55;
        const nx = Math.cos(angle) * w * 0.22;
        const nz = Math.sin(angle) * w * 0.22;

        // 星环形态：多层倾斜大星环轨道
        const orbAngle = t * Math.PI * 4.0 + phaseOffset;
        const orbR = orbitRadius + Math.sin(t * Math.PI * 2.0) * 1.8;
        vOrb.set(Math.cos(orbAngle) * orbR, (t - 0.5) * 4.5, Math.sin(orbAngle) * orbR).applyQuaternion(qTilt);
        vNorm.set(0, w * 0.52, 0).applyQuaternion(qTilt);

        const v0 = i * 2;
        const v1 = v0 + 1;

        positions[v0 * 3] = cx - nx;
        positions[v0 * 3 + 1] = y - halfH;
        positions[v0 * 3 + 2] = cz - nz;

        positions[v1 * 3] = cx + nx;
        positions[v1 * 3 + 1] = y + halfH;
        positions[v1 * 3 + 2] = cz + nz;

        galaxyPos[v0 * 3] = vOrb.x - vNorm.x;
        galaxyPos[v0 * 3 + 1] = vOrb.y - vNorm.y;
        galaxyPos[v0 * 3 + 2] = vOrb.z - vNorm.z;

        galaxyPos[v1 * 3] = vOrb.x + vNorm.x;
        galaxyPos[v1 * 3 + 1] = vOrb.y + vNorm.y;
        galaxyPos[v1 * 3 + 2] = vOrb.z + vNorm.z;

        uvs[v0 * 2] = t;
        uvs[v0 * 2 + 1] = 0;
        uvs[v1 * 2] = t;
        uvs[v1 * 2 + 1] = 1;

        progress[v0] = t;
        progress[v1] = t;

        if (i < segs) {
            const a = v0;
            const b = v1;
            const c = v0 + 2;
            const d = v1 + 2;
            indices.push(a, b, c, b, d, c);
        }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aGalaxyPos', new THREE.BufferAttribute(galaxyPos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('aProgress', new THREE.BufferAttribute(progress, 1));
    geo.setIndex(indices);
    return geo;
}

function createRibbons() {
    const geo1 = buildRibbonGeometry({
        phaseOffset: 0,
        width: 0.27,
        turns: CONFIG.tree.ribbonTurns,
        orbitRadius: 15.2,
        tiltX: 0.34,
        tiltZ: 0.22,
    });
    ribbonPrimaryMat = new THREE.ShaderMaterial({
        vertexShader: RIBBON_VERT,
        fragmentShader: RIBBON_FRAG,
        uniforms: {
            uColor: { value: new THREE.Color(0xf4c96b) },
            uTime: { value: 0 },
            uExpansion: { value: 0 },
            uRibbonProgress: { value: 1 },
            uOpacity: { value: 0.86 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
    });
    ribbonPrimaryMesh = new THREE.Mesh(geo1, ribbonPrimaryMat);
    ribbonPrimaryMesh.frustumCulled = false;
    mainGroup.add(ribbonPrimaryMesh);

    const geo2 = buildRibbonGeometry({
        phaseOffset: Math.PI,
        width: 0.22,
        turns: CONFIG.tree.ribbonTurns - 0.5,
        orbitRadius: 17.8,
        tiltX: -0.38,
        tiltZ: -0.25,
    });
    ribbonSecondaryMat = new THREE.ShaderMaterial({
        vertexShader: RIBBON_VERT,
        fragmentShader: RIBBON_FRAG,
        uniforms: {
            uColor: { value: new THREE.Color(0xc93535) },
            uTime: { value: 0 },
            uExpansion: { value: 0 },
            uRibbonProgress: { value: 1 },
            uOpacity: { value: 0.85 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
    });
    ribbonSecondaryMesh = new THREE.Mesh(geo2, ribbonSecondaryMat);
    ribbonSecondaryMesh.frustumCulled = false;
    mainGroup.add(ribbonSecondaryMesh);

    // 丝带伴生微光星尘点云
    const dustCount = 900;
    const H = CONFIG.tree.height;
    const R = CONFIG.tree.radius;
    const pos = new Float32Array(dustCount * 3);
    const gPos = new Float32Array(dustCount * 3);
    const prog = new Float32Array(dustCount);
    const sizes = new Float32Array(dustCount);
    const qTilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.34, 0, 0.22));
    const vOrb = new THREE.Vector3();

    for (let i = 0; i < dustCount; i++) {
        const t = i / dustCount;
        const y = t * (H * 0.94) - H * 0.48 + (Math.random() - 0.5) * 0.65;
        const rad = Math.max(0.45, (R + 0.72) * Math.pow(1.0 - t, 0.92)) + (Math.random() - 0.5) * 0.5;
        const angle = t * CONFIG.tree.ribbonTurns * Math.PI * 2 + (Math.random() - 0.5) * 0.14;

        pos[i * 3] = Math.cos(angle) * rad;
        pos[i * 3 + 1] = y;
        pos[i * 3 + 2] = Math.sin(angle) * rad;

        const oa = t * Math.PI * 4.0;
        const orad = 15.2 + (Math.random() - 0.5) * 2.8;
        vOrb.set(Math.cos(oa) * orad, (t - 0.5) * 5.0, Math.sin(oa) * orad).applyQuaternion(qTilt);
        gPos[i * 3] = vOrb.x;
        gPos[i * 3 + 1] = vOrb.y;
        gPos[i * 3 + 2] = vOrb.z;

        prog[i] = t;
        sizes[i] = 0.7 + Math.random() * 1.4;
    }

    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    dGeo.setAttribute('aGalaxyPos', new THREE.BufferAttribute(gPos, 3));
    dGeo.setAttribute('aProgress', new THREE.BufferAttribute(prog, 1));
    dGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    ribbonDustMat = new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
            attribute vec3 aGalaxyPos;
            attribute float aProgress;
            attribute float aSize;
            uniform float uExpansion;
            uniform float uTime;
            uniform float uPixelRatio;
            uniform float uRibbonProgress;
            varying float vAlpha;
            void main() {
                float e = smoothstep(0.0, 1.0, uExpansion);
                vec3 p = mix(position, aGalaxyPos, e);
                p.y += sin(uTime * 2.4 + aProgress * 24.0) * 0.12;
                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                gl_PointSize = clamp(aSize * uPixelRatio * (180.0 / max(1.0, -mv.z)), 1.0, 16.0);
                float vis = step(aProgress, uRibbonProgress);
                vAlpha = vis * (0.45 + 0.55 * sin(uTime * 3.5 + aProgress * 40.0));
                gl_Position = projectionMatrix * mv;
            }
        `,
        fragmentShader: /* glsl */ `
            uniform vec3 uColor;
            varying float vAlpha;
            void main() {
                if (vAlpha < 0.02) discard;
                float d = length(gl_PointCoord - 0.5);
                if (d > 0.5) discard;
                float g = exp(-d * d * 20.0);
                gl_FragColor = vec4(uColor * 1.35, g * vAlpha);
            }
        `,
        uniforms: {
            uColor: { value: new THREE.Color(0xffe8a8) },
            uExpansion: { value: 0 },
            uTime: { value: 0 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio || 2) },
            uRibbonProgress: { value: 1 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });

    ribbonDustPoints = new THREE.Points(dGeo, ribbonDustMat);
    ribbonDustPoints.frustumCulled = false;
    mainGroup.add(ribbonDustPoints);
}

/* ============================================================================
 * 构建装饰球、丝带蝴蝶结与树底礼盒
 * ========================================================================== */

function createBowGeometry() {
    // 简约蝴蝶结组合几何：两个对称椭圆环 + 中央结
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.25, 0.35, 0.72, 0.32, 0.65, 0);
    shape.bezierCurveTo(0.72, -0.32, 0.25, -0.35, 0, 0);
    shape.bezierCurveTo(-0.25, 0.35, -0.72, 0.32, -0.65, 0);
    shape.bezierCurveTo(-0.72, -0.32, -0.25, -0.35, 0, 0);
    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.12,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.04,
        bevelSegments: 2,
    });
    geo.center();
    return geo;
}

function createOrnamentsAndGifts() {
    ornamentGroup = new THREE.Group();
    mainGroup.add(ornamentGroup);

    const total = CONFIG.particles.ornamentCount || 200;
    const H = CONFIG.tree.height;
    const R = CONFIG.tree.radius;

    const specs = [
        {
            count: Math.round(total * 0.42),
            geo: new THREE.SphereGeometry(0.36, 20, 20),
            mat: new THREE.MeshStandardMaterial({
                color: 0xf7d278,
                metalness: 0.92,
                roughness: 0.14,
                emissive: 0x5c3e08,
                emissiveIntensity: 0.35,
            }),
        },
        {
            count: Math.round(total * 0.25),
            geo: new THREE.SphereGeometry(0.34, 20, 20),
            mat: new THREE.MeshPhysicalMaterial({
                color: 0xc22026,
                metalness: 0.25,
                roughness: 0.16,
                clearcoat: 1.0,
                emissive: 0x3b0508,
                emissiveIntensity: 0.32,
            }),
        },
        {
            count: Math.round(total * 0.21),
            geo: new THREE.SphereGeometry(0.3, 18, 18),
            mat: new THREE.MeshStandardMaterial({
                color: 0xfff8eb,
                metalness: 0.35,
                roughness: 0.2,
                emissive: 0x4f4638,
                emissiveIntensity: 0.28,
            }),
        },
        {
            count: Math.max(16, Math.round(total * 0.12)),
            geo: createBowGeometry(),
            mat: new THREE.MeshStandardMaterial({
                color: 0xfff0d4,
                metalness: 0.2,
                roughness: 0.35,
                emissive: 0x4a3b22,
                emissiveIntensity: 0.25,
            }),
        },
    ];

    specs.forEach((spec) => {
        const inst = new THREE.InstancedMesh(spec.geo, spec.mat, spec.count);
        inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        inst.frustumCulled = false;
        ornamentGroup.add(inst);
        ornamentMeshes.push(inst);

        for (let i = 0; i < spec.count; i++) {
            const hNorm = 0.08 + Math.pow(Math.random(), 0.9) * 0.84;
            const y = hNorm * H - H * 0.5;
            const rad = Math.max(0.6, R * Math.pow(1.0 - hNorm, 0.94)) * (0.78 + Math.random() * 0.26);
            const angle = Math.random() * Math.PI * 2;
            const treePos = new THREE.Vector3(Math.cos(angle) * rad, y, Math.sin(angle) * rad);

            // Galaxy 展开位置：向外散开成优雅星环饰品
            const gR = 12.5 + Math.random() * 14.0;
            const gA = angle + (Math.random() - 0.5) * 1.4;
            const gY = (Math.random() - 0.5) * 15.0;
            const galaxyPos = new THREE.Vector3(Math.cos(gA) * gR, gY, Math.sin(gA) * gR);

            const holder = new THREE.Object3D();
            holder.position.copy(treePos);
            holder.rotation.set(Math.random() * 3, Math.random() * 6, Math.random() * 3);
            const baseScale = 0.65 + Math.random() * 0.65;
            holder.scale.setScalar(baseScale);
            holder.updateMatrix();
            inst.setMatrixAt(i, holder.matrix);

            ornamentEntries.push({
                instanced: inst,
                index: i,
                treePos,
                galaxyPos,
                baseScale,
                rotSpeed: new THREE.Vector3(
                    (Math.random() - 0.5) * 1.1,
                    (Math.random() - 0.5) * 1.1,
                    (Math.random() - 0.5) * 1.1
                ),
                holder,
            });
        }
        inst.instanceMatrix.needsUpdate = true;
    });

    // 树底精致礼盒群（10 个，紧凑环绕底座、展开时浮空环绕）
    giftGroup = new THREE.Group();
    mainGroup.add(giftGroup);

    const palette = [
        { box: 0xb8242a, rib: 0xf4cf76 },
        { box: 0xf4e8d1, rib: 0xc22b2b },
        { box: 0x165947, rib: 0xf2c86b },
        { box: 0xd9a84e, rib: 0xfff3d6 },
        { box: 0xe38aad, rib: 0xfff0f5 },
    ];

    const giftCount = 10;
    for (let i = 0; i < giftCount; i++) {
        const style = palette[i % palette.length];
        const w = 1.2 + Math.random() * 0.9;
        const h = 1.0 + Math.random() * 0.95;
        const d = 1.1 + Math.random() * 0.85;
        const box = makeGiftBox(w, h, d, style.box, style.rib);

        const angle = (i / giftCount) * Math.PI * 2 + 0.25;
        const dist = 3.8 + (i % 2) * 2.1 + Math.random() * 0.8;
        const treePos = new THREE.Vector3(
            Math.cos(angle) * dist,
            -H * 0.5 - 0.85 + h * 0.5,
            Math.sin(angle) * dist
        );

        const gDist = 14.5 + Math.random() * 9.5;
        const galaxyPos = new THREE.Vector3(
            Math.cos(angle + 0.5) * gDist,
            -6.5 + Math.random() * 11.0,
            Math.sin(angle + 0.5) * gDist
        );

        box.position.copy(treePos);
        box.rotation.y = angle + Math.random() * 0.6;
        giftGroup.add(box);

        giftEntries.push({
            mesh: box,
            treePos,
            galaxyPos,
            baseRotY: box.rotation.y,
            spinSpeed: (Math.random() - 0.5) * 0.9,
        });
    }
}

function makeGiftBox(w, h, d, boxColor, ribbonColor) {
    const g = new THREE.Group();
    const boxMat = new THREE.MeshStandardMaterial({
        color: boxColor,
        roughness: 0.35,
        metalness: 0.22,
        emissive: boxColor,
        emissiveIntensity: 0.14,
    });
    const ribMat = new THREE.MeshStandardMaterial({
        color: ribbonColor,
        roughness: 0.22,
        metalness: 0.72,
        emissive: ribbonColor,
        emissiveIntensity: 0.22,
    });

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), boxMat);
    const rib1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, h + 0.05, d * 0.16), ribMat);
    const rib2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.16, h + 0.05, d + 0.06), ribMat);
    const bow = new THREE.Mesh(createBowGeometry(), ribMat);
    bow.position.y = h * 0.5 + 0.16;
    bow.scale.setScalar(Math.min(w, d) * 0.42);
    bow.rotation.x = Math.PI * 0.22;

    g.add(body, rib1, rib2, bow);
    return g;
}

/* ============================================================================
 * 构建三种可切换发光树顶：星芒金星 / 3D 冰晶雪花 / 粒子 3D 爱心
 * ========================================================================== */

function createFlareTexture(isAnamorphic = false) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const cx = 128;
    const cy = 128;

    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, 120);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.18, 'rgba(224,246,255,0.85)');
    grad.addColorStop(0.45, 'rgba(132,207,255,0.24)');
    grad.addColorStop(1, 'rgba(92,176,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // 十字星芒或电影横向拉丝光晕
    ctx.save();
    ctx.translate(cx, cy);
    const drawRay = (rx, ry, alpha) => {
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        g.addColorStop(0, `rgba(255,255,255,${alpha})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.scale(1, ry / rx);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.setTransform(1, 0, 0, 1, cx, cy);
    };
    if (isAnamorphic) {
        drawRay(128, 7, 0.92);
        drawRay(58, 22, 0.45);
    } else {
        drawRay(124, 9, 0.85);
        drawRay(9, 124, 0.85);
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function createStarTopper() {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
        const angle = (i * Math.PI) / 5 + Math.PI / 2;
        const r = i % 2 === 0 ? 1.65 : 0.72;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
    }
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.36,
        bevelEnabled: true,
        bevelThickness: 0.14,
        bevelSize: 0.12,
        bevelSegments: 2,
    });
    geo.center();

    const mat = new THREE.MeshStandardMaterial({
        color: 0xffe9a3,
        emissive: 0xffb833,
        emissiveIntensity: 1.5,
        metalness: 0.9,
        roughness: 0.08,
    });
    return new THREE.Mesh(geo, mat);
}

function createSnowflakeTopper() {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
        color: 0xf1faff,
        toneMapped: false,
    });

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), mat);
    group.add(core);

    const armGeo = new THREE.CylinderGeometry(0.055, 0.085, 2.05, 6);
    const barbGeo = new THREE.CylinderGeometry(0.035, 0.048, 0.68, 5);

    for (let i = 0; i < 6; i++) {
        const armWrap = new THREE.Group();
        armWrap.rotation.z = (i * Math.PI) / 3;

        const arm = new THREE.Mesh(armGeo, mat);
        arm.position.y = 1.02;
        armWrap.add(arm);

        const b1 = new THREE.Mesh(barbGeo, mat);
        b1.position.set(0.28, 1.32, 0);
        b1.rotation.z = -0.78;
        armWrap.add(b1);

        const b2 = new THREE.Mesh(barbGeo, mat);
        b2.position.set(-0.28, 1.32, 0);
        b2.rotation.z = 0.78;
        armWrap.add(b2);

        const b3 = new THREE.Mesh(barbGeo, mat);
        b3.scale.setScalar(0.68);
        b3.position.set(0.2, 0.85, 0);
        b3.rotation.z = -0.78;
        armWrap.add(b3);

        const b4 = new THREE.Mesh(barbGeo, mat);
        b4.scale.setScalar(0.68);
        b4.position.set(-0.2, 0.85, 0);
        b4.rotation.z = 0.78;
        armWrap.add(b4);

        group.add(armWrap);
    }

    return group;
}

function createHeartTopper() {
    const group = new THREE.Group();
    const count = 650;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const c1 = new THREE.Color(0xff77b0);
    const c2 = new THREE.Color(0xffffff);
    const cTmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
        const t = Math.random() * Math.PI * 2;
        // 经典参数爱心曲线 + 立体厚度填充
        const fill = 0.52 + 0.48 * Math.pow(Math.random(), 0.45);
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        const scale = 0.095 * fill;

        positions[i * 3] = hx * scale;
        positions[i * 3 + 1] = hy * scale + 0.15;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 0.65 * (1.1 - fill * 0.5);

        cTmp.copy(c1).lerp(c2, Math.pow(fill, 2.2) * 0.75 + Math.random() * 0.25);
        colors[i * 3] = cTmp.r;
        colors[i * 3 + 1] = cTmp.g;
        colors[i * 3 + 2] = cTmp.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
        size: 0.24,
        vertexColors: true,
        map: createFlareTexture(false),
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });

    const pts = new THREE.Points(geo, mat);
    group.add(pts);
    return group;
}

function createToppers() {
    topperGroup = new THREE.Group();
    topperGroup.position.set(0, CONFIG.tree.height * 0.5 + 1.35, 0);
    mainGroup.add(topperGroup);

    toppers.star = createStarTopper();
    toppers.snowflake = createSnowflakeTopper();
    toppers.snowflake.scale.setScalar(1.12);
    toppers.heart = createHeartTopper();

    topperGroup.add(toppers.star, toppers.snowflake, toppers.heart);

    const flareMat = new THREE.SpriteMaterial({
        map: createFlareTexture(false),
        color: 0x9cdcff,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    topperFlare = new THREE.Sprite(flareMat);
    topperFlare.scale.set(3.2, 3.2, 1);
    topperGroup.add(topperFlare);
}

/* ============================================================================
 * 星环 3D 漂浮文字（支持工坊自定义实时更新）
 * ========================================================================== */

function makeWordSprite(text, colorHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    ctx.clearRect(0, 0, 512, 128);
    ctx.font = '500 54px "Noto Serif SC", "Cinzel", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = colorHex;
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#fff9eb';
    ctx.fillText(text, 256, 64);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(6.4, 1.6, 1);
    return sprite;
}

function createOrbitWords() {
    orbitWordGroup = new THREE.Group();
    mainGroup.add(orbitWordGroup);
    rebuildOrbitWords();
}

let lastOrbitWordsKey = '';
export function rebuildOrbitWords() {
    if (!orbitWordGroup) return;
    const fx = getEffectiveEffects();
    const words = fx.orbitWords || ['星愿', '欢愉', '爱意', '回忆'];
    const key = `${words.join('|')}::${fx.ribbonPrimary}`;
    if (key === lastOrbitWordsKey) return;
    lastOrbitWordsKey = key;

    while (orbitWordGroup.children.length) {
        const ch = orbitWordGroup.children[0];
        if (ch.material?.map) ch.material.map.dispose();
        if (ch.material) ch.material.dispose();
        orbitWordGroup.remove(ch);
    }
    orbitWords.length = 0;

    const slots = [
        { radius: 15.8, yOffset: 4.8, angleOffset: 0.4 },
        { radius: 16.5, yOffset: 3.2, angleOffset: 2.0 },
        { radius: 14.8, yOffset: -2.2, angleOffset: 3.7 },
        { radius: 18.2, yOffset: -3.6, angleOffset: 5.1 },
    ];

    words.slice(0, 6).forEach((text, i) => {
        const slot = slots[i % slots.length];
        const sprite = makeWordSprite(text, fx.ribbonPrimary);
        orbitWordGroup.add(sprite);
        orbitWords.push({
            text,
            radius: slot.radius + Math.floor(i / 4) * 2.2,
            yOffset: slot.yOffset,
            angleOffset: slot.angleOffset + i * 0.45,
            sprite,
        });
    });
}

/* ============================================================================
 * 导演开场专用道具：中央礼盒 + 彗星光球 + 星尘拖尾 + 电影横向光晕
 * ========================================================================== */

function createIntroProps() {
    // 1. 中央发光礼盒（开场 gift.open() 演出用）
    introGiftGroup = new THREE.Group();
    const boxMat = new THREE.MeshStandardMaterial({
        color: 0xf49ec0,
        roughness: 0.32,
        metalness: 0.22,
        emissive: 0xb84878,
        emissiveIntensity: 0.24,
    });
    const ribMat = new THREE.MeshStandardMaterial({
        color: 0xffeef5,
        roughness: 0.2,
        metalness: 0.38,
        emissive: 0xffb8d4,
        emissiveIntensity: 0.3,
    });

    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.0, 2.6), boxMat);
    const band1 = new THREE.Mesh(new THREE.BoxGeometry(2.68, 2.04, 0.42), ribMat);
    const band2 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.04, 2.68), ribMat);
    introGiftGroup.add(base, band1, band2);

    introGiftLid = new THREE.Group();
    introGiftLid.position.set(0, 1.08, 0);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.48, 2.85), boxMat);
    const lidRib1 = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.52, 0.44), ribMat);
    const lidRib2 = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.52, 2.9), ribMat);
    const bow = new THREE.Mesh(createBowGeometry(), ribMat);
    bow.position.y = 0.46;
    bow.scale.setScalar(1.1);
    introGiftLid.add(lid, lidRib1, lidRib2, bow);
    introGiftGroup.add(introGiftLid);
    introGiftGroup.scale.setScalar(0.0001);
    introGiftGroup.visible = false;
    scene.add(introGiftGroup);

    // 2. 电影级横向镜头光晕
    introFlareSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
            map: createFlareTexture(true),
            color: 0xffc4dc,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        })
    );
    introFlareSprite.scale.set(22, 6.5, 1);
    scene.add(introFlareSprite);

    // 3. 飞行光球 + 飞行雪花（开场俯冲与螺旋拖尾演出用）
    introOrbGroup = new THREE.Group();
    introOrbGroup.visible = false;
    scene.add(introOrbGroup);

    introOrbCore = new THREE.Sprite(
        new THREE.SpriteMaterial({
            map: createFlareTexture(false),
            color: 0xffffff,
            transparent: true,
            opacity: 1,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        })
    );
    introOrbCore.scale.set(2.9, 2.9, 1);
    introOrbCore.material.opacity = 0.8;
    introOrbGroup.add(introOrbCore);

    introOrbSnowflake = createSnowflakeTopper();
    introOrbSnowflake.scale.setScalar(1.0);
    introOrbGroup.add(introOrbSnowflake);

    // 4. 彗星拖尾粒子
    const tPos = new Float32Array(TRAIL_COUNT * 3);
    const tSizes = new Float32Array(TRAIL_COUNT);
    const tAlpha = new Float32Array(TRAIL_COUNT);
    for (let i = 0; i < TRAIL_COUNT; i++) {
        tSizes[i] = (1.0 - i / TRAIL_COUNT) * 2.1;
        tAlpha[i] = Math.pow(1.0 - i / TRAIL_COUNT, 1.5);
        trailHistory.push(new THREE.Vector3(0, -100, 0));
    }
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
    tGeo.setAttribute('aSize', new THREE.BufferAttribute(tSizes, 1));
    tGeo.setAttribute('aAlpha', new THREE.BufferAttribute(tAlpha, 1));

    const tMat = new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
            attribute float aSize;
            attribute float aAlpha;
            uniform float uPixelRatio;
            varying float vAlpha;
            void main() {
                vec4 mv = modelViewMatrix * vec4(position, 1.0);
                gl_PointSize = clamp(aSize * uPixelRatio * (210.0 / max(1.0, -mv.z)), 1.0, 24.0);
                vAlpha = aAlpha;
                gl_Position = projectionMatrix * mv;
            }
        `,
        fragmentShader: /* glsl */ `
            uniform vec3 uColor;
            varying float vAlpha;
            void main() {
                float d = length(gl_PointCoord - 0.5);
                if (d > 0.5) discard;
                float g = exp(-d * d * 18.0);
                gl_FragColor = vec4(uColor * 1.4, g * vAlpha);
            }
        `,
        uniforms: {
            uColor: { value: new THREE.Color(0xdcf5ff) },
            uPixelRatio: { value: Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio || 2) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });

    trailPoints = new THREE.Points(tGeo, tMat);
    trailPoints.frustumCulled = false;
    trailPoints.visible = false;
    scene.add(trailPoints);

    createIntroCrown();
}

function createIntroCrown() {
    const positions = new Float32Array(CROWN_COUNT * 3);
    const colors = new Float32Array(CROWN_COUNT * 3);
    const cWhite = new THREE.Color(0xffffff);
    const cIce = new THREE.Color(0x9ad9ff);
    const cDeep = new THREE.Color(0x3b8cd4);
    const tmp = new THREE.Color();

    for (let i = 0; i < CROWN_COUNT; i++) {
        const i3 = i * 3;
        const angle = Math.random() * Math.PI * 2;
        let x, y, z, cold;
        if (i < CROWN_COUNT * 0.34) {
            // 顶部椭圆星环：像一圈冰晶花冠悬在树顶
            const radius = 4.2 + Math.pow(Math.random(), 0.72) * 5.6;
            x = Math.cos(angle) * radius;
            z = Math.sin(angle) * radius * 0.58;
            y = -0.65 - Math.pow(Math.random(), 1.6) * 1.6 + Math.sin(angle * 7) * 0.22;
            cold = Math.random();
        } else {
            // 向下的冰晶穹顶：粒子沿球冠壳层密布，形成饱满的花冠
            const theta = 0.05 + Math.pow(Math.random(), 0.78) * 1.23;
            const rr = 6.2 + Math.pow(Math.random(), 0.62) * 3.8;
            const sinT = Math.sin(theta);
            x = Math.cos(angle) * sinT * rr + (Math.random() - 0.5) * 0.7;
            z = Math.sin(angle) * sinT * rr * 0.58 + (Math.random() - 0.5) * 0.7;
            y = -0.72 - Math.cos(theta) * rr * 0.86 + (Math.random() - 0.5) * 0.55;
            cold = 0.28 + Math.random() * 0.72;
        }
        positions[i3] = x;
        positions[i3 + 1] = y;
        positions[i3 + 2] = z;
        tmp.copy(cWhite).lerp(cIce, 0.28 + cold * 0.48).lerp(cDeep, Math.random() * 0.14);
        colors[i3] = tmp.r;
        colors[i3 + 1] = tmp.g;
        colors[i3 + 2] = tmp.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
        size: 0.38,
        map: createFlareTexture(false),
        vertexColors: true,
        transparent: true,
        opacity: 0,
        alphaTest: 0.02,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
    });
    introCrownPoints = new THREE.Points(geo, mat);
    introCrownPoints.position.set(0, CONFIG.tree.height * 0.5 + 1.35, 0);
    introCrownPoints.visible = false;
    introCrownPoints.frustumCulled = false;
    scene.add(introCrownPoints);
}

export function resetIntroTrail() {
    for (let i = 0; i < TRAIL_COUNT; i++) {
        trailHistory[i].set(0, -999, 0);
    }
}

/* ============================================================================
 * 主题实时热切换
 * ========================================================================== */

export function applyTreeTheme() {
    const fx = getEffectiveEffects();

    if (pineMaterial) {
        pineMaterial.uniforms.uColorCore.value.set(fx.treeCore);
        pineMaterial.uniforms.uColorMid.value.set(fx.treeMid);
        pineMaterial.uniforms.uColorTip.value.set(fx.treeTip);
        pineMaterial.uniforms.uColorSparkle.value.set(fx.treeSparkle);
        pineMaterial.uniforms.uParticleSizeScale.value = fx.particleSizeScale;
    }

    if (ribbonPrimaryMat) {
        ribbonPrimaryMat.uniforms.uColor.value.set(fx.ribbonPrimary);
    }
    if (ribbonSecondaryMat && ribbonSecondaryMesh) {
        ribbonSecondaryMat.uniforms.uColor.value.set(fx.ribbonSecondary);
        ribbonSecondaryMesh.visible = fx.ribbonSecondaryVisible;
    }
    if (ribbonDustMat) {
        ribbonDustMat.uniforms.uColor.value.set(fx.ribbonPrimary);
    }

    if (ornamentGroup) ornamentGroup.visible = fx.ornamentsVisible;
    if (giftGroup) giftGroup.visible = fx.giftsVisible;

    if (toppers.star) toppers.star.visible = fx.topper === 'star';
    if (toppers.snowflake) toppers.snowflake.visible = fx.topper === 'snowflake';
    if (toppers.heart) toppers.heart.visible = fx.topper === 'heart';
    if (topperFlare) {
        topperFlare.material.color.set(fx.themeId === 'crystal' ? 0x8fd3ff : fx.treeSparkle);
        topperFlare.material.opacity = fx.themeId === 'crystal' ? 0.34 : 0.46;
    }

    if (introFlareSprite) introFlareSprite.material.color.set(fx.ribbonPrimary);
    if (trailPoints) trailPoints.material.uniforms.uColor.value.set(fx.ribbonPrimary);
    if (introOrbSnowflake) introOrbSnowflake.visible = fx.topper === 'snowflake';

    rebuildOrbitWords();
}

/* ============================================================================
 * 每帧渲染更新
 * ========================================================================== */

export function updateTreeSystem(dt, elapsed) {
    const d = STATE.director;
    const exp = STATE.expansion;
    const smoothExp = exp * exp * (3 - 2 * exp);

    // 1. 更新松针主点云 Uniforms
    if (pineMaterial) {
        pineMaterial.uniforms.uTime.value = elapsed;
        pineMaterial.uniforms.uExpansion.value = exp;
        pineMaterial.uniforms.uBuildProgress.value = d.buildProgress;
        pineMaterial.uniforms.uBuildFromTop.value = d.buildFromTop || 0;
        pineMaterial.uniforms.uScatterMix.value = d.scatterMix;
        pineMaterial.uniforms.uGatherMix.value = d.gatherMix;
        pineMaterial.uniforms.uTreeOpacity.value = d.treeOpacity;
    }

    // 2. 更新双螺旋丝带
    if (ribbonPrimaryMat) {
        ribbonPrimaryMat.uniforms.uTime.value = elapsed;
        ribbonPrimaryMat.uniforms.uExpansion.value = exp;
        ribbonPrimaryMat.uniforms.uRibbonProgress.value = d.ribbonProgress;
    }
    if (ribbonSecondaryMat) {
        ribbonSecondaryMat.uniforms.uTime.value = elapsed;
        ribbonSecondaryMat.uniforms.uExpansion.value = exp;
        ribbonSecondaryMat.uniforms.uRibbonProgress.value = d.ribbonProgress;
    }
    if (ribbonDustMat) {
        ribbonDustMat.uniforms.uTime.value = elapsed;
        ribbonDustMat.uniforms.uExpansion.value = exp;
        ribbonDustMat.uniforms.uRibbonProgress.value = d.ribbonProgress;
    }

    // 3. 更新树顶（呼吸 + 朝向 + 导演缩放）
    if (topperGroup) {
        const s = Math.max(0.0001, d.topperScale);
        topperGroup.scale.setScalar(s);
        topperGroup.visible = d.topperScale > 0.01;

        if (toppers.star?.visible) {
            toppers.star.lookAt(camera.position);
            toppers.star.material.emissiveIntensity = 1.25 + 0.4 * Math.sin(elapsed * 2.0);
        }
        if (toppers.snowflake?.visible) {
            toppers.snowflake.rotation.y = elapsed * 0.7;
            toppers.snowflake.rotation.z = Math.sin(elapsed * 0.9) * 0.14;
        }
        if (toppers.heart?.visible) {
            toppers.heart.rotation.y = elapsed * 0.85;
            const pulse = 1.0 + 0.07 * Math.sin(elapsed * 3.1);
            toppers.heart.scale.setScalar(pulse);
        }
        if (topperFlare) {
            const fScale = 3.1 + 0.55 * Math.sin(elapsed * 2.4);
            topperFlare.scale.set(fScale, fScale, 1);
        }
    }

    // 4. 更新装饰物与礼盒（随 buildProgress 浮现 + 随 expansion 向星环外扩）
    const decorVis = THREE.MathUtils.clamp((d.buildProgress - 0.18) * 1.4, 0, 1) * (1 - d.scatterMix);
    if (ornamentGroup && ornamentGroup.visible) {
        for (let i = 0; i < ornamentEntries.length; i++) {
            const item = ornamentEntries[i];
            item.holder.position.lerpVectors(item.treePos, item.galaxyPos, smoothExp);
            if (smoothExp > 0.02) {
                item.holder.rotation.x += item.rotSpeed.x * dt * smoothExp;
                item.holder.rotation.y += item.rotSpeed.y * dt * smoothExp;
                item.holder.rotation.z += item.rotSpeed.z * dt * smoothExp;
            }
            const sc = item.baseScale * decorVis * (1 + smoothExp * 0.32);
            item.holder.scale.setScalar(Math.max(0.0001, sc));
            item.holder.updateMatrix();
            item.instanced.setMatrixAt(item.index, item.holder.matrix);
        }
        for (const m of ornamentMeshes) m.instanceMatrix.needsUpdate = true;
    }

    if (giftGroup && giftGroup.visible) {
        const giftVis = THREE.MathUtils.clamp(d.buildProgress * 1.5, 0, 1) * (1 - d.scatterMix);
        for (let i = 0; i < giftEntries.length; i++) {
            const g = giftEntries[i];
            g.mesh.position.lerpVectors(g.treePos, g.galaxyPos, smoothExp);
            g.mesh.rotation.y = g.baseRotY + elapsed * g.spinSpeed * smoothExp;
            g.mesh.rotation.x = Math.sin(elapsed * 1.1 + i) * 0.25 * smoothExp;
            g.mesh.scale.setScalar(Math.max(0.0001, giftVis * (1 + smoothExp * 0.2)));
        }
    }

    // 5. 更新星环 3D 漂浮字 (MAGIC / JOY / LOVE / MEMORIES)
    if (orbitWordGroup) {
        const wordOpacity = THREE.MathUtils.smoothstep(exp, 0.22, 0.72) * (1 - d.scatterMix);
        orbitWordGroup.visible = wordOpacity > 0.01;
        if (orbitWordGroup.visible) {
            orbitWords.forEach((w, idx) => {
                const a = w.angleOffset + elapsed * 0.16;
                w.sprite.position.set(
                    Math.cos(a) * w.radius,
                    w.yOffset + Math.sin(elapsed * 1.2 + idx) * 0.7,
                    Math.sin(a) * w.radius
                );
                w.sprite.material.opacity = wordOpacity * 0.88;
            });
        }
    }

    // 6. 更新导演开场道具（礼盒、光晕、彗星拖尾）
    if (introGiftGroup) {
        introGiftGroup.visible = d.giftCenterScale > 0.01;
        if (introGiftGroup.visible) {
            introGiftGroup.scale.setScalar(d.giftCenterScale);
            introGiftGroup.position.set(0, -1.5 + Math.sin(elapsed * 2.5) * 0.25, 0);
            introGiftGroup.rotation.y = elapsed * 0.9;
            introGiftLid.position.y = 1.08 + d.giftLidOpen * 1.2;
            introGiftLid.rotation.z = d.giftLidOpen * 0.45;
        }
    }

    if (introFlareSprite) {
        introFlareSprite.visible = d.flareIntensity > 0.01;
        introFlareSprite.material.opacity = d.flareIntensity;
        introFlareSprite.position.set(d.orbPos.x, d.orbPos.y, d.orbPos.z);
        const fx = 18 + d.flareIntensity * 14;
        introFlareSprite.scale.set(fx, 4.5 + d.flareIntensity * 3.5, 1);
    }

    if (introOrbGroup && trailPoints) {
        introOrbGroup.visible = d.orbVisible;
        trailPoints.visible = d.orbVisible;
        if (d.orbVisible) {
            introOrbGroup.position.set(d.orbPos.x, d.orbPos.y, d.orbPos.z);
            introOrbSnowflake.rotation.z = elapsed * 0.55;
            introOrbSnowflake.rotation.y = elapsed * 0.28;

            // 推入拖尾队列
            for (let i = TRAIL_COUNT - 1; i > 0; i--) {
                trailHistory[i].copy(trailHistory[i - 1]);
            }
            _tmpVec.set(
                d.orbPos.x + (Math.random() - 0.5) * 0.22,
                d.orbPos.y + (Math.random() - 0.5) * 0.22,
                d.orbPos.z + (Math.random() - 0.5) * 0.22
            );
            trailHistory[0].copy(_tmpVec);

            const arr = trailPoints.geometry.attributes.position.array;
            for (let i = 0; i < TRAIL_COUNT; i++) {
                arr[i * 3] = trailHistory[i].x;
                arr[i * 3 + 1] = trailHistory[i].y;
                arr[i * 3 + 2] = trailHistory[i].z;
            }
            trailPoints.geometry.attributes.position.needsUpdate = true;
        }
    }

    // 7. 开场星尘花冠：树顶爆发时的半球形粒子云
    if (introCrownPoints) {
        const cOp = d.crownOpacity || 0;
        introCrownPoints.visible = cOp > 0.008;
        if (introCrownPoints.visible) {
            const cp = Math.max(0, Math.min(1.22, d.crownProgress || 0));
            const s = 0.08 + easeOutCubicLocal(Math.min(1, cp / 1.05)) * 1.0 + Math.max(0, cp - 1.05) * 0.65;
            introCrownPoints.scale.set(s, s, s);
            introCrownPoints.rotation.y = elapsed * 0.24 + cp * 0.35;
            introCrownPoints.position.y = CONFIG.tree.height * 0.5 + 1.35;
            introCrownPoints.material.opacity = cOp;
            introCrownPoints.material.size = 0.38 * (1 + cOp * 0.25);
        }
    }
}

function easeOutCubicLocal(x) {
    const t = Math.max(0, Math.min(1, x));
    return 1 - Math.pow(1 - t, 3);
}

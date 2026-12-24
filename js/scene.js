/**
 * Three.js 场景搭建：渲染器、相机、灯光、环境贴图、地面反光/水波光环、Bloom 后期与鼠标控制
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { CONFIG, STATE, getEffectiveEffects } from './config.js';

export let scene;
export let camera;
export let renderer;
export let composer;
export let bloomPass;
export let controls;
export let mainGroup;
export let floorMaterial;
let floorMesh;

let skyMaterial;
let innerLight;
let rimLight;
let keyLight;
let fillLight;

export const clock = new THREE.Clock();

const FLOOR_VERT = /* glsl */ `
    varying vec2 vUv;
    varying vec3 vWorldPos;
    void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
    }
`;

const FLOOR_FRAG = /* glsl */ `
    uniform float uTime;
    uniform float uRipple;
    uniform float uExpansion;
    uniform vec3 uFloorColor;
    uniform vec3 uRingColor;
    varying vec2 vUv;

    void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        // 柔和的中心镜面光晕与树底冰雾
        float centerPool = exp(-r * r * 32.0) * 0.32;
        float wideAura = exp(-r * r * 12.0) * 0.065;

        // 常驻的纤细冰环
        float subtleRing1 = exp(-pow((r - 0.16) * 112.0, 2.0)) * (0.10 + 0.08 * uExpansion);
        float subtleRing2 = exp(-pow((r - 0.29) * 128.0, 2.0)) * (0.025 + 0.11 * uExpansion);

        // 雪花点水的两圈星环涟漪：小半径起始，向外扩散并消隐
        float rippleWave = 0.0;
        if (uRipple > 0.001) {
            float fade = sin(clamp(uRipple, 0.0, 1.0) * 3.14159);
            float r1 = 0.035 + fract(uRipple) * 0.34;
            float r2 = 0.012 + fract(uRipple + 0.18) * 0.32;
            rippleWave += exp(-pow((r - r1) * 118.0, 2.0)) * 1.35 * fade;
            rippleWave += exp(-pow((r - r2) * 136.0, 2.0)) * 0.68 * fade;
            rippleWave += exp(-r * r * 36.0) * 0.34 * fade;
        }

        // 地面星光闪烁纹理
        float angle = atan(p.y, p.x);
        float shimmer = 0.5 + 0.5 * sin(r * 45.0 - uTime * 2.2 + sin(angle * 6.0));
        float specks = pow(shimmer, 8.0) * exp(-r * r * 34.0) * 0.15;

        vec3 col = uFloorColor * (centerPool + wideAura + specks)
                 + uRingColor * (subtleRing1 + subtleRing2 + rippleWave + centerPool * 0.14);

        float edgeFade = smoothstep(0.46, 0.24, r);
        float alpha = clamp((centerPool + wideAura + subtleRing1 + subtleRing2 + rippleWave + specks) * edgeFade, 0.0, 0.92);

        gl_FragColor = vec4(col, alpha);
    }
`;

export function initScene() {
    const container = document.getElementById('canvas-container');

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x061a16, 0.011);

    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    camera = new THREE.PerspectiveCamera(
        CONFIG.camera.fov,
        aspect,
        0.1,
        600
    );
    const initialZ = aspect < 0.72 ? CONFIG.camera.z * 1.28 : CONFIG.camera.z;
    camera.position.set(0, CONFIG.camera.y, initialZ);

    renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio || 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    mainGroup = new THREE.Group();
    mainGroup.position.y = 1.5;
    scene.add(mainGroup);

    setupSkyBackdrop();
    setupEnvironment();
    setupLights();
    setupFloor();
    setupControls();
    setupPostProcessing();
    applySceneTheme();

    window.addEventListener('resize', onResize);
}

/**
 * 屏幕空间径向星夜穹顶（直接画在 WebGL 渲染通道里，避免 EffectComposer 吃掉 CSS 背景）
 */
function setupSkyBackdrop() {
    skyMaterial = new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = vec4(position.xy, 0.9999, 1.0);
            }
        `,
        fragmentShader: /* glsl */ `
            uniform vec3 uCenterColor;
            uniform vec3 uEdgeColor;
            varying vec2 vUv;
            void main() {
                vec2 p = vUv - vec2(0.5, 0.48);
                p.x *= 1.25;
                float d = length(p);
                float t = smoothstep(0.05, 0.85, d);
                vec3 col = mix(uCenterColor, uEdgeColor, t);
                gl_FragColor = vec4(col, 1.0);
            }
        `,
        uniforms: {
            uCenterColor: { value: new THREE.Color('#11443a') },
            uEdgeColor: { value: new THREE.Color('#04120f') },
        },
        depthWrite: false,
        depthTest: false,
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), skyMaterial);
    quad.frustumCulled = false;
    quad.renderOrder = -1000;
    scene.add(quad);
}

function setupEnvironment() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
}

function setupLights() {
    scene.add(new THREE.AmbientLight(0xffffff, 0.55));

    innerLight = new THREE.PointLight(0xffd088, 2.8, 32);
    innerLight.position.set(0, 2, 0);
    mainGroup.add(innerLight);

    keyLight = new THREE.SpotLight(0xffe0a3, 950);
    keyLight.position.set(28, 38, 36);
    keyLight.angle = 0.55;
    keyLight.penumbra = 0.6;
    scene.add(keyLight);

    rimLight = new THREE.SpotLight(0x66b8ff, 650);
    rimLight.position.set(-28, 20, -28);
    rimLight.angle = 0.6;
    rimLight.penumbra = 0.6;
    scene.add(rimLight);

    fillLight = new THREE.DirectionalLight(0xfff1d6, 0.75);
    fillLight.position.set(0, 8, 42);
    scene.add(fillLight);
}

function setupFloor() {
    const geo = new THREE.PlaneGeometry(66, 66, 1, 1);
    geo.rotateX(-Math.PI / 2);

    floorMaterial = new THREE.ShaderMaterial({
        vertexShader: FLOOR_VERT,
        fragmentShader: FLOOR_FRAG,
        uniforms: {
            uTime: { value: 0 },
            uRipple: { value: 0 },
            uExpansion: { value: 0 },
            uFloorColor: { value: new THREE.Color(0x185c49) },
            uRingColor: { value: new THREE.Color(0xf2cd74) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });

    floorMesh = new THREE.Mesh(geo, floorMaterial);
    floorMesh.position.y = -CONFIG.tree.height / 2 + 0.2;
    scene.add(floorMesh);
}

function setupControls() {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.enablePan = false;
    controls.minDistance = CONFIG.camera.minDistance;
    controls.maxDistance = CONFIG.camera.maxDistance;
    controls.maxPolarAngle = Math.PI * 0.54;
    controls.minPolarAngle = Math.PI * 0.16;
    controls.target.set(0, 0.4, 0);

    controls.addEventListener('start', () => {
        STATE.userControllingCamera = true;
    });
    controls.addEventListener('end', () => {
        STATE.userControllingCamera = false;
    });

    controls.update();
}

function setupPostProcessing() {
    bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.65,
        0.55,
        0.5
    );

    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloomPass);
}

export function applySceneTheme() {
    const fx = getEffectiveEffects();

    scene.background = new THREE.Color(fx.bgEdge);
    scene.fog.color.set(fx.fog);
    scene.fog.density = fx.fogDensity;

    if (skyMaterial) {
        skyMaterial.uniforms.uCenterColor.value.set(fx.bgCenter);
        skyMaterial.uniforms.uEdgeColor.value.set(fx.bgEdge);
    }

    if (floorMaterial) {
        floorMaterial.uniforms.uFloorColor.value.set(fx.floorColor);
        floorMaterial.uniforms.uRingColor.value.set(fx.floorRingColor);
    }

    if (bloomPass) {
        bloomPass.threshold = fx.bloomThreshold;
        bloomPass.strength = fx.bloomStrength;
        bloomPass.radius = fx.bloomRadius;
    }

    if (innerLight) innerLight.color.set(fx.treeSparkle);
    if (keyLight) keyLight.color.set(fx.ribbonPrimary);
    if (rimLight) rimLight.color.set(fx.treeMid);
}

export function updateScene(elapsed) {
    if (floorMaterial) {
        floorMaterial.uniforms.uTime.value = elapsed;
        floorMaterial.uniforms.uRipple.value = STATE.director.rippleProgress;
        floorMaterial.uniforms.uExpansion.value = STATE.expansion;
    }
    if (floorMesh) {
        floorMesh.position.x = STATE.director.rippleX || 0;
        floorMesh.position.y = -CONFIG.tree.height / 2 + 0.2 + (STATE.director.rippleY || 0);
        floorMesh.position.z = STATE.director.rippleZ || 0;
    }
}

function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
}

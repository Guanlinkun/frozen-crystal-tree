/**
 * 星愿圣诞工坊 — 全局配置、三大爆款主题预设、开放式自定义效果系统与运行时状态
 *
 * 所有视觉参数（配色、树顶、双丝带、装饰球、礼盒、辉光、飘雪、转速、粒子大小、漂浮文字、开场剧本）
 * 均支持在「效果工坊」中实时调整、本地持久化、导出/导入 JSON 预设，以及通过 window.NOEL_STUDIO 脚本调用。
 */

const CUSTOM_STORAGE_KEY = 'noel-studio:custom-effects:v2';

export const THEMES = {
    emerald: {
        id: 'emerald',
        name: '翡翠星环',
        brandTitle: '奇幻圣诞',
        brandSub: '一点魔法，满载回忆。',
        introStyle: 'emerald',
        defaultShowCode: false,
        defaultShowLetter: false,
        topper: 'star', // 'star' | 'snowflake' | 'heart'
        bg: '#061a16',
        bgCenter: '#11443a',
        bgEdge: '#04120f',
        fog: '#071f1a',
        fogDensity: 0.0085,
        accentHex: '#f0cf85',
        accentSoft: 'rgba(240, 207, 133, 0.28)',
        treeColors: {
            core: '#0b402c',
            mid: '#1d8858',
            tip: '#8de8b8',
            sparkle: '#ffe49e',
        },
        ribbonPrimary: '#f4c96b',
        ribbonSecondary: '#c93535',
        ribbonSecondaryVisible: true,
        ornamentsVisible: true,
        giftsVisible: true,
        alwaysShowPhotos: true,
        floorColor: '#185c49',
        floorRingColor: '#f2cd74',
        snowTint: '#fff8e6',
        bloom: { threshold: 0.82, strength: 0.44, radius: 0.48 },
        orbitWords: ['星愿', '欢愉', '爱意', '回忆'],
        letterTitle: 'Merry Christmas',
        letterTo: '致：亲爱的你',
        letterLines: [
            '愿这个冬天的每一束星光，',
            '都落在你温柔的眉眼间。',
            '在每一个闪闪发光的瞬间里，',
            '我们平安喜乐，万事胜意。',
        ],
    },

    crystal: {
        id: 'crystal',
        name: '冰晶雪花',
        brandTitle: 'NOEL.JS',
        brandSub: 'Frozen Crystal Tree',
        introStyle: 'crystal',
        defaultShowCode: false,
        defaultShowLetter: false,
        topper: 'snowflake',
        bg: '#010308',
        bgCenter: '#07101c',
        bgEdge: '#010307',
        fog: '#02060c',
        fogDensity: 0.0062,
        accentHex: '#b9e3ff',
        accentSoft: 'rgba(159, 216, 255, 0.24)',
        treeColors: {
            core: '#0d3862',
            mid: '#3d91d5',
            tip: '#cfefff',
            sparkle: '#ffffff',
        },
        ribbonPrimary: '#cfeaff',
        ribbonSecondary: '#70bdf8',
        ribbonSecondaryVisible: false,
        ornamentsVisible: false,
        giftsVisible: false,
        alwaysShowPhotos: false,
        floorColor: '#113b5f',
        floorRingColor: '#a8dcff',
        snowTint: '#f2f9ff',
        bloom: { threshold: 0.76, strength: 0.54, radius: 0.58 },
        particleSizeScale: 1.14,
        orbitWords: ['初雪', '星海', '纯净', '浪漫'],
        letterTitle: 'Merry Christmas',
        letterTo: '致：陪我看雪的你',
        letterLines: [
            '世间所有不期而遇的雪花，',
            '都是冬日写给浪漫的情书。',
            '愿你在新的一年里，',
            '永远清澈、自由、闪耀。',
        ],
    },

    sakura: {
        id: 'sakura',
        name: '樱花粉诗',
        brandTitle: '樱花星愿',
        brandSub: '以代码为笔，写一棵浪漫圣诞树。',
        introStyle: 'sakura',
        defaultShowCode: true,
        defaultShowLetter: true,
        topper: 'heart',
        bg: '#050307',
        bgCenter: '#1b0b16',
        bgEdge: '#040205',
        fog: '#060308',
        fogDensity: 0.007,
        accentHex: '#ffb8d2',
        accentSoft: 'rgba(255, 184, 210, 0.30)',
        treeColors: {
            core: '#6b2243',
            mid: '#de6b9c',
            tip: '#ffcfe3',
            sparkle: '#fff5fa',
        },
        ribbonPrimary: '#ff9ec7',
        ribbonSecondary: '#ffd7e8',
        ribbonSecondaryVisible: false,
        ornamentsVisible: false,
        giftsVisible: true,
        alwaysShowPhotos: false,
        floorColor: '#8c385f',
        floorRingColor: '#ffa8cc',
        snowTint: '#ffeef5',
        bloom: { threshold: 0.78, strength: 0.54, radius: 0.54 },
        orbitWords: ['心动', '冬安', '好运', '相伴'],
        letterTitle: 'Merry Christmas',
        letterTo: '致：亲爱的你',
        letterLines: [
            '圣诞快乐！',
            '但愿这个冬天，爱与好运同在，',
            '在无法预料的未来里，',
            '我们平安就好。',
            '祝眉目舒展，顺问冬安。',
        ],
    },
};

export const THEME_ORDER = ['emerald', 'crystal', 'sakura'];

/** 额外的开放创意一键配方（供用户在效果工坊里一键玩出更多风格） */
export const CREATIVE_RECIPES = {
    aurora: {
        label: '极光幻紫',
        overrides: {
            bgCenter: '#191038',
            bgEdge: '#05030d',
            treeCore: '#2a1869',
            treeMid: '#7c52f2',
            treeTip: '#6cf2d6',
            treeSparkle: '#f0faff',
            ribbonPrimary: '#7ef7d9',
            ribbonSecondary: '#c77dff',
            ribbonSecondaryVisible: true,
            topper: 'snowflake',
            ornamentsVisible: false,
            giftsVisible: false,
            bloomStrength: 0.62,
            orbitWords: ['极光', '梦境', '星辰', '自由'],
        },
    },
    champagne: {
        label: '黑金奢华',
        overrides: {
            bgCenter: '#21190c',
            bgEdge: '#050403',
            treeCore: '#5c4110',
            treeMid: '#c99732',
            treeTip: '#ffe8a3',
            treeSparkle: '#ffffff',
            ribbonPrimary: '#ffe184',
            ribbonSecondary: '#f5b742',
            ribbonSecondaryVisible: true,
            topper: 'star',
            ornamentsVisible: true,
            giftsVisible: true,
            bloomStrength: 0.55,
            orbitWords: ['璀璨', '金辉', '鎏光', '绮梦'],
        },
    },
    velvet: {
        label: '绯红丝绒',
        overrides: {
            bgCenter: '#2e0b14',
            bgEdge: '#070204',
            treeCore: '#5c0e1c',
            treeMid: '#b8253d',
            treeTip: '#ffd2a6',
            treeSparkle: '#fff2cc',
            ribbonPrimary: '#ffd27d',
            ribbonSecondary: '#e63950',
            ribbonSecondaryVisible: true,
            topper: 'heart',
            ornamentsVisible: true,
            giftsVisible: true,
            bloomStrength: 0.5,
            orbitWords: ['炽热', '圣诞', '礼赞', '欢聚'],
        },
    },
};

export const CONFIG = {
    quality: {
        high: {
            treeParticles: 30000,
            ornamentCount: 240,
            snowCount: 950,
            starCount: 900,
            pixelRatio: 2,
        },
        medium: {
            treeParticles: 18000,
            ornamentCount: 160,
            snowCount: 760,
            starCount: 600,
            pixelRatio: 1.5,
        },
        low: {
            treeParticles: 10500,
            ornamentCount: 100,
            snowCount: 480,
            starCount: 350,
            pixelRatio: 1,
        },
    },

    tree: {
        height: 22.2,
        radius: 9.45,
        tiers: 11,
        ribbonTurns: 4.3,
    },

    camera: {
        fov: 42,
        z: 46,
        y: 1.6,
        minDistance: 16,
        maxDistance: 95,
    },

    photos: {
        maxCount: 80,
        loops: 2.8,
    },

    gestures: {
        fistExtensionRatio: 1.48,
        openExtensionRatio: 1.72,
        pinchRatio: 0.34,
        minHandSize: 0.025,
        swipeVelocityThreshold: 0.065,
        swipeCooldownMs: 750,
        debounceFrames: 4,
    },

    particles: {},
    render: {},
    activeQuality: 'high',
};

export const STATE = {
    themeId: 'crystal',
    mode: 'TREE', // 'TREE' | 'GALAXY' | 'MEMORY' | 'GREETINGS'
    expansion: 0,
    targetExpansion: 0,
    turboSpin: false,
    showCode: false,
    showLetter: false,
    introRunning: false,
    activePhotoIndex: 0,
    photoZoom: 1.0,
    greetingLang: 'zh', // 默认中文
    greetingVariant: 'champagne', // 'champagne' | 'emerald' | 'velvet'
    audioEnabled: false,
    cameraEnabled: false,
    hand: {
        detected: false,
        x: 0,
        y: 0,
        gesture: 'none',
        handedness: 'Right',
    },
    rotation: { x: 0, y: 0 },
    userControllingCamera: false,
    director: {
        stage: 'IDLE',
        activeIntroStyle: 'crystal',
        elapsed: 0,
        buildProgress: 1.0,
        scatterMix: 0.0,
        gatherMix: 0.0,
        ribbonProgress: 1.0,
        topperScale: 1.0,
        treeOpacity: 1.0,
        rippleProgress: 0.0,
        giftCenterScale: 0.0,
        giftLidOpen: 0.0,
        flareIntensity: 0.0,
        orbVisible: false,
        orbPos: { x: 0, y: 0, z: 0 },
        letterVisible: false,
        crownProgress: 0.0,
        crownOpacity: 0.0,
        titleProgress: 0.0,
        buildFromTop: 0.0,
        rippleX: 0.0,
        rippleZ: 0.0,
        rippleY: 0.0,
    },
    customLetter: {
        to: '',
        lines: null,
    },
    /** 开放式用户自定义覆盖参数（可实时调整、持久化、导出/导入 JSON） */
    customEffects: {},
};

export function getTheme() {
    return THEMES[STATE.themeId] || THEMES.emerald;
}

/** 合并当前主题与用户自定义覆盖参数，所有渲染模块统一从此读取 */
export function getEffectiveEffects() {
    const t = getTheme();
    const c = STATE.customEffects || {};
    return {
        themeId: t.id,
        themeName: t.name,
        brandTitle: c.brandTitle || t.brandTitle,
        brandSub: c.brandSub || t.brandSub,
        introStyle: c.introStyle || t.introStyle,
        topper: c.topper || t.topper,
        bgCenter: c.bgCenter || t.bgCenter,
        bgEdge: c.bgEdge || t.bgEdge,
        fog: c.bgEdge || t.fog,
        fogDensity: t.fogDensity,
        treeCore: c.treeCore || t.treeColors.core,
        treeMid: c.treeMid || t.treeColors.mid,
        treeTip: c.treeTip || t.treeColors.tip,
        treeSparkle: c.treeSparkle || t.treeColors.sparkle,
        ribbonPrimary: c.ribbonPrimary || t.ribbonPrimary,
        ribbonSecondary: c.ribbonSecondary || t.ribbonSecondary,
        ribbonSecondaryVisible:
            typeof c.ribbonSecondaryVisible === 'boolean'
                ? c.ribbonSecondaryVisible
                : t.ribbonSecondaryVisible,
        ornamentsVisible:
            typeof c.ornamentsVisible === 'boolean' ? c.ornamentsVisible : t.ornamentsVisible,
        giftsVisible: typeof c.giftsVisible === 'boolean' ? c.giftsVisible : t.giftsVisible,
        alwaysShowPhotos:
            typeof c.alwaysShowPhotos === 'boolean' ? c.alwaysShowPhotos : t.alwaysShowPhotos,
        floorColor: c.floorColor || t.floorColor,
        floorRingColor: c.ribbonPrimary || t.floorRingColor,
        snowTint: c.treeTip || t.snowTint,
        bloomStrength: typeof c.bloomStrength === 'number' ? c.bloomStrength : t.bloom.strength,
        bloomThreshold: typeof c.bloomThreshold === 'number' ? c.bloomThreshold : t.bloom.threshold,
        bloomRadius: t.bloom.radius,
        snowSpeedScale: typeof c.snowSpeedScale === 'number' ? c.snowSpeedScale : 1.0,
        snowOpacity: typeof c.snowOpacity === 'number' ? c.snowOpacity : 1.0,
        spinSpeedScale: typeof c.spinSpeedScale === 'number' ? c.spinSpeedScale : 1.0,
        particleSizeScale:
            typeof c.particleSizeScale === 'number'
                ? c.particleSizeScale
                : typeof t.particleSizeScale === 'number'
                  ? t.particleSizeScale
                  : 1.0,
        orbitWords: Array.isArray(c.orbitWords) && c.orbitWords.length ? c.orbitWords : t.orbitWords,
    };
}

export function saveCustomEffectsToLocal() {
    if (window.__NOEL_EXPORT_BUNDLE__) return;
    try {
        const payload = {
            themeId: STATE.themeId,
            customEffects: STATE.customEffects,
            customLetter: STATE.customLetter,
        };
        localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(payload));
    } catch {
        // 隐私模式忽略
    }
}

export function loadCustomEffectsFromLocal() {
    try {
        const raw = localStorage.getItem(CUSTOM_STORAGE_KEY);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

export function clearSavedCustomEffects() {
    STATE.customEffects = {};
    try {
        localStorage.removeItem(CUSTOM_STORAGE_KEY);
    } catch {
        // ignore
    }
}

export function applyQuality() {
    const params = new URLSearchParams(location.search);
    const forced = params.get('quality');
    const valid = forced !== null && Object.prototype.hasOwnProperty.call(CONFIG.quality, forced);
    const tier = valid ? forced : detectTier();

    const preset = CONFIG.quality[tier];
    CONFIG.particles = {
        treeParticles: preset.treeParticles,
        ornamentCount: preset.ornamentCount,
        snowCount: preset.snowCount,
        starCount: preset.starCount,
    };
    CONFIG.render = { pixelRatio: preset.pixelRatio };
    CONFIG.activeQuality = tier;
    return tier;
}

export function parseInitialParams() {
    const params = new URLSearchParams(location.search);

    // 0. 如果是导出的独立专属礼物页，优先加载内嵌数据包，不受本机缓存干扰
    const embedded = window.__NOEL_EXPORT_BUNDLE__;
    if (embedded && typeof embedded === 'object') {
        if (embedded.themeId && THEMES[embedded.themeId]) STATE.themeId = embedded.themeId;
        if (embedded.customEffects && typeof embedded.customEffects === 'object') {
            STATE.customEffects = { ...embedded.customEffects };
        }
        if (embedded.customLetter && typeof embedded.customLetter === 'object') {
            STATE.customLetter = {
                to: embedded.customLetter.to || '',
                lines: Array.isArray(embedded.customLetter.lines) ? embedded.customLetter.lines : null,
            };
        }
        return {
            autoIntro: params.get('intro') !== '0',
            demo: params.get('demo') === '1',
            isExportedGift: Boolean(embedded.giftMode),
        };
    }

    // 1. 普通模式先尝试从 localStorage 恢复（URL 参数优先级更高）
    const saved = loadCustomEffectsFromLocal();
    if (saved) {
        if (saved.themeId && THEMES[saved.themeId]) STATE.themeId = saved.themeId;
        if (saved.customEffects && typeof saved.customEffects === 'object') {
            STATE.customEffects = { ...saved.customEffects };
        }
        if (saved.customLetter && typeof saved.customLetter === 'object') {
            STATE.customLetter = {
                to: saved.customLetter.to || '',
                lines: Array.isArray(saved.customLetter.lines) ? saved.customLetter.lines : null,
            };
        }
    }

    const theme = params.get('theme');
    if (theme && Object.prototype.hasOwnProperty.call(THEMES, theme)) {
        STATE.themeId = theme;
        STATE.customEffects = {};
    }

    // 支持通过 URL ?fx=<base64json> 还原好友分享的自定义效果配方
    const fxParam = params.get('fx');
    if (fxParam) {
        try {
            const jsonStr = decodeURIComponent(escape(atob(fxParam)));
            const parsed = JSON.parse(jsonStr);
            if (parsed && typeof parsed === 'object') {
                STATE.customEffects = { ...STATE.customEffects, ...parsed };
            }
        } catch {
            // 忽略非法参数
        }
    }

    const topper = params.get('topper');
    if (topper && ['star', 'snowflake', 'heart'].includes(topper)) {
        STATE.customEffects.topper = topper;
    }

    const to = params.get('to');
    if (to) STATE.customLetter.to = to.slice(0, 32);

    const msg = params.get('msg');
    if (msg) {
        STATE.customLetter.lines = msg
            .split('|')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 6);
    }

    const intro = params.get('intro');
    return {
        autoIntro: intro !== '0',
        demo: params.get('demo') === '1',
    };
}

function detectTier() {
    const isTouch = window.matchMedia?.('(pointer: coarse)').matches;
    const cores = navigator.hardwareConcurrency || 4;
    const narrow = Math.min(window.innerWidth, window.innerHeight) < 520;
    if (isTouch && (narrow || cores <= 4)) return 'low';
    if (isTouch || cores <= 4) return 'medium';
    return 'high';
}

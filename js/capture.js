/**
 * 导出高清无 UI 成品图（自动合成当前主题径向星夜背景 + 3D 画面 + 艺术标题）
 */
import { getEffectiveEffects } from './config.js';
import { composer, renderer } from './scene.js';

export async function saveSnapshot() {
    const gl = renderer.domElement;
    const fx = getEffectiveEffects();

    composer.render();

    const canvas = document.createElement('canvas');
    canvas.width = gl.width;
    canvas.height = gl.height;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createRadialGradient(
        canvas.width * 0.5,
        canvas.height * 0.48,
        canvas.width * 0.04,
        canvas.width * 0.5,
        canvas.height * 0.5,
        canvas.width * 0.68
    );
    grad.addColorStop(0, fx.bgCenter);
    grad.addColorStop(1, fx.bgEdge);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.drawImage(gl, 0, 0);

    // 保留经典艺术字 Merry Christmas
    const scale = canvas.width / 1600;
    ctx.textAlign = 'center';
    ctx.shadowColor = fx.ribbonPrimary;
    ctx.shadowBlur = 32 * scale;
    ctx.font = `italic 400 ${Math.round(58 * scale)}px "Great Vibes", "Cinzel", Georgia, serif`;
    ctx.fillStyle = '#fff9ee';
    ctx.fillText('Merry Christmas', canvas.width * 0.5, canvas.height - 62 * scale);

    ctx.shadowBlur = 0;
    ctx.font = `400 ${Math.round(14 * scale)}px "Noto Serif SC", "PingFang SC", sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.textAlign = 'right';
    ctx.fillText(`星愿圣诞工坊 · ${fx.themeName}`, canvas.width - 28 * scale, canvas.height - 24 * scale);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return false;

    const url = URL.createObjectURL(blob);
    if (/MicroMessenger/i.test(navigator.userAgent)) {
        const panel = document.createElement('dialog');
        panel.innerHTML = '<img alt="圣诞树截图" style="display:block;max-width:78vw;max-height:68vh"><p>长按图片保存</p><button>关闭</button>';
        panel.querySelector('img').src = url;
        panel.querySelector('button').onclick = () => panel.close();
        panel.onclose = () => { URL.revokeObjectURL(url); panel.remove(); };
        document.body.append(panel);
        panel.showModal();
        return true;
    }
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const a = document.createElement('a');
    a.href = url;
    a.download = `christmas-tree-${fx.themeId}-${stamp}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
    return true;
}

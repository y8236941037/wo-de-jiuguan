/**
 * KuanShiXuanZe.js — 款式选择视图（位置：插件本体/主面板/设置面板/款式选择/脚本/）
 * 样式：../外观/KuanShiXuanZe.css
 *
 * 从设置面板「界面款式」进入，列出所有款式（见 主面板/款式/脚本/KuanShi.js）。
 * 点选已实现的款式即切换，并记到设置里（settings.skin）；待做的款式只显示参考图。
 *
 * 导出：mountKuanShiView(container, ctx) → { refresh, destroy }
 *   ctx: { getSettings, persist, toast, onApply(id) }
 */
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';
import { KUAN_SHI_LIST, huoQuKuanShi } from '../../../款式/脚本/KuanShi.js';

const CSS_URL = new URL('../外观/KuanShiXuanZe.css', import.meta.url).href;

function escHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function mountKuanShiView(container, ctx = {}) {
    loadCss(CSS_URL);
    let destroyed = false;

    // 实际生效的款式 id：旧设置里的 'default'（已移除的经典金棕）会自动回落到暖色纸质
    function dangQian() {
        return huoQuKuanShi(ctx.getSettings?.()?.skin).id;
    }

    function render() {
        if (destroyed) return;
        const cur = dangQian();
        container.innerHTML = `
            <div class="wdjg-body">
                <div class="wdjg-set-group-title">选 择 界 面 款 式</div>
                <div class="wdjg-ks-list">
                    ${KUAN_SHI_LIST.map((k) => {
                        const isCur = cur === k.id;
                        const tag = isCur ? '当前' : k.status === 'todo' ? '待做' : '';
                        const thumb = k.preview
                            ? `<img class="wdjg-ks-thumb" src="${escHtml(k.preview)}" alt="${escHtml(k.name)} 参考图" draggable="false">`
                            : `<div class="wdjg-ks-thumb wdjg-ks-thumb-plain"><i class="fa-solid fa-trophy"></i></div>`;
                        return `
                        <button type="button" class="wdjg-ks-card${isCur ? ' is-current' : ''}${k.status === 'todo' ? ' is-todo' : ''}" data-id="${escHtml(k.id)}">
                            ${thumb}
                            <div class="wdjg-ks-text">
                                <div class="wdjg-ks-name">${escHtml(k.name)}</div>
                                <div class="wdjg-ks-desc">${escHtml(k.desc)}</div>
                            </div>
                            ${tag ? `<span class="wdjg-ks-tag">${tag}</span>` : ''}
                        </button>`;
                    }).join('')}
                </div>
            </div>`;

        container.querySelectorAll('.wdjg-ks-card').forEach((btn) => {
            btn.addEventListener('click', () => choose(btn.dataset.id));
        });
    }

    function choose(id) {
        const k = KUAN_SHI_LIST.find((x) => x.id === id);
        if (!k) return;
        if (k.status !== 'ready') {
            ctx.toast?.(`「${k.name}」还没做，目前只保存了参考图`);
            return;
        }
        if (dangQian() === id) return;

        const s = ctx.getSettings?.();
        if (s) s.skin = id;
        ctx.persist?.();
        ctx.onApply?.(id);
        ctx.toast?.(`已切换到：${k.name}`);
        render();
    }

    render();

    return {
        refresh: render,
        destroy() {
            destroyed = true;
            xieZaiCss(CSS_URL);
            container.innerHTML = '';
        },
    };
}

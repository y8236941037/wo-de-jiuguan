/**
 * ZiTab.js — 二级签页的切换（位置：插件本体/主面板/开发者/开发者界面本体脚本/脚本/）
 *
 * 本插件 / 主酒馆 / 其他插件 三个顶层签页里，每个都有两个二级签页（日志、发送内容）。
 * 这里只负责切换和销毁，二级签页里的内容由各自的模块提供。
 *
 * 导出：mountZiTab(container, tabs, ctx) → { destroy }
 *   tabs: [{ id, ming, mount(el, ctx) → { refresh?, destroy? } }]
 */
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';

const CSS_URL = new URL('../外观/TiYe.css', import.meta.url).href;

export function mountZiTab(container, tabs, ctx = {}) {
    loadCss(CSS_URL);
    container.innerHTML = `
        <div class="wdjg-dv">
            <div class="wdjg-dv-subtabs" data-role="subtabs">
                ${tabs
                    .map((t, i) => `<button type="button" class="wdjg-dv-subtab ${i === 0 ? 'active' : ''}" data-id="${t.id}">${t.ming}</button>`)
                    .join('')}
            </div>
            <div class="wdjg-dv-sub-body" data-role="body"></div>
        </div>`;

    const subtabsEl = container.querySelector('[data-role="subtabs"]');
    const bodyEl = container.querySelector('[data-role="body"]');
    let cur = null;
    let destroyed = false;

    function show(id) {
        if (destroyed) return;
        const t = tabs.find((x) => x.id === id) || tabs[0];
        cur?.destroy?.();
        cur = null;
        bodyEl.innerHTML = '';
        subtabsEl.querySelectorAll('[data-id]').forEach((b) => b.classList.toggle('active', b.dataset.id === t.id));
        cur = t.mount(bodyEl, ctx) || null;
    }

    subtabsEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-id]');
        if (!b || b.classList.contains('active')) return;
        show(b.dataset.id);
    });

    show(tabs[0].id);

    return {
        destroy() {
            destroyed = true;
            cur?.destroy?.();
            cur = null;
            xieZaiCss(CSS_URL);
            container.innerHTML = '';
        },
    };
}

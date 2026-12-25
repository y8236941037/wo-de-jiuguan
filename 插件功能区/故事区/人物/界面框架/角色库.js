/**
 * 角色库.js — 角色库面板（位置：插件功能区/故事区/人物/界面框架/）
 *
 * 由 插件本体/公共/脚本/ZhuTi.js 在玩家点击主面板「角色库」时动态加载；
 * 面板内有两个标签页：「玩家」「非玩家」。
 *
 * 导出：mountCharacterLibrary(container, ctx) → { destroy }
 *   ctx.toast?.(text)                       小提示（可选）
 *   ctx.loadCharacters?.(kind)              读取某一页的角色列表（可选，返回 Promise）
 *                                           kind: 'player' | 'npc'
 *                                           返回: Array<{ name, desc?, avatar? }>
 *                                           未提供时两页都显示空状态。
 */
import { loadCss, xieZaiCss } from '../../../../插件本体/公共/脚本/YangShiJiaZai.js';

const CSS_URL = new URL('./角色库.css', import.meta.url).href;

const TABS = [
    { id: 'player', label: '玩家', empty: '还没有玩家角色', icon: 'fa-solid fa-user' },
    { id: 'npc', label: '非玩家', empty: '还没有非玩家角色', icon: 'fa-solid fa-user-group' },
];

function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function mountCharacterLibrary(container, ctx = {}) {
    loadCss(CSS_URL);

    let activeTab = TABS[0].id;
    let destroyed = false;
    let reqSeq = 0;

    container.innerHTML = `
        <div class="wdjg-cl">
            <div class="wdjg-cl-tabs" role="tablist">
                ${TABS.map(
                    (t) => `
                    <button type="button" class="wdjg-cl-tab${t.id === activeTab ? ' active' : ''}"
                            role="tab" data-tab="${t.id}" aria-selected="${t.id === activeTab}">
                        <i class="${t.icon}"></i><span>${t.label}</span>
                    </button>`
                ).join('')}
            </div>
            <div class="wdjg-cl-body" role="tabpanel"></div>
        </div>
    `;

    const bodyEl = container.querySelector('.wdjg-cl-body');

    container.querySelectorAll('.wdjg-cl-tab').forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    function markTabs() {
        container.querySelectorAll('.wdjg-cl-tab').forEach((btn) => {
            const on = btn.dataset.tab === activeTab;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-selected', String(on));
        });
    }

    function switchTab(id) {
        if (destroyed || id === activeTab) return;
        activeTab = id;
        markTabs();
        render(id);
    }

    async function render(id) {
        const seq = ++reqSeq;
        const tab = TABS.find((t) => t.id === id) || TABS[0];
        bodyEl.innerHTML = '<div class="wdjg-cl-empty">加载中…</div>';

        let list = [];
        try {
            list = (await ctx.loadCharacters?.(id)) || [];
        } catch (err) {
            if (destroyed || seq !== reqSeq) return;
            bodyEl.innerHTML = `<div class="wdjg-cl-empty">读取失败：${esc(err?.message || err)}</div>`;
            return;
        }
        if (destroyed || seq !== reqSeq) return;

        if (!list.length) {
            bodyEl.innerHTML = `
                <div class="wdjg-cl-empty">
                    <i class="${tab.icon}"></i>
                    <div>${esc(tab.empty)}</div>
                </div>`;
            return;
        }

        bodyEl.innerHTML = `
            <div class="wdjg-cl-list">
                ${list
                    .map(
                        (c) => `
                    <div class="wdjg-cl-item">
                        <div class="wdjg-cl-avatar">
                            ${c.avatar ? `<img src="${esc(c.avatar)}" alt="" draggable="false">` : `<i class="${tab.icon}"></i>`}
                        </div>
                        <div class="wdjg-cl-text">
                            <div class="wdjg-cl-name">${esc(c.name)}</div>
                            ${c.desc ? `<div class="wdjg-cl-desc">${esc(c.desc)}</div>` : ''}
                        </div>
                    </div>`
                    )
                    .join('')}
            </div>`;
    }

    render(activeTab);

    return {
        destroy() {
            if (destroyed) return;
            destroyed = true;
            reqSeq++;
            container.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

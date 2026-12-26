/**
 * WuPin.js — 物品面板（位置：插件功能区/故事区/物品/脚本/）
 *
 * 由 插件本体/公共/脚本/ZhuTi.js 在玩家点击主面板「物品」时动态加载。
 * 样式：../框架面板/物品面板.css（背板颜色等由 框架面板/面板数据样式/面板样式.json 决定）
 * 数据：服务端插件 /items/* 接口（文件在 框架面板/面板数据样式/内容/<签页>/）
 *
 * 签页 = 内容里的文件夹，不写死：有几个文件夹就有几个签页；
 * 添加物品时签页名写一个新的，保存后就会自动多出这个签页。
 *
 * 导出：mountItemPanel(container, ctx) → { destroy, reload }
 *   ctx.api(luJing, shuJu?, fangFa?)  调服务端插件，失败抛中文错误（由 ZhuTi.js 提供）
 *   ctx.toast?.(text)                 小提示（可选）
 *   ctx.topLink?                      签页顶部的一条链接按钮（可选）：{ text:'玩家背包', title?, onClick }，
 *                                     角色库面板「玩家背包」签页用它显示「⬅ 玩家背包」，点它打开物品面板视图
 */
import { loadCss, xieZaiCss } from '../../../../插件本体/公共/脚本/YangShiJiaZai.js';

const CSS_URL = new URL('../框架面板/物品面板.css', import.meta.url).href;

/** 背板样式 → CSS 变量 */
const YANG_SHI_BIAN_LIANG = {
    背板颜色: '--wdjg-wp-bg',
    卡片颜色: '--wdjg-wp-card',
    边框颜色: '--wdjg-wp-border',
    强调颜色: '--wdjg-wp-accent',
    文字颜色: '--wdjg-wp-text',
    圆角: '--wdjg-wp-radius',
};

function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** 数量显示：整数直接显示 */
function shuLiang(n) {
    const v = Number(n);
    return Number.isFinite(v) ? String(Math.max(0, Math.floor(v))) : '1';
}

export function mountItemPanel(container, ctx = {}) {
    loadCss(CSS_URL);

    let destroyed = false;
    let tabs = []; // [{ 名称, 图标, 数量 }]
    let activeTab = ''; // 当前签页名
    let items = []; // 当前签页的物品
    let expandedId = ''; // 展开的物品 id
    let confirmId = ''; // 等待二次确认删除的物品 id
    let confirmTab = false; // 等待二次确认删除签页
    let form = null; // { mode:'new'|'edit', 物品:{id,名称,签页,描述,数量}, 属性:[{名,值}] }
    let busy = false;
    let seq = 0;
    let toastFn = ctx.toast;

    const linkLian = ctx.topLink && ctx.topLink.text
        ? `<button type="button" class="wdjg-wp-toplink" data-act="top-link" title="${esc(ctx.topLink.title || ctx.topLink.text)}">
                <i class="wdjg-wp-toplink-arrow" aria-hidden="true">←</i><span>${esc(ctx.topLink.text)}</span>
            </button>`
        : '';

    container.innerHTML = `
        <div class="wdjg-wp">
            ${linkLian}
            <div class="wdjg-wp-tabs" role="tablist"></div>
            <div class="wdjg-wp-toolbar">
                <span class="wdjg-wp-count"></span>
                <button type="button" class="wdjg-wp-btn primary" data-act="add">
                    <i class="fa-solid fa-plus"></i><span>新物品</span>
                </button>
            </div>
            <div class="wdjg-wp-list"></div>
            <div class="wdjg-wp-form-host"></div>
        </div>
    `;
    const root = container.querySelector('.wdjg-wp');
    const tabsEl = root.querySelector('.wdjg-wp-tabs');
    const countEl = root.querySelector('.wdjg-wp-count');
    const listEl = root.querySelector('.wdjg-wp-list');
    const formHost = root.querySelector('.wdjg-wp-form-host');

    function toast(text) {
        toastFn?.(text);
    }

    /* ---------------- 样式 ---------------- */

    function applyStyle(yangShi) {
        if (!yangShi || typeof yangShi !== 'object') return;
        for (const [key, cssVar] of Object.entries(YANG_SHI_BIAN_LIANG)) {
            const v = yangShi[key];
            if (v === undefined || v === null || v === '') continue;
            root.style.setProperty(cssVar, key === '圆角' ? `${Number(v)}px` : String(v));
        }
    }

    /* ---------------- 数据 ---------------- */

    async function loadState() {
        const d = await ctx.api('/items/state', undefined, 'GET');
        if (destroyed) return;
        applyStyle(d.样式);
        tabs = Array.isArray(d.签页) ? d.签页 : [];
        if (!tabs.some((t) => t.名称 === activeTab)) activeTab = tabs[0]?.名称 || '';
        renderTabs();
        await loadItems();
    }

    async function loadItems() {
        const mySeq = ++seq;
        if (!activeTab) {
            items = [];
            renderList();
            return;
        }
        const d = await ctx.api('/items/list?签页=' + encodeURIComponent(activeTab), undefined, 'GET');
        if (destroyed || mySeq !== seq) return;
        items = Array.isArray(d.物品) ? d.物品 : [];
        renderList();
    }

    /** 操作后统一刷新（签页数量、物品列表都要变） */
    async function refresh() {
        try {
            await loadState();
        } catch (err) {
            if (!destroyed) renderError(err);
        }
    }

    async function run(fn) {
        if (busy) return;
        busy = true;
        try {
            return await fn();
        } catch (err) {
            toast(err?.message || String(err));
        } finally {
            busy = false;
        }
    }

    /* ---------------- 渲染：签页 ---------------- */

    function renderTabs() {
        if (!tabs.length) {
            tabsEl.innerHTML = '<span class="wdjg-wp-tabs-empty">还没有签页</span>';
            countEl.textContent = '';
            return;
        }
        tabsEl.innerHTML = tabs
            .map(
                (t) => `
                <button type="button" class="wdjg-wp-tab${t.名称 === activeTab ? ' active' : ''}"
                        role="tab" aria-selected="${t.名称 === activeTab}" data-tab="${esc(t.名称)}">
                    <i class="${esc(t.图标 || 'fa-solid fa-box-open')}"></i>
                    <span>${esc(t.名称)}</span>
                    <b>${Number(t.数量) || 0}</b>
                </button>`
            )
            .join('');
    }

    /* ---------------- 渲染：物品列表 ---------------- */

    function renderList() {
        const cur = tabs.find((t) => t.名称 === activeTab);
        countEl.textContent = cur ? `${cur.名称} · 共 ${items.length} 件` : '';

        if (!tabs.length) {
            listEl.innerHTML = `
                <div class="wdjg-wp-empty">
                    <i class="fa-solid fa-box-open"></i>
                    <p>还没有物品</p>
                    <p class="wdjg-wp-hint">点右上角「新物品」添加。物品的种类就是签页：<br>
                    签页里写「食物」，保存后就会出现「食物」签页。</p>
                </div>`;
            return;
        }

        if (!items.length) {
            const del = confirmTab
                ? `<button type="button" class="wdjg-wp-btn danger" data-act="deltab-confirm">确定删除这个签页</button>`
                : `<button type="button" class="wdjg-wp-btn ghost" data-act="deltab">删除这个签页</button>`;
            listEl.innerHTML = `
                <div class="wdjg-wp-empty">
                    <i class="fa-solid fa-inbox"></i>
                    <p>「${esc(activeTab)}」签页是空的</p>
                    <p class="wdjg-wp-hint">签页文件夹会保留，直到你删除它。</p>
                    <div class="wdjg-wp-empty-actions">${del}</div>
                </div>`;
            return;
        }

        listEl.innerHTML = items
            .map((it) => {
                const open = it.id === expandedId;
                const attrs = Array.isArray(it.属性) ? it.属性 : [];
                const body = open
                    ? `
                    <div class="wdjg-wp-item-body">
                        <p class="wdjg-wp-desc">${it.描述 ? esc(it.描述) : '<span class="muted">（没有描述）</span>'}</p>
                        ${
                            attrs.length
                                ? `<dl class="wdjg-wp-attrs">${attrs
                                      .map((a) => `<div><dt>${esc(a.名)}</dt><dd>${esc(a.值)}</dd></div>`)
                                      .join('')}</dl>`
                                : ''
                        }
                        <div class="wdjg-wp-actions">
                            <button type="button" class="wdjg-wp-btn ghost" data-act="edit" data-id="${esc(it.id)}">
                                <i class="fa-solid fa-pen"></i><span>编辑</span></button>
                            ${
                                confirmId === it.id
                                    ? `<button type="button" class="wdjg-wp-btn danger" data-act="del-confirm" data-id="${esc(it.id)}">确定删除</button>`
                                    : `<button type="button" class="wdjg-wp-btn ghost" data-act="del" data-id="${esc(it.id)}">
                                <i class="fa-solid fa-trash"></i><span>删除</span></button>`
                            }
                        </div>
                    </div>`
                    : '';
                return `
                <div class="wdjg-wp-item${open ? ' open' : ''}">
                    <button type="button" class="wdjg-wp-item-head" data-act="toggle" data-id="${esc(it.id)}">
                        <span class="wdjg-wp-item-name">${esc(it.名称)}</span>
                        <span class="wdjg-wp-qty">× ${shuLiang(it.数量)}</span>
                        <i class="fa-solid fa-chevron-${open ? 'up' : 'down'} wdjg-wp-chev"></i>
                    </button>
                    ${body}
                </div>`;
            })
            .join('');
    }

    function renderError(err) {
        listEl.innerHTML = `<div class="wdjg-wp-empty"><i class="fa-solid fa-triangle-exclamation"></i><p>加载失败：${esc(err?.message || err)}</p></div>`;
    }

    /* ---------------- 渲染：表单（新建 / 编辑） ---------------- */

    function openForm(mode, it) {
        const base = it || {};
        form = {
            mode,
            物品: {
                id: base.id || '',
                名称: base.名称 || '',
                签页: base.签页 || (mode === 'new' ? activeTab : ''),
                描述: base.描述 || '',
                数量: base.数量 ?? 1,
            },
            属性: Array.isArray(base.属性) ? base.属性.map((a) => ({ 名: a.名, 值: a.值 })) : [],
        };
        renderForm();
        formHost.querySelector('[name="名称"]')?.focus();
    }

    /** 把表单输入框的内容读回 form（重绘前调用，避免丢字） */
    function readForm() {
        if (!form || !formHost.querySelector('.wdjg-wp-form')) return;
        const q = (sel) => formHost.querySelector(sel);
        form.物品.名称 = q('[name="名称"]')?.value ?? form.物品.名称;
        form.物品.签页 = q('[name="签页"]')?.value ?? form.物品.签页;
        form.物品.数量 = q('[name="数量"]')?.value ?? form.物品.数量;
        form.物品.描述 = q('[name="描述"]')?.value ?? form.物品.描述;
        const names = formHost.querySelectorAll('[name="属性名"]');
        const vals = formHost.querySelectorAll('[name="属性值"]');
        form.属性 = Array.from(names).map((n, i) => ({ 名: n.value, 值: vals[i]?.value ?? '' }));
    }

    function renderForm() {
        if (!form) {
            formHost.innerHTML = '';
            root.classList.remove('form-open');
            return;
        }
        root.classList.add('form-open');
        const f = form.物品;
        formHost.innerHTML = `
            <div class="wdjg-wp-form">
                <div class="wdjg-wp-form-title">${form.mode === 'new' ? '新物品' : '编辑物品'}</div>
                <label class="wdjg-wp-field">
                    <span>名称</span>
                    <input type="text" name="名称" maxlength="60" value="${esc(f.名称)}" placeholder="例如：苹果">
                </label>
                <label class="wdjg-wp-field">
                    <span>签页（种类）</span>
                    <input type="text" name="签页" maxlength="20" list="wdjg-wp-tab-list" value="${esc(f.签页)}"
                           placeholder="例如：食物（写新名字会新建签页）">
                    <datalist id="wdjg-wp-tab-list">
                        ${tabs.map((t) => `<option value="${esc(t.名称)}"></option>`).join('')}
                    </datalist>
                </label>
                <label class="wdjg-wp-field">
                    <span>数量</span>
                    <input type="number" name="数量" min="0" step="1" value="${esc(f.数量)}">
                </label>
                <label class="wdjg-wp-field">
                    <span>描述</span>
                    <textarea name="描述" rows="3" placeholder="外观、来历、用途……">${esc(f.描述)}</textarea>
                </label>
                <div class="wdjg-wp-attr-head">
                    <span>属性</span>
                    <button type="button" class="wdjg-wp-btn ghost small" data-act="attr-add">
                        <i class="fa-solid fa-plus"></i><span>添加属性</span></button>
                </div>
                <div class="wdjg-wp-attr-rows">
                    ${form.属性
                        .map(
                            (a, i) => `
                        <div class="wdjg-wp-attr-row" data-i="${i}">
                            <input type="text" name="属性名" maxlength="20" placeholder="属性名，如 饱食度" value="${esc(a.名)}">
                            <input type="text" name="属性值" maxlength="60" placeholder="值，如 +5" value="${esc(a.值)}">
                            <button type="button" class="wdjg-wp-icon" data-act="attr-del" data-i="${i}" title="删除这一条">
                                <i class="fa-solid fa-xmark"></i></button>
                        </div>`
                        )
                        .join('') || '<div class="wdjg-wp-hint">没有属性（属性可以随故事自由添加）</div>'}
                </div>
                <div class="wdjg-wp-form-actions">
                    <button type="button" class="wdjg-wp-btn ghost" data-act="form-cancel">取消</button>
                    <button type="button" class="wdjg-wp-btn primary" data-act="form-save" ${busy ? 'disabled' : ''}>保存</button>
                </div>
            </div>`;
    }

    async function saveForm() {
        readForm();
        const f = form.物品;
        const attrs = form.属性.map((a) => ({ 名: a.名.trim(), 值: a.值.trim() })).filter((a) => a.名);
        const 签页 = (f.签页 || '').trim();
        const body = {
            签页,
            物品: {
                id: f.id || undefined,
                名称: f.名称.trim(),
                描述: f.描述,
                数量: f.数量 === '' ? 1 : Number(f.数量),
                属性: attrs,
            },
        };
        if (!body.物品.名称) return toast('物品名称不能为空');
        if (!签页) return toast('签页不能为空（写一个种类名，比如「食物」）');
        const d = await ctx.api('/items/save', body);
        form = null;
        renderForm();
        activeTab = d.物品.签页;
        expandedId = d.物品.id;
        confirmId = '';
        toast(d.新建 ? `已添加到「${d.物品.签页}」` : '已保存');
        await refresh();
    }

    /* ---------------- 事件 ---------------- */

    async function onClick(e) {
        const el = e.target.closest('[data-act], [data-tab]');
        if (!el || !root.contains(el)) return;
        const act = el.dataset.act;

        if (el.dataset.tab !== undefined && !act) {
            if (el.dataset.tab === activeTab) return;
            activeTab = el.dataset.tab;
            expandedId = '';
            confirmId = '';
            confirmTab = false;
            renderTabs();
            listEl.innerHTML = '<div class="wdjg-wp-empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
            return loadItems().catch((err) => {
                if (!destroyed) renderError(err);
            });
        }

        switch (act) {
            case 'top-link':
                ctx.topLink?.onClick?.();
                return;
            case 'add':
                return openForm('new');
            case 'toggle': {
                const id = el.dataset.id;
                expandedId = expandedId === id ? '' : id;
                confirmId = '';
                return renderList();
            }
            case 'edit': {
                const it = items.find((x) => x.id === el.dataset.id);
                if (it) openForm('edit', it);
                return;
            }
            case 'del': {
                confirmId = el.dataset.id;
                return renderList();
            }
            case 'del-confirm':
                return run(async () => {
                    await ctx.api('/items/delete', { id: el.dataset.id });
                    expandedId = '';
                    confirmId = '';
                    toast('已删除');
                    await refresh();
                });
            case 'deltab':
                confirmTab = true;
                return renderList();
            case 'deltab-confirm':
                return run(async () => {
                    const name = activeTab;
                    await ctx.api('/items/tab/delete', { 名称: name });
                    confirmTab = false;
                    activeTab = '';
                    toast(`已删除签页「${name}」`);
                    await refresh();
                });
            case 'form-cancel':
                form = null;
                return renderForm();
            case 'form-save':
                return run(saveForm);
            case 'attr-add':
                readForm();
                form.属性.push({ 名: '', 值: '' });
                return renderForm();
            case 'attr-del':
                readForm();
                form.属性.splice(Number(el.dataset.i), 1);
                return renderForm();
            default:
                return;
        }
    }

    root.addEventListener('click', onClick);

    /* 表单里按回车保存（文本框内）；Esc 关闭表单 */
    function onKey(e) {
        if (!form) return;
        if (e.key === 'Escape') {
            form = null;
            renderForm();
        }
    }
    root.addEventListener('keydown', onKey);

    /* 初始加载 */
    listEl.innerHTML = '<div class="wdjg-wp-empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
    loadState().catch((err) => {
        if (!destroyed) renderError(err);
    });

    return {
        reload() {
            if (!destroyed) refresh();
        },
        destroy() {
            if (destroyed) return;
            destroyed = true;
            root.removeEventListener('click', onClick);
            root.removeEventListener('keydown', onKey);
            container.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

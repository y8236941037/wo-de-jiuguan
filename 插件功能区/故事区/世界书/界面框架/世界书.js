/**
 * 世界书.js — 世界书面板（位置：插件功能区/故事区/世界书/界面框架/）
 *
 * 由 插件本体/公共/脚本/ZhuTi.js 在玩家点击主面板「世界书」时动态加载；
 * 面板内有两个标签页：「酒馆加载的世界书」「自定义世界书」。
 *
 * 本文件是界面框架：负责标签页切换、列表渲染、条目展开与开关，
 * 数据全部走 ctx 回调，不直接读文件 / 不依赖酒馆内部结构。
 *
 * 导出：mountWorldBook(container, ctx) → { destroy }
 *   ctx.toast?.(text)                          小提示（可选）
 *   ctx.loadJiuGuanBooks?.()                   扫描酒馆当前正在使用的世界书（可选，返回 Promise）
 *   reload()  切换存档后由 ZhuTi.js 调用，重新扫描当前存档正在用的世界书
 *                                             返回: Array<{ name, desc?, enabled?, entries? }>
 *                                             enabled 缺省视为已启用；entries: [{ key, content, enabled }]
 *                                             「酒馆加载的世界书」标签页每次打开 / 点「重新扫描」都会调用
 *   ctx.loadZiDingBooks?.()                    读取自定义世界书（可选，返回 Promise）
 *                                             返回格式同上
 *   ctx.daKaiBook?.(book, kind)                打开某个世界书（可选）
 *                                             kind: 'jiuGuan' | 'ziDing'
 *   ctx.gaiJinEntries?.(book, kind, key, on)   开关某一条条目（可选，返回 Promise）
 *                                             未提供时条目开关只显示状态、不响应点击
 *  未提供读取函数时，对应标签页显示空状态。
 */
import { loadCss, xieZaiCss } from '../../../../插件本体/公共/脚本/YangShiJiaZai.js';

const CSS_URL = new URL('./世界书.css', import.meta.url).href;

const TABS = [
    { id: 'jiuGuan', label: '酒馆加载的世界书', empty: '当前没有正在使用的世界书', icon: 'fa-solid fa-book-open' },
    { id: 'ziDing', label: '自定义世界书', empty: '还没有自定义世界书', icon: 'fa-solid fa-book-bookmark' },
];

function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** 条目内容摘要：截断超长内容，一行显示 */
function yiJieYu(content, max = 40) {
    const s = String(content ?? '').replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max) + '…' : s;
}

/** 世界书状态：enabled 缺省视为已启用 */
function shiJieShuOn(book) {
    return book?.enabled !== false;
}

export function mountWorldBook(container, ctx = {}) {
    loadCss(CSS_URL);

    let activeTab = TABS[0].id;
    let destroyed = false;
    let reqSeq = 0;
    let expandedKey = ''; // 当前展开条目的世界书，格式 kind::名称
    const picked = new Set(); // 「酒馆加载的世界书」里勾选的世界书名称
    const cache = {}; // 最近一次扫描结果，勾选时不必重新扫描

    container.innerHTML = `
        <div class="wdjg-sjs">
            <div class="wdjg-sjs-tabs" role="tablist">
                ${TABS.map(
                    (t) => `
                    <button type="button" class="wdjg-sjs-tab${t.id === activeTab ? ' active' : ''}"
                            role="tab" data-tab="${t.id}" aria-selected="${t.id === activeTab}">
                        <i class="${t.icon}"></i><span>${t.label}</span>
                    </button>`
                ).join('')}
            </div>
            <div class="wdjg-sjs-body" role="tabpanel"></div>
        </div>
    `;

    const bodyEl = container.querySelector('.wdjg-sjs-body');

    container.querySelectorAll('.wdjg-sjs-tab').forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    /* ---------------- 交互 ---------------- */

    function markTabs() {
        container.querySelectorAll('.wdjg-sjs-tab').forEach((btn) => {
            const on = btn.dataset.tab === activeTab;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-selected', String(on));
        });
    }

    function switchTab(id) {
        if (destroyed || id === activeTab) return;
        activeTab = id;
        markTabs();
        expandedKey = ''; // 换标签页时收起所有展开的条目
        render(id);
    }

    function onClick(e) {
        if (destroyed) return;
        if (e.target.closest('[data-scan]')) {
            render(activeTab, { rescan: true });
            return;
        }
        if (e.target.closest('[data-pick-all]')) {
            const list = cache.jiuGuan || [];
            const allOn = list.length > 0 && list.every((b) => picked.has(b.name));
            picked.clear();
            if (!allOn) list.forEach((b) => picked.add(b.name));
            paint('jiuGuan');
            return;
        }
        const entriesBtn = e.target.closest('[data-entries]');
        if (entriesBtn) {
            const key = entriesBtn.dataset.entries;
            expandedKey = expandedKey === key ? '' : key;
            render(activeTab);
            return;
        }
        const daKaiBtn = e.target.closest('[data-open]');
        if (daKaiBtn) {
            const { kind, name } = daKaiBtn.dataset;
            const book = daKaiBtn.closest('.wdjg-sjs-item')?.dataset.book;
            const obj = book ? safeJson(book) : null;
            if (ctx.daKaiBook) {
                ctx.daKaiBook(obj || { name }, kind);
            } else {
                ctx.toast?.('打开世界书的功能还在装修中，敬请期待');
            }
        }
    }

    function safeJson(str) {
        try {
            return JSON.parse(str);
        } catch {
            return null;
        }
    }

    function onToggle(e) {
        if (destroyed) return;
        const pick = e.target.closest('[data-pick]');
        if (pick) {
            const name = pick.dataset.pick;
            if (pick.checked) picked.add(name);
            else picked.delete(name);
            paint('jiuGuan');
            return;
        }
        const input = e.target.closest('[data-toggle]');
        if (!input) return;
        e.preventDefault();
        const { kind, name, key } = input.dataset;
        const on = input.checked;
        input.checked = !on; // 回调没接管时还原，避免界面状态先变
        if (ctx.gaiJinEntries) {
            ctx.gaiJinEntries({ name }, kind, key, on);
        } else {
            ctx.toast?.('条目开关还没有接好，敬请期待');
        }
    }

    container.addEventListener('click', onClick);
    container.addEventListener('change', onToggle);

    /* ---------------- 渲染 ---------------- */

    /** 读取数据并绘制；rescan 为 true 时重新扫描（酒馆标签页用） */
    async function render(id, { rescan = false } = {}) {
        const seq = ++reqSeq;
        bodyEl.innerHTML = '<div class="wdjg-sjs-empty">加载中…</div>';

        let list = [];
        try {
            list = (await (id === 'jiuGuan' ? ctx.loadJiuGuanBooks?.() : ctx.loadZiDingBooks?.())) || [];
        } catch (err) {
            if (destroyed || seq !== reqSeq) return;
            bodyEl.innerHTML = `<div class="wdjg-sjs-empty">${id === 'jiuGuan' ? '扫描' : '读取'}失败：${esc(err?.message || err)}</div>`;
            return;
        }
        if (destroyed || seq !== reqSeq) return;
        cache[id] = list;
        paint(id);
    }

    /** 根据缓存的数据绘制当前标签页（勾选变化时只重绘，不重新扫描） */
    function paint(id) {
        if (destroyed) return;
        const tab = TABS.find((t) => t.id === id) || TABS[0];
        const list = cache[id] || [];
        const toolbar = id === 'jiuGuan' ? scanBarHtml(list) : '';

        if (!list.length) {
            bodyEl.innerHTML = `
                ${toolbar}
                <div class="wdjg-sjs-empty">
                    <i class="${tab.icon}"></i>
                    <div>${esc(tab.empty)}</div>
                </div>`;
            return;
        }

        bodyEl.innerHTML = `
            ${toolbar}
            <div class="wdjg-sjs-list">
                ${list.map((b) => bookItemHtml(b, id)).join('')}
            </div>`;
    }

    /** 酒馆标签页顶部：扫描按钮 + 已选数量 + 全选 */
    function scanBarHtml(list) {
        const selCount = list.filter((b) => picked.has(b.name)).length;
        const allOn = list.length > 0 && selCount === list.length;
        return `
            <div class="wdjg-sjs-scanbar">
                <button type="button" class="wdjg-sjs-btn primary" data-scan>
                    <i class="fa-solid fa-rotate"></i><span>重新扫描</span>
                </button>
                <span class="wdjg-sjs-scan-info">${list.length ? `已扫描到 ${list.length} 本，已选 ${selCount} 本` : '扫描当前正在使用的世界书'}</span>
                ${list.length ? `<button type="button" class="wdjg-sjs-btn" data-pick-all>${allOn ? '全不选' : '全选'}</button>` : ''}
            </div>`;
    }

    function bookItemHtml(book, kind) {
        const on = shiJieShuOn(book);
        const entries = book?.entries || [];
        const key = `${kind}::${book?.name ?? ''}`;
        const entriesOpen = expandedKey === key && entries.length;

        const name = book?.name ?? '';
        const pickBox = kind === 'jiuGuan'
            ? `<label class="wdjg-sjs-pick" title="选择这本世界书">
                    <input type="checkbox" data-pick="${esc(name)}" ${picked.has(name) ? 'checked' : ''}>
                </label>`
            : '';

        return `
            <div class="wdjg-sjs-item${kind === 'jiuGuan' && picked.has(name) ? ' picked' : ''}" data-book='${esc(JSON.stringify({ name: book?.name, desc: book?.desc ?? '' }))}'>
                ${pickBox}
                <div class="wdjg-sjs-icon"><i class="${kind === 'jiuGuan' ? 'fa-solid fa-book-open' : 'fa-solid fa-book-bookmark'}"></i></div>
                <div class="wdjg-sjs-text">
                    <div class="wdjg-sjs-name">${esc(book?.name ?? '未命名世界书')}</div>
                    ${book?.desc ? `<div class="wdjg-sjs-desc">${esc(book.desc)}</div>` : ''}
                </div>
                <div class="wdjg-sjs-badges">
                    <span class="wdjg-sjs-badge ${on ? 'on' : 'off'}">${on ? '已启用' : '未启用'}</span>
                    ${entries.length ? `<span class="wdjg-sjs-badge count">${entries.length} 条</span>` : ''}
                </div>
                <div class="wdjg-sjs-actions">
                    ${entries.length
                        ? `<button type="button" class="wdjg-sjs-btn" data-entries="${esc(key)}">${entriesOpen ? '收起条目' : '查看条目'}</button>`
                        : ''}
                    <button type="button" class="wdjg-sjs-btn primary" data-open="${esc(kind)}" data-name="${esc(book?.name ?? '')}">打开</button>
                </div>
                ${entriesOpen ? entriesHtml(entries, kind, book) : ''}
            </div>`;
    }

    function entriesHtml(entries, kind, book) {
        return `
            <div class="wdjg-sjs-entries">
                ${entries
                    .map((e) => {
                        const en = e?.enabled !== false;
                        return `
                        <div class="wdjg-sjs-entry">
                            <div class="wdjg-sjs-entry-text">
                                <div class="wdjg-sjs-entry-key">${esc(e?.key ?? '未命名条目')}</div>
                                <div class="wdjg-sjs-entry-content">${esc(yiJieYu(e?.content))}</div>
                            </div>
                            <label class="wdjg-sjs-switch">
                                <input type="checkbox" data-toggle
                                    data-kind="${esc(kind)}" data-name="${esc(book?.name ?? '')}"
                                    data-key="${esc(e?.key ?? '')}" ${en ? 'checked' : ''}>
                                <span class="wdjg-sjs-switch-track"></span>
                            </label>
                        </div>`;
                    })
                    .join('')}
            </div>`;
    }

    render(activeTab);

    return {
        reload() {
            if (destroyed) return;
            render(activeTab, { rescan: true });
        },
        destroy() {
            if (destroyed) return;
            destroyed = true;
            reqSeq++;
            container.removeEventListener('click', onClick);
            container.removeEventListener('change', onToggle);
            container.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

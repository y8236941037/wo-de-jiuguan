/**
 * KaiFaZhe-ChuangKou.js — 开发者面板（位置：插件本体/主面板/开发者/脚本/）
 *
 * 由 插件本体/公共/脚本/ZhuTi.js 在玩家点击主面板「开发者」时动态加载。
 * 两个区域：
 *   · 发给 API 的内容：每次请求发出前记下的完整内容（地址、请求头、请求体），
 *     以及返回状态和返回内容的前一段。密钥等敏感字段记录时已经隐藏。
 *   · 错误日志：请求失败、页面未捕获的错误、模块加载失败。
 * 记录本身在 插件本体/公共/脚本/KaiFaRiZhi.js，这里只负责显示。
 * 样式：../外观/KaiFaZhe-ChuangKou.css
 *
 * 导出：mountDeveloperView(container, ctx) → { reload, destroy }
 *   ctx.version            面板版本号（显示用）
 *   ctx.jianChaFuWu()      检查服务端插件，返回 { ok, zhengChang, banBen, shuoMing } 或 { ok:false, cuo }
 *   ctx.toast?.(text)      小提示（可选）
 */
import { loadCss, xieZaiCss } from '../../../公共/脚本/YangShiJiaZai.js';
import { dingYueRiZhi, huoQuRiZhi, qingKongRiZhi } from '../../../公共/脚本/KaiFaRiZhi.js';

const CSS_URL = new URL('../外观/KaiFaZhe-ChuangKou.css', import.meta.url).href;

const TAB_MING = { api: '发给 API 的内容', cuo: '错误日志' };
const TAB_TIP = {
    api: '每条都是发出之前记下的实际内容，密钥已隐藏。点开看完整的请求体和返回前一段。',
    cuo: '请求失败、页面错误、模块加载失败都在这里。点开看细节。',
};

function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function shiJian(t) {
    if (!t) return '';
    return new Date(t).toLocaleTimeString('zh-CN', { hour12: false });
}

function jieKou(title, text) {
    return `<div class="wdjg-dev-sec">${esc(title)}</div><pre class="wdjg-dev-pre">${esc(text || '（空）')}</pre>`;
}

/** 复制用的纯文本 */
function wenBenHuaApi(ji) {
    return [
        `[${shiJian(ji.时间)}] ${ji.方法} ${ji.地址}`,
        `来源：${ji.来源}　状态：${ji.状态}${ji.耗时 != null ? `　耗时：${ji.耗时} ms` : ''}`,
        '--- 请求头 ---',
        ji.请求头 || '',
        '--- 请求体 ---',
        ji.请求体 || '',
        '--- 返回（前一段）---',
        ji.返回 || '（还没有返回）',
    ].join('\n');
}

function wenBenHuaCuo(ji) {
    return [`[${shiJian(ji.时间)}] ${ji.来源}：${ji.信息}`, '--- 细节 ---', ji.细节 || '（无）'].join('\n');
}

async function fuZhi(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        // 没有剪贴板权限时退回选中文本复制
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        let ok = false;
        try {
            ok = document.execCommand('copy');
        } catch {
            ok = false;
        }
        ta.remove();
        return ok;
    }
}

export function mountDeveloperView(container, ctx = {}) {
    loadCss(CSS_URL);

    container.innerHTML = `
        <div class="wdjg-dev">
            <div class="wdjg-dev-top">
                <div class="wdjg-dev-info">
                    <div class="wdjg-dev-ver">面板 v${esc(ctx.version || '')}</div>
                    <div class="wdjg-dev-server" data-role="server">服务端插件：还没检查</div>
                </div>
                <button type="button" class="wdjg-dev-btn" data-act="server">
                    <i class="fa-solid fa-plug"></i> 检查服务端
                </button>
            </div>
            <div class="wdjg-dev-tabs">
                <button type="button" class="wdjg-dev-tab active" data-tab="api">
                    ${TAB_MING.api} <span class="wdjg-dev-count" data-count="api">0</span>
                </button>
                <button type="button" class="wdjg-dev-tab" data-tab="cuo">
                    ${TAB_MING.cuo} <span class="wdjg-dev-count" data-count="cuo">0</span>
                </button>
            </div>
            <div class="wdjg-dev-tools">
                <span class="wdjg-dev-hint" data-role="hint"></span>
                <button type="button" class="wdjg-dev-btn" data-act="copy"><i class="fa-regular fa-copy"></i> 复制全部</button>
                <button type="button" class="wdjg-dev-btn" data-act="clear"><i class="fa-solid fa-trash-can"></i> 清空</button>
            </div>
            <div class="wdjg-dev-list" data-role="list"></div>
        </div>
    `;

    const list = container.querySelector('[data-role="list"]');
    const hint = container.querySelector('[data-role="hint"]');
    const serverEl = container.querySelector('[data-role="server"]');

    let tab = 'api';
    const zhanKai = new Set(); // 展开的记录 id
    let destroyed = false;
    let paiDui = null;

    function dangQianLie() {
        return huoQuRiZhi()[tab];
    }

    function renderApi(ji) {
        const cls = ji.是否成功 === null ? 'pending' : ji.是否成功 ? 'ok' : 'bad';
        const open = zhanKai.has(ji.id);
        return `
            <div class="wdjg-dev-item ${cls}">
                <button type="button" class="wdjg-dev-head" data-act="toggle" data-id="${ji.id}">
                    <span class="wdjg-dev-badge">${esc(ji.状态)}</span>
                    <span class="wdjg-dev-main"><b>${esc(ji.方法)}</b> ${esc(ji.地址)}</span>
                    <span class="wdjg-dev-meta">${esc(ji.来源)} · ${shiJian(ji.时间)}${ji.耗时 != null ? ` · ${ji.耗时} ms` : ''}</span>
                    <i class="fa-solid fa-chevron-down wdjg-dev-chev"></i>
                </button>
                ${
                    open
                        ? `<div class="wdjg-dev-body">
                            ${jieKou('请求头（密钥已隐藏）', ji.请求头)}
                            ${jieKou('发出的请求体（完整）', ji.请求体)}
                            ${jieKou('返回内容（前一段）', ji.返回 || '（还没有返回）')}
                            <div class="wdjg-dev-foot">
                                <button type="button" class="wdjg-dev-btn" data-act="copy-one" data-id="${ji.id}"><i class="fa-regular fa-copy"></i> 复制这条</button>
                            </div>
                        </div>`
                        : ''
                }
            </div>`;
    }

    function renderCuo(ji) {
        const open = zhanKai.has(ji.id);
        return `
            <div class="wdjg-dev-item bad">
                <button type="button" class="wdjg-dev-head" data-act="toggle" data-id="${ji.id}">
                    <span class="wdjg-dev-badge">${esc(ji.来源)}</span>
                    <span class="wdjg-dev-main">${esc(ji.信息)}</span>
                    <span class="wdjg-dev-meta">${shiJian(ji.时间)}</span>
                    <i class="fa-solid fa-chevron-down wdjg-dev-chev"></i>
                </button>
                ${
                    open
                        ? `<div class="wdjg-dev-body">
                            ${jieKou('细节', ji.细节)}
                            <div class="wdjg-dev-foot">
                                <button type="button" class="wdjg-dev-btn" data-act="copy-one" data-id="${ji.id}"><i class="fa-regular fa-copy"></i> 复制这条</button>
                            </div>
                        </div>`
                        : ''
                }
            </div>`;
    }

    function updateCounts() {
        const data = huoQuRiZhi();
        for (const k of ['api', 'cuo']) {
            const el = container.querySelector(`[data-count="${k}"]`);
            if (el) el.textContent = String(data[k].length);
        }
        hint.textContent = TAB_TIP[tab];
    }

    function renderList() {
        if (destroyed) return;
        const items = dangQianLie();
        if (!items.length) {
            list.innerHTML = `<div class="wdjg-dev-empty">${tab === 'api' ? '还没有发出过请求。' : '还没有错误。'}</div>`;
            return;
        }
        list.innerHTML = items.map((ji) => (tab === 'api' ? renderApi(ji) : renderCuo(ji))).join('');
    }

    function refresh() {
        updateCounts();
        renderList();
    }

    /* 有新记录就刷新：合并短时间内的多次变化，免得每条都重排 */
    function paiDuiShuaXin() {
        if (paiDui || destroyed) return;
        paiDui = setTimeout(() => {
            paiDui = null;
            refresh();
        }, 120);
    }

    const quXiaoDingYue = dingYueRiZhi(paiDuiShuaXin);

    /* 切换标签 */
    container.querySelectorAll('[data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
            tab = btn.dataset.tab;
            container.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b === btn));
            refresh();
        });
    });

    /* 列表里的展开 / 复制 */
    list.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const id = Number(btn.dataset.id);
        if (btn.dataset.act === 'toggle') {
            if (zhanKai.has(id)) zhanKai.delete(id);
            else zhanKai.add(id);
            renderList();
            return;
        }
        if (btn.dataset.act === 'copy-one') {
            const ji = dangQianLie().find((x) => x.id === id);
            if (!ji) return;
            const ok = await fuZhi(tab === 'api' ? wenBenHuaApi(ji) : wenBenHuaCuo(ji));
            ctx.toast?.(ok ? '已复制这条记录' : '复制失败，请手动选中复制');
        }
    });

    /* 工具栏：复制全部 / 清空 */
    container.querySelector('[data-act="copy"]').addEventListener('click', async () => {
        const items = dangQianLie();
        if (!items.length) return ctx.toast?.('没有可复制的记录');
        const text = items.map((ji) => (tab === 'api' ? wenBenHuaApi(ji) : wenBenHuaCuo(ji))).join('\n\n==========\n\n');
        const ok = await fuZhi(text);
        ctx.toast?.(ok ? `已复制 ${items.length} 条` : '复制失败，请手动选中复制');
    });
    container.querySelector('[data-act="clear"]').addEventListener('click', () => {
        qingKongRiZhi(tab);
        zhanKai.clear();
        refresh();
    });

    /* 检查服务端插件：走 ctx.jianChaFuWu，结果显示在顶部 */
    container.querySelector('[data-act="server"]').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        serverEl.dataset.state = '';
        serverEl.textContent = '检查中…';
        let r;
        try {
            r = ctx.jianChaFuWu ? await ctx.jianChaFuWu() : { ok: false, cuo: '没有检查功能' };
        } catch (err) {
            r = { ok: false, cuo: err?.message || String(err) };
        }
        if (destroyed) return;
        if (r.ok) {
            serverEl.textContent = `服务端插件：${r.banBen ? 'v' + r.banBen : '旧版（没有版本号）'} · ${r.shuoMing}`;
            serverEl.dataset.state = r.zhengChang ? 'ok' : 'warn';
        } else {
            serverEl.textContent = `服务端插件：${r.cuo}`;
            serverEl.dataset.state = 'bad';
        }
        btn.disabled = false;
        // 这次检查本身也会出现在「发给 API 的内容」里，可以对照看
        refresh();
    });

    refresh();

    return {
        reload() {
            refresh();
        },
        destroy() {
            destroyed = true;
            quXiaoDingYue();
            clearTimeout(paiDui);
            paiDui = null;
            xieZaiCss(CSS_URL);
            container.innerHTML = '';
        },
    };
}

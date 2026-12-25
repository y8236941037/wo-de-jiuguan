/**
 * RiZhiLieBiao.js — 日志列表（位置：插件本体/主面板/开发者/日志/脚本/）
 *
 * 三个签页（本插件 / 主酒馆 / 其他插件）的「日志」都用这里。
 * 同一类别的请求和错误合在一起，按时间从新到旧排；顶上可以筛选「全部 / 请求 / 错误」。
 * 每一行点开看细节（请求头、请求体、返回前一段；错误的细节），可以复制单条或全部。
 *
 * 导出：
 *   mountRiZhi(container, { leiBie, tip, ctx }) → { refresh, destroy }
 *   huaJiLuHang(kind, ji, zhanKai)              → 单条记录的 HTML（发送内容签页也用）
 *   bangDingJiLuDianJi(container, zhanKai, getItem, rerender)  → 列表里的展开 / 复制事件
 *   wenBenHuaApi(ji) / wenBenHuaCuo(ji)         → 复制用的纯文本
 */
import { esc, shiJian, jieKou, fuZhi } from '../../开发者框架面板/脚本/KaiFaGongJu.js';
import { dingYueRiZhi, huoQuRiZhi, qingKongRiZhi } from '../../../../公共/脚本/KaiFaRiZhi.js';
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';

const CSS_URL = new URL('../外观/RiZhi.css', import.meta.url).href;
const LV_JING = { all: '全部', api: '请求', cuo: '错误' };

export function wenBenHuaApi(ji) {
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

export function wenBenHuaCuo(ji) {
    return [`[${shiJian(ji.时间)}] ${ji.来源}：${ji.信息}`, '--- 细节 ---', ji.细节 || '（无）'].join('\n');
}

/** 单条记录的一行（可展开）。kind: 'api' | 'cuo' */
export function huaJiLuHang(kind, ji, zhanKai) {
    const open = zhanKai.has(kind + ji.id);
    const chev = `<i class="fa-solid fa-chevron-down wdjg-rz-chev"></i>`;
    if (kind === 'api') {
        const cls = ji.是否成功 === null ? 'pending' : ji.是否成功 ? 'ok' : 'bad';
        const body = open
            ? `<div class="wdjg-rz-body">
                    ${jieKou('请求头（密钥已隐藏）', ji.请求头)}
                    ${jieKou('发出的请求体（完整）', ji.请求体)}
                    ${jieKou('返回内容（前一段）', ji.返回 || '（还没有返回）')}
                    <div class="wdjg-rz-foot"><button type="button" class="wdjg-dev-btn" data-act="copy-one" data-kind="api" data-id="${ji.id}"><i class="fa-regular fa-copy"></i> 复制这条</button></div>
               </div>`
            : '';
        return `
            <div class="wdjg-rz-item ${cls}">
                <button type="button" class="wdjg-rz-head" data-act="toggle" data-kind="api" data-id="${ji.id}">
                    <span class="wdjg-rz-kind">请求</span>
                    <span class="wdjg-rz-badge">${esc(ji.状态)}</span>
                    <span class="wdjg-rz-main"><b>${esc(ji.方法)}</b> ${esc(ji.地址)}</span>
                    <span class="wdjg-rz-meta">${esc(ji.来源)} · ${shiJian(ji.时间)}${ji.耗时 != null ? ` · ${ji.耗时} ms` : ''}</span>
                    ${chev}
                </button>
                ${body}
            </div>`;
    }
    const body = open
        ? `<div class="wdjg-rz-body">
                ${jieKou('细节', ji.细节)}
                <div class="wdjg-rz-foot"><button type="button" class="wdjg-dev-btn" data-act="copy-one" data-kind="cuo" data-id="${ji.id}"><i class="fa-regular fa-copy"></i> 复制这条</button></div>
           </div>`
        : '';
    return `
        <div class="wdjg-rz-item bad">
            <button type="button" class="wdjg-rz-head" data-act="toggle" data-kind="cuo" data-id="${ji.id}">
                <span class="wdjg-rz-kind wdjg-rz-kind-bad">错误</span>
                <span class="wdjg-rz-badge">${esc(ji.来源)}</span>
                <span class="wdjg-rz-main">${esc(ji.信息)}</span>
                <span class="wdjg-rz-meta">${shiJian(ji.时间)}</span>
                ${chev}
            </button>
            ${body}
        </div>`;
}

/**
 * 给列表容器绑定展开 / 复制。
 * getItem(kind, id) → 记录；rerender() → 重画列表
 */
export function bangDingJiLuDianJi(container, zhanKai, getItem, rerender, toast) {
    const handler = async (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const kind = btn.dataset.kind;
        const id = Number(btn.dataset.id);
        if (btn.dataset.act === 'toggle') {
            const key = kind + id;
            if (zhanKai.has(key)) zhanKai.delete(key);
            else zhanKai.add(key);
            rerender();
        } else if (btn.dataset.act === 'copy-one') {
            const ji = getItem(kind, id);
            if (!ji) return;
            const ok = await fuZhi(kind === 'api' ? wenBenHuaApi(ji) : wenBenHuaCuo(ji));
            toast?.(ok ? '已复制这条记录' : '复制失败，请手动选中复制');
        }
    };
    container.addEventListener('click', handler);
    return () => container.removeEventListener('click', handler);
}

/**
 * 挂载一个类别的日志列表
 * @param {HTMLElement} container
 * @param {{leiBie:string, tip?:string, ctx?:{toast?:Function}}} opt
 */
export function mountRiZhi(container, opt) {
    const { leiBie, tip = '', ctx = {} } = opt;
    loadCss(CSS_URL);

    container.innerHTML = `
        <div class="wdjg-rz">
            <div class="wdjg-rz-tools">
                <div class="wdjg-rz-filters" data-role="filters"></div>
                <div class="wdjg-rz-tool-btns">
                    <button type="button" class="wdjg-dev-btn" data-act="copy"><i class="fa-regular fa-copy"></i> 复制全部</button>
                    <button type="button" class="wdjg-dev-btn" data-act="clear"><i class="fa-solid fa-trash-can"></i> 清空</button>
                </div>
            </div>
            ${tip ? `<div class="wdjg-rz-tip">${esc(tip)}</div>` : ''}
            <div class="wdjg-rz-list" data-role="list"></div>
        </div>`;

    const filtersEl = container.querySelector('[data-role="filters"]');
    const listEl = container.querySelector('[data-role="list"]');
    const zhanKai = new Set();
    let lv = 'all';
    let destroyed = false;
    let paiDui = null;

    /** 合并后的全部记录（最新在前） */
    function quanBu() {
        const { api, cuo } = huoQuRiZhi(leiBie);
        const hang = [
            ...api.map((ji) => ({ kind: 'api', ji })),
            ...cuo.map((ji) => ({ kind: 'cuo', ji })),
        ];
        hang.sort((a, b) => b.ji.id - a.ji.id);
        return hang;
    }

    function dangQian() {
        const all = quanBu();
        if (lv === 'all') return all;
        return all.filter((x) => x.kind === lv);
    }

    function getItem(kind, id) {
        const { api, cuo } = huoQuRiZhi(leiBie);
        return (kind === 'api' ? api : cuo).find((x) => x.id === id);
    }

    function renderFilters() {
        const { api, cuo } = huoQuRiZhi(leiBie);
        const counts = { all: api.length + cuo.length, api: api.length, cuo: cuo.length };
        filtersEl.innerHTML = Object.keys(LV_JING)
            .map(
                (k) =>
                    `<button type="button" class="wdjg-rz-filter ${k === lv ? 'active' : ''} ${k === 'cuo' && counts.cuo ? 'has-err' : ''}" data-lv="${k}">${LV_JING[k]} <span>${counts[k]}</span></button>`
            )
            .join('');
    }

    function renderList() {
        if (destroyed) return;
        const items = dangQian();
        if (!items.length) {
            const emp = lv === 'cuo' ? '这里还没有错误。' : lv === 'api' ? '还没有请求记录。' : '还没有记录。';
            listEl.innerHTML = `<div class="wdjg-dev-empty">${emp}</div>`;
            return;
        }
        listEl.innerHTML = items.map((x) => huaJiLuHang(x.kind, x.ji, zhanKai)).join('');
    }

    function refresh() {
        if (destroyed) return;
        renderFilters();
        renderList();
    }

    function paiDuiShuaXin() {
        if (paiDui || destroyed) return;
        paiDui = setTimeout(() => {
            paiDui = null;
            refresh();
        }, 120);
    }

    const quXiao = dingYueRiZhi(paiDuiShuaXin);
    const quXiaoDianJi = bangDingJiLuDianJi(listEl, zhanKai, getItem, renderList, ctx.toast);

    filtersEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-lv]');
        if (!btn) return;
        lv = btn.dataset.lv;
        refresh();
    });

    container.querySelector('[data-act="copy"]').addEventListener('click', async () => {
        const items = dangQian();
        if (!items.length) return ctx.toast?.('没有可复制的记录');
        const text = items
            .map((x) => (x.kind === 'api' ? wenBenHuaApi(x.ji) : wenBenHuaCuo(x.ji)))
            .join('\n\n==========\n\n');
        const ok = await fuZhi(text);
        ctx.toast?.(ok ? `已复制 ${items.length} 条` : '复制失败，请手动选中复制');
    });

    container.querySelector('[data-act="clear"]').addEventListener('click', () => {
        if (lv === 'all' || lv === 'api') qingKongRiZhi('api', leiBie);
        if (lv === 'all' || lv === 'cuo') qingKongRiZhi('cuo', leiBie);
        zhanKai.clear();
        refresh();
    });

    refresh();

    return {
        refresh,
        destroy() {
            destroyed = true;
            quXiao();
            quXiaoDianJi();
            clearTimeout(paiDui);
            paiDui = null;
            xieZaiCss(CSS_URL);
            container.innerHTML = '';
        },
    };
}

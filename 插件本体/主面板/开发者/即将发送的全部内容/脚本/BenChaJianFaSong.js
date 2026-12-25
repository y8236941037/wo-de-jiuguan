/**
 * BenChaJianFaSong.js — 「本插件 · 发送内容」签页（位置：插件本体/主面板/开发者/即将发送的全部内容/脚本/）
 *
 * 扫描本插件用到和连接着的 API，每个 API 一个按钮：
 *   · 语言 API（插件用，设置里保存的那一个）
 *   · 绘图 API（插件用，ComfyUI / SD 等）
 *   · 语音 API（还没接入）
 *   · 服务端插件（本机酒馆服务，/api/plugins/wo-de-jiuguan）
 *   · 酒馆聊天连接（酒馆自己聊天用的那一个；应用全局时会写进酒馆）
 *
 * 顶上列出每个外部地址用的端口；两个 API 用同一个地址:端口时标出冲突，
 * 方便以后接多个 API 时一眼看出哪里撞了。
 *
 * 点按钮 → 弹出详情：基本信息、即将发送的内容、最近一次实际发出的内容（来自日志），
 * 底下有「打开对应位置面板」按钮。
 *
 * 自动更新：新请求、新发送记录、酒馆改了预设/模型/连接（BianHuaJianCe）、
 * 以及本插件设置里 API 地址/模型/密钥的变化（自己比指纹，2 秒一轮）都会自动重扫，
 * 不用重开面板，也不用一直点「重新扫描」。工具条上显示上一次扫描的时间。
 *
 * 导出：mountBenChaJianFaSong(container, ctx) → { refresh, destroy }
 *   ctx: { getSettings, getStContext, openApiLib, goTab, popHost, toast }
 */
import { esc, kvBiao, jieKou, daKaiDanChuang } from '../../开发者框架面板/脚本/KaiFaGongJu.js';
import { huoQuRiZhi, dingYueRiZhi } from '../../../../公共/脚本/KaiFaRiZhi.js';
import { huoQuFaSongJiLu, dingYueFaSongJiLu } from '../../../../公共/开发者监测/脚本/ZhuJiuGuanFaSong.js';
import { dingYueBianHua } from '../../../../公共/开发者监测/脚本/BianHuaJianCe.js';
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';

const CSS_URL = new URL('../外观/FaSong.css', import.meta.url).href;
const FU_WU_LU_JING = '/api/plugins/wo-de-jiuguan';

/** 解析地址 → { host, port }；解析不了返回空 */
function jieXiDiZhi(wangZhi) {
    if (!wangZhi) return null;
    try {
        const u = new URL(wangZhi, location.href);
        const port = u.port || (u.protocol === 'https:' ? '443' : '80');
        return { host: u.hostname, port, origin: u.origin, pathname: u.pathname };
    } catch {
        return null;
    }
}

/** 最近一条来自指定来源的请求记录 */
function zuiJinJiLu(names) {
    const { api } = huoQuRiZhi('本插件');
    return api.find((x) => names.includes(x.来源)) || null;
}

function jieGuoWenZi(ji) {
    if (!ji) return { text: '无记录', tone: 'none' };
    if (ji.是否成功 === null) return { text: '发送中', tone: 'pending' };
    return ji.是否成功 ? { text: '最近成功', tone: 'ok' } : { text: '最近失败', tone: 'bad' };
}

/** 扫描本插件连接的全部 API（只读，不发请求） */
function saoMiao(ctx) {
    const s = ctx.getSettings?.() || {};
    const st = ctx.getStContext?.() || {};
    const oai = st.chatCompletionSettings || {};
    const yy = s.api || {};
    const ht = s.huiTuApi || {};

    const yyUrl = yy.wangZhi ? String(yy.wangZhi).replace(/\/+$/, '') + '/chat/completions' : '';
    const htUrl = ht.wangZhi ? String(ht.wangZhi).replace(/\/+$/, '') : '';
    const rp = oai.reverse_proxy || '';
    const source = oai.chat_completion_source || '';

    const list = [
        {
            id: 'yuyan',
            ming: '语言 API',
            xiaoMing: '插件用 · 设置里保存的那一个',
            leiXing: '语言 API（兼容 OpenAI）',
            endpoint: yyUrl,
            moXing: yy.moXing || '',
            miYao: !!yy.miYao,
            panel: 'yuyan',
            yuanLai: ['语言API'],
            status: !yyUrl ? ['未配置', 'none'] : !yy.moXing ? ['缺模型名', 'warn'] : ['已配置', 'ok'],
        },
        {
            id: 'huitu',
            ming: '绘图 API',
            xiaoMing: '插件用 · 出图',
            leiXing: ht.leiXing || '绘图服务',
            endpoint: htUrl,
            moXing: ht.moXing || '',
            miYao: !!ht.miYao,
            panel: 'local',
            yuanLai: ['绘图API'],
            status: !htUrl ? ['未配置', 'none'] : !ht.moXing ? ['缺模型名', 'warn'] : ['已配置', 'ok'],
        },
        {
            id: 'yuyin',
            ming: '语音 API',
            xiaoMing: '还没接入',
            leiXing: '语音',
            endpoint: '',
            moXing: '',
            miYao: false,
            panel: null,
            yuanLai: [],
            status: ['未接入', 'off'],
        },
        {
            id: 'fuwu',
            ming: '服务端插件',
            xiaoMing: '本机酒馆服务',
            leiXing: '本机',
            endpoint: location.origin + FU_WU_LU_JING,
            moXing: '',
            miYao: false,
            local: true,
            panel: null,
            yuanLai: ['服务端插件', '服务端诊断'],
            status: ['本机', 'ok'],
        },
        {
            id: 'jiulian',
            ming: '酒馆聊天连接',
            xiaoMing: '酒馆自己聊天用 · 应用全局时写入',
            leiXing: source ? `酒馆 · ${source}` : '酒馆',
            endpoint: rp,
            moXing: oai.openai_model || '',
            miYao: false,
            panel: null,
            goTab: '主酒馆',
            yuanLai: [],
            status: source ? ['已连接', 'ok'] : ['未设置', 'warn'],
        },
    ];

    for (const e of list) {
        const di = jieXiDiZhi(e.endpoint);
        e.host = di?.host || '';
        e.port = di?.port || '';
        e.key = di && !e.local ? `${di.host}:${di.port}` : '';
        e.showAddr = e.local ? '本机 · ' + FU_WU_LU_JING : e.endpoint || (source ? `（${source} 的默认地址）` : '');
        e.conflicts = [];
        e.last = jieGuoWenZi(e.yuanLai.length ? zuiJinJiLu(e.yuanLai) : null);
        if (e.id === 'jiulian') {
            const snap = huoQuFaSongJiLu()[0];
            e.last = snap ? { text: '有记录', tone: 'ok' } : { text: '无记录', tone: 'none' };
        }
    }

    // 端口冲突：只看外部地址；同一 地址:端口 被两个以上 API 用到就标出
    const zuDuiHao = new Map();
    for (const e of list) {
        if (!e.key) continue;
        if (!zuDuiHao.has(e.key)) zuDuiHao.set(e.key, []);
        zuDuiHao.get(e.key).push(e);
    }
    const chongTu = [];
    for (const [key, arr] of zuDuiHao) {
        if (arr.length < 2) continue;
        chongTu.push({ key, arr });
        for (const e of arr) e.conflicts = arr.filter((x) => x !== e).map((x) => x.ming);
    }
    return { list, chongTu };
}

/**
 * 本插件自己的设置指纹（语言/绘图/语音 API 的地址、模型、有没有填密钥）。
 * 改这些是插件内部的事，酒馆不会发事件，所以只能自己隔一会儿比一次。
 * 只取会影响连接结果的字段，密钥本身不进指纹。
 */
function sheZhiZhiWen(ctx) {
    const s = ctx.getSettings?.() || {};
    const st = ctx.getStContext?.() || {};
    const oai = st.chatCompletionSettings || {};
    const t = (x) => (x === undefined || x === null ? '' : String(x));
    return [
        t(s.api?.wangZhi), t(s.api?.moXing), s.api?.miYao ? 1 : 0,
        t(s.huiTuApi?.wangZhi), t(s.huiTuApi?.leiXing), t(s.huiTuApi?.moXing), s.huiTuApi?.miYao ? 1 : 0,
        t(oai.chat_completion_source), t(oai.reverse_proxy),
    ].join('');
}

function jiLuZhuangTai(e) {
    return `<span class="wdjg-fs-tag ${e.status[1]}">${esc(e.status[0])}</span>`;
}

function xiangQingHtml(e) {
    const rows = [
        ['用途', e.xiaoMing],
        ['类型', e.leiXing],
        ['地址', e.showAddr || '（未填）'],
        ['端口', e.port ? `${e.port}` : e.local ? '与酒馆同一个端口' : '—'],
        ['模型', e.moXing || '（未填）'],
        ['密钥', e.miYao ? '已设置（这里不显示内容）' : '未设置'],
        ['状态', e.status[0]],
        ['最近一次', e.last.text],
    ];
    if (e.conflicts.length) rows.push(['端口冲突', `与 ${e.conflicts.join('、')} 用同一个地址和端口`]);

    let sendHtml = '';
    if (e.id === 'yuyan') {
        const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
        if (e.miYao) headers.Authorization = 'Bearer （已隐藏）';
        const body = { model: e.moXing || '（未填模型）', messages: [{ role: 'user', content: '你好' }] };
        sendHtml = `
            <p class="wdjg-fs-note-in">插件里直接调用语言 API 的只有「测试模型」按钮。下面是它发出的内容：</p>
            ${jieKou('请求地址', `POST ${e.endpoint || '（未填网址）'}`)}
            ${jieKou('请求头（密钥已隐藏）', JSON.stringify(headers, null, 2))}
            ${jieKou('请求体', JSON.stringify(body, null, 2))}`;
    } else if (e.id === 'huitu') {
        sendHtml = `
            <p class="wdjg-fs-note-in">绘图请求在出图时才拼好（ComfyUI 工作流等），没法提前看到完整内容。下面是最近一次实际发出的。</p>`;
    } else if (e.id === 'fuwu') {
        sendHtml = `
            <p class="wdjg-fs-note-in">检查服务端时发出的请求如下。物品、方案库等其他接口由各自的面板发出，发出记录在「本插件 · 日志」里。</p>
            ${jieKou('请求地址', `GET ${location.origin}${FU_WU_LU_JING}/ping`)}`;
    } else if (e.id === 'yuyin') {
        sendHtml = `<p class="wdjg-fs-note-in">语音 API 还没有接入插件，目前不会发出任何请求。</p>`;
    } else if (e.id === 'jiulian') {
        const snap = huoQuFaSongJiLu()[0];
        sendHtml = snap
            ? `<p class="wdjg-fs-note-in">酒馆聊天时发出的请求，由酒馆在你发消息时发出。最近一次：</p>
               ${kvBiao([
                   ['时间', new Date(snap.时间).toLocaleString('zh-CN', { hour12: false })],
                   ['类型', snap.类型],
                   ['模型', snap.模型 || '（未知）'],
                   ['聊天消息', Array.isArray(snap.聊天消息) ? `${snap.聊天消息.length} 条` : snap.文本提示 ? '文本提示词' : '—'],
               ])}`
            : `<p class="wdjg-fs-note-in">还没有在酒馆里发过聊天。发一条消息后，这里会显示最近一次的概要，完整内容在「主酒馆 · 即将发送的内容」里。</p>`;
    }

    let lastHtml = '';
    const names = e.yuanLai;
    if (names.length) {
        const ji = zuiJinJiLu(names);
        lastHtml = ji
            ? `<div class="wdjg-fs-sec-title">最近一次实际发出的（来自日志）</div>
               ${kvBiao([
                   ['时间', new Date(ji.时间).toLocaleString('zh-CN', { hour12: false })],
                   ['请求', `${ji.方法} ${ji.地址}`],
                   ['状态', ji.状态],
                   ['耗时', ji.耗时 != null ? ji.耗时 + ' ms' : '—'],
               ])}
               ${jieKou('请求头（密钥已隐藏）', ji.请求头)}
               ${jieKou('发出的请求体（完整）', ji.请求体)}
               ${jieKou('返回内容（前一段）', ji.返回 || '（还没有返回）')}`
            : `<div class="wdjg-fs-sec-title">最近一次实际发出的（来自日志）</div><p class="wdjg-fs-note-in">还没有发出过请求。</p>`;
    }

    const btns = [];
    if (e.panel) btns.push(`<button type="button" class="wdjg-dev-btn wdjg-dev-btn-gold" data-dlg-act="open"><i class="fa-solid fa-arrow-up-right-from-square"></i> 打开对应位置面板</button>`);
    if (e.goTab) btns.push(`<button type="button" class="wdjg-dev-btn wdjg-dev-btn-gold" data-dlg-act="goTab"><i class="fa-solid fa-arrow-up-right-from-square"></i> 查看「${esc(e.goTab)}」的发送内容</button>`);
    if (e.id === 'fuwu') btns.push(`<button type="button" class="wdjg-dev-btn wdjg-dev-btn-gold" data-dlg-act="goTab"><i class="fa-solid fa-arrow-up-right-from-square"></i> 查看本插件日志</button>`);

    return {
        html: `
            <div class="wdjg-fs-sec-title">基本信息</div>
            ${kvBiao(rows)}
            <div class="wdjg-fs-sec-title">即将发送的内容</div>
            ${sendHtml}
            ${lastHtml}
            <div class="wdjg-fs-dlg-foot">${btns.join('')}</div>`,
        btns,
    };
}

export function mountBenChaJianFaSong(container, ctx = {}) {
    loadCss(CSS_URL);
    container.innerHTML = `
        <div class="wdjg-fs wdjg-fs-ben">
            <div class="wdjg-fs-toolbar">
                <div class="wdjg-fs-sum" data-role="sum"></div>
                <span class="wdjg-fs-auto" data-role="auto"><i class="fa-solid fa-rotate"></i> 自动更新中</span>
                <button type="button" class="wdjg-dev-btn" data-act="rescan"><i class="fa-solid fa-rotate"></i> 重新扫描</button>
            </div>
            <div class="wdjg-fs-ports" data-role="ports"></div>
            <div class="wdjg-fs-grid" data-role="grid"></div>
            <div class="wdjg-fs-note">点一个 API，看它即将发送的内容和最近一次实际发出的内容。这里只读取配置和记录，不会替你发请求。</div>
        </div>`;

    const sumEl = container.querySelector('[data-role="sum"]');
    const autoEl = container.querySelector('[data-role="auto"]');
    const portsEl = container.querySelector('[data-role="ports"]');
    const gridEl = container.querySelector('[data-role="grid"]');
    let scan = { list: [], chongTu: [] };
    let destroyed = false;
    let paiDui = null;
    let saoMiaoShi = 0;
    let zhiWen = '';
    let lunXun = null;

    function render() {
        if (destroyed) return;
        scan = saoMiao(ctx);
        zhiWen = sheZhiZhiWen(ctx);
        saoMiaoShi = Date.now();
        if (autoEl) {
            autoEl.innerHTML = `<i class="fa-solid fa-rotate"></i> 自动更新中 · ${new Date(saoMiaoShi).toLocaleTimeString('zh-CN', { hour12: false })}`;
        }
        const n = scan.list.filter((e) => !e.local && e.id !== 'yuyin').length;
        const bad = scan.chongTu.length;
        sumEl.innerHTML = `共 ${scan.list.length} 个 API　·　外部地址 ${n} 个　·　${bad ? `<span class="wdjg-fs-warn-txt">${bad} 处端口冲突</span>` : '没有端口冲突'}`;

        const ext = scan.chongTu.length
            ? scan.chongTu
                  .map(
                      (c) =>
                          `<div class="wdjg-fs-port-row warn"><b>${esc(c.key)}</b> 被 ${c.arr.map((x) => esc(x.ming)).join('、')} 同时使用，请确认它们是不是要连同一个服务</div>`
                  )
                  .join('')
            : '';
        const usedPorts = scan.list
            .filter((e) => e.key)
            .map((e) => `<span class="wdjg-fs-port-chip ${e.conflicts.length ? 'warn' : ''}">${esc(e.ming)} · ${esc(e.key)}</span>`)
            .join('');
        const localRow = `<div class="wdjg-fs-port-row ok">服务端插件走本机酒馆的端口（${esc(location.port || '—')}），与酒馆本身同一个端口，正常。</div>`;
        portsEl.innerHTML = `
            <div class="wdjg-fs-sec-title">用到的端口</div>
            ${usedPorts ? `<div class="wdjg-fs-chips">${usedPorts}</div>` : '<div class="wdjg-dev-empty">还没有配置外部地址。</div>'}
            ${ext || (usedPorts ? '<div class="wdjg-fs-port-row ok">外部地址的端口互不相同，没有冲突。</div>' : '')}
            ${localRow}`;

        gridEl.innerHTML = scan.list
            .map(
                (e) => `
                <button type="button" class="wdjg-fs-card ${e.conflicts.length ? 'has-conflict' : ''} ${e.status[1]}" data-id="${e.id}">
                    <div class="wdjg-fs-card-top">
                        <span class="wdjg-fs-card-title">${esc(e.ming)}</span>
                        ${jiLuZhuangTai(e)}
                    </div>
                    <div class="wdjg-fs-card-sub">${esc(e.xiaoMing)}</div>
                    <div class="wdjg-fs-card-line">${esc(e.leiXing)}</div>
                    <div class="wdjg-fs-card-line mono">${esc(e.key || (e.local ? '本机' : '—'))}${e.moXing ? ' · ' + esc(e.moXing) : ''}</div>
                    <div class="wdjg-fs-card-foot">
                        <span class="wdjg-fs-tag ${e.last.tone}">${esc(e.last.text)}</span>
                        ${e.conflicts.length ? '<span class="wdjg-fs-tag warn">端口冲突</span>' : ''}
                    </div>
                </button>`
            )
            .join('');
    }

    function openDetail(id) {
        const e = scan.list.find((x) => x.id === id);
        if (!e) return;
        const { html } = xiangQingHtml(e);
        daKaiDanChuang(ctx.popHost || container, {
            title: e.ming,
            sub: e.showAddr,
            html,
            onRender(dialog, close) {
                dialog.querySelector('[data-dlg-act="open"]')?.addEventListener('click', () => {
                    close();
                    if (e.panel) ctx.openApiLib?.(e.panel);
                });
                dialog.querySelector('[data-dlg-act="goTab"]')?.addEventListener('click', () => {
                    close();
                    ctx.goTab?.(e.goTab || '本插件');
                });
            },
        });
    }

    gridEl.addEventListener('click', (e) => {
        const card = e.target.closest('[data-id]');
        if (card) openDetail(card.dataset.id);
    });
    container.querySelector('[data-act="rescan"]').addEventListener('click', () => render());

    // 有新请求或新快照时刷新状态（合并短时间内的多次变化）
    const schedule = () => {
        if (paiDui || destroyed) return;
        paiDui = setTimeout(() => {
            paiDui = null;
            render();
        }, 150);
    };
    const quXiaoRiZhi = dingYueRiZhi(schedule);
    const quXiaoFaSong = dingYueFaSongJiLu(schedule);
    // 酒馆那边换了预设 / 模型 / 连接 → 「酒馆聊天连接」那张卡要跟着变
    const quXiaoBianHua = dingYueBianHua(schedule);
    // 本插件设置里改了 API 地址、模型、密钥 → 酒馆不会发事件，只能自己比指纹
    lunXun = setInterval(() => {
        if (destroyed) return;
        try {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            if (sheZhiZhiWen(ctx) !== zhiWen) schedule();
        } catch {
            /* 读设置出错等下一轮 */
        }
    }, 2000);

    render();

    return {
        refresh: render,
        destroy() {
            destroyed = true;
            quXiaoRiZhi();
            quXiaoFaSong();
            quXiaoBianHua();
            clearInterval(lunXun);
            lunXun = null;
            clearTimeout(paiDui);
            paiDui = null;
            xieZaiCss(CSS_URL);
            container.innerHTML = '';
        },
    };
}

/**
 * ZhuJiuGuanFaSongShiTu.js — 「主酒馆 · 即将发送的内容」查看器（位置：插件本体/主面板/开发者/即将发送的全部内容/脚本/）
 *
 * 数据来自 插件本体/公共/开发者监测/脚本/ZhuJiuGuanFaSong.js（酒馆每次发请求前记下的快照）。
 *
 * 版面（沿用 v0.4.16 的样子，只是让它会自己更新）：
 *   · 预演：点「按当前设置预演」或开着「自动预演」，让酒馆走一遍拼提示词的流程（generate dryRun，
 *     不发请求、不出消息、不动聊天），拿回来的就是「现在发会发什么」——换预设、换模型、聊天变长，
 *     内容自己跟上。这才是这个面板该显示的东西，不是把预设名复述一遍。
 *   · 真实记录：每次生成记一条，是「实际发出去的内容」，不会被预演覆盖。
 *   · 顶部：选一次发送记录（默认最新），下面一行概要（类型、模型、消息数、世界书数、字符数）
 *   · 左边一列导航，一次只看一块：
 *       聊天内容   发给 API 的消息列表（系统提示、上下文、聊天记录都在这里），每条可以折叠
 *       激活的世界书 这次被触发的世界书条目，按书分组
 *       预设       用的哪个预设（它决定提示词怎么排）
 *       上下文     角色、人设、聊天长度、扩展注入的提示
 *       请求参数   模型、温度等参数（不含消息正文）
 *       原始请求   发出去的完整请求体（已脱敏）
 *   · 右边只显示当前这一块，内容多的地方都是可折叠的，不会挤成一团
 *
 * 导出：mountZhuJiuGuanFaSongShiTu(container, ctx) → { refresh, destroy }
 */
import { esc, kvBiao, fuZhi } from '../../开发者框架面板/脚本/KaiFaGongJu.js';
import {
    huoQuFaSongJiLu,
    dingYueFaSongJiLu,
    qingKongFaSongJiLu,
    yuYanFaSong,
    shiFouZaiYuYan,
} from '../../../../公共/开发者监测/脚本/ZhuJiuGuanFaSong.js';
import { dingYueBianHua, huoQuBianHuaShiJian } from '../../../../公共/开发者监测/脚本/BianHuaJianCe.js';
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';

const CSS_URL = new URL('../外观/FaSong.css', import.meta.url).href;
const YU_YAN_GE = 2500; // 两次预演之间的最小间隔：预演要走一遍世界书扫描和拼提示词，别连着刷屏

const JIAO_SE_MING = { system: '系统', user: '用户', assistant: '助手', tool: '工具' };
const DAO_HANG = [
    { id: 'liao', ming: '聊天内容', tip: '发给 API 的消息列表：系统提示、上下文、聊天记录都在这里' },
    { id: 'shijie', ming: '激活的世界书', tip: '这次被触发的世界书条目' },
    { id: 'yushe', ming: '预设', tip: '用的哪个预设（决定提示词怎么排）' },
    { id: 'shangxia', ming: '上下文', tip: '角色、人设、聊天长度、扩展注入的提示' },
    { id: 'canshu', ming: '请求参数', tip: '模型、温度等参数（不含消息正文）' },
    { id: 'yuanshi', ming: '原始请求', tip: '发出去的完整请求体（已脱敏）' },
];

function shiJianWen(t) {
    return t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '';
}

/** 消息内容转成文字（多模态的数组直接用 JSON 显示） */
function neiRongWen(c) {
    if (c === undefined || c === null) return '';
    if (typeof c === 'string') return c;
    try {
        return JSON.stringify(c, null, 2);
    } catch {
        return String(c);
    }
}

function preview(s, n = 60) {
    const one = String(s || '').replace(/\s+/g, ' ').trim();
    return one.length > n ? one.slice(0, n) + '…' : one || '（空）';
}

function chaFen(snap) {
    const liao = Array.isArray(snap.聊天消息) ? snap.聊天消息 : [];
    const shijie = snap.世界书 || [];
    const zi = liao.reduce((n, m) => n + neiRongWen(m?.content).length, 0) + (snap.文本提示 || '').length;
    return { liao, shijie, zi };
}

function liaoHtml(snap) {
    const { liao, zi } = chaFen(snap);
    if (liao.length) {
        const msgs = liao
            .map((m, i) => {
                const role = String(m?.role || 'unknown');
                const text = neiRongWen(m?.content);
                return `
                <details class="wdjg-fs-msg role-${esc(role)}" ${i === 0 ? 'open' : ''}>
                    <summary>
                        <span class="wdjg-fs-msg-no">${i + 1}</span>
                        <span class="wdjg-fs-role">${esc(JIAO_SE_MING[role] || role)}</span>
                        ${m?.name ? `<span class="wdjg-fs-msg-name">${esc(m.name)}</span>` : ''}
                        <span class="wdjg-fs-msg-len">${text.length} 字</span>
                        <span class="wdjg-fs-msg-prev">${esc(preview(text))}</span>
                    </summary>
                    <pre class="wdjg-fs-pre">${esc(text || '（空）')}</pre>
                </details>`;
            })
            .join('');
        return `
            <div class="wdjg-fs-pane-head">
                <div>共 ${liao.length} 条消息 · 约 ${zi} 字符</div>
                <div class="wdjg-fs-pane-tools">
                    <button type="button" class="wdjg-dev-btn" data-act="expand"><i class="fa-solid fa-angles-down"></i> 全部展开</button>
                    <button type="button" class="wdjg-dev-btn" data-act="collapse"><i class="fa-solid fa-angles-up"></i> 全部收起</button>
                </div>
            </div>
            <div class="wdjg-fs-msgs">${msgs}</div>`;
    }
    if (snap.文本提示) {
        return `
            <div class="wdjg-fs-pane-head"><div>文本补全：完整提示词 · 约 ${snap.文本提示.length} 字符</div></div>
            <details class="wdjg-fs-msg" open>
                <summary><span class="wdjg-fs-role">完整提示词</span><span class="wdjg-fs-msg-prev">${esc(preview(snap.文本提示, 80))}</span></summary>
                <pre class="wdjg-fs-pre">${esc(snap.文本提示)}</pre>
            </details>`;
    }
    return `<div class="wdjg-dev-empty">这次没有记录到聊天内容。</div>`;
}

function shiJieHtml(snap) {
    const { shijie } = chaFen(snap);
    if (!shijie.length) return `<div class="wdjg-dev-empty">这次没有激活的世界书条目。</div>`;
    const zu = new Map();
    for (const e of shijie) {
        const k = e.世界书 || '（未归属）';
        if (!zu.has(k)) zu.set(k, []);
        zu.get(k).push(e);
    }
    return [...zu.entries()]
        .map(
            ([shu, arr]) => `
            <div class="wdjg-fs-group">
                <div class="wdjg-fs-group-title">${esc(shu)} <span>${arr.length} 条</span></div>
                ${arr
                    .map(
                        (e) => `
                    <details class="wdjg-fs-msg">
                        <summary>
                            <span class="wdjg-fs-role">${esc(e.名字)}</span>
                            ${e.关键词 ? `<span class="wdjg-fs-msg-name">${esc(e.关键词)}</span>` : ''}
                            <span class="wdjg-fs-msg-prev">${e.顺序 != null ? '顺序 ' + esc(e.顺序) : ''}${e.位置 != null ? ' · 位置 ' + esc(e.位置) : ''}${e.截断 ? ' · 内容已截断' : ''}</span>
                        </summary>
                        <pre class="wdjg-fs-pre">${esc(e.内容 || '（空）')}</pre>
                    </details>`
                    )
                    .join('')}
            </div>`
        )
        .join('');
}

function yuSheHtml(snap) {
    const y = snap.预设 || {};
    return `
        <p class="wdjg-fs-note-in">预设决定提示词里各段内容怎么排、用哪些系统指令。它的具体内容已经合并进「聊天内容」里。</p>
        ${kvBiao([
            ['预设名', y.名字 || '（未知）'],
            ['类型', y.类型 || '（未知）'],
            ['连接来源', y.来源 || snap.来源 || '（未知）'],
            ['模型', snap.模型 || '（未知）'],
        ])}`;
}

function shangXiaHtml(snap) {
    const s = snap.上下文 || {};
    const liao = Array.isArray(snap.聊天消息) ? snap.聊天消息.length : null;
    const kuo = Array.isArray(s.扩展注入) ? s.扩展注入 : [];
    return `
        ${kvBiao([
            ['角色', s.角色 || '（无）'],
            ['用户人设', s.用户人设 || '（无）'],
            ['聊天消息数（酒馆里的全部）', s.聊天消息数 ?? '（未知）'],
            ['本次发出的消息数', liao ?? '（纯文本补全）'],
            ['最大上下文', s.最大上下文 ?? '（未知）'],
        ])}
        <div class="wdjg-fs-sec-title">扩展注入的提示（${kuo.length} 段）</div>
        ${
            kuo.length
                ? kuo
                      .map(
                          (k) => `
                <details class="wdjg-fs-msg">
                    <summary>
                        <span class="wdjg-fs-role">${esc(k.名字)}</span>
                        <span class="wdjg-fs-msg-prev">${k.位置 != null ? '位置 ' + esc(k.位置) : ''}${k.深度 != null ? ' · 深度 ' + esc(k.深度) : ''}</span>
                    </summary>
                    <pre class="wdjg-fs-pre">${esc(k.内容 || '（空）')}</pre>
                </details>`
                      )
                      .join('')
                : '<div class="wdjg-dev-empty">这次没有扩展注入的提示。</div>'
        }`;
}

function canShuHtml(snap) {
    const c = snap.请求参数 || {};
    const rows = Object.entries(c).map(([k, v]) => [k, typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)]);
    if (!rows.length) return `<div class="wdjg-dev-empty">没有额外的请求参数。</div>`;
    return kvBiao(rows);
}

function yuanShiHtml(snap) {
    return `
        <div class="wdjg-fs-pane-head">
            <div>${snap.截断 ? '内容太长，已截断显示。' : '完整请求体（密钥已隐藏）。'}</div>
            <div class="wdjg-fs-pane-tools">
                <button type="button" class="wdjg-dev-btn" data-act="copy-raw"><i class="fa-regular fa-copy"></i> 复制</button>
            </div>
        </div>
        <pre class="wdjg-fs-pre wdjg-fs-pre-big">${esc(snap.原始请求 || '（空）')}</pre>`;
}

function gaiYaoHtml(snap) {
    const { liao, shijie, zi } = chaFen(snap);
    const chip = (t, v) => `<span class="wdjg-fs-chip-kv"><i>${esc(t)}</i>${esc(v)}</span>`;
    return [
        snap.预演 ? `<span class="wdjg-fs-chip-kv yuyan"><i>这一条是</i>按当前设置预演，还没发出去</span>` : '',
        chip('类型', snap.类型),
        chip('模型', snap.模型 || '（未知）'),
        chip('消息', liao.length ? `${liao.length} 条` : '纯文本'),
        chip('世界书', `${shijie.length} 条`),
        chip('字符数', String(zi)),
    ].join('');
}

export function mountZhuJiuGuanFaSongShiTu(container, ctx = {}) {
    loadCss(CSS_URL);
    container.innerHTML = `
        <div class="wdjg-fs wdjg-fs-zhu">
            <div class="wdjg-fs-bar">
                <label class="wdjg-fs-bar-label">发送记录</label>
                <select class="wdjg-fs-select" data-role="pick"></select>
                <div class="wdjg-fs-bar-tools">
                    <button type="button" class="wdjg-dev-btn" data-act="yuyan"><i class="fa-solid fa-flask"></i> 按当前设置预演</button>
                    <label class="wdjg-fs-check" title="酒馆里的设置一变就自动重跑一次预演（只拼提示词，不会发请求）">
                        <input type="checkbox" data-role="auto" checked /> 自动预演
                    </label>
                    <button type="button" class="wdjg-dev-btn" data-act="refresh"><i class="fa-solid fa-rotate"></i> 刷新</button>
                    <button type="button" class="wdjg-dev-btn" data-act="clear"><i class="fa-solid fa-trash-can"></i> 清空</button>
                </div>
            </div>
            <div class="wdjg-fs-yuyan" data-role="ystat"></div>
            <div class="wdjg-fs-stats" data-role="stats"></div>
            <div class="wdjg-fs-layout" data-role="layout">
                <nav class="wdjg-fs-nav" data-role="nav"></nav>
                <section class="wdjg-fs-pane" data-role="pane"></section>
            </div>
        </div>`;

    const ystatEl = container.querySelector('[data-role="ystat"]');
    const autoEl = container.querySelector('[data-role="auto"]');
    const pickEl = container.querySelector('[data-role="pick"]');
    const statsEl = container.querySelector('[data-role="stats"]');
    const navEl = container.querySelector('[data-role="nav"]');
    const paneEl = container.querySelector('[data-role="pane"]');
    const layoutEl = container.querySelector('[data-role="layout"]');

    let sec = 'liao';
    let pickId = null; // 选中的记录 id；null 表示最新
    let destroyed = false;
    let paiDui = null;
    let ziDong = true; // 自动预演：设置一变自己重拼，面板才算「实时更新」
    let yuYanZaiPao = false;
    let yuYanCuo = '';
    let shangCiYuYan = 0;
    let dengPai = null; // 排队等节流的定时器

    function list() {
        return huoQuFaSongJiLu();
    }

    function curSnap() {
        const all = list();
        if (!all.length) return null;
        if (pickId == null) return all[0];
        return all.find((x) => x.id === pickId) || all[0];
    }

    function renderPick(all, cur) {
        pickEl.innerHTML = all
            .map(
                (s) =>
                    `<option value="${s.id}" ${cur && s.id === cur.id ? 'selected' : ''}>${s.预演 ? '【预演】' : ''}${esc(shiJianWen(s.时间))} · ${esc(s.类型)} · ${esc(s.模型 || '未知模型')}${s.预设?.名字 ? ' · 预设 ' + esc(s.预设.名字) : ''}</option>`
            )
            .join('');
    }

    function renderNav(cur) {
        navEl.innerHTML = DAO_HANG.map((d) => {
            let badge = '';
            if (cur) {
                if (d.id === 'liao') badge = chaFen(cur).liao.length || (cur.文本提示 ? 1 : 0);
                if (d.id === 'shijie') badge = chaFen(cur).shijie.length;
            }
            return `<button type="button" class="wdjg-fs-nav-item ${d.id === sec ? 'active' : ''}" data-sec="${d.id}" title="${esc(d.tip)}">
                <span>${esc(d.ming)}</span>${badge !== '' && (d.id === 'liao' || d.id === 'shijie') ? `<em>${badge}</em>` : ''}
            </button>`;
        }).join('');
    }

    function renderPane(cur) {
        if (!cur) {
            paneEl.innerHTML = `<div class="wdjg-dev-empty">还没有内容。点上面的「按当前设置预演」，就会按现在的预设、聊天和世界书把即将发送的内容拼出来给你看（只拼，不发请求）。</div>`;
            return;
        }
        const fn = {
            liao: liaoHtml,
            shijie: shiJieHtml,
            yushe: yuSheHtml,
            shangxia: shangXiaHtml,
            canshu: canShuHtml,
            yuanshi: yuanShiHtml,
        }[sec];
        paneEl.innerHTML = `<div class="wdjg-fs-pane-inner">${fn(cur)}</div>`;
    }

    /** 预演结果是否已经过期：上次预演之后酒馆那边又改过东西 */
    function yuYanGuoQi(cur) {
        if (!cur?.预演) return false;
        return huoQuBianHuaShiJian() > cur.时间;
    }

    function renderYstat(cur) {
        if (!ystatEl) return;
        if (shiFouZaiYuYan()) {
            ystatEl.innerHTML = `<span class="wdjg-fs-yuyan-run"><i class="fa-solid fa-spinner"></i> 正在按当前设置拼内容…（不发请求）</span>`;
            return;
        }
        if (yuYanCuo) {
            ystatEl.innerHTML = `<span class="wdjg-fs-drift"><i class="fa-solid fa-triangle-exclamation"></i> 预演没成：${esc(yuYanCuo)}</span>`;
            return;
        }
        if (cur?.预演) {
            const guo = yuYanGuoQi(cur);
            ystatEl.innerHTML = `<span class="wdjg-fs-yuyan-ok"><i class="fa-solid fa-circle-check"></i> 预演于 ${esc(shiJianWen(cur.时间))}</span>${guo ? '<span class="wdjg-fs-drift-inline"> · 之后设置又变了，这点「按当前设置预演」重拼</span>' : ''}`;
            return;
        }
        ystatEl.innerHTML = `<span class="wdjg-fs-yuyan-idle">还没预演过。下面显示的是上次生成时实际发出的内容。</span>`;
    }

    function render() {
        if (destroyed) return;
        const all = list();
        const cur = curSnap();
        renderYstat(cur);
        layoutEl.style.display = all.length ? '' : 'none';
        if (!all.length) {
            pickEl.innerHTML = '<option>（还没有内容）</option>';
            statsEl.innerHTML = '';
            navEl.innerHTML = '';
            renderPane(null);
            return;
        }
        renderPick(all, cur);
        statsEl.innerHTML = gaiYaoHtml(cur);
        renderNav(cur);
        renderPane(cur);
    }

    function schedule() {
        if (paiDui || destroyed) return;
        paiDui = setTimeout(() => {
            paiDui = null;
            render();
        }, 150);
    }

    pickEl.addEventListener('change', () => {
        pickId = Number(pickEl.value);
        render();
    });

    navEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-sec]');
        if (!b) return;
        sec = b.dataset.sec;
        render();
    });

    paneEl.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        if (b.dataset.act === 'expand' || b.dataset.act === 'collapse') {
            const open = b.dataset.act === 'expand';
            paneEl.querySelectorAll('details').forEach((d) => (d.open = open));
        } else if (b.dataset.act === 'copy-raw') {
            const cur = curSnap();
            const ok = cur && (await fuZhi(cur.原始请求 || ''));
            ctx.toast?.(ok ? '已复制原始请求' : '复制失败，请手动选中复制');
        }
    });

    async function yuYan() {
        if (yuYanZaiPao || destroyed) return;
        yuYanZaiPao = true;
        yuYanCuo = '';
        render();
        let r;
        try {
            r = await yuYanFaSong(ctx.getStContext);
        } catch (err) {
            r = { ok: false, cuo: err?.message || String(err) };
        }
        if (destroyed) return;
        yuYanZaiPao = false;
        shangCiYuYan = Date.now();
        if (!r?.ok) yuYanCuo = r?.cuo || '未知原因';
        render();
        if (r?.ok) ctx.toast?.('已按当前设置拼好即将发送的内容');
    }

    /** 设置变了就补一次预演：节流 + 不在酒馆真生成时插队。
     *  落在节流窗口里的改动要排队等一会儿再跑，不然「连着换两次预设」就会被丢掉。 */
    function keNengYaoYuYan() {
        if (!ziDong || destroyed || yuYanZaiPao || shiFouZaiYuYan()) return;
        const you = list().find((x) => x.预演);
        if (you && !yuYanGuoQi(you)) return;
        const yu = YU_YAN_GE - (Date.now() - shangCiYuYan);
        if (yu > 0) {
            if (!dengPai) {
                dengPai = setTimeout(() => {
                    dengPai = null;
                    keNengYaoYuYan();
                }, yu);
            }
            return;
        }
        yuYan();
    }

    container.querySelector('[data-act="yuyan"]').addEventListener('click', () => yuYan());
    autoEl?.addEventListener('change', () => {
        ziDong = !!autoEl.checked;
        if (ziDong) keNengYaoYuYan();
    });
    container.querySelector('[data-act="refresh"]').addEventListener('click', () => render());
    container.querySelector('[data-act="clear"]').addEventListener('click', () => {
        qingKongFaSongJiLu();
        pickId = null;
        render();
    });

    // 新记录 → 重画；酒馆设置变了 → 重画，该补预演就补一次
    const quXiao = dingYueFaSongJiLu(schedule);
    const quXiaoBianHua = dingYueBianHua(() => {
        schedule();
        keNengYaoYuYan();
    });
    render();
    keNengYaoYuYan(); // 一打开先按当前设置拼一次，别只给看上次发送的旧内容

    return {
        refresh: render,
        destroy() {
            destroyed = true;
            quXiao();
            quXiaoBianHua();
            clearTimeout(dengPai);
            dengPai = null;
            clearTimeout(paiDui);
            paiDui = null;
            xieZaiCss(CSS_URL);
            container.innerHTML = '';
        },
    };
}

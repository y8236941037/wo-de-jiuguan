/**
 * ZhuJiuGuanFaSongShiTu.js — 「主酒馆 · 即将发送的内容」查看器（位置：插件本体/主面板/开发者/即将发送的全部内容/脚本/）
 *
 * 数据来自 插件本体/公共/开发者监测/脚本/ZhuJiuGuanFaSong.js（酒馆每次发请求前记下的快照）。
 *
 * 版面：
 *   · 最顶：当前状态条 —— 酒馆此刻的预设 / 连接 / 模型 / 角色 / 聊天条数 / 世界书。
 *       这一条不靠生成，读的是活数据；换了预设当场就变，还会把「这条记录用的是旧预设」点出来，
 *       并能展开看最近的设置变更记录（几点从什么换成什么）。监测在 BianHuaJianCe.js 里，常驻。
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
} from '../../../../公共/开发者监测/脚本/ZhuJiuGuanFaSong.js';
import {
    huoQuDangQianZhuangTai,
    huoQuBianHuaJiLu,
    dingYueBianHua,
} from '../../../../公共/开发者监测/脚本/BianHuaJianCe.js';
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';

const CSS_URL = new URL('../外观/FaSong.css', import.meta.url).href;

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

function yuSheHtml(snap, z) {
    const y = snap.预设 || {};
    const cha = (z.预设 && y.名字 && z.预设 !== y.名字) || (z.模型 && snap.模型 && z.模型 !== snap.模型);
    return `
        <p class="wdjg-fs-note-in">预设决定提示词里各段内容怎么排、用哪些系统指令。它的具体内容已经合并进「聊天内容」里。</p>
        ${cha ? `<div class="wdjg-fs-drift"><i class="fa-solid fa-triangle-exclamation"></i> 这张记录用的是下面的设置，酒馆<b>现在</b>已经换成：${esc(z.预设 || '（未知）')}${z.模型 ? ' · ' + esc(z.模型) : ''}。要让新预设生效，重新生成一次。</div>` : ''}
        ${kvBiao([
            ['预设名（这条记录用的）', y.名字 || '（未知）'],
            ['预设名（酒馆现在用的）', z.预设 || '（读不到）'],
            ['类型', y.类型 || '（未知）'],
            ['连接来源', y.来源 || snap.来源 || '（未知）'],
            ['连接（酒馆现在的）', z.连接 || '（读不到）'],
            ['模型', snap.模型 || '（未知）'],
            ['模型（酒馆现在的）', z.模型 || '（读不到）'],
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

/** 预设名空着或「（未知）」时不做比较，免得满屏假警告 */
function youXiao(v) {
    const s = String(v || '').trim();
    return !!s && s !== '（未知）';
}

/** 这条发送记录用的设置，和酒馆此刻的设置差在哪（换了预设 / 换了模型） */
function chaZaiNaLi(snap, z) {
    if (!snap || !z) return [];
    const xiang = [];
    if (youXiao(snap.预设?.名字) && youXiao(z.预设) && snap.预设.名字 !== z.预设) {
        xiang.push(['预设', snap.预设.名字, z.预设]);
    }
    if (youXiao(snap.模型) && youXiao(z.模型) && snap.模型 !== z.模型) xiang.push(['模型', snap.模型, z.模型]);
    const qu = String(snap.来源 || '');
    const xian = String(z.主连接 || '');
    if (youXiao(qu) && youXiao(xian) && !qu.includes(xian) && !xian.includes(qu)) xiang.push(['连接', qu, xian]);
    return xiang;
}

function bianHuaHtml(list) {
    if (!list.length) return '';
    return `
        <details class="wdjg-fs-bian">
            <summary>设置变更记录（最近 ${list.length} 次）</summary>
            <table class="wdjg-dev-kv">
                <tbody>
                    ${list
                        .map(
                            (b) => `
                        <tr>
                            <td>${esc(shiJianWen(b.时间))}</td>
                            <td>${esc((b.项 || []).join('、'))}</td>
                            <td>${esc((b.项 || []).map((k) => b.前[k] || '（空）').join('、'))} → ${esc((b.项 || []).map((k) => b.后[k] || '（空）').join('、'))}</td>
                        </tr>`
                        )
                        .join('')}
                </tbody>
            </table>
        </details>`;
}

/** 顶部「当前状态」条：不生成也能看到现在用的是哪个预设 */
function liveHtml(z, cha, bian) {
    if (!z) {
        return `<div class="wdjg-fs-live-row"><span class="wdjg-dev-empty">读不到酒馆当前状态（可能酒馆还没加载完）。</span></div>`;
    }
    const chip = (k, v) => `<span class="wdjg-fs-chip-kv"><i>${esc(k)}</i>${esc(v || '（空）')}</span>`;
    const zhu = `
        <div class="wdjg-fs-live-row">
            <span class="wdjg-fs-live-dot" title="监测在跑，改了自动更新"></span>
            <span class="wdjg-fs-live-title">当前状态</span>
            ${chip('预设', z.预设 + (z.预设来源 === '事件' ? '（来自事件）' : ''))}
            ${chip('连接', z.连接)}
            ${chip('模型', z.模型)}
            ${chip('角色', z.角色)}
            ${chip('用户人设', z.用户人设)}
            ${chip('聊天条数', z.聊天条数)}
            ${chip('世界书', z.世界书数 ? z.世界书数 + ' 本' : '')}
            <span class="wdjg-fs-live-time">${esc(z.生成中 === '生成中' ? '酒馆正在生成…' : '空闲')}</span>
        </div>`;
    const drift = cha.length
        ? `
        <div class="wdjg-fs-drift">
            <i class="fa-solid fa-triangle-exclamation"></i>
            <span>下面这条记录用的设置和现在不一样：${cha
                .map(([ming, qian, hou]) => `<b>${esc(ming)}</b> ${esc(qian)} → 现在 ${esc(hou)}`)
                .join('；')}。记录是当时实际发出去的内容，不会跟着改；要让新设置生效，在酒馆里再生成一次即可。</span>
        </div>`
        : '';
    return zhu + drift + bianHuaHtml(bian);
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
            <div class="wdjg-fs-live" data-role="live"></div>
            <div class="wdjg-fs-bar">
                <label class="wdjg-fs-bar-label">发送记录</label>
                <select class="wdjg-fs-select" data-role="pick"></select>
                <div class="wdjg-fs-bar-tools">
                    <span class="wdjg-fs-auto" data-role="auto"><i class="fa-solid fa-rotate"></i> 自动更新中</span>
                    <button type="button" class="wdjg-dev-btn" data-act="refresh"><i class="fa-solid fa-rotate"></i> 刷新</button>
                    <button type="button" class="wdjg-dev-btn" data-act="clear"><i class="fa-solid fa-trash-can"></i> 清空</button>
                </div>
            </div>
            <div class="wdjg-fs-stats" data-role="stats"></div>
            <div class="wdjg-fs-layout" data-role="layout">
                <nav class="wdjg-fs-nav" data-role="nav"></nav>
                <section class="wdjg-fs-pane" data-role="pane"></section>
            </div>
        </div>`;

    const liveEl = container.querySelector('[data-role="live"]');
    const pickEl = container.querySelector('[data-role="pick"]');
    const statsEl = container.querySelector('[data-role="stats"]');
    const navEl = container.querySelector('[data-role="nav"]');
    const paneEl = container.querySelector('[data-role="pane"]');
    const layoutEl = container.querySelector('[data-role="layout"]');

    let sec = 'liao';
    let pickId = null; // 选中的记录 id；null 表示最新
    let destroyed = false;
    let paiDui = null;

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
                    `<option value="${s.id}" ${cur && s.id === cur.id ? 'selected' : ''}>${esc(shiJianWen(s.时间))} · ${esc(s.类型)} · ${esc(s.模型 || '未知模型')}${s.预设?.名字 ? ' · 预设 ' + esc(s.预设.名字) : ''}</option>`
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

    function renderPane(cur, z) {
        if (!cur) {
            paneEl.innerHTML = `<div class="wdjg-dev-empty">还没有记录到酒馆的发送内容。上面的「当前状态」是酒馆此刻的设置；在酒馆里发一条消息（或让酒馆生成一次回复）后，这里会记下实际发出去的内容。</div>`;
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
        const neiRong = sec === 'yushe' ? fn(cur, z || {}) : fn(cur);
        paneEl.innerHTML = `<div class="wdjg-fs-pane-inner">${neiRong}</div>`;
    }

    function render() {
        if (destroyed) return;
        const all = list();
        const cur = curSnap();
        // 每次重画都现读一遍酒馆状态，所以换了预设不用重开面板
        const z = huoQuDangQianZhuangTai() || {};
        const bian = huoQuBianHuaJiLu().slice(0, 6);
        liveEl.innerHTML = liveHtml(z, chaZaiNaLi(cur, z), bian);
        layoutEl.style.display = all.length ? '' : 'none';
        if (!all.length) {
            pickEl.innerHTML = '<option>（还没有记录）</option>';
            statsEl.innerHTML = '';
            navEl.innerHTML = '';
            renderPane(null, z);
            return;
        }
        renderPick(all, cur);
        statsEl.innerHTML = gaiYaoHtml(cur);
        renderNav(cur);
        renderPane(cur, z);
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

    container.querySelector('[data-act="refresh"]').addEventListener('click', () => render());
    container.querySelector('[data-act="clear"]').addEventListener('click', () => {
        qingKongFaSongJiLu();
        pickId = null;
        render();
    });

    // 发送记录 + 设置变化都会推动重画：换了预设、换了模型、聊天变长，面板自己跟上
    const quXiao = dingYueFaSongJiLu(schedule);
    const quXiaoBianHua = dingYueBianHua(schedule);
    render();

    return {
        refresh: render,
        destroy() {
            destroyed = true;
            quXiao();
            quXiaoBianHua();
            clearTimeout(paiDui);
            paiDui = null;
            xieZaiCss(CSS_URL);
            container.innerHTML = '';
        },
    };
}

/**
 * ZhiNengTi.js — 插件集成智能体面板（位置：插件本体/主面板/智能体/脚本/）
 * 样式：外观/ZhiNengTi.css    素材：素材/（图标、背景、九宫格源图）
 *
 * 参考 F:/游戏创作/修仙游戏2/…/智能体/ 的内置方案：一个循环——
 *   模型思考 → 要用工具就执行 → 把结果喂回模型 → 再思考……直到任务完成（或到步数上限）。
 * 不同点：大模型、生图都用插件「方案库」里现成的 API 方案来，不另存密钥。
 *
 * 由主面板「智能体」卡片打开（ZhuTi.js 动态加载）。对话记录存在插件设置里（按存档分开，最多 40 条、整段 JSON 不超过 6 万字）。
 * 导出：mountZhiNengTi(container, ctx) → { reload, destroy }
 *   ctx.toast(text)
 *   ctx.getContext?()                 酒馆 getContext
 *   ctx.getSettings()/persist()       扩展设置
 *   ctx.sourceFiles?                  源码索引 [{ 路径, 内容 }]（给「找源码」用，ZhuTi 启动时取一次）
 *   ctx.gotoOpinion?()                打开「万界背包 → 意见本」
 *   ctx.resetRect?()                  抽屉式设置区里的「恢复默认大小」
 */
import { loadCss, xieZaiCss } from '../../../公共/脚本/YangShiJiaZai.js';
import { huoQuDangQianCunDang } from '../../../公共/脚本/CunDang.js';
import { qingQiuChaJian } from '../../../公共/脚本/JiuGuanShuJu.js';
import { GONG_JU_MIAO_SHU, zhangBenMiaoShu, zhiXingGongJu } from './ZhiNengTi-GongJu.js';

const CSS_URL = new URL('../外观/ZhiNengTi.css', import.meta.url).href;
const MAX_STEPS = 8; // 一步 = 模型回一次（带工具调用就接着调）
const ZUI_DUO_XIAO_XI = 40;
const ZUI_DUO_ZI = 60000;
const MO_REN_REN_SHE =
    '你是「我的酒馆」插件的智能体助手，帮用户管好酒馆里的图鉴（物品、角色、技能）与意见本，必要时可以生图。\n' +
    '回答用中文，简洁直接。需要动数据或生图时用工具，不要只说不做；不确定的事先读图鉴或查源码再下结论。\n' +
    '看不到用户真实的聊天内容，只看到图鉴里已归档的资料；需要先归档请告诉用户点世界图鉴里的「扫描本局」。';

const DENGLU = [
    '正在看资料',
    '正在翻图鉴',
    '正在想办法',
    '正在动笔',
    '正在翻源码',
];
const SI_KAO_XUAN = [
    { id: '关', 说明: '不想，最快' },
    { id: '少', 说明: '想一点' },
    { id: '中', 说明: '正常想' },
    { id: '多', 说明: '想得久' },
];

function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function shortText(s, n = 80) {
    const t = String(s || '').replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n) + '…' : t;
}

/** 智能体设置（存在扩展设置里，缺省给默认值） */
function zhiNengTiSheZhi(getSettings) {
    const s = getSettings?.() || {};
    if (!s.zhiNengTi || typeof s.zhiNengTi !== 'object') s.zhiNengTi = {};
    const z = s.zhiNengTi;
    if (!z.方案) z.方案 = '';
    if (!z.绘图方案) z.绘图方案 = '';
    if (z.温度 === undefined) z.温度 = 0.3;
    if (!z.思考) z.思考 = '中';
    if (!z.人设) z.人设 = MO_REN_REN_SHE;
    return z;
}

/** 某份存档的对话记录（引用） */
function duiHuaOf(getSettings, cunKey) {
    const s = getSettings?.() || {};
    if (!s.zhiNengTiDuiHua || typeof s.zhiNengTiDuiHua !== 'object') s.zhiNengTiDuiHua = {};
    if (!Array.isArray(s.zhiNengTiDuiHua[cunKey])) s.zhiNengTiDuiHua[cunKey] = [];
    return s.zhiNengTiDuiHua[cunKey];
}

/** 裁掉太久以前的对话，控制体积 */
function zhengLiDuiHua(list) {
    while (list.length > ZUI_DUO_XIAO_XI) list.shift();
    const size = () => JSON.stringify(list).length;
    while (list.length > 2 && size() > ZUI_DUO_ZI) list.shift();
}

const TOOL_NAMES = GONG_JU_MIAO_SHU.map((t) => t.function.name);

/**
 * 纯文本模式下的工具说明（写进系统提示）：有的中转 / 模型不认 tools 参数，
 * 或者返回 400，就退回这种「文字约定」——模型按格式写【调用工具】块，前端解析。
 */
const WEN_BEN_GONG_JU =
    '\n\n【可用工具】需要时，在回答末尾单独起一行，按下面格式写（可以一次写多个，每个一行）：\n' +
    '【调用工具】工具名 参数JSON\n' +
    GONG_JU_MIAO_SHU.map((t) => {
        const fn = t.function;
        const ps = Object.entries(fn.parameters?.properties || {})
            .map(([k, v]) => `${k}${fn.parameters.required?.includes(k) ? '' : '?'}${v.type === 'integer' ? ':整数' : ''}${v.enum ? '=' + v.enum.join('/') : ''}`)
            .join('，');
        return `- ${fn.name}（${ps || '无参数'}）：${fn.description}`;
    }).join('\n') +
    '\n不需要工具时不要写这一行；工具结果会以【工具 X 的返回】的形式发给你，看完再决定下一步。';

/** 从模型文字里解析【调用工具】工具名 {…} 行（纯文本模式用） */
function jieXiWenBenDiaoYong(text, seq) {
    const out = [];
    for (const ln of String(text || '').split('\n')) {
        const m = ln.match(/^\s*【调用工具】\s*([^\s{]+)\s*(\{[\s\S]*\})?\s*$/);
        if (!m || !TOOL_NAMES.includes(m[1])) continue;
        let 参数 = {};
        try {
            参数 = m[2] ? JSON.parse(m[2]) : {};
        } catch {
            参数 = { _原始: m[2].slice(0, 500) };
        }
        out.push({ id: 'txt_' + seq + '_' + out.length, 名称: m[1], 参数 });
    }
    return out;
}

/** 发一轮对话：先带 tools；中转不认 tools（400/422）就自动退回纯文本模式并记住 */
let wenBenMoShi = false;
let seqDiaoYong = 0;
async function agentChat(messages, temperature, 思考, signal) {
    const pureChat = async () => {
        const [sys, ...rest] = messages;
        return qingQiuChaJian('/agent/chat', { messages: [{ ...sys, content: String(sys.content || '') + WEN_BEN_GONG_JU }, ...rest], temperature, 思考 }, 'POST', { signal });
    };
    let r;
    if (wenBenMoShi) {
        r = await pureChat();
    } else {
        try {
            r = await qingQiuChaJian('/agent/chat', { messages, tools: GONG_JU_MIAO_SHU, temperature, 思考 }, 'POST', { signal });
        } catch (err) {
            const msg = String(err?.message || err);
            if (signal?.aborted || !/返回 (400|422)|tools|tool_choice/i.test(msg)) throw err;
            wenBenMoShi = true;
            r = await pureChat();
        }
    }
    // 真工具调用没有就看看文字里有没有【调用工具】行（有的模型不认 tools 也会照文字约定写）
    if (!Array.isArray(r.工具调用) || !r.工具调用.length) {
        const txt = jieXiWenBenDiaoYong(r.内容, ++seqDiaoYong);
        if (txt.length) {
            r.工具调用 = txt;
            r.内容 = String(r.内容 || '').split('\n').filter((ln) => !/^\s*【调用工具】/.test(ln)).join('\n').trim();
        }
    }
    return r;
}

/** 把存下来的对话 → 发给模型的 messages（不带工具箱的纯文本工具调用，兼容各家中转） */
function zuMessages(system, duiHua) {
    const out = [{ role: 'system', content: system }];
    for (const x of duiHua) {
        if (x.角色 === '用户') {
            out.push({ role: 'user', content: String(x.内容 || '') });
        } else if (x.角色 === '助手') {
            out.push({ role: 'assistant', content: String(x.内容 || '（无文字）') });
        } else if (x.角色 === '工具' && x.工具) {
            out.push({ role: 'assistant', content: `【调用工具 ${x.工具}】参数：${JSON.stringify(x.参数 || {})}` });
            out.push({ role: 'user', content: `【工具 ${x.工具} 的返回】\n${x.返回 || ''}` });
        } else if (x.角色 === '提示') {
            out.push({ role: 'user', content: `【系统提示】${x.内容 || ''}` });
        }
    }
    // 最后一条必须是 user，否则补一句
    if (out[out.length - 1].role !== 'user') out.push({ role: 'user', content: '（用户还没说话；请按系统提示继续。）' });
    return out;
}

/**
 * 收集智能体「找源码」能搜的文件（[{ 路径, 内容 }]，相对扩展目录）。
 * 走服务端 /agent/source（Node 读目录），只加载一次；读不到就返回 []（找源码工具会提示找不到）。
 */
export async function shouJiYuanMa() {
    try {
        const r = await qingQiuChaJian('/agent/source', undefined, 'GET');
        const list = Array.isArray(r.文件) ? r.文件 : [];
        return list.filter((x) => x && x.路径);
    } catch {
        return [];
    }
}

export function mountZhiNengTi(container, ctx = {}) {
    loadCss(CSS_URL);

    let destroyed = false;
    let yuYanFangAn = [];
    let huiTuFangAn = [];
    let planLoaded = false;
    let busy = false;
    let abort = null;
    let timer = null;
    let viewKey = '';
    let siKaoKai = false;
    let drawerOpen = false;
    let draft = '';
    let planHint = { yuyan: '', huitu: '' };

    container.innerHTML = `
        <div class="wdjg-znt">
            <div class="wdjg-znt-head">
                <div class="wdjg-znt-title"><img src="../素材/图标-智能体.png" alt="">智能体</div>
                <div class="wdjg-znt-badges">
                    <span class="wdjg-znt-badge" data-role="planBadge" title="点右侧「设置」可切换方案">方案：—</span>
                    <span class="wdjg-znt-badge" data-role="cun"></span>
                </div>
            </div>
            <div class="wdjg-znt-bar">
                <button type="button" class="wdjg-btn" data-act="drawer"><i class="fa-solid fa-sliders"></i> 设置</button>
                <button type="button" class="wdjg-btn" data-act="sidiao" title="当前这份存档的对话">清空对话</button>
                <button type="button" class="wdjg-btn" data-act="gotoOpinion"><img class="wdjg-znt-ico" src="../素材/图标-对话竹简.png" alt="">意见本</button>
                <span class="wdjg-znt-spacer"></span>
                <button type="button" class="wdjg-btn" data-act="scan" title="先让世界图鉴把本局聊天、世界书归档一遍，智能体才有资料可读">扫描本局</button>
            </div>
            <div class="wdjg-znt-drawer" data-role="drawer" hidden></div>
            <div class="wdjg-znt-chat" data-role="chat"></div>
            <div class="wdjg-znt-status" data-role="status"></div>
            <div class="wdjg-znt-compose">
                <textarea class="wdjg-input" data-role="input" rows="2" maxlength="2000"
                    placeholder="跟智能体说任务，例如：把今天聊天里出现的新物品整理进图鉴……（Enter 发送，Shift+Enter 换行）"></textarea>
                <div class="wdjg-znt-btns">
                    <button type="button" class="wdjg-btn primary" data-act="send"><i class="fa-solid fa-paper-plane"></i> 发送</button>
                    <button type="button" class="wdjg-btn danger" data-act="stop" disabled><i class="fa-solid fa-stop"></i> 停止</button>
                </div>
            </div>
        </div>`;

    const root = container.querySelector('.wdjg-znt');
    const chatEl = root.querySelector('[data-role="chat"]');
    const statusEl = root.querySelector('[data-role="status"]');
    const inputEl = root.querySelector('[data-role="input"]');
    const drawerEl = root.querySelector('[data-role="drawer"]');
    const planBadge = root.querySelector('[data-role="planBadge"]');
    const cunEl = root.querySelector('[data-role="cun"]');
    const sendBtn = root.querySelector('[data-act="send"]');
    const stopBtn = root.querySelector('[data-act="stop"]');
    const toast = (t) => ctx.toast?.(t);

    function curCun() {
        return huoQuDangQianCunDang(ctx.getContext);
    }

    function curKey() {
        return curCun()?.jian || '__公共__';
    }

    function getDuiHua() {
        return duiHuaOf(ctx.getSettings, curKey());
    }

    /* ---------------- 方案 ---------------- */

    async function loadPlans() {
        if (planLoaded) return;
        try {
            const r = await qingQiuChaJian('/agent/plans', undefined, 'GET');
            if (destroyed) return;
            yuYanFangAn = Array.isArray(r.yuyan) ? r.yuyan : [];
            huiTuFangAn = Array.isArray(r.huitu) ? r.huitu : [];
            planLoaded = true;
        } catch (err) {
            if (destroyed) return;
            // 读不到就显示错误，稍后可重试
            yuYanFangAn = [];
            huiTuFangAn = [];
            planBadge.textContent = '方案读取失败';
            planBadge.title = String(err?.message || err);
            return;
        }
        // 设置里记的方案不在了 → 回落到第一个可用的
        const z = zhiNengTiSheZhi(ctx.getSettings);
        if (z.方案 && !yuYanFangAn.some((x) => x.名称 === z.方案)) z.方案 = '';
        const cur = z.方案 || yuYanFangAn[0]?.名称 || '';
        if (z.绘图方案 && !huiTuFangAn.some((x) => x.名称 === z.绘图方案)) z.绘图方案 = '';
        const curTu = z.绘图方案 || huiTuFangAn[0]?.名称 || '';
        planHint = { yuyan: cur, huitu: curTu };
        planHint.tuFangAn = curTu;
        planBadge.textContent = cur ? `方案：${cur}` : '方案：未设置';
        planBadge.title = cur ? `语言方案 ${cur}${curTu ? ` · 绘图方案 ${curTu}` : ''}` : '请先到 设置 → API 设置 里添加语言 API 方案';
        if (drawerOpen) renderDrawer();
    }

    /* ---------------- 渲染：对话 ---------------- */

    function renderChat() {
        const list = getDuiHua();
        if (!list.length) {
            chatEl.innerHTML = `
                <div class="wdjg-znt-empty">
                    <img src="../素材/图标-智能体.png" alt="">
                    <p class="wdjg-znt-empty-t">一个能自己干活的帮手</p>
                    <p class="wdjg-znt-empty-d">你给它任务：它先想 → 要用工具就执行（读图鉴、写图鉴、生图……）→ 看结果 → 再想……直到做完，或到步数上限。</p>
                    <div class="wdjg-znt-chips">
                        <button type="button" class="wdjg-znt-chip" data-chip="看看我的图鉴里都有啥，分类统计一下">盘点图鉴</button>
                        <button type="button" class="wdjg-znt-chip" data-chip="读取意见本，把里面的意见整理成 3 条可执行的改进建议，并写进意见本">整理意见本</button>
                        <button type="button" class="wdjg-znt-chip" data-chip="用绘图方案生成一张 3×3 九宫格图标素材表：纯白底、水墨淡彩风格，九格依次是 炼丹炉、飞剑、葫芦、灵草、卷轴、玉佩、铜镜、灯笼、木匣，不要文字">九宫格生图</button>
                    </div>
                </div>`;
            return;
        }
        chatEl.innerHTML = list
            .map((x) => renderItem(x))
            .join('');
        chatEl.scrollTop = chatEl.scrollHeight;
    }

    function renderItem(x) {
        if (x.角色 === '用户') {
            return `<div class="wdjg-znt-msg user"><div class="wdjg-znt-bubble">${esc(x.内容)}</div><div class="wdjg-znt-time">${esc(x.时间 || '')}</div></div>`;
        }
        if (x.角色 === '助手') {
            return `<div class="wdjg-znt-msg bot"><div class="wdjg-znt-avatar"><img src="../素材/图标-智能体.png" alt=""></div><div class="wdjg-znt-bubble">${esc(x.内容).replace(/\n/g, '<br>')}</div></div>`;
        }
        if (x.角色 === '工具') {
            const m = zhangBenMiaoShu[x.工具] || { 名: x.工具 || '工具', 图标: 'fa-solid fa-screwdriver-wrench' };
            const dl = x.状态 === '执行中';
            return `<div class="wdjg-znt-tool${dl ? ' doing' : ''}">
                <div class="wdjg-znt-tool-head">
                    <i class="${m.图标}"></i><b>${esc(m.名)}</b>
                    <span class="wdjg-znt-tool-arg">${esc(shortText(JSON.stringify(x.参数 || {}), 70))}</span>
                    <i class="fa-solid ${dl ? 'fa-spinner fa-spin' : x.状态 === '出错' ? 'fa-triangle-exclamation' : 'fa-circle-check'} wdjg-znt-tool-st"></i>
                </div>
                ${dl ? '' : `<div class="wdjg-znt-tool-out">${esc(String(x.返回 || '').slice(0, 1500)).replace(/\n/g, '<br>')}</div>`}
            </div>`;
        }
        if (x.角色 === '提示') {
            return `<div class="wdjg-znt-note${x.级别 === '错' ? ' cuo' : ''}">${esc(x.内容)}</div>`;
        }
        return '';
    }

    function renderStatus(text) {
        statusEl.textContent = text || '';
        statusEl.style.display = text ? '' : 'none';
    }

    function setBusy(b) {
        busy = b;
        sendBtn.disabled = b;
        stopBtn.disabled = !b;
        renderHead();
    }

    function renderHead() {
        const cun = curCun();
        cunEl.textContent = cun ? `存档：${cun.ming}` : '未打开聊天';
        const extra = [];
        if (daYuanMa && daYuanMa.length) extra.push(`源码 ${daYuanMa.length} 个文件`);
        if (wenBenMoShi) extra.push('纯文本工具模式');
        if (extra.length) cunEl.textContent += ' · ' + extra.join(' · ');
    }

    /* ---------------- 渲染：设置抽屉 ---------------- */

    function renderDrawer() {
        if (!drawerOpen) {
            drawerEl.hidden = true;
            drawerEl.innerHTML = '';
            return;
        }
        const z = zhiNengTiSheZhi(ctx.getSettings);
        const cur = z.方案 || yuYanFangAn[0]?.名称 || '';
        const huitu = z.绘图方案 || huiTuFangAn[0]?.名称 || '';
        drawerEl.hidden = false;
        drawerEl.innerHTML = `
            <div class="wdjg-znt-drawer-in">
                <div class="wdjg-znt-field">
                    <span>语言方案（来自 设置 → 语言 API 库）</span>
                    <select class="wdjg-input" data-set="方案">
                        ${yuYanFangAn.length ? yuYanFangAn.map((p) => `<option value="${esc(p.名称)}"${p.名称 === cur ? ' selected' : ''}>${esc(p.名称)}${p.模型 ? ' · ' + esc(p.模型) : ''}</option>`).join('') : '<option value="">（方案库是空的，请先到 API 设置里添加）</option>'}
                    </select>
                </div>
                <div class="wdjg-znt-field-row">
                    <div class="wdjg-znt-field">
                        <span>思考档位</span>
                        <select class="wdjg-input" data-set="思考">
                            ${SI_KAO_XUAN.map((s) => `<option value="${s.id}"${s.id === z.思考 ? ' selected' : ''}>${s.id}（${s.说明}）</option>`).join('')}
                        </select>
                    </div>
                    <div class="wdjg-znt-field">
                        <span>温度 <b data-role="wenduVal">${Number(z.温度 ?? 0.3).toFixed(1)}</b></span>
                        <input type="range" class="wdjg-znt-range" data-set="温度" min="0" max="1" step="0.1" value="${Number(z.温度 ?? 0.3)}">
                    </div>
                </div>
                <div class="wdjg-znt-field">
                    <span>人设（系统提示）</span>
                    <textarea class="wdjg-input" data-set="人设" rows="3">${esc(z.人设)}</textarea>
                </div>
                <div class="wdjg-znt-field">
                    <span>绘图方案（来自 设置 → 绘图 API 库，生图工具用；一张约两分钱）</span>
                    <select class="wdjg-input" data-set="绘图方案">
                        ${huiTuFangAn.length ? huiTuFangAn.map((p) => `<option value="${esc(p.名称)}"${p.名称 === huitu ? ' selected' : ''}>${esc(p.名称)}${p.模型 ? ' · ' + esc(p.模型) : ''}</option>`).join('') : '<option value="">（方案库是空的，请先到 API 设置里添加绘图方案）</option>'}
                    </select>
                </div>
                <div class="wdjg-znt-drawer-hint">工具：${TOOL_NAMES.join('、')}；一次任务最多 ${MAX_STEPS} 步。</div>
                <div class="wdjg-znt-drawer-act">
                    <button type="button" class="wdjg-btn" data-act="resetRect" title="把主窗口恢复成默认大小">恢复窗口大小</button>
                    <button type="button" class="wdjg-btn" data-act="drawer-close">收起</button>
                </div>
            </div>`;
    }

    /* ---------------- 源码索引（找源码工具用，第一次发任务时加载） ---------------- */

    let daYuanMa = null;
    let yuanMaBusy = null;
    async function jiaZaiYuanMa() {
        if (daYuanMa) return daYuanMa;
        if (yuanMaBusy) return yuanMaBusy;
        yuanMaBusy = shouJiYuanMa().then((list) => {
            daYuanMa = list;
            yuanMaBusy = null;
            renderHead();
            return list;
        });
        return yuanMaBusy;
    }

    /* ---------------- 主循环：思考 → 调工具 → 看结果 → 再想 ---------------- */

    function pushItem(x) {
        const list = getDuiHua();
        list.push(x);
        zhengLiDuiHua(list);
        ctx.persist?.();
        return x;
    }

    /**
     * 跑一个任务。直接把用户的话放进对话，然后循环。
     */
    async function runTask(userText) {
        const z = zhiNengTiSheZhi(ctx.getSettings);
        if (!yuYanFangAn.length) {
            await loadPlans();
            if (!yuYanFangAn.length) {
                toast('还没有语言 API 方案：先到 设置 → API 设置 里添加');
                return;
            }
        }
        const 方案 = z.方案 && yuYanFangAn.some((x) => x.名称 === z.方案) ? z.方案 : yuYanFangAn[0].名称;
        if (!方案) {
            toast('还没有语言 API 方案：先到 设置 → API 设置 里添加');
            return;
        }
        if (!daYuanMa) await jiaZaiYuanMa();
        const agentCtx = {
            getContext: ctx.getContext,
            sourceFiles: ctx.sourceFiles || daYuanMa || [],
            agentCtx: { planHint },
        };
        abort = new AbortController();
        setBusy(true);
        let step = 0;
        let denglu = 0;
        const startDenglu = () => {
            stopDenglu();
            timer = setInterval(() => {
                renderStatus(`${DENGLU[denglu % DENGLU.length]}…（第 ${Math.min(step + 1, MAX_STEPS)} / ${MAX_STEPS} 步 · 点「停止」可中断）`);
                denglu++;
            }, 1200);
        };
        const stopDenglu = () => {
            if (timer) clearInterval(timer);
            timer = null;
        };

        try {
            while (step < MAX_STEPS) {
                if (destroyed || abort.signal.aborted) throw new Error('已停止');
                step++;
                startDenglu();
                const messages = zuMessages(z.人设 || MO_REN_REN_SHE, getDuiHua());
                let r;
                try {
                    r = await agentChat(messages, Number(z.温度 ?? 0.3), z.思考 || '中', abort.signal);
                } finally {
                    stopDenglu();
                }
                if (destroyed || abort.signal.aborted) throw new Error('已停止');
                const calls = Array.isArray(r.工具调用) ? r.工具调用 : [];
                const text = String(r.内容 || '').trim();
                if (text) {
                    pushItem({ 角色: '助手', 内容: text });
                } else if (!calls.length) {
                    pushItem({ 角色: '助手', 内容: '（模型没有返回内容）' });
                }
                renderChat();
                if (!calls.length) {
                    pushItem({ 角色: '提示', 内容: `任务完成（用了 ${step - 1} 步${step > 1 ? '，含工具调用' : ''}）` });
                    renderChat();
                    break;
                }
                if (!text) {
                    // 模型只调了工具没说话：对话里不留占位（zuMessages 会把工具条目转成 assistant 调用 + user 返回）
                }
                // 工具执行完，再截一下体积（工具返回可能很长）
                zhengLiDuiHua(getDuiHua());
                ctx.persist?.();
                for (const c of calls) {
                    if (destroyed || abort.signal.aborted) throw new Error('已停止');
                    const name = String(c.名称 || '');
                    if (!TOOL_NAMES.includes(name)) {
                        const item0 = pushItem({ 角色: '工具', 工具: name, 参数: c.参数, 返回: `（没有这个工具：${name}）`, 状态: '出错' });
                        renderChat();
                        continue;
                    }
                    // 先入对话（执行中），面板上就显示「正在执行」；执行完原地更新，刷新页面也不会丢
                    const item = pushItem({ 角色: '工具', 工具: name, 参数: c.参数, 返回: '', 状态: '执行中' });
                    renderChat();
                    let out;
                    try {
                        out = await zhiXingGongJu(name, c.参数, agentCtx);
                    } catch (err) {
                        out = '（工具执行出错：' + (err?.message || err) + '）';
                    }
                    item.返回 = out;
                    item.状态 = /^（.*(出错|出错了)）$/.test(String(out)) ? '出错' : '完成';
                    ctx.persist?.();
                }
                renderChat();
            }
            if (step >= MAX_STEPS) {
                pushItem({ 角色: '提示', 内容: `已到步数上限（${MAX_STEPS} 步），任务没做完；可以接着再说一句「继续」。` });
                renderChat();
            }
        } catch (err) {
            stopDenglu();
            const msg = err?.message || String(err);
            if (msg !== '已停止' && !destroyed) {
                pushItem({ 角色: '提示', 级别: '错', 内容: '出错了：' + msg });
                renderChat();
            }
        } finally {
            stopDenglu();
            abort = null;
            if (!destroyed) {
                setBusy(false);
                renderStatus('');
            }
        }
    }

    /* ---------------- 事件 ---------------- */

    function onKey(e) {
        if (e.target === inputEl) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
            }
        }
    }

    function send() {
        if (busy || destroyed) return;
        const text = String(inputEl.value || '').trim();
        if (!text) return;
        inputEl.value = '';
        draft = '';
        if (viewKey !== curKey()) {
            // 中途换了存档：旧对话属于旧存档，新对话归新存档
            viewKey = curKey();
        }
        pushItem({ 角色: '用户', 内容: text, 时间: shiJian() });
        renderChat();
        runTask(text);
    }

    function shiJian() {
        const d = new Date();
        const p = (n) => String(n).padStart(2, '0');
        return `${p(d.getHours())}:${p(d.getMinutes())}`;
    }

    async function onClick(e) {
        const el = e.target.closest('[data-act], [data-chip]');
        if (!el || !root.contains(el)) return;
        const act = el.dataset.act;
        if (el.dataset.chip) {
            inputEl.value = el.dataset.chip;
            inputEl.focus();
            return;
        }
        switch (act) {
            case 'send':
                return send();
            case 'stop':
                if (abort) abort.abort();
                return;
            case 'sidiao':
                if (busy) return toast('正在执行，先点「停止」');
                if (!confirm('清空当前存档的对话记录？')) return;
                duiHuaOf(ctx.getSettings, curKey()).length = 0;
                ctx.persist?.();
                renderChat();
                return;
            case 'drawer':
                drawerOpen = !drawerOpen;
                root.classList.toggle('drawer-open', drawerOpen);
                renderDrawer();
                return;
            case 'drawer-close':
                drawerOpen = false;
                root.classList.remove('drawer-open');
                renderDrawer();
                return;
            case 'gotoOpinion':
                ctx.gotoOpinion?.();
                return;
            case 'scan':
                ctx.gotoTuJian?.();
                return;
            case 'resetRect':
                ctx.resetRect?.();
                toast('窗口大小已恢复');
                return;
            default:
                return;
        }
    }

    function onInput(e) {
        if (e.target === inputEl) {
            draft = inputEl.value;
        }
    }

    function onChange(e) {
        const key = e.target?.dataset?.set;
        if (!key) return;
        const z = zhiNengTiSheZhi(ctx.getSettings);
        if (key === '方案') {
            z.方案 = e.target.value;
            planHint.yuyan = z.方案;
            planBadge.textContent = `方案：${z.方案 || '未设置'}`;
        } else if (key === '绘图方案') {
            z.绘图方案 = e.target.value;
            planHint.huitu = z.绘图方案;
            planHint.tuFangAn = z.绘图方案;
        } else if (key === '思考') {
            z.思考 = e.target.value;
        } else if (key === '温度') {
            z.温度 = Number(e.target.value);
            const v = drawerEl.querySelector('[data-role="wenduVal"]');
            if (v) v.textContent = Number(z.温度).toFixed(1);
        } else if (key === '人设') {
            z.人设 = e.target.value;
        }
        ctx.persist?.();
    }

    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKey);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onChange);

    /* 初始化 */
    viewKey = curKey();
    inputEl.value = draft;
    renderHead();
    renderChat();
    jiaZaiYuanMa().catch(() => {});
    loadPlans()
        .then(() => {
            if (!destroyed) renderHead();
        })
        .catch(() => {});

    return {
        reload() {
            if (destroyed) return;
            renderHead();
            if (viewKey !== curKey()) {
                // 换了存档：换成那份存档的对话
                viewKey = curKey();
                if (!busy) renderChat();
            }
            planLoaded = false;
            loadPlans().catch(() => {});
        },
        destroy() {
            if (destroyed) return;
            destroyed = true;
            if (abort) abort.abort();
            if (timer) clearInterval(timer);
            timer = null;
            root.removeEventListener('click', onClick);
            root.removeEventListener('keydown', onKey);
            root.removeEventListener('input', onInput);
            root.removeEventListener('change', onChange);
            container.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

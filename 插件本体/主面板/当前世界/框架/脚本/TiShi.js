/**
 * TiShi.js — 「当前世界 · 提示词」签页（位置：插件本体/主面板/当前世界/框架/脚本/）
 *
 * 用途：配置故事人物提示词；下方独立的手动助手给这一局一个「开局状态」。
 *   1. 写当前世界的预设指令（按存档保存）
 *   2. 选语言 API：沿用酒馆预设接口（getContext().generateRaw，走酒馆当前选的模型/预设）
 *      或独立方案（API 方案库「语言API设置」里的方案，走服务端 /agent/chat，密钥不出服务端）
 *   3. 和 AI 多轮对话：点「发送」时把「预设指令 + 当前世界信息（酒馆世界书 / 角色卡 / 当前存档 / 自定义世界书）+
 *      玩家信息 + 输出格式要求」拼成提示词交给 AI，让它回一段 <开局状态>…</开局状态>
 *      （<玩家> / <人物> / <物品> 三个块）
 *   4. 点「写入开局状态」→ 服务端 /ziDing/apply：玩家 → 自定义世界书「人物」条目 + 当前世界.json（玩家属性 / 玩家简介）；
 *      人物 → 自定义世界书「人物」条目（NPC）；物品 → 本局自定义世界书和图鉴，同时归到 玩家背包 / NPC 名下
 *
 * 样式：../外观/TiShi.css（前缀 wdjg-dqsj-ts-）
 * 导出：mountTiShi(view, ctx) → { reload, destroy }
 *   ctx.toast?.(text)
 *   ctx.getContext?()                        酒馆 getContext
 *   ctx.getSettings?() / ctx.persist?        插件设置（预设指令、API 选择存在 settings.ziDing）
 *   ctx.openApiLib?.(tab)                    打开 API 方案库面板
 *   ctx.loadJiuGuanBooks?()                  酒馆当前在用的世界书（也可直接读 getContext().chat / 角色卡）
 *   ctx.onSynced?.(结果)                     写入成功后的回调（当前世界面板用来刷新世界书等子面板）
 */
import { tongBuTouFang } from '../../../../公共/字符串规则/脚本/RenWu.js';
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';
import { renWuKaiQi, sheRenWuKaiQi } from '../../../../公共/字符串规则/脚本/RenWu.js';
import { REN_WU_TI_SHI, REN_WU_ZI_DUAN, XING_GE_KU, XIN_QING_KU } from '../../../../公共/字符串规则/脚本/RenWuGuiZe.js';
import { quRenWuYuSheWen } from '../../../../公共/字符串规则/脚本/TiShiYuSheKu.js';
import { huoQuDangQianCunDang } from '../../../../公共/脚本/CunDang.js';
import { qingQiuChaJian } from '../../../../公共/脚本/JiuGuanShuJu.js';
import { saoTiaoMu, KU_YU_YAN } from '../../../../主面板/设置面板/API设置面板/方案库/脚本/APIDangAn.js';

const CSS_URL = new URL('../外观/TiShi.css', import.meta.url).href;

function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function shiJian(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* ---------------- 设置（settings.ziDing） ---------------- */

function ziDingSheZhi(ctx) {
    try {
        const s = ctx.getSettings?.();
        if (s) {
            if (!s.ziDing || typeof s.ziDing !== 'object') s.ziDing = {};
            const z = s.ziDing;
            if (!z.yuShe || typeof z.yuShe !== 'object') z.yuShe = {};
            if (z.apiMoShi !== 'duLi' && z.apiMoShi !== 'jiuGuan') z.apiMoShi = 'jiuGuan';
            if (typeof z.fangAn !== 'string') z.fangAn = '';
            if (typeof z.启用 !== 'boolean') z.启用 = true;
            if (!Number.isFinite(Number(z.最近条数))) z.最近条数 = 4;
            if (!Number.isFinite(Number(z.上限))) z.上限 = 6000;
            if (!Array.isArray(z.上次命中)) z.上次命中 = [];
            return z;
        }
    } catch {
        /* 忽略 */
    }
    return { 启用: true, 最近条数: 4, 上限: 6000, 上次命中: [], yuShe: {}, apiMoShi: 'jiuGuan', fangAn: '' };
}

function cunSheZhi(ctx) {
    try {
        ctx.persist?.();
    } catch {
        /* 忽略 */
    }
}

/* ---------------- 玩家信息（酒馆公开字段） ---------------- */

function huoQuWanJia(c) {
    const 名 = String(c?.name1 || c?.name || '').trim() || '玩家';
    let 人设 = '';
    try {
        const pu = c?.powerUserSettings || c?.power_user || {};
        人设 = String(pu?.persona_description || c?.powerUserSettings?.persona_description || '').trim();
    } catch {
        /* 忽略 */
    }
    const 角色 = c?.characters?.[c?.characterId]?.name || c?.name2 || '';
    const 替换 = (t) =>
        String(t || '')
            .replace(/\{\{user\}\}|<user>/g, 名)
            .replace(/\{\{char\}\}|<bot>/g, 角色);
    return { 名称: 名, 人设: 替换(人设), 角色 };
}

/* ---------------- 当前世界信息（拼提示词用） ---------------- */

async function huoQuShiJieXinXi(ctx) {
    const c = (() => {
        try {
            return ctx.getContext?.() || null;
        } catch {
            return null;
        }
    })();
    const cun = huoQuDangQianCunDang(ctx.getContext);
    const 块 = [];
    if (!c) return { 文本: '', 空: true, cun };
    const 角色卡 = c.characters?.[c.characterId];
    if (角色卡) {
        块.push(`【当前角色卡】${角色卡.name || ''}\n${String(角色卡.description || '').slice(0, 2000)}`);
        块.push(`【世界设定】${String(角色卡.world || '').slice(0, 500)}`);
    }
    // 最近几条聊天
    const 最近 = (Array.isArray(c.chat) ? c.chat : []).slice(-6).map((m) => `${m?.name || (m?.is_user ? '玩家' : 'AI')}：${String(m?.mes || '').slice(0, 300)}`);
    if (最近.length) 块.push('【最近的聊天】\n' + 最近.join('\n'));
    // 当前存档的 当前世界.json（玩家背包 / NPC）
    if (cun) {
        try {
            const r = await qingQiuChaJian(`/tujian/world?存档=${encodeURIComponent(cun.jian)}&名称=${encodeURIComponent(cun.ming)}`, undefined, 'GET');
            const 世界 = r.当前世界 || r.dangQianShiJie || r.世界 || null;
            if (世界) {
                const 背 = (世界.玩家背包 || []).slice(0, 30).map((x) => (typeof x === 'string' ? x : x?.名称)).filter(Boolean);
                const npc = (世界.NPC || []).slice(0, 30).map((x) => (typeof x === 'string' ? x : x?.名称)).filter(Boolean);
                if (背.length) 块.push(`【当前存档已有物品】${背.join('、')}`);
                if (npc.length) 块.push(`【当前存档已有 NPC】${npc.join('、')}`);
                if (世界.玩家属性 && Object.keys(世界.玩家属性).length) 块.push(`【当前存档的玩家属性】${Object.entries(世界.玩家属性).map(([k, v]) => `${k}：${v}`).join('；')}`);
            }
        } catch {
            /* 没有当前世界存档数据不影响 */
        }
    }
    // 自定义世界书已有条目（名称 + 类别）
    try {
        const r = await qingQiuChaJian('/ziDing/list', undefined, 'GET');
        const 列表 = Array.isArray(r.条目) ? r.条目 : [];
        if (列表.length) {
            const 按类 = { 物品: [], 人物: [], 其他: [] };
            for (const x of 列表) (按类[x.类别] || 按类.其他).push(`${x.名称}${x.简介 ? '（' + String(x.简介).slice(0, 30) + '）' : ''}`);
            块.push(`【自定义世界书 · 已有条目（开局初始化前就存在的）】\n${Object.entries(按类).filter(([, v]) => v.length).map(([k, v]) => `${k}：${v.join('、')}`).join('\n')}`);
        }
    } catch {
        /* 忽略 */
    }
    // 酒馆正在用的世界书（名称 + 条目数）
    try {
        const 书 = (await ctx.loadJiuGuanBooks?.()) || [];
        if (书.length) 块.push(`【酒馆世界书】${书.map((b) => `${b.name}（${(b.entries || []).length} 条）`).join('、')}`);
    } catch {
        /* 忽略 */
    }
    return { 文本: 块.join('\n\n'), 空: !块.length, cun };
}

/* ---------------- 提示词：开局状态协议 ---------------- */

const KAI_JU_XIE_YI = [
    '你是这一局游戏的「开局状态整理助手」。你的任务：根据下面给出的当前世界信息、玩家信息和预设指令，',
    '把这一局开局时的 玩家 / 关键人物 / 物品 整理成一份开局状态，供插件写入本局存档、自定义世界书和图鉴。',
    '',
    '请严格按以下格式回复（用 <开局状态> 包起来；没有的块可以省略；每个字段一行「字段名：值」）：',
    '<开局状态>',
    '<玩家>',
    '名称：…',
    '身份：…',
    '简介：…',
    '属性：体力：…；悟性：…',
    '</玩家>',
    '<人物>',
    '名称：…',
    '身份：…',
    '简介：…',
    '标签：…',
    '别称：…',
    '</人物>',
    '<物品>',
    '名称：…',
    '分类：…（如 武器 / 药剂 / 点心 / 日用品 / 杂物 …）',
    '简介：…',
    '属性：锋利：8；耐久：6',
    '材料构成：精铁：80%；木柄：20%',
    '重量：…',
    '评价：…',
    '效果：…',
    '专属字符串：<物品名称>名称：物品名称；属性：…</物品名称>',
    '数量：1',
    '谁：玩家（或某个 NPC 的名字）',
    '</物品>',
    '</开局状态>',
    '',
    '规则：',
    '1. 可以写多段 <人物>…</人物>、<物品>…</物品>；人物里不要重复写玩家自己。',
    '2. 物品的「谁」写玩家就记进玩家背包，写某个 NPC 的名字就挂到那个 NPC 名下；不写按玩家算。',
    '3. 分类请用常见分类名；物品尽量写全 简介 / 属性 / 材料构成 / 数量。',
    '4. 自定义世界书里已经有的条目不要重复建，名字要和已有条目一致。',
    '5. <开局状态> 外面可以附一段简短的中文说明（讲你做了什么安排），但不影响解析的是里面的三个块。',
].join('\n');

function daJianTiShi({ 预设指令, 世界信息, 玩家, 历史, 玩家说 }) {
    const 段 = [];
    段.push(KAI_JU_XIE_YI);
    段.push('');
    段.push('======== 本局预设指令（玩家写的，权重最高）========');
    段.push(String(预设指令 || '').trim() || '（玩家没写预设指令）');
    段.push('');
    段.push('======== 玩家信息 ========');
    段.push(`玩家名称：${玩家.名称}`);
    if (玩家.人设) 段.push(`玩家设定：${玩家.人设.slice(0, 2000)}`);
    if (玩家.角色) 段.push(`当前角色：${玩家.角色}`);
    段.push('');
    段.push('======== 当前世界信息 ========');
    段.push(世界信息 || '（没有拿到当前世界信息）');
    段.push('');
    段.push('======== 对话记录 ========');
    for (const m of 历史 || []) {
        if (m?.开场白) continue;
        段.push(`${m.角色 === '助手' ? '助手' : '玩家'}：${String(m.内容 || '').slice(0, 4000)}`);
    }
    if (玩家说) 段.push(`玩家：${玩家说}`);
    return 段.join('\n');
}

/* ---------------- 服务端调用 ---------------- */

function 存档参数(cun) {
    return cun ? { 存档: cun.jian, 名称: cun.ming || '' } : { 存档: '', 名称: '' };
}

async function duHuiHua(ctx, cun) {
    if (!cun) return { 消息: [], 玩家: null, 已初始化: false };
    const q = new URLSearchParams(存档参数(cun));
    try {
        const r = await qingQiuChaJian(`/ziDing/history?${q.toString()}`, undefined, 'GET');
        return {
            消息: Array.isArray(r.消息) ? r.消息 : [],
            玩家: r.玩家 || null,
            已初始化: !!r.已初始化,
            文件夹: r.文件夹 || '',
        };
    } catch {
        return { 消息: [], 玩家: null, 已初始化: false };
    }
}

async function cunHuiHua(ctx, cun, 消息) {
    if (!cun) return;
    try {
        await qingQiuChaJian('/ziDing/history', { ...存档参数(cun), 消息 }, 'POST');
    } catch {
        ctx.toast?.('本局开局对话保存失败，请检查酒馆服务端');
    }
}

/** 调用语言 API → 返回 AI 回复文字 */
async function faSongDuiHua(ctx, { 模式, 方案, 提示词, signal }) {
    if (模式 === 'duLi') {
        if (!方案) throw new Error('还没选独立 API 方案：到「语言 API 设置」里选一个方案，或切回「沿用酒馆预设 API」');
        const r = await qingQiuChaJian(
            '/agent/chat',
            {
                库: 'yuyan',
                方案,
                温度: 0.4,
                messages: [
                    { role: 'system', content: '你是一个认真、细致的游戏开局状态整理助手。' },
                    { role: 'user', content: 提示词 },
                ],
            },
            'POST',
            { signal }
        );
        const 内容 = String(r.内容 || r.ti?.内容 || '').trim();
        if (!内容) throw new Error('模型没有返回内容');
        return { 内容, 模型: r.模型 || r.方案 || 方案 };
    }
    // 沿用酒馆预设 API：getContext().generateRaw（酒馆公开接口；prompt 传 chat 数组，systemPrompt 走 system 段）
    const c = (() => {
        try {
            return ctx.getContext?.() || null;
        } catch {
            return null;
        }
    })();
    if (!c || typeof c.generateRaw !== 'function') {
        throw new Error('酒馆没提供 generateRaw()，没法沿用酒馆预设 API：请换用「独立 API 方案」，或更新酒馆');
    }
    try {
        if (typeof c.isGenerating === 'function' && c.isGenerating()) throw new Error('酒馆正在生成，等这一轮结束再发送');
    } catch (err) {
        if (String(err?.message || '').includes('正在生成')) throw err;
    }
    const 内容 = await c.generateRaw({
        prompt: [{ role: 'user', content: 提示词 }],
        systemPrompt: '你是一个认真、细致的游戏开局状态整理助手。',
        responseLength: 2400,
    });
    const 文 = String(内容 || '').trim();
    if (!文) throw new Error('酒馆预设 API 没有返回内容');
    return { 内容: 文, 模型: '酒馆预设' };
}

/* ---------------- 解析预览（正式解析在服务端 /ziDing/apply） ---------------- */

function yuLanKaiJu(text) {
    const m = /<开局状态>([\s\S]*?)<\/开局状态>/.exec(String(text || ''));
    const 块 = m ? m[1] : String(text || '');
    const 取 = (tag) => {
        const re = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'g');
        const arr = [];
        let x;
        while ((x = re.exec(块))) arr.push(x[1].trim());
        return arr;
    };
    const 字段 = (w, k) => {
        const x = new RegExp(`${k}[：:]\\s*([^\\n；;。]+)`).exec(w);
        return x ? x[1].trim() : '';
    };
    const 玩家块 = 取('玩家')[0] || '';
    const 玩家名 = 字段(玩家块, '名称');
    const 人物 = 取('人物').map((w) => 字段(w, '名称')).filter(Boolean);
    const 物品 = 取('物品').map((w) => ({ 名称: 字段(w, '名称'), 谁: 字段(w, '谁') || '玩家', 数量: 字段(w, '数量') || '1' })).filter((x) => x.名称);
    return { 有块: !!m, 玩家: 玩家名, 人物, 物品 };
}

/* ---------------- 面板 ---------------- */

export function mountTiShi(view, ctx = {}) {
    loadCss(CSS_URL);

    let destroyed = false;
    let cun = huoQuDangQianCunDang(ctx.getContext);
    let 消息们 = [];
    let 已初始化 = false;
    let 上次玩家 = null;
    let api方案 = [];
    let 加载中 = false;
    let 加载序号 = 0;
    let 开局已加载 = false;
    let 发送中 = false;
    let 控制器 = null;
    let 忙碌 = false;
    let 提示词文本 = '';
    /** 插件设置（settings.ziDing）：必须每次现取对象，改的是 settings 里的同一个对象 */
    const she = () => ziDingSheZhi(ctx);
    提示词文本 = String(she().yuShe?.[cun?.jian || ''] || '');

    view.innerHTML = `
        <div class="wdjg-dqsj-ts">
            <section class="wdjg-dqsj-ts-card wdjg-dqsj-ts-ren">
                <div class="wdjg-dqsj-ts-h">
                    <b><i class="fa-solid fa-address-card"></i> 故事人物 · 自动建档</b>
                    <label class="wdjg-dqsj-ts-auto"><input type="checkbox" data-role="ren-auto"> 发送前加入提示词</label>
                </div>
                <div class="wdjg-dqsj-ts-note">在酒馆正常聊天即可，不必另发请求。AI 按下方格式返回人物信息卡后，可在「角色库 → 非玩家」查看。再次提到人物时，对应档案与性格说明会随剧情提供给 AI。</div>
                <div class="wdjg-dqsj-ts-row">
                    <span class="wdjg-dqsj-ts-hint" data-role="ren-state" aria-live="polite"></span>
                    <button type="button" class="wdjg-btn" data-act="ren-copy"><i class="fa-regular fa-copy"></i> 复制人物提示词</button>
                </div>
                <details class="wdjg-dqsj-ts-fold" open>
                    <summary>提示词原文与示例 · ${REN_WU_ZI_DUAN.length} 个字段</summary>
                    <pre class="wdjg-dqsj-ts-spec" data-role="ren-spec">${esc(REN_WU_TI_SHI)}</pre>
                </details>
                <details class="wdjg-dqsj-ts-fold">
                    <summary>性格库 · ${Object.keys(XING_GE_KU).length} 种性格</summary>
                    <p class="wdjg-dqsj-ts-note">多种性格按权重组合，总和不超过 100%。</p>
                    <dl>${Object.entries(XING_GE_KU).map(([名, 文]) => `<dt>${esc(名)}</dt><dd>${esc(文)}</dd>`).join('')}</dl>
                </details>
                <details class="wdjg-dqsj-ts-fold">
                    <summary>心情库 · ${Object.keys(XIN_QING_KU).length} 种心情</summary>
                    <p class="wdjg-dqsj-ts-note">心情最多影响 30% 的性格。以下比例只分配临时影响，不会改写人物的基础性格。</p>
                    <dl>${Object.entries(XIN_QING_KU).map(([名, 权重]) => `<dt>${esc(名)}</dt><dd>${Object.entries(权重).map(([词, 值]) => `${esc(词)} ${esc(值)}%`).join(' · ')}</dd>`).join('')}</dl>
                </details>
            </section>
            <details class="wdjg-dqsj-ts-fold wdjg-dqsj-ts-manual" data-role="manual">
                <summary>开局状态助手 · 手动整理玩家、人物和物品</summary>
                <div class="wdjg-dqsj-ts-note">以下指令只在点击「发送」时使用，不会自动加入日常聊天。开局助手单独调用语言 API。</div>
            <div class="wdjg-dqsj-ts-card">
                <div class="wdjg-dqsj-ts-h"><b><i class="fa-solid fa-scroll"></i> 当前世界 · 预设指令</b><span data-role="cun"></span></div>
                <textarea class="wdjg-input wdjg-dqsj-ts-textarea" data-role="yushe" rows="3"
                    placeholder="写这一局的预设指令：世界风格、开局地点、身份、要带的物品、必须出现的人物……（按存档单独保存，发送时权重最高）"></textarea>
                <div class="wdjg-dqsj-ts-row">
                    <span class="wdjg-dqsj-ts-hint" data-role="yushe-hint"></span>
                    <span class="wdjg-dqsj-ts-right">
                        <button type="button" class="wdjg-btn" data-act="yushe-save"><i class="fa-solid fa-floppy-disk"></i> 保存指令</button>
                    </span>
                </div>
            </div>

            <div class="wdjg-dqsj-ts-card">
                <div class="wdjg-dqsj-ts-h"><b><i class="fa-solid fa-plug"></i> 语言 API</b><span class="wdjg-dqsj-ts-hint" data-role="api-hint"></span></div>
                <div class="wdjg-dqsj-ts-row wdjg-dqsj-ts-api">
                    <label class="wdjg-dqsj-ts-radio"><input type="radio" name="wdjg-dqsj-ts-api" value="jiuGuan" data-role="api-mode"> 沿用酒馆预设 API</label>
                    <label class="wdjg-dqsj-ts-radio"><input type="radio" name="wdjg-dqsj-ts-api" value="duLi" data-role="api-mode"> 独立 API 方案</label>
                    <select class="wdjg-input wdjg-dqsj-ts-select" data-role="api-plan" title="独立 API 方案（语言 API 库）"></select>
                    <button type="button" class="wdjg-btn" data-act="api-refresh" title="重新读取语言 API 方案"><i class="fa-solid fa-rotate"></i></button>
                    <button type="button" class="wdjg-btn" data-act="api-lib" title="打开语言 API 方案库"><i class="fa-solid fa-book"></i> API 库</button>
                </div>
                <div class="wdjg-dqsj-ts-note">「沿用酒馆预设 API」走酒馆当前选的模型 / 预设；「独立 API 方案」用插件 API 方案库「语言API设置」里的方案（密钥不出服务端，经 /agent/chat 调用）。</div>
            </div>

            <div class="wdjg-dqsj-ts-card">
                <div class="wdjg-dqsj-ts-h">
                    <b><i class="fa-solid fa-comments"></i> 开局状态对话</b>
                    <span class="wdjg-dqsj-ts-right">
                        <span class="wdjg-dqsj-ts-hint" data-role="kai-ju-hint"></span>
                        <button type="button" class="wdjg-btn danger" data-act="reset" title="清空这份存档的开局对话"><i class="fa-solid fa-rotate-left"></i> 重新开始</button>
                    </span>
                </div>
                <div class="wdjg-dqsj-ts-note">点「发送」时会把 预设指令 + 当前世界信息 + 玩家信息 一起发给 AI，让它回一段 &lt;开局状态&gt;。拿到回复后点「写入开局状态」：
                    玩家 → 当前世界.json 的玩家属性/简介 + 自定义世界书「人物」条目；人物 → 自定义世界书「人物」条目（NPC）；物品 → 本局自定义世界书和图鉴，并归到 玩家背包 / NPC 名下。</div>
                <div class="wdjg-dqsj-ts-chat" data-role="chat"></div>
                <div class="wdjg-dqsj-ts-input">
                    <textarea class="wdjg-input" data-role="say" rows="2" placeholder="对 AI 说：比如「按预设指令来，玩家叫林墨，开局带一把柳叶刀」"></textarea>
                    <div class="wdjg-dqsj-ts-act">
                        <button type="button" class="wdjg-btn primary" data-act="send"><i class="fa-solid fa-paper-plane"></i> 发送</button>
                        <button type="button" class="wdjg-btn" data-act="stop" style="display:none"><i class="fa-solid fa-stop"></i> 停止</button>
                    </div>
                </div>
                <div class="wdjg-dqsj-ts-err" data-role="err" style="display:none"></div>
            </div>
            </details>
        </div>`;

    const root = view.querySelector('.wdjg-dqsj-ts');
    const $ = (r) => root.querySelector(`[data-role="${r}"]`);
    const cunEl = $('cun');
    const yuSheEl = $('yushe');
    const yuSheHint = $('yushe-hint');
    const apiHint = $('api-hint');
    const apiPlanEl = $('api-plan');
    const chatEl = $('chat');
    const sayEl = $('say');
    const errEl = $('err');
    const sendBtn = root.querySelector('[data-act="send"]');
    const stopBtn = root.querySelector('[data-act="stop"]');
    const kaiJuHint = $('kai-ju-hint');
    const manual = $('manual');

    const toast = (t) => ctx.toast?.(t);

    function xianShiCuo(msg) {
        if (!msg) {
            errEl.style.display = 'none';
            errEl.textContent = '';
            return;
        }
        errEl.style.display = '';
        errEl.textContent = msg;
    }

    /* ---------------- 渲染 ---------------- */

    function renderRenWu() {
        const kai = renWuKaiQi();
        $('ren-auto').checked = kai;
        const 规范 = quRenWuYuSheWen() ?? '';
        const specEl = $('ren-spec');
        if (specEl) specEl.textContent = 规范 || '人物卡预设文件不存在或已停用';
        $('ren-state').textContent = kai ? `已开启 · 规则 ${规范.length} 字` : '已关闭 · 不再附加人物提示词';
    }

    function renderHead() {
        cunEl.textContent = cun ? `存档：${cun.ming}` : '还没有打开聊天存档';
        yuSheEl.value = 提示词文本;
        yuSheHint.textContent = 提示词文本.trim() ? `${提示词文本.trim().length} 字` : '还没写预设指令';
    }

    function renderApi() {
        const set = she();
        root.querySelectorAll('[data-role="api-mode"]').forEach((r) => {
            r.checked = r.value === set.apiMoShi;
        });
        if (!api方案.length) {
            apiPlanEl.innerHTML = '<option value="">（语言 API 库里还没有方案）</option>';
        } else {
            apiPlanEl.innerHTML =
                '<option value="">— 选择方案 —</option>' +
                api方案.map((x) => `<option value="${esc(x.mingCheng)}">${esc(x.mingCheng)}${x.moXing ? ' · ' + esc(x.moXing) : ''}</option>`).join('');
            apiPlanEl.value = api方案.some((x) => x.mingCheng === set.fangAn) ? set.fangAn : '';
        }
        const 选 = api方案.find((x) => x.mingCheng === set.fangAn);
        apiPlanEl.disabled = set.apiMoShi !== 'duLi' || !api方案.length;
        apiHint.textContent =
            set.apiMoShi === 'jiuGuan'
                ? '沿用酒馆预设'
                : 选
                  ? `独立方案：${选.mingCheng}${选.moXing ? '（' + 选.moXing + '）' : ''}`
                  : '独立方案：还没选';
    }

    function 摘要(t) {
        const 玩家 = t.玩家 ? `玩家：${t.玩家.名称}` : '';
        const 人物 = t.人物?.length ? `人物 ${t.人物.length} 个` : '';
        const 物品 = t.物品?.length ? `物品 ${t.物品.length} 件` : '';
        return [玩家, 人物, 物品].filter(Boolean).join(' · ') || '（没读到玩家 / 人物 / 物品）';
    }

    function renderChat() {
        if (!cun) {
            chatEl.innerHTML = `<div class="wdjg-dqsj-ts-empty">还没有打开聊天存档：先在酒馆里选中一个角色或群聊的聊天记录。</div>`;
            return;
        }
        if (!消息们.length) {
            chatEl.innerHTML = `<div class="wdjg-dqsj-ts-empty">还没有对话。写好上面的预设指令，点下面输入框旁的「发送」开始。</div>`;
            return;
        }
        chatEl.innerHTML = 消息们
            .map((m, i) => {
                const 我 = m.角色 !== '助手';
                const 预览 = !我 && (m.生成 || /<开局状态>/.test(m.内容 || '')) ? yuLanKaiJu(m.内容) : null;
                const 预览Html = 预览 && (预览.玩家 || 预览.人物.length || 预览.物品.length)
                    ? `<div class="wdjg-dqsj-ts-preview">
                            ${预览.有块 ? '' : '<div class="wdjg-dqsj-ts-warn">回复里没找到 &lt;开局状态&gt;…&lt;/开局状态&gt;，写入会按整段解析（物品可能读不到）</div>'}
                            ${预览.玩家 ? `<div>玩家：<b>${esc(预览.玩家)}</b></div>` : ''}
                            ${预览.人物.length ? `<div>人物：${esc(预览.人物.join('、'))}</div>` : ''}
                            ${预览.物品.length ? `<div>物品：${预览.物品.map((x) => `${esc(x.名称)}（${esc(x.谁)} ×${esc(x.数量)}）`).join('、')}</div>` : ''}
                            <div class="wdjg-dqsj-ts-apply-row">
                                <button type="button" class="wdjg-btn primary" data-act="apply" data-i="${i}"><i class="fa-solid fa-file-import"></i> 写入开局状态</button>
                            </div>
                        </div>`
                    : '';
                return `
                    <div class="wdjg-dqsj-ts-msg ${我 ? 'me' : 'bot'}${m.失败 ? ' fail' : ''}">
                        <div class="wdjg-dqsj-ts-bubble">${esc(m.内容)}</div>
                        <div class="wdjg-dqsj-ts-meta">${我 ? '我' : '助手'}${m.时间 ? ' · ' + shiJian(m.时间) : ''}${m.失败 ? ' · 失败' : ''}</div>
                        ${预览Html}
                    </div>`;
            })
            .join('');
        // 滚动到底
        chatEl.scrollTop = chatEl.scrollHeight;
    }

    function renderKaiJuHint() {
        if (!cun) {
            kaiJuHint.textContent = '';
            return;
        }
        已初始化 && 上次玩家
            ? (kaiJuHint.textContent = `已写入：${上次玩家.名称 || ''}${上次玩家.初始化时间 ? ' · ' + shiJian(上次玩家.初始化时间) : ''}`)
            : (kaiJuHint.textContent = 已初始化 ? '已写入开局状态' : '还没写入开局状态');
    }

    function renderAll() {
        renderHead();
        renderApi();
        renderChat();
        renderKaiJuHint();
    }

    /* ---------------- 数据 ---------------- */

    async function reload() {
        const 本次 = ++加载序号;
        renderRenWu();
        const next = huoQuDangQianCunDang(ctx.getContext);
        if (cun?.jian !== next?.jian) {
            控制器?.abort();
            消息们 = [];
            已初始化 = false;
            上次玩家 = null;
            sayEl.value = '';
            yuSheEl.value = '';
            chatEl.textContent = '';
        }
        cun = next;
        提示词文本 = String(ziDingSheZhi(ctx).yuShe?.[cun?.jian || ''] || '');
        开局已加载 = false;
        加载中 = false;
        if (!manual.open) return;
        加载中 = true;
        sendBtn.disabled = true;
        renderHead();
        chatEl.textContent = '正在读取开局记录…';
        const [会, 案] = await Promise.all([
            duHuiHua(ctx, cun),
            (async () => {
                try {
                    return await saoTiaoMu(KU_YU_YAN);
                } catch {
                    return null;
                }
            })(),
        ]);
        if (destroyed || 本次 !== 加载序号) return;
        加载中 = false;
        开局已加载 = true;
        sendBtn.disabled = 发送中;
        消息们 = 会.消息;
        上次玩家 = 会.玩家;
        已初始化 = !!会.已初始化;
        api方案 = Array.isArray(案) ? 案 : [];
        renderAll();
        if (!cun) xianShiCuo('');
        else if (案 === null) apiHint.textContent = '读取语言 API 方案失败（服务端插件没装或酒馆没重启？）';
    }

    async function 保存指令() {
        提示词文本 = String(yuSheEl.value || '');
        const z = ziDingSheZhi(ctx);
        if (cun) z.yuShe[cun.jian] = 提示词文本;
        cunSheZhi(ctx);
        toast?.('预设指令已保存（按当前存档）');
        renderHead();
    }

    async function 发送() {
        if (发送中 || 加载中) return;
        if (!cun) return toast?.('先打开一个聊天存档');
        const 预设指令 = String(yuSheEl.value || '').trim();
        提示词文本 = 预设指令;
        const z = ziDingSheZhi(ctx);
        z.yuShe[cun.jian] = 提示词文本;
        cunSheZhi(ctx);
        const 玩家说 = String(sayEl.value || '').trim();
        if (!预设指令 && !玩家说) return toast?.('先写预设指令或说点什么再发送');
        xianShiCuo('');
        发送中 = true;
        sendBtn.disabled = true;
        stopBtn.style.display = '';
        控制器 = new AbortController();
        const 玩家 = huoQuWanJia((() => {
            try {
                return ctx.getContext?.() || null;
            } catch {
                return null;
            }
        })());
        const 发起档 = cun.jian;
        const 现在 = Date.now();
        const 我条 = { 角色: '我', 内容: 玩家说 || '（按预设指令开始）', 时间: 现在 };
        const 正在条 = { 角色: '助手', 内容: '正在生成…', 时间: Date.now(), 生成: true };
        消息们 = [...消息们, 我条, 正在条];
        renderChat();
        try {
            const 世界 = await huoQuShiJieXinXi(ctx);
            if (destroyed || 发起档 !== cun?.jian) return;
            const 历史 = 消息们.filter((m) => m !== 正在条 && m !== 我条);
            const 提示词 = daJianTiShi({ 预设指令, 世界信息: 世界.文本, 玩家, 历史, 玩家说 });
            const r = await faSongDuiHua(ctx, {
                模式: z.apiMoShi,
                方案: z.fangAn,
                提示词,
                signal: 控制器.signal,
            });
            if (destroyed || 发起档 !== cun?.jian) return;
            正在条.内容 = r.内容;
            正在条.时间 = Date.now();
            delete 正在条.生成;
            正在条.生成 = true;
            await cunHuiHua(ctx, cun, 消息们.filter(m => !m.失败 && m.内容 !== '正在生成…'));
        } catch (err) {
            if (destroyed || 发起档 !== cun?.jian) return;
            const 停 = 控制器?.signal?.aborted;
            正在条.内容 = 停 ? '（已停止）' : '发送失败：' + String(err?.message || err);
            正在条.失败 = true;
            delete 正在条.生成;
            if (!停) xianShiCuo(String(err?.message || err));
            // 失败时把玩家说放回输入框，方便改一下重试
            if (!停 && 玩家说 && !sayEl.value) sayEl.value = 玩家说;
        } finally {
            发送中 = false;
            控制器 = null;
            if (!destroyed) {
                sendBtn.disabled = false;
                stopBtn.style.display = 'none';
                renderChat();
            }
        }
    }

    async function 写入(i) {
        const 写入档 = cun?.jian;
        const m = 消息们[i];
        if (!m || m.角色 === '我' || 忙碌) return;
        if (!cun) return toast?.('先打开一个聊天存档');
        if (String(m.内容 || '').trim().startsWith('（已停止）') || m.失败) return toast?.('这条回复不算数，重新生成一条再写入');
        忙碌 = true;
        try {
            const r = await qingQiuChaJian(
                '/ziDing/apply',
                {
                    ...存档参数(cun),
                    文本: m.内容,
                    来源世界: 玩家名(),
                    写当前世界: true,
                },
                'POST'
            );
            if (destroyed || 写入档 !== cun?.jian) return;
            if (r.当前世界) tongBuTouFang(写入档, r.当前世界.NPC);
            const 已写 = Array.isArray(r.已写) ? r.已写 : [];
            const 物 = 已写.filter((x) => x.类别 === '物品').length;
            const 人 = 已写.filter((x) => x.类别 === '人物').length;
            toast?.(`开局状态已写入本局：人物 ${人} 条、物品 ${物} 件${r.玩家?.名称 ? '、玩家 ' + r.玩家.名称 : ''}`);
            上次玩家 = r.玩家 || 上次玩家;
            已初始化 = true;
            renderKaiJuHint();
            // 标记这条回复已写入
            m.已写入 = { 时间: Date.now(), 已写 };
            try {
                await cunHuiHua(ctx, cun, 消息们.filter(x => !x.失败 && x.内容 !== '正在生成…'));
            } catch {
                /* 忽略 */
            }
            ctx.onSynced?.(r);
            try {
                globalThis.dispatchEvent(new CustomEvent('wdjg-ziding-changed', { detail: r }));
            } catch {
                /* 忽略 */
            }
        } catch (err) {
            xianShiCuo('写入失败：' + String(err?.message || err));
            toast?.('写入开局状态失败：' + String(err?.message || err));
        } finally {
            忙碌 = false;
        }
    }

    function 玩家名() {
        try {
            return String(ctx.getContext?.()?.name1 || '').trim();
        } catch {
            return '';
        }
    }

    /* ---------------- 事件 ---------------- */

    function onManualToggle() {
        if (manual.open && !开局已加载 && !加载中) reload().catch((err) => {
            加载中 = false;
            if (!destroyed) xianShiCuo('开局助手加载失败：' + String(err?.message || err));
        });
    }

    async function copyRenWu() {
        const 规范 = quRenWuYuSheWen() ?? '';
        if (!规范) return toast('人物卡预设未加载或已删除');
        try {
            await navigator.clipboard.writeText(规范);
            if (!destroyed) toast('已复制人物提示词');
        } catch {
            if (destroyed) return;
            $('ren-spec').parentElement.open = true;
            toast('无法访问剪贴板，请选中提示词原文复制');
        }
    }

    function onClick(e) {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const act = btn.dataset.act;
        if (act === 'ren-copy') return void copyRenWu();
        if (act === 'yushe-save') return void 保存指令();
        if (act === 'api-refresh') return void reloadApi();
        if (act === 'api-lib') {
            root.querySelectorAll('.wdjg-dqsj-ts').forEach(() => {});
            ctx.openApiLib?.();
            return;
        }
        if (act === 'send') return void 发送();
        if (act === 'stop') {
            try {
                控制器?.abort();
            } catch {
                /* 忽略 */
            }
            return;
        }
        if (act === 'apply') return void 写入(Number(btn.dataset.i));
        if (act === 'reset') {
            if (!cun) return;
            if (!globalThis.confirm?.('清空这份存档的开局对话记录？（已写入的开局状态和自定义世界书条目不受影响）')) return;
            消息们 = [];
            cunHuiHua(ctx, cun, []);
            renderChat();
            toast?.('开局对话已清空');
            return;
        }
    }

    async function reloadApi() {
        try {
            api方案 = await saoTiaoMu(KU_YU_YAN);
            if (!destroyed) {
                xianShiCuo('');
                renderApi();
            }
            toast?.('已刷新语言 API 方案');
        } catch (err) {
            apiHint.textContent = '读取失败：' + String(err?.message || err);
        }
    }

    function onInput(e) {
        const t = e.target;
        if (t?.dataset?.role === 'yushe') {
            提示词文本 = t.value || '';
            yuSheHint.textContent = 提示词文本.trim() ? `${提示词文本.trim().length} 字` : '还没写预设指令';
        }
    }

    function onChange(e) {
        const t = e.target;
        if (t === $('ren-auto')) {
            try {
                sheRenWuKaiQi(t.checked);
            } catch (err) {
                toast('切换人物提示词失败：' + String(err?.message || err));
            }
            renderRenWu();
            return;
        }
        if (t?.dataset?.role === 'api-mode') {
            const z = ziDingSheZhi(ctx);
            z.apiMoShi = t.value === 'duLi' ? 'duLi' : 'jiuGuan';
            cunSheZhi(ctx);
            renderApi();
            return;
        }
        if (t?.dataset?.role === 'api-plan') {
            const z = ziDingSheZhi(ctx);
            z.fangAn = t.value || '';
            cunSheZhi(ctx);
            renderApi();
        }
    }

    function onKey(e) {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target === sayEl) {
            e.preventDefault();
            void 发送();
        }
    }

    function onApiChanged() {
        if (manual.open || 开局已加载) reloadApi();
    }

    manual.addEventListener('toggle', onManualToggle);
    function onYuSheChanged() {
        if (destroyed) return;
        renderRenWu();
    }
    window.addEventListener('wdjg-yushe-changed', onYuSheChanged);
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onChange);
    root.addEventListener('keydown', onKey);
    document.addEventListener('wdjg-api-changed', onApiChanged);

    renderHead();
    renderApi();
    reload().catch(() => {});

    return {
        reload() {
            if (!destroyed) reload().catch(() => {});
        },
        destroy() {
            if (destroyed) return;
            destroyed = true;
            try {
                控制器?.abort();
            } catch {
                /* 忽略 */
            }
            manual.removeEventListener('toggle', onManualToggle);
            window.removeEventListener('wdjg-yushe-changed', onYuSheChanged);
            root.removeEventListener('click', onClick);
            root.removeEventListener('input', onInput);
            root.removeEventListener('change', onChange);
            root.removeEventListener('keydown', onKey);
            document.removeEventListener('wdjg-api-changed', onApiChanged);
            view.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

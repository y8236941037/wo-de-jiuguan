/**
 * ZiFuGuiZe.js — 字符串规则（位置：插件本体/公共/字符串规则/脚本/）
 *
 * 「字符串规则」= 一对开始 / 结束标记，用来把 API 生成的特定内容包起来，让插件能准确识别。
 * 例：物品要整段用 <物品>…</物品> 包裹，并在里面用 <物品种类>食物</物品种类> 标明种类。
 *
 * 三部分：
 *   1) 规则：内置规则（物品、物品种类）+ 用户自定义规则，都存在扩展设置 ziFu 里
 *   2) 提取：在当前聊天的消息里找出所有用规则包起来的内容（只在用户点「搜索」时运行，不常驻）
 *   3) 提示词：把规则写成一段说明，通过酒馆的 setExtensionPrompt 注入给 API，让它照规则生成
 *
 * 只读取聊天，不改聊天。注入的提示词只在酒馆发请求时生效。
 *
 * 导出：
 *   huoQuGuiZe(getSettings)                  全部规则（内置 + 自定义），按顺序
 *   huoQuZiFuSheZhi(getSettings)             { tiShiKaiGuan, zidingYi, tiShiFuJia }（不存在时补默认值）
 *   jiaoYanZiDingYi(input, getSettings)      校验并生成一条自定义规则 → { ok, 规则?, cuo? }
 *   shanChuZiDingYi(getSettings, id)         删除一条自定义规则
 *   chouQu(messages, rules)                  提取：{ 规则: [{ id, 名称, 数量, 未闭合, 项, 截断 }], 总数 }
 *   shengChengTiShi(rules, fuJia, getSettings, cun) 生成提示词文字（含「世界简介」预设；cun = 当前存档）
 *   shuaXinTiShi(getContext, getSettings)    按当前设置刷新注入（关闭时注入空字符串）
 *   anZhuangZiFuTiShi(getContext, getSettings) 启动时调用一次：应用注入
 */
import { huoQuDangQianCunDang } from '../../脚本/CunDang.js';
import { huoQuTiShiSheZhi, yingGaiZhuRu } from './TiShiYuShe.js';
import { quShiJieYuSheWen, quQiTaYuSheWen } from './TiShiYuSheKu.js';

const TI_SHI_KEY = 'wo-de-jiuguan-zifu';
const XIANG_SHI_MING_ZUI_CHANG = 20;
const BIAO_JI_ZUI_CHANG = 40;
const MEI_GUI_ZE_ZUI_DUO_XIANG = 500; // 每条规则最多列出多少条，防止界面卡死
const NEI_RONG_JIE_DUAN = 300;

/** 内置规则：不能删除，也不能改名 */
export const NEI_ZHI_GUI_ZE = Object.freeze([
    Object.freeze({ id: 'wupin', 名称: '物品', 开始: '<物品>', 结束: '</物品>', 子规则: 'wupin-zhonglei', 内置: true }),
    Object.freeze({ id: 'wupin-zhonglei', 名称: '物品种类', 开始: '<物品种类>', 结束: '</物品种类>', 内置: true }),
    Object.freeze({ id: 'juese', 名称: '角色', 开始: '<角色>', 结束: '</角色>', 内置: true }),
    Object.freeze({ id: 'jineng', 名称: '技能', 开始: '<技能>', 结束: '</技能>', 内置: true }),
]);

function ctxOf(getContext) {
    const f = getContext || globalThis.SillyTavern?.getContext;
    try {
        return (typeof f === 'function' ? f() : f) || {};
    } catch {
        return {};
    }
}

/** 取（并补齐）字符串设置。没有就创建默认值 */
export function huoQuZiFuSheZhi(getSettings) {
    const s = getSettings?.();
    if (!s) return { tiShiKaiGuan: false, zidingYi: [], tiShiFuJia: '' };
    if (!s.ziFu || typeof s.ziFu !== 'object') s.ziFu = {};
    const z = s.ziFu;
    if (typeof z.tiShiKaiGuan !== 'boolean') z.tiShiKaiGuan = true;
    if (!Array.isArray(z.zidingYi)) z.zidingYi = [];
    if (typeof z.tiShiFuJia !== 'string') z.tiShiFuJia = '';
    return z;
}

/** 全部规则：内置在前，自定义在后 */
export function huoQuGuiZe(getSettings) {
    const zi = huoQuZiFuSheZhi(getSettings);
    const zdy = zi.zidingYi
        .filter((g) => g && typeof g.id === 'string' && g.开始 && g.结束)
        .map((g) => ({ id: g.id, 名称: String(g.名称), 开始: String(g.开始), 结束: String(g.结束), 内置: false }));
    return [...NEI_ZHI_GUI_ZE, ...zdy];
}

/** 校验输入的自定义规则，返回可保存的对象或中文错误 */
export function jiaoYanZiDingYi(input, getSettings) {
    const ming = String(input?.名称 ?? '').trim();
    const kai = String(input?.开始 ?? '').trim();
    const jie = String(input?.结束 ?? '').trim();
    if (!ming) return { ok: false, cuo: '请填写字符串的名称' };
    if (ming.length > XIANG_SHI_MING_ZUI_CHANG) return { ok: false, cuo: `名称最多 ${XIANG_SHI_MING_ZUI_CHANG} 个字` };
    if (!kai || !jie) return { ok: false, cuo: '开始标记和结束标记都要填' };
    if (kai.length > BIAO_JI_ZUI_CHANG || jie.length > BIAO_JI_ZUI_CHANG) {
        return { ok: false, cuo: `标记最多 ${BIAO_JI_ZUI_CHANG} 个字符` };
    }
    if (kai === jie) return { ok: false, cuo: '开始标记和结束标记不能一样' };

    const yiYou = huoQuGuiZe(getSettings);
    if (yiYou.some((g) => g.名称 === ming)) return { ok: false, cuo: `已经有名为「${ming}」的字符串了` };
    if (yiYou.some((g) => g.开始 === kai)) return { ok: false, cuo: `开始标记「${kai}」已经被用过了` };

    return { ok: true, 规则: { id: 'zdy-' + Date.now().toString(36), 名称: ming, 开始: kai, 结束: jie } };
}

/** 删除自定义规则（内置规则删不掉） */
export function shanChuZiDingYi(getSettings, id) {
    const zi = huoQuZiFuSheZhi(getSettings);
    const before = zi.zidingYi.length;
    zi.zidingYi = zi.zidingYi.filter((g) => g.id !== id);
    return zi.zidingYi.length !== before;
}

/* ---------------- 提取 ---------------- */

/** 在一段文字里找出所有 开始…结束 的块。未闭合的也记下来（标 未闭合） */
function zhaoKuai(text, rule) {
    const out = [];
    let pos = 0;
    while (out.length < MEI_GUI_ZE_ZUI_DUO_XIANG + 1) {
        const a = text.indexOf(rule.开始, pos);
        if (a < 0) break;
        const from = a + rule.开始.length;
        const b = text.indexOf(rule.结束, from);
        if (b < 0) {
            out.push({ 内容: text.slice(from), 未闭合: true });
            break;
        }
        out.push({ 内容: text.slice(from, b), 未闭合: false });
        pos = b + rule.结束.length;
    }
    return out;
}

function jieDuan(s) {
    const one = String(s || '')
        .replace(/\s+/g, ' ')
        .trim();
    return one.length > NEI_RONG_JIE_DUAN ? { wen: one.slice(0, NEI_RONG_JIE_DUAN), 截断: true } : { wen: one, 截断: false };
}

/**
 * 提取：在聊天消息里找出所有规则包起来的内容。
 * @param {Array<{mes?:string, name?:string, is_user?:boolean}>} messages 聊天消息（酒馆的 chat 数组）
 * @param {Array<{id, 名称, 开始, 结束, 子规则?}>} rules 规则（huoQuGuiZe 的结果）
 */
export function chouQu(messages, rules) {
    const list = Array.isArray(messages) ? messages : [];
    const guiZe = Array.isArray(rules) ? rules : [];
    const byId = new Map(guiZe.map((g) => [g.id, g]));

    const jieGuo = guiZe.map((g) => ({ id: g.id, 名称: g.名称, 数量: 0, 未闭合: 0, 项: [], 截断: false }));

    list.forEach((m, idx) => {
        const text = String(m?.mes ?? '');
        if (!text) return;
        const shuoHua = m?.is_user ? '用户' : String(m?.name || '角色');

        guiZe.forEach((g, i) => {
            if (!g.开始 || !g.结束 || !text.includes(g.开始)) return;
            const slot = jieGuo[i];
            for (const kuai of zhaoKuai(text, g)) {
                if (kuai.未闭合) slot.未闭合++;
                slot.数量++;
                if (slot.项.length >= MEI_GUI_ZE_ZUI_DUO_XIANG) {
                    slot.截断 = true;
                    continue;
                }
                const { wen, 截断 } = jieDuan(kuai.内容);
                const item = { 序号: idx + 1, 说话人: shuoHua, 内容: wen, 内容截断: 截断, 未闭合: kuai.未闭合 };
                // 有子规则（如 物品 → 物品种类）：在块里再找一次，取第一个
                const zi = g.子规则 ? byId.get(g.子规则) : null;
                if (zi && !kuai.未闭合) {
                    const first = zhaoKuai(kuai.内容, zi)[0];
                    if (first) item[zi.名称] = jieDuan(first.内容).wen;
                }
                slot.项.push(item);
            }
        });
    });

    const 总数 = jieGuo.reduce((n, g) => n + g.数量, 0);
    return { 规则: jieGuo, 总数 };
}

/* ---------------- 提示词 ---------------- */

/** 世界简介预设的提示词（最高优先级：第一次回复时先输出世界简介，再写故事正文） */
function shiJieJianJieDuan() {
    const k = '<世界简介>';
    const j = '</世界简介>';
    return [
        '【最高优先级 · 世界简介 · 只在新开存档的第一次回复生效】',
        '这是这段故事的开头。请先写出世界简介：把故事的背景、地点、时代、主要势力等，用 ' + k + ' 与 ' + j + ' 包裹，',
        '放在回复的最前面、故事正文之前。',
        '格式示例：' + k + '这里写世界简介（两三句话到一小段）' + j,
        '世界简介写完，再接着写故事正文（正文里不要重复世界简介）。',
        '此后每一轮的回复都不需要再写世界简介。',
    ].join('\n');
}

/**
 * 把规则写成给 API 看的说明。自定义规则和内置规则一起写进去，补充说明附在最后。
 * @param {Array} rules         huoQuGuiZe 的结果
 * @param {string} fuJia        补充说明
 * @param {object} [getSettings] 设置取值函数（用来判断「世界简介」预设开关 & 这份存档是否已拿到简介）
 * @param {object|null} [cun]   当前存档（huoQuDangQianCunDang 的结果）：
 *                              · 不传（undefined）→ 不知道存档：开关开着就写「世界简介」；
 *                              · 传了（含 null）→ 只有「开关开着 + 这份存档还没拿到过简介」才写。
 */
export function shengChengTiShi(rules, fuJia = '', getSettings = null, cun = undefined, 上下文文本 = undefined) {
    const guiZe = Array.isArray(rules) ? rules : [];
    const lines = [];

    // 最高优先级：世界简介预设（只在这份存档还没拿到过世界简介时写进去）
    let yuSheKai = true;
    if (getSettings) {
        try {
            yuSheKai = huoQuTiShiSheZhi(getSettings).shiJieJianJie.启用 !== false;
        } catch {
            yuSheKai = true;
        }
    }
    let zhuShe = yuSheKai;
    if (yuSheKai && cun !== undefined) {
        zhuShe = !!(cun && getSettings && yingGaiZhuRu(getSettings, cun));
    }
    if (zhuShe) {
        const 简介 = quShiJieYuSheWen();
        if (简介 !== null) lines.push(简介);
    }

    lines.push('【字符串规则】插件会识别下列标记，生成内容时必须严格遵守：');

    const wupin = guiZe.find((g) => g.id === 'wupin');
    const zhonglei = guiZe.find((g) => g.id === 'wupin-zhonglei');
    if (wupin) {
        const zl = zhonglei ? `，并在 ${wupin.开始} 内部用 ${zhonglei.开始}种类名${zhonglei.结束} 标明种类（如 食物、武器、药剂）` : '';
        lines.push(
            `- 物品：凡是生成、给予或描述玩家可以获得的物品，整段用 ${wupin.开始} 与 ${wupin.结束} 包裹${zl}。`
        );
        if (zhonglei) {
            lines.push(`  示例：${wupin.开始}${zhonglei.开始}食物${zhonglei.结束}苹果：脆甜多汁。${wupin.结束}`);
        }
    }

    const juese = guiZe.find((g) => g.id === 'juese');
    // 人物卡开启时不再同时要求模型生成旧式 <角色> 摘要。
    if (juese && getSettings?.()?.renWuKaiQi === false) {
        lines.push(`- 角色：生成新登场或需要记录的角色时，整段用 ${juese.开始} 与 ${juese.结束} 包裹，第一行写名称，之后写简介。仅与玩家实际见面、对话或互动过的人物另起一行写「已接触：是」。`);
    }
    const jineng = guiZe.find((g) => g.id === 'jineng');
    if (jineng) {
        lines.push(`- 技能：生成角色可以使用的技能时，整段用 ${jineng.开始} 与 ${jineng.结束} 包裹，第一行写名称，之后写效果。`);
    }

    for (const g of guiZe) {
        if (g.内置) continue;
        lines.push(`- ${g.名称}：需要标记的内容，用 ${g.开始} 与 ${g.结束} 包裹。`);
    }

    lines.push('标记只用于包裹内容，不要改写标记文字，也不要在标记之外随意重复使用。');
    const fu = String(fuJia || '').trim();
    if (fu) lines.push(fu);
    // 用户新增的提示词预设文本：一条预设可有多个条目，全部启用条目按顺序追加。
    for (const y of quQiTaYuSheWen(上下文文本)) lines.push(`【提示词预设 · ${y.名称}】\n${y.文本}`);
    return lines.join('\n');
}

/** 按当前设置刷新注入：开关关闭时注入空字符串（酒馆会忽略空内容） */
export function shuaXinTiShi(getContext, getSettings) {
    const ctx = ctxOf(getContext);
    if (typeof ctx.setExtensionPrompt !== 'function') {
        return { ok: false, cuo: '酒馆没提供 setExtensionPrompt，无法注入字符串规则提示词' };
    }
    const zi = huoQuZiFuSheZhi(getSettings);
    if (!zi.tiShiKaiGuan) {
        ctx.setExtensionPrompt(TI_SHI_KEY, '', 0, 0, false, 0);
        return { ok: true, 开启: false };
    }
    // 当前存档：决定「世界简介」预设还要不要写进去（每份存档只第一次注入）
    let cun = null;
    try {
        cun = huoQuDangQianCunDang(getContext);
    } catch {
        cun = null;
    }
    const 最近 = (Array.isArray(ctx.chat) ? ctx.chat.slice(-6).map((m) => String(m?.mes || '')).join('\n') : '');
    const text = shengChengTiShi(huoQuGuiZe(getSettings), zi.tiShiFuJia, getSettings, cun, 最近);
    // position 0 = IN_PROMPT（酒馆 extension_prompt_types.IN_PROMPT），role 0 = SYSTEM
    ctx.setExtensionPrompt(TI_SHI_KEY, text, 0, 0, false, 0);
    return { ok: true, 开启: !!text };
}

/** 启动时调用一次：应用上次保存的设置（酒馆没就绪时失败也不影响别的功能） */
export function anZhuangZiFuTiShi(getContext, getSettings) {
    try {
        return shuaXinTiShi(getContext, getSettings);
    } catch (err) {
        console.warn('[我的酒馆] 字符串规则提示词注入失败：', err);
        return { ok: false, cuo: String(err?.message || err) };
    }
}

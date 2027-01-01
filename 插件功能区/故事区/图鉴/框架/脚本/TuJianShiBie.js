/**
 * TuJianShiBie.js — 世界图鉴：从文字里识别物品、角色、技能（位置：插件功能区/故事区/图鉴/框架/脚本/）
 *
 * 纯逻辑，不碰页面、不发请求，方便单独测试。
 * 识别靠「字符串规则」（插件本体/公共/字符串规则/）：
 *   物品  → <物品>…</物品>，内含 <物品种类>…</物品种类> 时记为该分类
 *   角色  → <角色>…</角色>
 *   技能  → <技能>…</技能>
 * 只认闭合的标记（没闭合的一般是生成被截断，不记录）。
 *
 * 文字来源有三类（都先转成 { 来源, 文本 } 再识别）：
 *   聊天    chatSources(messages)          聊天消息（酒馆 chat 数组）
 *   世界书  worldbookSources(books)        正在使用的世界书，每条条目的内容
 *   预设    presetSources(prompts)         聊天补全预设里的提示词内容
 *
 * 导出：
 *   TU_JIAN_ZHONG_LEI                      ['物品', '角色', '技能']
 *   shiBieWenBen(sources)                  → [{ 种类, 名称, 分类, 内容, 来源:[…] }]
 *   chatSources / worldbookSources / presetSources
 */
import { NEI_ZHI_GUI_ZE } from '../../../../../插件本体/公共/字符串规则/脚本/ZiFuGuiZe.js';
import { jieXiRenWu, REN_WU_ZI_DUAN } from '../../../../../插件本体/公共/字符串规则/脚本/RenWuGuiZe.js';

export const TU_JIAN_ZHONG_LEI = Object.freeze(['物品', '角色', '技能']);

/** 规则 id → 图鉴种类 */
const ZHONG_LEI_GUI_ZE = Object.freeze({ wupin: '物品', juese: '角色', jineng: '技能' });

const MING_ZUI_CHANG = 40;
const NEI_RONG_ZUI_CHANG = 2000;
const LAI_YUAN_ZUI_DUO = 20;
const WEN_BEN_ZUI_CHANG = 200000; // 单段文字超过这个长度就不扫（防止巨型世界书卡住）
const BIAO_QIAN_LI_BIE = new Set(['名称', '名字', '物品', '角色', '技能', '种类', '分类']);

/** 找出文字里所有闭合的 开始…结束 块，返回 { 内容, 起 } */
function zhaoKuai(text, kai, jie) {
    const out = [];
    let pos = 0;
    for (;;) {
        const a = text.indexOf(kai, pos);
        if (a < 0) break;
        const from = a + kai.length;
        const b = text.indexOf(jie, from);
        if (b < 0) break; // 未闭合：不记录
        out.push({ 内容: text.slice(from, b), 起: a });
        pos = b + jie.length;
    }
    return out;
}

/** 从一段内容里取名称：第一行；「名称：xxx」取冒号后面；「青铜剑：锋利的铁剑」取「青铜剑」 */
export function qingLiMing(raw) {
    const line =
        String(raw ?? '')
            .split(/\r?\n/)
            .map((x) => x.trim())
            .find((x) => x) || '';
    let s = line;
    const m = line.match(/^([^：:]{1,20})[：:]\s*(.+)$/);
    if (m) s = BIAO_QIAN_LI_BIE.has(m[1].trim()) ? m[2] : m[1];
    s = s.replace(/^[\s*#「『【\[]+|[\s」』】\]*]+$/g, '').trim();
    return s.slice(0, MING_ZUI_CHANG).trim();
}

/** 把文字里识别到的所有图鉴条目取出来（同一段文字内重复的会合并） */
function shiBieDuanWen(text, laiYuan, out) {
    const wen = String(text ?? '');
    const 聊天 = /^(聊天 第\d+条|聊天提取（)/.test(laiYuan);
    if (!wen || wen.length > WEN_BEN_ZUI_CHANG) return;
    for (const g of NEI_ZHI_GUI_ZE) {
        const zl = ZHONG_LEI_GUI_ZE[g.id];
        if (!zl || !wen.includes(g.开始)) continue;
        for (const kuai of zhaoKuai(wen, g.开始, g.结束)) {
            let neiRong = kuai.内容;
            let fenLei = '';
            if (zl === '物品') {
                const zhong = zhaoKuai(neiRong, '<物品种类>', '</物品种类>')[0];
                if (zhong) {
                    fenLei = zhong.内容.replace(/\s+/g, ' ').trim().slice(0, 20);
                    neiRong = neiRong.replace('<物品种类>' + zhong.内容 + '</物品种类>', '');
                }
            }
            neiRong = neiRong.replace(/\n{3,}/g, '\n\n').trim();
            const ming = qingLiMing(neiRong);
            if (!ming) continue;
            const key = zl + '\n' + ming;
            const old = out.get(key);
            if (!old) {
                out.set(key, {
                    种类: zl,
                    名称: ming,
                    分类: fenLei,
                    内容: neiRong.slice(0, NEI_RONG_ZUI_CHANG),
                    来源: [laiYuan],
                });
            } else {
                if (!old.分类 && fenLei) old.分类 = fenLei;
                if (neiRong.length > old.内容.length) old.内容 = neiRong.slice(0, NEI_RONG_ZUI_CHANG);
                if (old.来源.length < LAI_YUAN_ZUI_DUO && !old.来源.includes(laiYuan)) old.来源.push(laiYuan);
            }
            if (zl === '角色' && 聊天 && /(?:^|\n)已接触[：:]\s*是/.test(neiRong)) out.get(key).已接触 = true;
        }
    }
    // 新人物卡：按 <人物>…<人物>（或 </人物>）解析，写入图鉴的「角色」种类。
    if (wen.includes('<人物>')) {
        for (const 卡 of jieXiRenWu(wen)) {
            const 名 = String(卡.姓名 || '').trim();
            if (!名) continue;
            const 内容 = REN_WU_ZI_DUAN
                .filter((k) => typeof 卡[k] === 'string' && 卡[k].trim())
                .map((k) => `${k}：${卡[k].trim()}`)
                .join('\n')
                .slice(0, NEI_RONG_ZUI_CHANG);
            if (!内容) continue;
            const 分类 = String(卡.职业 || 卡.种族 || '').trim().slice(0, 20);
            const key = '角色\n' + 名;
            const old = out.get(key);
            if (!old) {
                out.set(key, { 种类: '角色', 名称: 名, 分类, 内容, 来源: [laiYuan] });
            } else {
                if (!old.分类 && 分类) old.分类 = 分类;
                // 短更新也要生效，尤其是只补关系网的卡。背景设定不能覆盖聊天中已确认的资料。
                if (聊天) {
                    const fields = new Map(old.内容.split('\n').map(line => [line.split('：')[0], line]));
                    for (const line of 内容.split('\n')) fields.set(line.split('：')[0], line);
                    old.内容 = [...fields.values()].join('\n').slice(0, NEI_RONG_ZUI_CHANG);
                } else if (!old.来源.some(x => x.startsWith('聊天')) && 内容.length > old.内容.length) old.内容 = 内容;
                if (old.来源.length < LAI_YUAN_ZUI_DUO && !old.来源.includes(laiYuan)) old.来源.push(laiYuan);
            }
            if (聊天 && /(?:玩家|\{\{user\}\})[：:]\s*已接触/.test(卡.关系网 || '')) out.get(key).已接触 = true;
        }
    }
}

/**
 * 识别一批文字。
 * @param {Array<{来源: string, 文本: string}>} sources
 * @returns {Array<{种类, 名称, 分类, 内容, 来源: string[]}>}
 */
export function shiBieWenBen(sources) {
    const out = new Map();
    for (const s of Array.isArray(sources) ? sources : []) {
        if (!s || typeof s.文本 !== 'string') continue;
        shiBieDuanWen(s.文本, String(s.来源 || '未知来源'), out);
    }
    return [...out.values()];
}

/** 聊天消息 → 文字来源（只取有内容的消息） */
export function chatSources(messages) {
    const list = Array.isArray(messages) ? messages : [];
    const out = [];
    list.forEach((m, i) => {
        if (m?.is_system) return;
        const text = m?.mes;
        if (typeof text !== 'string' || !text) return;
        out.push({ 来源: `聊天 第${i + 1}条`, 文本: text });
    });
    return out;
}

/** 世界书（scanJiuGuanShiJieShu 的结果）→ 文字来源：每条已启用条目的内容 */
export function worldbookSources(books) {
    const out = [];
    for (const b of Array.isArray(books) ? books : []) {
        const name = String(b?.name || '未命名世界书');
        for (const e of Array.isArray(b?.entries) ? b.entries : []) {
            if (e?.enabled === false) continue;
            if (typeof e?.content === 'string' && e.content) out.push({ 来源: `世界书：${name}`, 文本: e.content });
        }
    }
    return out;
}

/** 预设（[{ name, content }]）→ 文字来源 */
export function presetSources(prompts) {
    const out = [];
    for (const p of Array.isArray(prompts) ? prompts : []) {
        if (typeof p?.content === 'string' && p.content) {
            out.push({ 来源: `预设：${String(p.name || '未命名提示词')}`, 文本: p.content });
        }
    }
    return out;
}

/**
 * ZiDingZhuRu.js — 自定义世界书 · 动态提示词（位置：插件本体/公共/字符串规则/脚本/）
 *
 * 作用：聊天里（AI 的回复 / 玩家的输入 / 记忆块 / 世界书注入的文字…只要是消息文本）提到了
 * 「自定义世界书」里的条目（名称 / 别称 / <名称> 专属字符串），就把那条条目的资料拼成一段，
 * 经酒馆公开接口 setExtensionPrompt 注入到这次发给 API 的上下文里，让 AI 知道这个东西是什么。
 *
 * 只读 getContext() 公开字段（chat / setExtensionPrompt / eventSource），不碰酒馆内部模块。
 * 数据在服务端「自定义世界书」（/ziDing/list、/ziDing/hits），命中判定走服务端（和服务端 /ziDing/hits 一套规则）。
 *
 * 导出：
 *   ZI_DING_ZHU_RU_KEY               注入用的 key（存到酒馆 extensionPrompts 下）
 *   huoQuZiDingZhuRuSheZhi(getSettings)   { 启用, 最近条数, 上限, 上次命中 }
 *   shuaXinZiDingZhuRu(getContext, getSettings)   重新算命中并注入 → { ok, 命中, 数量, 字数 }
 *   anZhuangZiDingZhuRu(getContext, getSettings)  启动时调用一次：挂事件 + 首次注入
 */
import { huoQuDangQianCunDang } from '../../脚本/CunDang.js';
import { qingQiuChaJian } from '../../脚本/JiuGuanShuJu.js';
import { duRenWu, renWuKaiQi, renWuZhuangTai } from './RenWu.js';

export const ZI_DING_ZHU_RU_KEY = 'wo-de-jiuguan-ziding-sjs';

const SHI_JIAN_ZI = {
    MESSAGE_RECEIVED: 'message_received',
    MESSAGE_EDITED: 'message_edited',
    MESSAGE_SWIPED: 'message_swiped',
    MESSAGE_SENT: 'message_sent',
    CHAT_CHANGED: 'chat_id_changed',
    MESSAGE_DELETED: 'message_deleted',
};
const CHU_LI_SHI_JIAN = ['MESSAGE_RECEIVED', 'MESSAGE_EDITED', 'MESSAGE_SWIPED', 'MESSAGE_SENT', 'CHAT_CHANGED', 'MESSAGE_DELETED'];
const CHONG_SHI_CI_SHU = 20;

let getCtxFn = null;
let getSetFn = null;
let anZhuangLe = false;
let anZhuangZhongShi = 0;
let 刷新计时 = null;
let 请求代次 = 0;
let 上次注入 = ''; // 上一次成功注入的文字（同一份不重复打服务端）
let 上次请求 = 0;

function ctxOf(getContext) {
    try {
        const f = getContext || getCtxFn || globalThis.SillyTavern?.getContext;
        return (typeof f === 'function' ? f() : f) || {};
    } catch {
        return {};
    }
}

/** 设置：settings.ziDing = { 启用:true, 最近条数:4, 上限:6000 }（面板「当前世界 · 提示词」里改） */
export function huoQuZiDingZhuRuSheZhi(getSettings) {
    const s = typeof getSettings === 'function' ? getSettings() : getSetFn?.();
    if (!s) return { 启用: true, 最近条数: 4, 上限: 6000, 上次命中: [] };
    if (!s.ziDing || typeof s.ziDing !== 'object') s.ziDing = {};
    const z = s.ziDing;
    if (typeof z.启用 !== 'boolean') z.启用 = true;
    if (!Number.isFinite(Number(z.最近条数))) z.最近条数 = 4;
    z.最近条数 = Math.max(1, Math.min(12, Math.floor(Number(z.最近条数)) || 4));
    if (!Number.isFinite(Number(z.上限))) z.上限 = 6000;
    z.上限 = Math.max(500, Math.min(20000, Math.floor(Number(z.上限)) || 6000));
    if (!Array.isArray(z.上次命中)) z.上次命中 = [];
    return z;
}

/** 把最近 N 条聊天消息拼成一段文本（消息里的 <用户>/<ai> 标记、旁白、记忆块都算；AI 回复优先保留原文） */
export function pingJieJinQiXiaoXi(chat, 条数 = 4) {
    const list = Array.isArray(chat) ? chat : [];
    const 取 = list.slice(-Math.max(1, 条数));
    return 取
        .map((m) => String(m?.mes ?? m?.message ?? ''))
        .filter((t) => t.trim())
        .join('\n')
        .slice(0, 30000);
}

function 注入(ctx, text) {
    if (typeof ctx.setExtensionPrompt !== 'function') return false;
    try {
        // position 0 = IN_PROMPT，role 0 = SYSTEM
        ctx.setExtensionPrompt(ZI_DING_ZHU_RU_KEY, text || '', 0, 0, false, 0);
        return true;
    } catch {
        return false;
    }
}

/**
 * 重新算动态命中并注入。
 * @param {Function} getContext
 * @param {Function} [getSettings]
 * @returns {Promise<{ ok:boolean, 命中:Array, 数量:number, 字数:number, cuo?:string }>}
 */
export async function shuaXinZiDingZhuRu(getContext, getSettings) {
    const ctx = ctxOf(getContext);
    const she = huoQuZiDingZhuRuSheZhi(getSettings);
    if (typeof ctx.setExtensionPrompt !== 'function') {
        return { ok: false, cuo: '酒馆没提供 setExtensionPrompt，无法注入自定义世界书', 命中: [], 数量: 0, 字数: 0 };
    }
    const 存档 = huoQuDangQianCunDang(ctx)?.jian;
    const seq = ++请求代次;
    if (!存档 || !she.启用) {
        注入(ctx, '');
        上次注入 = '';
        she.上次命中 = [];
        return { ok: true, 命中: [], 数量: 0, 字数: 0 };
    }
    const 文本 = pingJieJinQiXiaoXi(ctx.chat, she.最近条数);
    if (!文本.trim()) {
        注入(ctx, '');
        上次注入 = '';
        she.上次命中 = [];
        return { ok: true, 命中: [], 数量: 0, 字数: 0 };
    }
    const 签 = 存档 + '|' + 文本 + '|' + she.上限;
    if (签 === 上次注入) {
        return { ok: true, 命中: she.上次命中 || [], 数量: (she.上次命中 || []).length, 字数: 0, 未变: true };
    }
    let r;
    try {
        // 聊天文本可能很长（含换行 / 标点），放 URL 会撞到「请求头过大 431」，改走 POST JSON
        r = await qingQiuChaJian('/ziDing/hits', { 存档, 文本, 上限: she.上限 }, 'POST');
    } catch (err) {
        return { ok: false, cuo: String(err?.message || err), 命中: [], 数量: 0, 字数: 0 };
    }
    if (seq !== 请求代次 || huoQuDangQianCunDang(getContext)?.jian !== 存档) return { ok: false, cuo: '聊天已切换' };
    const 文字 = String(r.文字 || '');
    const 命中 = Array.isArray(r.命中) ? r.命中 : [];
    if (!注入(ctx, 文字)) return { ok: false, cuo: '注入聊天上下文失败', 命中: 命中.map((x) => x.名称), 数量: 命中.length, 字数: 文字.length };
    上次注入 = 签;
    she.上次命中 = 命中.map((x) => ({ 类别: x.类别, 名称: x.名称, 命中词: x.命中词 }));
    return { ok: true, 命中: she.上次命中, 数量: she.上次命中.length, 字数: 文字.length, 截断: !!r.截断 };
}

/** 稍后刷新（防抖：事件连着来只跑一次；最短间隔 260ms，避免刷屏） */
function 稍后刷新(间隔 = 180) {
    if (刷新计时) clearTimeout(刷新计时);
    const 距上次 = Date.now() - 上次请求;
    const 等 = Math.max(间隔, Math.max(0, 260 - 距上次));
    刷新计时 = setTimeout(() => {
        刷新计时 = null;
        上次请求 = Date.now();
        shuaXinZiDingZhuRu(getCtxFn, getSetFn).catch(() => {});
    }, 等);
}

/**
 * 启动时挂事件（只挂一次）：收到 / 发送 / 编辑 / 换候选 / 删除 / 切聊天 → 稍后重算命中并刷新注入。
 * 酒馆还没就绪时有限次重试。
 */
export function anZhuangZiDingZhuRu(getContext, getSettings) {
    getSetFn = getSettings || getSetFn;
    if (anZhuangLe) return true;
    getCtxFn = getContext;
    const c = ctxOf(getContext);
    const es = c.eventSource;
    if (!es || typeof es.on !== 'function') {
        if (anZhuangZhongShi < CHONG_SHI_CI_SHU) {
            anZhuangZhongShi++;
            setTimeout(() => anZhuangZiDingZhuRu(getContext, getSettings), 500);
        }
        return false;
    }
    anZhuangLe = true;
    const et = c.event_types || c.eventTypes || {};
    const 名 = (k) => et[k] || SHI_JIAN_ZI[k];
    for (const k of CHU_LI_SHI_JIAN) {
        es.on(名(k), () => {
            try {
                if (k === 'CHAT_CHANGED') {
                    ++请求代次;
                    注入(ctxOf(getCtxFn), '');
                    上次注入 = '';
                    huoQuZiDingZhuRuSheZhi(getSetFn).上次命中 = [];
                }
                稍后刷新(120);
            } catch {
                /* 刷新失败不影响酒馆 */
            }
        });
    }
    try {
        shuaXinZiDingZhuRu(getContext, getSettings).catch(() => {});
    } catch {
        /* 忽略 */
    }
    return true;
}

/** 给面板显示用：当前注入状态（不改任何东西） */
export function quZiDingZhuRuZhuangTai(getSettings) {
    const she = huoQuZiDingZhuRuSheZhi(getSettings);
    return { 启用: she.启用, 最近条数: she.最近条数, 上限: she.上限, 上次命中: she.上次命中 || [] };
}

/* ============================================================
   自定义世界书 · 面板接口（世界书签页「自定义世界书」、物品双向同步、动态注入开关共用）
   ============================================================ */

export const ZI_DING_LEI_BIE = ['物品', '人物', '其他'];

/** 列表（服务端 /ziDing/list）→ 世界书签页用的「书」格式：一本书叫「自定义世界书」，每个条目代表一个 NPC / 物品 / 其他资料 */
export async function saoMiaoZiDingBooks() {
    const r = await qingQiuChaJian('/ziDing/list', undefined, 'GET');
    const 条目 = Array.isArray(r.条目) ? r.条目 : [];
    // 人物志由当前聊天的 <人物> 卡派生；旧版世界树里手填的「人物」仅留档，不再混入人物列表。
    const 故事人物 = duRenWu().map((x) => ({
        key: x.姓名,
        content: [x.性别, x.年龄, x.职业, x.种族, x.人物介绍].filter(Boolean).join(' · ') || '故事人物卡',
        enabled: true,
        _ziDing: true,
        _renWu: true,
        id: `renwu:${x.姓名}`,
        类别: '人物',
        名称: x.姓名,
    }));
    const 其他 = 条目.filter((x) => x.类别 !== '人物');
    const 全部 = [...故事人物, ...其他];
    const 状态 = renWuZhuangTai();
    const 开关 = renWuKaiQi() ? '已开启' : '已关闭';
    const 数 = (lb) => 其他.filter((x) => x.类别 === lb).length;
    const 书 = {
        name: '自定义世界书',
        desc: `本局人物 ${故事人物.length} 人 · 当前注入 ${状态.激活?.length || 0} 人 · 人物提示词${开关}${其他.length ? ` · 物品 ${数('物品')} · 其他 ${数('其他')}` : ''}（每位故事人物一个条目，随聊天更新；旧版手填人物仅留档）`,
        enabled: true,
        entries: 全部.map((x) => ({
            key: x.名称,
            content: x.简介 || x.正文 || x.身份 || '',
            enabled: true,
            _ziDing: true,
            _renWu: !!x._renWu,
            id: x.id,
            类别: x.类别,
            名称: x.名称,
            地址: x.地址 || '',
            仓库编号: x.仓库编号 || '',
        })),
    };
    return [书];
}

/** 读全部条目（原始对象） */
export async function ziDingLieBiao(种类 = '') {
    const q = 种类 ? `?种类=${encodeURIComponent(种类)}` : '';
    const r = await qingQiuChaJian('/ziDing/list' + q, undefined, 'GET');
    return { 条目: Array.isArray(r.条目) ? r.条目 : [], 目录: r.目录 || '' };
}

/** 保存一条（仅写本局目录） */
export async function ziDingBaoCun(条目) {
    return qingQiuChaJian('/ziDing/save', { 条目, 同步仓库: false }, 'POST');
}

/** 删除一条（不删规则文件夹） */
export async function ziDingShanChu(id, { 同步仓库 } = {}) {
    const ti = { id };
    if (同步仓库 === false) ti.同步仓库 = false;
    return qingQiuChaJian('/ziDing/delete', ti, 'POST');
}

/** 重新读取本局目录并重建索引 */
export async function ziDingTongBu() {
    return qingQiuChaJian('/ziDing/sync', {}, 'POST');
}

/** 手动触发一次动态注入刷新（改了设置 / 世界书条目后让聊天上下文立刻用上） */
export async function shuaXinZiDingZhuRuNow(getContext, getSettings) {
    return shuaXinZiDingZhuRu(getContext, getSettings);
}

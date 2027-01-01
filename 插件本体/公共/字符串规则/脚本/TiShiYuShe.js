/**
 * TiShiYuShe.js — 提示词预设（位置：插件本体/公共/字符串规则/脚本/）
 *
 * 「提示词预设」= 插件自己写给 API 的几段固定提醒，放在设置面板「提示词」里。
 * 第一个预设「世界简介」：
 *   · 最高优先级：新开一份聊天（存档）时，第一次回复必须先输出 <世界简介>…</世界简介>，再写故事正文；
 *   · 只有第一次玩的时候起效：插件按存档记一份「这份存档已经拿到世界简介了」，
 *     拿到之后就再也不注入这段提示词（每份存档只触发一次）；
 *   · 拿到的方式：按字符串标记从聊天消息里提取（只读聊天文字，不改聊天）。
 *
 * 存哪里：扩展设置 s.tiShiYuShe（{ shiJieJianJie: { 启用: true } }），
 *         每份存档拿到的简介存 s.shiJieJianJie[存档jian] = { 文本, 时间, 消息序号, 来自 }。
 *
 * 注意：本文件不读酒馆内部模块；只用 getContext() 公开字段与 eventSource 事件。
 *
 * 导出：
 *   YU_SHE_SHEN_MING                    预设说明（面板用）
 *   huoQuTiShiSheZhi(getSettings)       { shiJieJianJie: { 启用 } }（不存在时补默认值）
 *   huoQuShiJieJianJieBiao(getSettings) 每份存档「拿到的世界简介」总表
 *   huoQuShiJieJianJie(getSettings, jian) 这份存档拿到的世界简介 → { 文本, 时间, 消息序号, 来自 } | null
 *   baoCunShiJieJianJie(getSettings, jian, jieGuo) 存下提取结果
 *   qingChuShiJieJianJie(getSettings, jian) 清掉这份存档的记录（下次对话重新注入）
 *   qingChuSuoYouShiJieJianJie(getSettings)  清掉全部存档的记录
 *   chouQuShiJieJianJie(messages, kai?, jie?) 从聊天消息里找 <世界简介>…</世界简介>
 *   yingGaiZhuRu(getSettings, cun)      这份存档现在要不要「世界简介」预设
 *   tiQuShiJieJianJie(getContext, getSettings) 立即从当前聊天提取并保存
 *   dingYueShiJieJianJie(fn)            自动提取到新简介时回调 fn({ 存档, 文本 })
 *   anZhuangTiShiYuShe(getContext, getSettings) 启动时挂事件（收到/编辑/重roll 消息 → 自动提取）
 */
import { huoQuDangQianCunDang } from '../../脚本/CunDang.js';
import { shuaXinTiShi } from './ZiFuGuiZe.js';
import { yuSheKuYiJiaZai, quShiJieYuSheWen } from './TiShiYuSheKu.js';

/** 面向玩家的预设说明（面板列表用） */
export const YU_SHE_SHEN_MING = Object.freeze([
    Object.freeze({
        id: 'shiJieJianJie',
        名称: '世界简介',
        开始: '<世界简介>',
        结束: '</世界简介>',
        优先级: '最高',
        首次: true,
        说明: '新开一份聊天（存档）时第一次回复生效：要求 AI 先输出世界简介，再写故事正文。',
        示例: '<世界简介>这是一片被薄雾笼罩的边陲小镇，镇外的山道夜里常有异响……</世界简介>',
    }),
]);

const SHI_JIE_JIAN_JIE_KAI = '<世界简介>';
const SHI_JIE_JIAN_JIE_JIE = '</世界简介>';
const SHI_JIE_JIAN_JIE_ZUI_CHANG = 4000; // 单条简介最多存多少字，防止界面卡死

/** 酒馆事件名兜底（优先用 eventTypes，拿不到就用这里的字符串） */
const SHI_JIAN_ZI = {
    MESSAGE_RECEIVED: 'message_received',
    MESSAGE_EDITED: 'message_edited',
    MESSAGE_SWIPED: 'message_swiped',
    CHAT_CHANGED: 'chat_id_changed',
};
const CHU_LI_SHI_JIAN = ['MESSAGE_RECEIVED', 'MESSAGE_EDITED', 'MESSAGE_SWIPED'];
const CHONG_SHI_CI_SHU = 20;

let getCtxFn = null;
let getSettingsFn = null;
let anZhuang = false;
let anZhuangZhongShi = 0;
/** 刚提取到世界简介时回调 */
const jianCeDingYue = new Set();

function ctxSafe() {
    try {
        const f = getCtxFn || globalThis.SillyTavern?.getContext;
        return (typeof f === 'function' ? f() : f) || {};
    } catch {
        return {};
    }
}

/** 取（并补齐）提示词预设设置。没有就创建默认值 */
export function huoQuTiShiSheZhi(getSettings) {
    const s = getSettings?.();
    if (!s) return { shiJieJianJie: { 启用: true } };
    if (!s.tiShiYuShe || typeof s.tiShiYuShe !== 'object') s.tiShiYuShe = {};
    const y = s.tiShiYuShe;
    if (!y.shiJieJianJie || typeof y.shiJieJianJie !== 'object') y.shiJieJianJie = { 启用: true };
    if (typeof y.shiJieJianJie.启用 !== 'boolean') y.shiJieJianJie.启用 = true;
    return y;
}

/** 每份存档「拿到的世界简介」总表（不存在时建） */
export function huoQuShiJieJianJieBiao(getSettings) {
    const s = getSettings?.();
    if (!s) return {};
    if (!s.shiJieJianJie || typeof s.shiJieJianJie !== 'object' || Array.isArray(s.shiJieJianJie)) {
        s.shiJieJianJie = {};
    }
    return s.shiJieJianJie;
}

/** 这份存档拿到的世界简介；没有返回 null */
export function huoQuShiJieJianJie(getSettings, jian) {
    if (!jian) return null;
    const rec = huoQuShiJieJianJieBiao(getSettings)[jian];
    return rec && typeof rec.文本 === 'string' ? rec : null;
}

/** 存下提取结果（同一条消息已经记过就不再覆盖）；返回是否新存下 */
export function baoCunShiJieJianJie(getSettings, jian, jieGuo) {
    if (!jian) return false;
    const biao = huoQuShiJieJianJieBiao(getSettings);
    if (biao[jian] && biao[jian].消息序号 === jieGuo.消息序号) return false;
    biao[jian] = {
        文本: jieGuo.文本,
        时间: Date.now(),
        消息序号: jieGuo.消息序号,
        来自: jieGuo.来自 || '',
    };
    return true;
}

/** 清掉这份存档的记录（清完下次对话会重新注入这段预设） */
export function qingChuShiJieJianJie(getSettings, jian) {
    if (!jian) return false;
    const biao = huoQuShiJieJianJieBiao(getSettings);
    if (!biao[jian]) return false;
    delete biao[jian];
    return true;
}

/** 清掉所有存档的记录；返回清掉了几份 */
export function qingChuSuoYouShiJieJianJie(getSettings) {
    const s = getSettings?.();
    if (!s) return 0;
    const biao = huoQuShiJieJianJieBiao(s);
    const n = Object.keys(biao).length;
    s.shiJieJianJie = {};
    return n;
}

function zhengLi(j) {
    return String(j ?? '')
        .replace(/\r\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/**
 * 从聊天消息里找 <世界简介>…</世界简介>（取最靠前的一条完整标记）。
 * 未闭合的不算（可能还在生成中）。没有返回 null。
 * @param {Array<{mes?:string, name?:string}>} messages
 * @returns {{ 文本:string, 消息序号:number, 来自:string } | null}
 */
export function chouQuShiJieJianJie(messages, kai = SHI_JIE_JIAN_JIE_KAI, jie = SHI_JIE_JIAN_JIE_JIE) {
    const list = Array.isArray(messages) ? messages : [];
    for (let i = 0; i < list.length; i++) {
        const text = String(list[i]?.mes ?? '');
        if (!text) continue;
        const a = text.indexOf(kai);
        if (a < 0) continue;
        const from = a + kai.length;
        const b = text.indexOf(jie, from);
        if (b < 0) continue;
        const wen = zhengLi(text.slice(from, b)).slice(0, SHI_JIE_JIAN_JIE_ZUI_CHANG);
        if (!wen) continue;
        return { 文本: wen, 消息序号: i + 1, 来自: String(list[i]?.name || '') };
    }
    return null;
}

/** 这份存档现在能不能注入「世界简介」预设：开关开着，且还没拿到过简介 */
export function yingGaiZhuRu(getSettings, cun) {
    if (!cun) return false;
    if (huoQuTiShiSheZhi(getSettings).shiJieJianJie.启用 === false) return false;
    if (yuSheKuYiJiaZai() && quShiJieYuSheWen() === null) return false;
    return !huoQuShiJieJianJie(getSettings, cun.jian);
}

/** 订阅：自动提取到新的世界简介时调用 fn({ 存档, 文本 })；返回取消订阅的函数 */
export function dingYueShiJieJianJie(fn) {
    if (typeof fn !== 'function') return () => {};
    jianCeDingYue.add(fn);
    return () => jianCeDingYue.delete(fn);
}

function tongZhiShiJieJianJie(payload) {
    for (const fn of jianCeDingYue) {
        try {
            fn(payload);
        } catch {
            /* 订阅者出错不影响提取 */
        }
    }
}

/** 立即从当前聊天的消息里提取并保存世界简介（只读聊天消息） */
export function tiQuShiJieJianJie(getContext, getSettings) {
    let c = {};
    try {
        c = (typeof getContext === 'function' ? getContext() : getContext) || ctxSafe();
    } catch {
        c = {};
    }
    const gs = typeof getSettings === 'function' ? getSettings : getSettingsFn;
    if (!gs) return { ok: false, cuo: '没有拿到设置' };
    const cun = huoQuDangQianCunDang(c);
    if (!cun) return { ok: false, cuo: '请先打开一个聊天存档' };
    const r = chouQuShiJieJianJie(c.chat);
    if (!r) return { ok: false, cuo: '聊天里还没有 <世界简介>…</世界简介>' };
    const xin = baoCunShiJieJianJie(gs, cun.jian, r);
    return { ok: true, 文本: r.文本, 刚刚存下: xin };
}

/** 收到消息后的处理：这份存档还没世界简介、聊天里出现标记 → 存下并刷新注入 */
function shouDaoXiaoXi() {
    const c = ctxSafe();
    const cun = huoQuDangQianCunDang(c);
    if (!cun) return;
    const gs = getSettingsFn;
    if (!gs) return;
    if (!yingGaiZhuRu(gs, cun)) return;
    const r = chouQuShiJieJianJie(c.chat);
    if (!r) return;
    const xin = baoCunShiJieJianJie(gs, cun.jian, r);
    if (!xin) return;
    try {
        shuaXinTiShi(getCtxFn, gs);
    } catch {
        /* 注入失败不影响已存下的结果 */
    }
    tongZhiShiJieJianJie({ 存档: cun.jian, 文本: r.文本 });
}

/**
 * 启动时挂事件（只挂一次）。收到 / 编辑 / 重新候选一条消息 → 稍后找世界简介，
 * 找到就存下并刷新注入（下一次对话就不会再注入「世界简介」预设）。
 * 酒馆还没就绪时有限次重试。
 */
export function anZhuangTiShiYuShe(getContext, getSettings) {
    if (anZhuang) return true;
    getCtxFn = getContext;
    getSettingsFn = getSettings;
    const c = ctxSafe();
    const es = c.eventSource;
    if (!es || typeof es.on !== 'function') {
        if (anZhuangZhongShi < CHONG_SHI_CI_SHU) {
            anZhuangZhongShi++;
            setTimeout(() => anZhuangTiShiYuShe(getContext, getSettings), 500);
        }
        return false;
    }
    anZhuang = true;
    const et = c.event_types || c.eventTypes || {};
    const ming = (k) => et[k] || SHI_JIAN_ZI[k];

    for (const k of CHU_LI_SHI_JIAN) {
        es.on(ming(k), () => {
            try {
                const key = huoQuDangQianCunDang(ctxSafe())?.jian;
                setTimeout(() => {
                    if (key && huoQuDangQianCunDang(ctxSafe())?.jian === key) shouDaoXiaoXi();
                }, 120);
            } catch {
                /* 提取不能影响酒馆 */
            }
        });
    }
    // 切换存档：刷新一次注入（新存档要重新带上「世界简介」预设）
    es.on(ming('CHAT_CHANGED'), () => {
        try {
            shuaXinTiShi(getContext, getSettings);
        } catch {
            /* 忽略 */
        }
    });
    return true;
}

/**
 * BianHuaJianCe.js — 盯住酒馆的「当前设置」有没有变（位置：插件本体/公共/开发者监测/脚本/）
 *
 * 为什么要有这个：发送记录只在生成那一刻记一条，之后用户在酒馆里换了预设、换了模型、
 * 换了连接、改了聊天，面板一概不知道 —— 打开后看着就「不刷新」了。
 * 这里在酒馆加载时就挂上（见 ChuanRuJianCe.js），一边听酒馆事件，一边隔一会儿重算一次指纹：
 *   · 变了就记一条变更（时间 + 变了哪几项 + 前后值），最多留 30 条
 *   · 面板打开得晚也能看到「几点几分从 Default 换成了 Greycat」
 *   · 有订阅者就通知，面板据此自动重画，不用手动点刷新
 *
 * 事件 + 轮询双保险：酒馆大部分改动会发事件（预设 PRESET_CHANGED、来源
 * CHATCOMPLETION_SOURCE_CHANGED、模型 CHATCOMPLETION_MODEL_CHANGED…），但不是所有路径都发，
 * 所以再加一个轮询兜底。两者都合并到一个小队列里，不会连着触发几十次重画。
 *
 * 只读酒馆状态，不改任何东西；异常一律吞掉，绝不影响聊天。
 *
 * 导出：
 *   anZhuangBianHuaJianCe(getContext)  挂上监测（只挂一次）
 *   huoQuDangQianZhuangTai()           当前状态（现算，不用缓存）
 *   huoQuBianHuaJiLu()                 变更记录，最新在前（副本）
 *   dingYueBianHua(fn)                 有变化时回调，返回取消订阅
 *   qingKongBianHuaJiLu()              清空变更记录
 */
import { caiJiZhuangTai, zhuangTaiYin, lieBianHua } from './DangQianZhuangTai.js';

const ZUI_DUO_JI_LU = 30;
const LUN_XUN_HAO_MIAO = 2000; // 轮询兜底：不是所有改动都有事件
const HE_BING_MIAO = 250; // 一次改动会连着发好几个事件，合并成一条

/**
 * 酒馆会发的事件：常量名 → 实际字符串（照抄 public/scripts/events.js）。
 * eventTypes 里有同名常量就用酒馆的，没有就用这里的字符串兜底 —— 不能拿常量名当 tag 去听，
 * 酒馆发的是小写下划线的那个值，听错了就等于没挂。
 */
const SHI_JIAN_LIST = {
    PRESET_CHANGED: 'preset_changed',
    OAI_PRESET_CHANGED_BEFORE: 'oai_preset_changed_before',
    OAI_PRESET_CHANGED_AFTER: 'oai_preset_changed_after',
    OAI_PRESET_SAVED: 'oai_preset_saved',
    OAI_PRESET_IMPORT_READY: 'oai_preset_import_ready',
    CHATCOMPLETION_SOURCE_CHANGED: 'chatcompletion_source_changed',
    CHATCOMPLETION_MODEL_CHANGED: 'chatcompletion_model_changed',
    MAIN_API_CHANGED: 'main_api_changed',
    CUSTOM_CONNECTION_CHANGED: 'custom_connection_changed',
    CONNECTION_PROFILE_LOADED: 'connection_profile_loaded',
    CONNECTION_PROFILE_UPDATED: 'connection_profile_updated',
    WORLDINFO_UPDATED: 'worldinfo_updated',
    WORLDINFO_SETTINGS_UPDATED: 'worldinfo_settings_updated',
    WORLDINFO_ENTRIES_LOADED: 'worldinfo_entries_loaded',
    ITEMIZED_PROMPTS_LOADED: 'itemized_prompts_loaded',
    PERSONA_CHANGED: 'persona_changed',
    PERSONA_UPDATED: 'persona_updated',
    PERSONA_LOCK_CHANGED: 'persona_lock_changed',
    CHARACTER_EDITED: 'character_edited',
    CHARACTER_PAGE_LOADED: 'character_page_loaded',
    CHAT_CHANGED: 'chat_id_changed',
    CHAT_LOADED: 'chatLoaded',
    GROUP_UPDATED: 'group_updated',
    MESSAGE_SENT: 'message_sent',
    MESSAGE_RECEIVED: 'message_received',
    MESSAGE_UPDATED: 'message_updated',
    MESSAGE_EDITED: 'message_edited',
    MESSAGE_DELETED: 'message_deleted',
    MESSAGE_SWIPED: 'message_swiped',
    SETTINGS_UPDATED: 'settings_updated',
    EXTENSION_SETTINGS_LOADED: 'extension_settings_loaded',
};

const bianHuaList = [];
const dingYue = new Set();
let bianHao = 0;
let shangZhuangTai = null;
let shangYin = '';
let yiAnZhuang = false;
let tuoMin = null;
let dingShi = null;
let getCtx = null;
/** PRESET_CHANGED 事件带的名字，按 apiId 存：kobold / novel 的预设 getContext 读不到，只能靠事件补。
 *  分开放才不会把 kobold 的预设名显示到 openai 上 */
let shiJianYuShe = {};

function tongZhi() {
    for (const fn of dingYue) {
        try {
            fn();
        } catch {
            /* 订阅者出错不影响记录 */
        }
    }
}

/** 把事件里的预设名合进状态：读得到预设名的场合以读取值为准（更实时），读不到才用事件的 */
function buYuSheMing(z) {
    const jieGuo = { ...z };
    const an = shiJianYuShe[jieGuo.主连接];
    if (!jieGuo.预设 && an) {
        jieGuo.预设 = an;
        jieGuo.预设来源 = '事件';
    } else if (jieGuo.预设) {
        jieGuo.预设来源 = '读取';
    }
    return jieGuo;
}

/** 读一次当前状态（现算），并把「生成中」以外的差异算出来 */
function duYiCi() {
    if (!getCtx) return null;
    let z;
    try {
        z = buYuSheMing(caiJiZhuangTai(getCtx()));
    } catch {
        return null;
    }
    const yin = zhuangTaiYin(z);
    if (shangZhuangTai && yin !== shangYin) {
        const xiang = lieBianHua(shangZhuangTai, z);
        if (xiang.length) {
            const qian = {};
            const hou = {};
            for (const k of xiang) {
                qian[k] = shangZhuangTai[k] ?? '';
                hou[k] = z[k] ?? '';
            }
            bianHuaList.unshift({ id: ++bianHao, 时间: Date.now(), 项: xiang, 前: qian, 后: hou });
            if (bianHuaList.length > ZUI_DUO_JI_LU) bianHuaList.length = ZUI_DUO_JI_LU;
            tongZhi();
        }
    }
    shangZhuangTai = z;
    shangYin = yin;
    return z;
}

/** 合并短时间内的多次触发，只做一次比对 + 重画 */
function anPaiHuo() {
    if (tuoMin) return;
    tuoMin = setTimeout(() => {
        tuoMin = null;
        duYiCi();
    }, HE_BING_MIAO);
}

/** 轮询：页面在后台时不转，省点开销 */
function qiLunXun() {
    if (dingShi) return;
    dingShi = setInterval(() => {
        try {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            duYiCi();
        } catch {
            /* 轮询出错就等下一轮 */
        }
    }, LUN_XUN_HAO_MIAO);
}

/** @param {() => any} getContext 酒馆的 getContext */
export function anZhuangBianHuaJianCe(getContext) {
    if (yiAnZhuang) return;
    if (typeof getContext !== 'function') return;
    getCtx = getContext;
    yiAnZhuang = true;

    duYiCi(); // 先存一份基准，别把「刚打开」当成变化记下来

    let ctx = null;
    try {
        ctx = getContext() || {};
    } catch {
        ctx = null;
    }
    const es = ctx.eventSource;
    const et = ctx.eventTypes;
    if (es && typeof es.on === 'function') {
        for (const [name, zi] of Object.entries(SHI_JIAN_LIST)) {
            const tag = (et && et[name]) || zi;
            const miao = (payload, payload2) => {
                try {
                    // 预设事件带 { apiId, name }，先按 apiId 收下（kobold / novel 的预设名只能靠它）
                    if (name === 'PRESET_CHANGED') {
                        const apiId = String(payload?.apiId || (typeof payload === 'string' ? payload : '') || '');
                        const ming = String(payload?.name || (typeof payload === 'string' ? payload2 : '') || '');
                        if (apiId && ming) shiJianYuShe[apiId] = ming;
                    }
                } catch {
                    /* 事件 payload 形状变了不影响主流程 */
                }
                anPaiHuo();
            };
            try {
                es.on(tag, miao);
            } catch {
                /* 这个版本没这个事件，跳过 */
            }
        }
    }
    // 预设改了但没发事件（或事件先于 oai_settings 更新）→ 由轮询补上，2 秒内一定发现
    qiLunXun();
}

/** 当前状态：现算，不用缓存，也不动基准值 —— 基准交给事件/轮询去比对，免得读一下就把变化「吃掉」 */
export function huoQuDangQianZhuangTai() {
    if (!getCtx) return shangZhuangTai;
    try {
        return buYuSheMing(caiJiZhuangTai(getCtx()));
    } catch {
        return shangZhuangTai;
    }
}

export function huoQuBianHuaJiLu() {
    return bianHuaList.slice();
}

/** 最近一次「设置变了」的时间戳（没有记录则 0）。面板用它判断预演结果是不是已经过期 */
export function huoQuBianHuaShiJian() {
    return bianHuaList.length ? bianHuaList[0].时间 : 0;
}

export function dingYueBianHua(fn) {
    dingYue.add(fn);
    return () => dingYue.delete(fn);
}

export function qingKongBianHuaJiLu() {
    bianHuaList.length = 0;
    tongZhi();
}

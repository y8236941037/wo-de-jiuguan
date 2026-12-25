/**
 * ZhuJiuGuanFaSong.js — 记录酒馆每次「即将发给 API」的内容（位置：插件本体/公共/开发者监测/脚本/）
 *
 * 只读取，不修改酒馆的任何数据。用的都是酒馆公开的事件：
 *   GENERATION_STARTED            一次生成开始（试算 dryRun 不记）
 *   WORLDINFO_SCAN_DONE           世界书扫描完，拿到激活的条目
 *   CHAT_COMPLETION_PROMPT_READY  聊天补全：拼好的消息列表（上下文、世界书、预设都在里面）
 *   GENERATE_AFTER_COMBINE_PROMPTS 文本补全：拼好的完整提示词
 *   CHAT_COMPLETION_SETTINGS_READY 聊天补全：最终请求体（发出前一刻）→ 这里收尾
 *   GENERATE_AFTER_DATA           文本补全：最终请求体（发出前一刻）→ 这里收尾
 *
 * 每次生成记一条快照，最多保留最近 10 条。快照里的内容都经过脱敏（密钥等替换成「（已隐藏）」）。
 * 导出：
 *   anZhuangFaSongJianCe(getContext)   挂上事件（只挂一次）
 *   huoQuFaSongJiLu()                  最新在前的快照列表（副本）
 *   dingYueFaSongJiLu(fn)              有新快照时回调，返回取消订阅的函数
 *   qingKongFaSongJiLu()               清空快照
 */
import { tuoMinNeiRong } from '../../脚本/KaiFaRiZhi.js';

const ZUI_DUO_JI_LU = 10;
const ZI_DUAN_SHANG_XIAN = 300000; // 单个字段最多保存的字符数（超出会标「已截断」）

const jiLu = [];
const dingYue = new Set();
let xuHao = 0;
let daiDing = null; // 正在生成中的这一次
let yiAnZhuang = false;

function tongZhi() {
    for (const fn of dingYue) {
        try {
            fn();
        } catch {
            /* 订阅者出错不影响记录 */
        }
    }
}

/** 深拷贝成普通对象（避免保存酒馆里的活引用） */
function kaoBei(x) {
    if (x === undefined) return undefined;
    try {
        return JSON.parse(JSON.stringify(x));
    } catch {
        return String(x);
    }
}

function jieDuanZiFu(s) {
    const str = String(s ?? '');
    if (str.length <= ZI_DUAN_SHANG_XIAN) return { wen: str, jieDuan: false };
    return { wen: str.slice(0, ZI_DUAN_SHANG_XIAN), jieDuan: true, quanChang: str.length };
}

function xinDaiDing(leiXing) {
    return {
        id: ++xuHao,
        时间: Date.now(),
        类型: leiXing, // '聊天补全' | '文本补全'
        来源: '',
        模型: '',
        聊天消息: null,
        文本提示: null,
        世界书: [],
        预设: null,
        请求参数: null,
        上下文: null,
        原始请求: '',
        截断: false,
    };
}

/** 去掉消息和提示词，剩下的就是「请求参数」 */
function qingQiuCanShu(data) {
    if (!data || typeof data !== 'object') return {};
    const { messages, prompt, ...rest } = data;
    return tuoMinNeiRong(kaoBei(rest) || {});
}

function shiBieWorldInfo(args) {
    const ru = args?.activated?.entries;
    let liBiao = [];
    if (ru instanceof Map) liBiao = [...ru.values()];
    else if (ru && typeof ru[Symbol.iterator] === 'function') liBiao = [...ru];
    return liBiao.map((e) => {
        const key = Array.isArray(e?.key) ? e.key.join(', ') : e?.key || '';
        const { wen, jieDuan } = jieDuanZiFu(e?.content || '');
        return {
            世界书: e?.world || '（未归属）',
            名字: e?.comment || key || `条目 ${e?.uid ?? ''}`,
            关键词: key,
            顺序: e?.order ?? null,
            位置: e?.position ?? null,
            内容: tuoMinNeiRong(wen),
            截断: jieDuan,
        };
    });
}

function caiJiShangXiaWen(getContext) {
    const ctx = getContext?.() || {};
    const exts = ctx.extensionPrompts || {};
    const kuoZhan = Object.entries(exts)
        .filter(([, v]) => v && v.value)
        .map(([k, v]) => ({
            名字: k,
            位置: v.position ?? null,
            深度: v.depth ?? null,
            内容: tuoMinNeiRong(jieDuanZiFu(v.value).wen),
        }));
    return {
        角色: ctx.name2 || '',
        用户人设: ctx.name1 || '',
        聊天消息数: Array.isArray(ctx.chat) ? ctx.chat.length : null,
        最大上下文: ctx.maxContext ?? null,
        扩展注入: kuoZhan,
    };
}

function caiJiYuSheZhi(getContext, leiXing) {
    const ctx = getContext?.() || {};
    if (leiXing === '聊天补全') {
        const o = ctx.chatCompletionSettings || {};
        return {
            名字: o.preset_settings_openai || '（未知）',
            类型: '聊天补全预设',
            来源: o.chat_completion_source || '',
        };
    }
    const t = ctx.textCompletionSettings || {};
    return { 名字: t.preset || '（未知）', 类型: '文本补全预设', 来源: ctx.mainApi || '' };
}

/** 当前这一次结束：补上预设和上下文，放进列表 */
function shouHuo(getContext, leiXing, shuJu) {
    const ji = daiDing || xinDaiDing(leiXing);
    daiDing = null;
    ji.类型 = leiXing;
    ji.来源 = shuJu?.chat_completion_source || shuJu?.api || getContext?.()?.mainApi || '';
    ji.模型 = shuJu?.model || '';
    ji.预设 = caiJiYuSheZhi(getContext, leiXing);
    ji.上下文 = caiJiShangXiaWen(getContext);
    ji.请求参数 = qingQiuCanShu(shuJu);
    const yuanShi = jieDuanZiFu(JSON.stringify(tuoMinNeiRong(kaoBei(shuJu) ?? null), null, 2) || '');
    ji.原始请求 = yuanShi.wen + (yuanShi.jieDuan ? `\n…（已截断，共 ${yuanShi.quanChang} 字符）` : '');
    ji.截断 = yuanShi.jieDuan;
    if (!ji.聊天消息 && Array.isArray(shuJu?.messages)) {
        ji.聊天消息 = tuoMinNeiRong(kaoBei(shuJu.messages));
    }
    if (ji.聊天消息) ji.聊天消息 = tuoMinNeiRong(ji.聊天消息);
    jiLu.unshift(ji);
    if (jiLu.length > ZUI_DUO_JI_LU) jiLu.length = ZUI_DUO_JI_LU;
    tongZhi();
}

export function anZhuangFaSongJianCe(getContext) {
    if (yiAnZhuang) return;
    const ctx = typeof getContext === 'function' ? getContext() : null;
    const es = ctx?.eventSource;
    const et = ctx?.eventTypes;
    if (!es || !et) return;
    yiAnZhuang = true;

    const shiJian = (name) => et[name] || name;
    const yingShe = (name) => es.on(shiJian(name), (...args) => {
        try {
            handlers[name](...args);
        } catch (err) {
            console.warn('[我的酒馆] 记录发送内容时出错：', err);
        }
    });
    const handlers = {
        GENERATION_STARTED(type, _params, isDryRun) {
            if (isDryRun) return;
            daiDing = xinDaiDing('聊天补全');
            daiDing.来源 = type || '';
        },
        WORLDINFO_SCAN_DONE(args) {
            if (!daiDing) daiDing = xinDaiDing('聊天补全');
            daiDing.世界书 = shiBieWorldInfo(args);
        },
        CHAT_COMPLETION_PROMPT_READY(eventData) {
            if (!eventData || eventData.dryRun) return;
            if (!daiDing) daiDing = xinDaiDing('聊天补全');
            daiDing.聊天消息 = kaoBei(eventData.chat) || [];
        },
        GENERATE_AFTER_COMBINE_PROMPTS(eventData) {
            if (!eventData || eventData.dryRun) return;
            if (getContext?.()?.mainApi === 'openai') return;
            if (!daiDing) daiDing = xinDaiDing('文本补全');
            daiDing.文本提示 = jieDuanZiFu(eventData.prompt).wen;
        },
        CHAT_COMPLETION_SETTINGS_READY(generateData) {
            shouHuo(getContext, '聊天补全', generateData);
        },
        GENERATE_AFTER_DATA(generateData, dryRun) {
            if (dryRun) return;
            // 聊天补全也会发这个事件（数据还是占位的），由 CHAT_COMPLETION_SETTINGS_READY 收尾
            if (getContext?.()?.mainApi === 'openai') return;
            shouHuo(getContext, '文本补全', generateData);
        },
    };

    for (const name of Object.keys(handlers)) yingShe(name);
}

export function huoQuFaSongJiLu() {
    return jiLu.slice();
}

export function dingYueFaSongJiLu(fn) {
    dingYue.add(fn);
    return () => dingYue.delete(fn);
}

export function qingKongFaSongJiLu() {
    jiLu.length = 0;
    tongZhi();
}

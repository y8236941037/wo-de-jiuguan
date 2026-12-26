/**
 * ZhuJiuGuanFaSong.js — 记录酒馆「即将发给 API」的内容（位置：插件本体/公共/开发者监测/脚本/）
 *
 * 两种记录：
 *   · 真实记录：酒馆每次生成时记一条（下面这些事件），是「实际发出去的内容」。
 *   · 预演记录：调用 yuYanFaSong() 让酒馆走一遍**拼提示词**的流程但不发请求
 *     （getContext().generate('normal', {}, dryRun=true)），拿到的是「此刻真的发出去会发什么」。
 *     换预设 / 换模型 / 聊天变长之后重跑一次，内容就是新的 —— 这是「即将发送的内容」能实时更新的正解，
 *     而不是把预设名复述一遍。
 *
 * 只读取，不修改酒馆的任何数据。用的都是酒馆公开的事件：
 *   GENERATION_STARTED            一次生成开始（试算 dryRun 不记）
 *   WORLDINFO_SCAN_DONE           世界书扫描完，拿到激活的条目
 *   CHAT_COMPLETION_PROMPT_READY  聊天补全：拼好的消息列表（上下文、世界书、预设都在里面）
 *   GENERATE_AFTER_COMBINE_PROMPTS 文本补全：拼好的完整提示词
 *   CHAT_COMPLETION_SETTINGS_READY 聊天补全：最终请求体（发出前一刻）→ 这里收尾
 *   GENERATE_AFTER_DATA           文本补全：最终请求体（发出前一刻）→ 这里收尾
 *
 * 最多保留最近 10 条真实记录 + 1 条预演。快照里的内容都经过脱敏（密钥等替换成「（已隐藏）」）。
 * 导出：
 *   anZhuangFaSongJianCe(getContext)   挂上事件（只挂一次）
 *   huoQuFaSongJiLu()                  预演在最前，其后是最新在前的真实记录（副本）
 *   dingYueFaSongJiLu(fn)              有新快照时回调，返回取消订阅的函数
 *   qingKongFaSongJiLu()               清空快照（含预演）
 *   yuYanFaSong(getContext)            跑一次「只拼提示词、不发请求」的预演，刷新预演记录
 *   shiFouZaiYuYan()                   预演是否正在进行
 */
import { tuoMinNeiRong } from '../../脚本/KaiFaRiZhi.js';

const ZUI_DUO_JI_LU = 10;
const ZI_DUAN_SHANG_XIAN = 300000; // 单个字段最多保存的字符数（超出会标「已截断」）
const YU_YAN_CHAO_SHI = 8000; // 预演没等到事件就把标记清掉，别卡住后面

const jiLu = [];
let yuYanJi = null; // 最近一次预演（不属于真实发送记录，单独存）
let yuYanDeng = false; // 正在等这一趟 dryRun 的事件
let yuYanShiJian = []; // 这一趟预演期间收到过的事件名（失败时用来说明酒馆走到了哪一步）
const dingYue = new Set();
let xuHao = 0;
let daiDing = null; // 正在生成中的这一次
let yiAnZhuang = false;
let anZhuangChangShi = 0; // 挂载重试次数（酒馆没就绪时别一次就放弃）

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

function xinDaiDing(leiXing, shiYuYan) {
    return {
        id: ++xuHao,
        时间: Date.now(),
        预演: !!shiYuYan, // true = 按当前设置拼出来的，不是真发出去的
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
    const ji = daiDing || xinDaiDing(leiXing, yuYanDeng);
    daiDing = null;
    ji.类型 = leiXing;
    ji.预演 = !!ji.预演 || !!yuYanDeng;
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
    if (ji.预演) {
        // 预演单独占一格，永远只显示最新一次，也不挤掉真实记录
        yuYanDeng = false;
        yuYanJi = ji;
    } else {
        jiLu.unshift(ji);
        if (jiLu.length > ZUI_DUO_JI_LU) jiLu.length = ZUI_DUO_JI_LU;
    }
    tongZhi();
}

/** 预演收尾：酒馆没发出 SETTINGS_READY / GENERATE_AFTER_DATA（只拼了消息列表）时，
 *  用已经收集到的消息、世界书、预设、上下文凑出一条预演记录。 */
function qiangZhiShouHuoYuYan(getContext) {
    if (!yuYanDeng || !daiDing) return false;
    const leiXing = daiDing.类型 || '聊天补全';
    shouHuo(getContext, leiXing, {});
    return !!yuYanJi;
}

/** 事件字符串兜底（照抄酒馆 public/scripts/events.js）。拿不到 eventTypes 时才不会听错名字 */
const SHI_JIAN_ZI = {
    GENERATION_STARTED: 'generation_started',
    WORLDINFO_SCAN_DONE: 'worldinfo_scan_done',
    CHAT_COMPLETION_PROMPT_READY: 'chat_completion_prompt_ready',
    GENERATE_AFTER_COMBINE_PROMPTS: 'generate_after_combine_prompts',
    CHAT_COMPLETION_SETTINGS_READY: 'chat_completion_settings_ready',
    GENERATE_AFTER_DATA: 'generate_after_data',
};

export function anZhuangFaSongJianCe(getContext) {
    if (yiAnZhuang) return true;
    const ctx = typeof getContext === 'function' ? getContext() : null;
    const es = ctx?.eventSource;
    const et = ctx?.eventTypes;
    if (!es || typeof es.on !== 'function') {
        // 插件挂在顶栏时酒馆可能还没初始化完；不重试的话就永远记不到东西
        if (anZhuangChangShi < 20) {
            anZhuangChangShi++;
            setTimeout(() => anZhuangFaSongJianCe(getContext), 500);
        }
        return false;
    }
    yiAnZhuang = true;

    const shiJian = (name) => et?.[name] || SHI_JIAN_ZI[name] || name;
    const yingShe = (name) => es.on(shiJian(name), (...args) => {
        try {
            if (yuYanDeng) yuYanShiJian.push(name);
            handlers[name](...args);
        } catch (err) {
            console.warn('[我的酒馆] 记录发送内容时出错：', err);
        }
    });
    const handlers = {
        // dryRun 的趟子平时不记（那是别的扩展在试算）；只有我们在等预演时才收
        GENERATION_STARTED(type, _params, isDryRun) {
            if (isDryRun && !yuYanDeng) return;
            daiDing = xinDaiDing('聊天补全', isDryRun);
            daiDing.来源 = type || '';
        },
        WORLDINFO_SCAN_DONE(args) {
            if (!daiDing) daiDing = xinDaiDing('聊天补全', yuYanDeng);
            daiDing.世界书 = shiBieWorldInfo(args);
        },
        CHAT_COMPLETION_PROMPT_READY(eventData) {
            if (!eventData || (eventData.dryRun && !yuYanDeng)) return;
            if (!daiDing) daiDing = xinDaiDing('聊天补全', eventData.dryRun);
            daiDing.聊天消息 = kaoBei(eventData.chat) || [];
        },
        GENERATE_AFTER_COMBINE_PROMPTS(eventData) {
            if (!eventData || (eventData.dryRun && !yuYanDeng)) return;
            if (getContext?.()?.mainApi === 'openai') return;
            if (!daiDing) daiDing = xinDaiDing('文本补全', eventData.dryRun);
            daiDing.文本提示 = jieDuanZiFu(eventData.prompt).wen;
        },
        CHAT_COMPLETION_SETTINGS_READY(generateData) {
            shouHuo(getContext, '聊天补全', generateData);
        },
        GENERATE_AFTER_DATA(generateData, dryRun) {
            if (dryRun && !yuYanDeng) return;
            // 聊天补全也会发这个事件（数据还是占位的），由 CHAT_COMPLETION_SETTINGS_READY 收尾
            if (getContext?.()?.mainApi === 'openai') return;
            shouHuo(getContext, '文本补全', generateData);
        },
    };

    for (const name of Object.keys(handlers)) yingShe(name);
    return true;
}

export function huoQuFaSongJiLu() {
    // 预演放最前：它就是「现在发送会发什么」，面板默认看这一条
    return yuYanJi ? [yuYanJi, ...jiLu] : jiLu.slice();
}

export function dingYueFaSongJiLu(fn) {
    dingYue.add(fn);
    return () => dingYue.delete(fn);
}

export function qingKongFaSongJiLu() {
    jiLu.length = 0;
    yuYanJi = null;
    tongZhi();
}

/** 预演是否正在进行 */
export function shiFouZaiYuYan() {
    return yuYanDeng;
}

/**
 * 跑一次预演：让酒馆把提示词完整拼一遍（含世界书扫描、扩展注入），但不发请求、不出消息、不改聊天。
 * 内容通过原有事件回到 shouHuo，存成一条 预演:true 的记录。
 * @param {(() => any)|any} getCtx 酒馆的 getContext 函数（或直接给 context 对象）
 * @returns {Promise<{ok:boolean, cuo?:string}>}
 */
export async function yuYanFaSong(getCtx) {
    const c = typeof getCtx === 'function' ? getCtx?.() : getCtx;
    const yuanYuYan = yuYanJi; // 记下旧预演，判断这一趟是否真的产生了新的
    if (!c || typeof c.generate !== 'function') {
        return { ok: false, cuo: '酒馆没提供 generate()，这个版本没法预演' };
    }
    if (yuYanDeng) return { ok: false, cuo: '上一次预演还没结束' };
    try {
        if (typeof c.isGenerating === 'function' && c.isGenerating()) {
            return { ok: false, cuo: '酒馆正在生成，先等这一次结束' };
        }
    } catch {
        /* 读不到就当不在生成 */
    }
    yuYanDeng = true;
    yuYanShiJian = [];
    const chaoShi = setTimeout(() => {
        yuYanDeng = false;
        tongZhi();
    }, YU_YAN_CHAO_SHI);
    try {
        await c.generate('normal', {}, true);
        // dryRun 不返回内容，靠事件收尾；给收尾一个极短的宽限
        for (let i = 0; i < 20 && yuYanDeng && yuYanJi === yuanYuYan; i++) {
            await new Promise((r) => setTimeout(r, 50));
        }
        // 酒馆没走到发送前那步的收尾事件，但已经拼出了消息：用已有数据收尾
        if (yuYanDeng && yuYanJi === yuanYuYan) qiangZhiShouHuoYuYan(getCtx);
    } catch (err) {
        return { ok: false, cuo: '预演失败：' + (err?.message || err) };
    } finally {
        clearTimeout(chaoShi);
        yuYanDeng = false;
        if (daiDing?.预演) daiDing = null; // 只清预演留下的半成品，不动真实生成
    }
    if (!yuYanJi || yuYanJi === yuanYuYan) {
        const shiJianWen = yuYanShiJian.length ? [...new Set(yuYanShiJian)].join('、') : '无';
        return {
            ok: false,
            cuo: `这一趟没拼出内容（没选角色、聊天为空，或酒馆没走到发送前那步）。收到的事件：${shiJianWen}`,
        };
    }
    tongZhi();
    return { ok: true, id: yuYanJi.id };
}

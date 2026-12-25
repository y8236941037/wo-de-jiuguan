/**
 * DangQianZhuangTai.js — 读酒馆「此刻」的设置状态（位置：插件本体/公共/开发者监测/脚本/）
 *
 * 发送记录（ZhuJiuGuanFaSong.js）只在生成那一刻才有，所以用户换了预设、换了模型，
 * 面板里的内容还是上一次发送时的样子。这里不依赖生成，直接从 getContext 读当前值：
 *   · 面板顶部显示「当前状态」，改了马上能看到
 *   · 和某条发送记录对比，指出「这条记录用的还是旧预设」
 *   · 算一个指纹，BianHuaJianCe.js 拿它判断有没有变、变了哪几项
 *
 * 只读取、只计算：不碰 DOM、不 import 酒馆的模块，所以可以拿一个假的 ctx 单独测。
 *
 * 字段来源（酒馆 release 分支 public/scripts/st-context.js）：
 *   mainApi → main_api，chatCompletionSettings → oai_settings，
 *   textCompletionSettings → textgenerationwebui_settings，powerUserSettings → power_user，
 *   maxContext、name1、name2、chat、getWorldInfoNames()、getChatCompletionModel()、isGenerating()
 * 老版本酒馆可能没有其中某些字段，所以每个都做空值兜底，读不到就留空字符串。
 *
 * 导出：
 *   caiJiZhuangTai(ctx)        → 当前状态对象
 *   zhuangTaiYin(zhuangTai)    → 指纹（一样 = 没变）
 *   lieBianHua(qian, hou)      → 变了哪几项（中文名数组）
 *   ZHUANG_TAI_MING            → 状态字段 → 中文名
 *   geShiHua(zhuangTai)        → 一行行可读文本（面板显示用）
 */

/** 聊天补全：模型字段一律是「来源名 + _model」（酒馆 getChatCompletionModel 就是这么取的） */
const MO_XING_HOU_XUAN = ['served_model', 'openai_model', 'claude_model', 'google_model', 'custom_model'];

const ZHUANG_TAI_MING = {
    主连接: 'API 类型',
    连接: '连接来源',
    预设: '预设',
    模型: '模型',
    角色: '角色',
    用户人设: '用户人设',
    聊天条数: '聊天条数',
    最大上下文: '最大上下文',
    世界书数: '世界书',
    预设内容摘要: '预设内容',
    生成中: '生成状态',
};

// 参与「预设内容摘要」的字段：预设会把这些写进 oai_settings / textCompletionSettings。
// 只挑与提示词、采样有关的，且必须避开密钥类字段（就算被摘要也不出口，见 MI_YUE_PIN）。
const ZHAI_YAO_PIN = /^(sys_prompt|ctx_prompt|nsfw|post_history_instructions|jailbreak|assistant_prefill|user_prefill|temperature|top_p|top_k|min_p|typical_p|top_a|tfs_z|mi_p|repetition_penalty|frequency_penalty|presence_penalty|chat_completion_max_tokens|max_new_tokens|openai_max_context|context_size|prompts_order|depth_prompt|include_defaults|non_marked|world_info_depth|chat_completion_prompts|single_line|time_stamp|example_separator|chat_start|use_sys_prompt|use_instead_of|vector_settings|itemized)|modulat/i;
const MI_YUE_PIN = /key|token|secret|authorization|password|passwd|cookie|csrf|proxy_user|reverse_proxy/i;

/** FNV-1a，够短够稳，只用来判断「一样不一样」，不当校验和用 */
function hasS(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
}

/** 把值压成一小段文本：长文本取长度 + hash，数组取每项摘要，对象取 hash */
function yaSuo(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'string') return v.length > 80 ? `${v.length}:${hasS(v)}` : v;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (Array.isArray(v)) return `[${v.length}]${hasS(v.map(yaSuo).join('|'))}`;
    if (typeof v === 'object') {
        const parts = Object.keys(v)
            .filter((k) => !MI_YUE_PIN.test(k))
            .sort()
            .map((k) => `${k}=${yaSuo(v[k])}`);
        return `{${parts.length}}${hasS(parts.join('&'))}`;
    }
    return String(v);
}

/** 预设内容的摘要：换预设、改预设里的系统提示、改采样参数，这里都会变 */
function qiuYuSheZhaiYao(cc, tc) {
    const parts = [];
    for (const [ming, obj] of [['cc', cc], ['tc', tc]]) {
        for (const k of Object.keys(obj || {})) {
            if (MI_YUE_PIN.test(k) || !ZHAI_YAO_PIN.test(k)) continue;
            parts.push(`${ming}.${k}=${yaSuo(obj[k])}`);
        }
    }
    return parts.length ? hasS(parts.sort().join('&')) + ':' + parts.length : '';
}

/** 取模型名：先问酒馆的 getChatCompletionModel，没有就按「来源名 + _model」猜 */
function qiuMoXing(mainApi, source, cc, tc, ctx) {
    if (mainApi === 'openai') {
        let m = '';
        try {
            if (typeof ctx.getChatCompletionModel === 'function') m = ctx.getChatCompletionModel(cc) || '';
        } catch {
            m = '';
        }
        if (m) return String(m);
        const cai = source ? cc[`${source}_model`] : '';
        if (cai) return String(cai);
        for (const k of MO_XING_HOU_XUAN) if (cc[k]) return String(cc[k]);
        return '';
    }
    for (const k of ['served_model', 'custom_model', 'generic_model']) {
        if (tc && tc[k]) return String(tc[k]);
    }
    for (const k of Object.keys(tc || {})) {
        if (/_model$/.test(k) && typeof tc[k] === 'string' && tc[k]) return tc[k];
    }
    return '';
}

/**
 * 取预设名。只认「当前这个 API 自己的」预设字段：
 *   openai（聊天补全）→ oai_settings.preset_settings_openai
 *   textgenerationwebui → textgenerationwebui_settings.preset
 *   kobold / novel / 其他 → 存在 kai_settings / nai_settings 里，getContext 不暴露 → 留空，
 *     由 PRESET_CHANGED 事件的 payload 补上（见 BianHuaJianCe.buYuSheMing）
 * 以前这里会一路兜底去读 openai 的预设名，结果连着 Kobold 却显示聊天补全的预设名 —— 正是「预设明明换了、面板还对不上」的来源之一。
 */
function qiuYuShe(mainApi, cc, tc) {
    if (mainApi === 'openai') return String(cc.preset_settings_openai || '');
    if (mainApi === 'textgenerationwebui') return String(tc.preset || '');
    return '';
}

/**
 * @param {any} ctx 酒馆的 getContext() 返回值（或测试用的假对象）
 * @returns {object} 当前状态
 */
export function caiJiZhuangTai(ctx) {
    const c = ctx && typeof ctx === 'object' ? ctx : {};
    const cc = c.chatCompletionSettings || {};
    const tc = c.textCompletionSettings || {};
    const pu = c.powerUserSettings || {};
    const mainApi = String(c.mainApi || pu.main_api || '');
    const source = String(cc.chat_completion_source || '');
    const chat = Array.isArray(c.chat) ? c.chat : [];
    let shiJieShu = '';
    try {
        if (typeof c.getWorldInfoNames === 'function') shiJieShu = String((c.getWorldInfoNames() || []).length);
    } catch {
        shiJieShu = '';
    }
    let shengChengZhong = false;
    try {
        shengChengZhong = typeof c.isGenerating === 'function' ? !!c.isGenerating() : !!c.isGenerating;
    } catch {
        shengChengZhong = false;
    }
    return {
        主连接: mainApi,
        // 聊天补全时把来源一起显示，光看 main_api 分不出连的是哪家
        连接: mainApi === 'openai' ? `聊天补全 · ${source || '未选来源'}` : `文本补全 · ${mainApi || '未设置'}`,
        预设: qiuYuShe(mainApi, cc, tc),
        模型: qiuMoXing(mainApi, source, cc, tc, c),
        角色: String(c.name2 || ''),
        用户人设: String(c.name1 || ''),
        聊天条数: String(chat.length),
        最大上下文: c.maxContext === undefined || c.maxContext === null || c.maxContext === '' ? '' : String(c.maxContext),
        世界书数: shiJieShu,
        预设内容摘要: qiuYuSheZhaiYao(cc, tc),
        生成中: shengChengZhong ? '生成中' : '空闲',
    };
}

const YIN_ZI_DUAN = ['主连接', '连接', '预设', '模型', '角色', '用户人设', '聊天条数', '最大上下文', '世界书数', '预设内容摘要'];

/** 指纹：只挑会影响发送内容的字段，生成中不参与（它会频繁变） */
export function zhuangTaiYin(z) {
    if (!z) return '';
    return YIN_ZI_DUAN.map((k) => `${k}=${z[k] ?? ''}`).join('');
}

const YIN_ORDER = ['主连接', '连接', '预设', '模型', '预设内容摘要', '最大上下文', '角色', '用户人设', '聊天条数', '世界书数'];

/** 哪几项变了，按重要性排序，名字给面板直接显示 */
export function lieBianHua(qian, hou) {
    if (!qian || !hou) return [];
    const xiang = YIN_ORDER.filter((k) => String(qian[k] ?? '') !== String(hou[k] ?? ''));
    return xiang;
}

/** 状态转成可读文本（测试和概要都够用） */
export function geShiHua(z) {
    if (!z) return '（读不到酒馆状态）';
    return ['预设', '连接', '模型', '角色', '用户人设', '聊天条数', '世界书数'].map((k) => `${ZHUANG_TAI_MING[k] || k}：${z[k] || '（空）'}`).join('　·　');
}

export { ZHUANG_TAI_MING };

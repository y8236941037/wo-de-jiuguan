/**
 * CunDang.js — 当前存档（位置：插件本体/公共/脚本/）
 *
 * 「存档」= 酒馆里正在打开的那一份聊天记录（角色聊天，或群聊的聊天文件）。
 * 插件里跟着游戏走的数据（物品、角色库的属性类别、非玩家角色…）都用它来区分：
 * 换了一份聊天，面板就只显示那份聊天自己的数据，不把别的存档的内容带过来。
 *
 * 只读取酒馆状态，不写酒馆数据。属于常驻系统：只挂一个「切换聊天」事件，不碰 DOM。
 *
 * 导出：
 *   anZhuangCunDang(getContext)        挂上「切换聊天」事件（只挂一次，由 ChuanRuJianCe.js 调用）
 *   huoQuDangQianCunDang(getContext?)  当前存档 → { id, ming, jian, 角色, 群聊 }；没打开聊天返回 null
 *       id    完整标识（角色头像 / 群 id + 聊天文件名），用来判断是不是同一份存档
 *       ming  显示用的存档名（聊天文件名，不含扩展名）
 *       jian  可以当文件夹名用的目录名（带哈希，避免两份存档同名）。存数据用这个
 *   dingYueCunDang(fn)                 存档切换时回调 fn(新的id 或 null)，返回取消订阅的函数
 */

const YI_AN_ZHUANG_CHONG_SHI = 20; // 酒馆还没就绪时的重试次数

/** 没有当前存档时的统一提示（面板和服务端共用同一句话） */
export const CUN_DANG_TISHI = '请先打开一个聊天存档：在酒馆里选中角色或群聊，打开它的聊天记录，再使用这个面板。';

let getCtxFn = null;
let yiAnZhuang = false;
let anZhuangChongShi = 0;
let lastId = null;
const dingYue = new Set();

/** 取酒馆 context：优先用挂载时给的，其次全局 SillyTavern */
function ctxOf(getContext) {
    const f = getContext || getCtxFn || globalThis.SillyTavern?.getContext;
    try {
        const c = typeof f === 'function' ? f() : f;
        return c || {};
    } catch {
        return {};
    }
}

/** FNV-1a 32 位哈希（8 位十六进制），只用来区分重名存档 */
function hash8(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
}

/** 聊天文件名 → 显示用的存档名 */
function cunDangMing(chatId) {
    return String(chatId ?? '')
        .replace(/\.jsonl$/i, '')
        .trim();
}

/** 存档名 + 完整标识 → 可以当文件夹名的目录名 */
function jianMing(ming, id) {
    const safe = ming.replace(/[\\/:*?"<>|\x00-\x1f\s]/g, '_').slice(0, 40) || '存档';
    return `${safe}-${hash8(id)}`;
}

/**
 * 当前存档。没打开聊天（没选角色 / 群聊，或聊天为空）时返回 null。
 * @param {(() => any) | any} [getContext] 酒馆的 getContext（省略时用挂载时记下的）
 */
export function huoQuDangQianCunDang(getContext) {
    const c = ctxOf(getContext);
    const chatId = c.chatId ?? c.getCurrentChatId?.();
    if (!chatId) return null;

    let who = '';
    if (c.groupId != null && c.groupId !== '') {
        who = 'group:' + String(c.groupId);
    } else {
        const avatar = c.characters?.[c.characterId]?.avatar;
        if (avatar) who = 'char:' + String(avatar);
    }
    if (!who) return null;

    const ming = cunDangMing(chatId);
    const id = who + '|' + String(chatId);
    return {
        id,
        ming,
        jian: jianMing(ming, id),
        角色: String(c.name2 || ''),
        群聊: who.startsWith('group:'),
    };
}

/** 有明确角色或群组标识时，删除非当前聊天也能算出同一存档键。 */
export function shanChuBiaoShi(data) {
    const v = typeof data === 'object' && data ? data : {};
    const raw = typeof data === 'string' || typeof data === 'number' ? data :
        (v.chatId ?? v.chat_id ?? v.file_name ?? v.fileName ?? v.chatName ?? v.名称 ?? v.name ?? '');
    const ming = cunDangMing(raw);
    const group = v.groupId ?? v.group_id;
    const avatar = v.avatar ?? v.avatar_url ?? v.characterAvatar;
    const who = group != null ? 'group:' + group : avatar ? 'char:' + avatar : '';
    if (v.存档 || !who || !ming) return { ming, jian: v.存档 || '' };
    const id = who + '|' + ming;
    return { ming, jian: jianMing(ming, id), beiXuan: jianMing(ming, id + '.jsonl') };
}

function tongZhi() {
    const cur = huoQuDangQianCunDang()?.id ?? null;
    if (cur === lastId) return; // 同一份存档，不重复通知
    lastId = cur;
    for (const fn of dingYue) {
        try {
            fn(cur);
        } catch {
            /* 订阅者出错不影响其它订阅者 */
        }
    }
}

/**
 * 挂上「切换聊天」事件（只挂一次）。酒馆没就绪时有限次重试。
 * @param {() => any} getContext 酒馆的 getContext
 */
export function anZhuangCunDang(getContext) {
    if (yiAnZhuang) return true;
    const ctx = ctxOf(getContext);
    const es = ctx.eventSource;
    const et = ctx.event_types || ctx.eventTypes;
    if (!es || typeof es.on !== 'function') {
        if (anZhuangChongShi < YI_AN_ZHUANG_CHONG_SHI) {
            anZhuangChongShi++;
            setTimeout(() => anZhuangCunDang(getContext), 500);
        }
        return false;
    }
    yiAnZhuang = true;
    getCtxFn = getContext;
    lastId = huoQuDangQianCunDang(getContext)?.id ?? null;
    // 酒馆事件名：优先用 eventTypes，拿不到就用照抄 events.js 的字符串
    es.on(et?.CHAT_CHANGED || 'chat_id_changed', () => {
        try {
            tongZhi();
        } catch {
            /* 记录切换不能影响酒馆 */
        }
    });
    return true;
}

/** 存档切换时回调，返回取消订阅的函数 */
export function dingYueCunDang(fn) {
    dingYue.add(fn);
    return () => dingYue.delete(fn);
}

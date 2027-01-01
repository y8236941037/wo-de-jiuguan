/**
 * JiuGuanShuJu.js — 与酒馆、服务端插件通信的公共工具（位置：插件本体/公共/脚本/）
 *
 * 原来放在 ZhuTi.js 里，现在拿出来让「世界图鉴」的常驻识别（启动后就运转，不依赖面板）也能用，
 * 避免两边各写一份。ZhuTi.js 和各面板都从这里导入。
 *
 * 导出：
 *   jiuGuanTou()                      酒馆请求头（带 CSRF 令牌）
 *   qingQiuJiuGuan(luJing, shuJu, fangFa)   请求酒馆接口（失败抛中文错误）
 *   qingQiuChaJian(luJing, shuJu, fangFa)   请求本扩展的服务端插件（/api/plugins/wo-de-jiuguan/…）
 *   saoMiaoJiuGuanShiJieShu()         扫描当前正在使用的世界书（含条目内容）
 *   duQuJiuGuanYuSe(getContext)       读取当前聊天补全预设里的提示词内容 → [{ name, content }]
 */
import { huoQuDangQianCunDang } from './CunDang.js';
import { faSong } from './KaiFaRiZhi.js';

/* 酒馆 public/ 根目录：本文件在 <酒馆>/public/scripts/extensions/third-party/wo-de-jiuguan/插件本体/公共/脚本/，往上 7 层才到 public/
 * （注意：world-info.js / power-user.js 在 scripts/ 下面，script.js 在 public/ 根上；层数错了会 404） */
const JIU_GUAN_GEN = new URL('../../../../../../../', import.meta.url);
const JIU_GUAN_SHI_JIE_SHU_MOD = new URL('scripts/world-info.js', JIU_GUAN_GEN).href;
const JIU_GUAN_SCRIPT_MOD = new URL('script.js', JIU_GUAN_GEN).href;
const JIU_GUAN_POWER_USER_MOD = new URL('scripts/power-user.js', JIU_GUAN_GEN).href;


let huanCunDeTou = null;

/** 404 时用来说明原因的诊断函数（由 ZhuTi.js 注册；没注册就给通用提示） */
let zhenDuanHook = async () => '服务端插件没有装好：请双击插件目录里的「安装服务端插件.bat」，然后重启酒馆';

/** ZhuTi.js 启动时调用：注册 404 时的诊断函数（返回中文原因） */
export function zhuCeZhenDuanFuWu(fn) {
    if (typeof fn === 'function') zhenDuanHook = fn;
}

/** 酒馆的请求头（带 CSRF 令牌）；拿不到就返回空对象 */
export async function jiuGuanTou() {
    if (huanCunDeTou) return huanCunDeTou;
    try {
        const m = await import(JIU_GUAN_SCRIPT_MOD);
        huanCunDeTou = typeof m.getRequestHeaders === 'function' ? m.getRequestHeaders() || {} : {};
    } catch {
        huanCunDeTou = {};
    }
    return huanCunDeTou;
}

/** 请求酒馆接口；失败抛中文错误 */
export async function qingQiuJiuGuan(luJing, shuJu, fangFa = 'POST') {
    const tou = { Accept: 'application/json' };
    if (shuJu !== undefined) {
        Object.assign(tou, await jiuGuanTou(), { 'Content-Type': 'application/json' });
    }
    let res;
    try {
        res = await faSong('酒馆接口', luJing, {
            method: fangFa,
            headers: tou,
            body: shuJu === undefined ? undefined : JSON.stringify(shuJu),
            cache: 'no-store',
        });
    } catch {
        throw new Error('连不上酒馆服务，请确认酒馆还在运行');
    }
    if (!res.ok) throw new Error(`酒馆接口 ${luJing} 返回 ${res.status}`);
    try {
        return await res.json();
    } catch {
        throw new Error(`酒馆接口 ${luJing} 返回的不是 JSON`);
    }
}

/** 请求本扩展的服务端插件（/api/plugins/wo-de-jiuguan/…）。
 *  失败时优先显示服务端返回的中文原因（{ ok:false, cuo }），没装服务端插件时给出安装提示 */
export async function qingQiuChaJian(luJing, shuJu, fangFa = 'POST', xuanXiang) {
    // 自定义世界书只访问目标聊天。异步操作传入的原存档键不能在切档后替换。
    if (luJing.startsWith('/ziDing/')) {
        const key = huoQuDangQianCunDang()?.jian;
        if (fangFa === 'GET') {
            const [base, query] = luJing.split('?');
            const q = new URLSearchParams(query);
            if (!q.get('存档') && key) q.set('存档', key);
            if (!q.get('存档')) throw new Error('请先打开聊天存档');
            luJing = base + '?' + q;
        } else {
            if (!shuJu?.存档 && !key) throw new Error('请先打开聊天存档');
            shuJu = { ...shuJu, 存档: shuJu?.存档 || key };
        }
    }
    const tou = { Accept: 'application/json' };
    if (fangFa !== 'GET') Object.assign(tou, await jiuGuanTou(), { 'Content-Type': 'application/json' });
    let res;
    try {
        res = await faSong('服务端插件', '/api/plugins/wo-de-jiuguan' + luJing, {
            method: fangFa,
            headers: tou,
            body: fangFa === 'GET' || shuJu === undefined ? undefined : JSON.stringify(shuJu),
            cache: 'no-store',
            ...(xuanXiang || {}),
        });
    } catch (err) {
        // 主动中止（用户点「停止」/ 超时）时保留原始中止信号，让调用方能认出「已取消」
        const ming = String(err?.name || '');
        if (xuanXiang?.signal?.aborted || ming === 'AbortError' || /abort|cancel/i.test(ming)) throw err;
        throw new Error('连不上酒馆服务，请确认酒馆还在运行');
    }
    let data = null;
    try {
        data = await res.json();
    } catch {
        /* 不是 JSON：多半是服务端插件没装（酒馆回的是 404 页面） */
    }
    if (!data) {
        if (res.status === 404) throw new Error(await zhenDuanHook());
        throw new Error(`酒馆接口返回 ${res.status}`);
    }
    if (!res.ok || data.ok === false) throw new Error(data.cuo || `酒馆接口返回 ${res.status}`);
    return data;
}


/** 扫描酒馆当前正在使用的世界书（与酒馆组装提示词时的来源一致）：
 *  全局选中 / 当前聊天绑定 / 当前角色主世界书与额外世界书 / 玩家人设世界书 */
export async function saoMiaoJiuGuanShiJieShu() {
    const [wi, sc, pu] = await Promise.all([
        import(JIU_GUAN_SHI_JIE_SHU_MOD),
        import(JIU_GUAN_SCRIPT_MOD),
        import(JIU_GUAN_POWER_USER_MOD),
    ]);

    /** 名称 → 来源列表（同一本书可能来自多处） */
    const laiYuan = new Map();
    const jia = (name, from) => {
        if (!name || typeof name !== 'string') return;
        if (!laiYuan.has(name)) laiYuan.set(name, []);
        const list = laiYuan.get(name);
        if (!list.includes(from)) list.push(from);
    };

    (wi.selected_world_info || []).forEach((n) => jia(n, '全局'));
    jia(sc.chat_metadata?.[wi.METADATA_KEY], '当前聊天');

    const ch = sc.characters?.[sc.this_chid];
    jia(ch?.data?.extensions?.world, '当前角色');
    const fileName = ch?.avatar ? String(ch.avatar).replace(/\.[^/.]+$/, '') : '';
    const extra = wi.world_info?.charLore?.find((e) => e.name === fileName);
    (extra?.extraBooks || []).forEach((n) => jia(n, '当前角色'));

    jia(pu.power_user?.persona_description_lorebook, '玩家人设');

    // 只保留酒馆里真实存在的世界书（已删除的引用直接忽略）
    const exist = Array.isArray(wi.world_names) && wi.world_names.length ? new Set(wi.world_names) : null;

    const result = [];
    for (const [name, from] of laiYuan) {
        if (exist && !exist.has(name)) continue;
        const desc = '来源：' + from.join(' · ');
        try {
            const full = await qingQiuJiuGuan('/api/worldinfo/get', { name });
            const raw = full?.entries && typeof full.entries === 'object' ? Object.values(full.entries) : [];
            const entries = raw.map((e) => {
                const keys = Array.isArray(e?.key) ? e.key.join(', ') : String(e?.key || '');
                return {
                    key: keys || e?.comment || '未命名条目',
                    content: e?.content || '',
                    enabled: !e?.disable,
                };
            });
            result.push({ name, desc, enabled: true, entries });
        } catch {
            /* 单本读取失败也保留在列表里，只是没有条目 */
            result.push({ name, desc, enabled: true, entries: [] });
        }
    }
    return result;
}

/**
 * 读取当前聊天补全预设的提示词（[{ name, content }]）。
 * 优先用酒馆 getContext 里的 chatCompletionSettings；没有就直接读 scripts/openai.js 的 oai_settings。
 * 读不到返回空数组（不抛错，图鉴识别时当作没有预设）。
 */
export async function duQuJiuGuanYuSe(getContext) {
    let prompts = null;
    try {
        const c = typeof getContext === 'function' ? getContext() : null;
        if (c && Array.isArray(c.chatCompletionSettings?.prompts)) prompts = c.chatCompletionSettings.prompts;
    } catch {
        /* 忽略，走下面的兜底 */
    }
    if (!prompts) {
        try {
            const m = await import(new URL('scripts/openai.js', JIU_GUAN_GEN).href);
            if (Array.isArray(m?.oai_settings?.prompts)) prompts = m.oai_settings.prompts;
        } catch {
            /* 酒馆版本不同时可能没有这个文件 */
        }
    }
    if (!prompts) return [];
    return prompts
        .filter((p) => p && typeof p.content === 'string' && p.content)
        .slice(0, 200)
        .map((p) => ({ name: String(p.name || p.identifier || '未命名提示词'), content: p.content }));
}

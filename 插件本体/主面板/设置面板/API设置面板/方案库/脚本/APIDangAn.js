/**
 * APIDangAn.js — API 方案档案（一个方案 = 插件目录里的一个 JSON 文件）
 * 位置：插件本体/主面板/设置面板/API设置面板/方案库/脚本/
 *
 * 档案位置（都在插件自己的文件夹里）：
 *   语言 API → 插件本体/主面板/设置面板/API设置面板/语言API设置/储存的语言API/<名称>.json
 *   绘图 API → 插件本体/主面板/设置面板/API设置面板/绘图API设置/储存的绘图API/<名称>.json
 * 文件名（去 .json）= 方案名称 = 方案库按钮上的名字：
 *   · 保存方案 → 新建 <名称>.json（同名就覆盖），文件名里不能用的字符（\/:*?"<>|）换成 _
 *   · 删除按钮 → 同步删掉 <名称>.json
 *   · 每次打开方案库 → 扫一遍这个文件夹，按 JSON 生成按钮
 *
 * 浏览器不能直接写插件目录，读写删都走「我的酒馆」服务端插件（服务端插件/wo-de-jiuguan/index.mjs）：
 *   GET  /api/plugins/wo-de-jiuguan/plans?ku=yuyan|huitu
 *   POST /api/plugins/wo-de-jiuguan/plans/save    { ku, mingCheng, neiRong }
 *   POST /api/plugins/wo-de-jiuguan/plans/delete  { ku, xuHao }
 *
 * 档案 JSON（中文键，和旧版 md 的字段名一致，缺的字段当空）：
 *   { "名称": "…", "类型": "本地绘图|中转站|官方", "后端": "ComfyUI|SD WebUI|其他",
 *     "网址": "…", "密钥": "…", "模型": "…", "工作流": { …API 格式工作流… }, "备注": "…" }
 */
import { faSong } from '../../../../../公共/脚本/KaiFaRiZhi.js';

export const KU_YU_YAN = 'yuyan';
export const KU_HUI_TU = 'huitu';

const JIE_KOU = '/api/plugins/wo-de-jiuguan';

/** 给出错提示用：这两个库的文件夹叫啥 */
const KU_MU_LU_MING = {
    yuyan: '语言API设置/储存的语言API',
    huitu: '绘图API设置/储存的绘图API',
};

/* ---------------- 请求服务端插件 ---------------- */

let huanCunDeTou = null;

/** 酒馆的请求头（带 CSRF 令牌）；拿不到就返回空对象 */
async function jiuGuanTou() {
    if (huanCunDeTou) return huanCunDeTou;
    try {
        const url = new URL('../../../../../../../../../../script.js', import.meta.url).href;
        const m = await import(url);
        huanCunDeTou = typeof m.getRequestHeaders === 'function' ? m.getRequestHeaders() || {} : {};
    } catch {
        huanCunDeTou = {};
    }
    return huanCunDeTou;
}

/** 请求服务端插件；没装插件 / 没重启酒馆时给出中文提示 */
async function qingQiu(luJing, fangFa = 'GET', shuJu) {
    const tou = { Accept: 'application/json' };
    if (shuJu !== undefined) {
        Object.assign(tou, await jiuGuanTou(), { 'Content-Type': 'application/json' });
    }
    let res;
    try {
        res = await faSong('方案库', JIE_KOU + luJing, {
            method: fangFa,
            headers: tou,
            body: shuJu === undefined ? undefined : JSON.stringify(shuJu),
            cache: 'no-store',
        });
    } catch {
        throw new Error('连不上酒馆服务，请确认酒馆还在运行');
    }

    const leiXing = res.headers.get('content-type') || '';
    if (!leiXing.includes('application/json')) {
        if (res.status === 401 || res.status === 403) {
            throw new Error('读取方案失败：酒馆拒绝了请求（请刷新页面重新登录后再试）');
        }
        throw new Error(
            '未检测到「我的酒馆」服务端插件（/api/plugins/wo-de-jiuguan）：请先双击插件目录里的「安装服务端插件.bat」并重启酒馆'
        );
    }

    let shuJuJie = null;
    try {
        shuJuJie = await res.json();
    } catch {
        throw new Error('服务端插件返回的内容看不懂，可能版本不匹配（重新运行一次「安装服务端插件.bat」）');
    }
    if (!res.ok || shuJuJie?.ok === false) {
        throw new Error(shuJuJie?.cuo || `服务端插件请求失败（${res.status}）`);
    }
    return shuJuJie || {};
}

/* ---------------- 档案 JSON ⇄ 面板对象 ---------------- */

/** 工作流字段：档案里存对象；运行时统一压成单行 JSON 字符串（下游都按字符串用） */
function yongZiFuChuanGongZuoLiu(zhi) {
    if (!zhi) return '';
    if (typeof zhi === 'string') return zhi.replace(/\s*\r?\n\s*/g, ' ').trim();
    if (typeof zhi === 'object') {
        try {
            return JSON.stringify(zhi);
        } catch {
            return '';
        }
    }
    return '';
}

/** 工作流字段：写档案时尽量存成对象（方便打开 JSON 文件看结构） */
function yongDuiXiangGongZuoLiu(zhi) {
    if (!zhi) return null;
    if (typeof zhi === 'string') {
        const wen = zhi.trim();
        if (!wen) return null;
        try {
            const jie = JSON.parse(wen);
            return jie && typeof jie === 'object' && !Array.isArray(jie) ? jie : null;
        } catch {
            return null;
        }
    }
    if (typeof zhi === 'object' && !Array.isArray(zhi)) return zhi;
    return null;
}

/** 服务端返回的一条 → 面板用的方案对象（字段和旧版 md 档案一致，另加 wenJian） */
export function daoFangAn(it) {
    const nei = it?.neiRong && typeof it.neiRong === 'object' ? it.neiRong : {};
    const ming = String(it?.mingCheng ?? it?.xuHao ?? '').trim();
    const qu = (...keys) => {
        for (const k of keys) {
            if (nei[k] !== undefined && nei[k] !== null) return String(nei[k]).trim();
        }
        return '';
    };
    return {
        xuHao: String(it?.xuHao ?? ming),
        mingCheng: ming,
        wenJian: String(it?.wenJian ?? (ming ? ming + '.json' : '')),
        leiXing: qu('类型', 'leiXing'),
        houDuan: qu('后端', 'houDuan'),
        wangZhi: qu('网址', 'wangZhi'),
        miYao: qu('密钥', 'miYao'),
        moXing: qu('模型', 'moXing'),
        gongZuoLiu: yongZiFuChuanGongZuoLiu(nei['工作流'] ?? nei.gongZuoLiu),
        beiZhu: qu('备注', 'beiZhu'),
    };
}

/** 面板方案对象 → 档案 JSON 内容（中文键） */
export function zuFangAnNeiRong(tiao, ku = KU_YU_YAN) {
    const mingCheng = String(tiao?.mingCheng || '').trim();
    const nei = { 名称: mingCheng };
    const leiXing = String(tiao?.leiXing || '').trim();
    if (leiXing) nei['类型'] = leiXing;
    const houDuan = String(tiao?.houDuan || '').trim();
    if (houDuan) nei['后端'] = houDuan;
    nei['网址'] = String(tiao?.wangZhi || '').trim();
    nei['密钥'] = String(tiao?.miYao || '').trim();
    nei['模型'] = String(tiao?.moXing || '').trim();
    const gzl = yongDuiXiangGongZuoLiu(tiao?.gongZuoLiu);
    if (gzl) nei['工作流'] = gzl;
    const beiZhu = String(tiao?.beiZhu || '').trim();
    if (beiZhu) nei['备注'] = beiZhu;
    return nei;
}

/* ---------------- 对外接口 ---------------- */

/**
 * 扫描某个库的文件夹 → 方案列表（每次打开库时调用；顺序按文件修改时间从早到晚）
 * @param {'yuyan'|'huitu'} ku
 * @returns {Promise<Array<object>>} 每项：{ xuHao, mingCheng, wenJian, leiXing, houDuan, wangZhi, miYao, moXing, gongZuoLiu, beiZhu }
 */
export async function saoTiaoMu(ku = KU_YU_YAN) {
    const r = await qingQiu('/plans?ku=' + encodeURIComponent(ku));
    const lie = Array.isArray(r.items) ? r.items : [];
    if (Array.isArray(r.cuo) && r.cuo.length) {
        console.warn('[我的酒馆] 这些方案 JSON 读不了，已跳过：', r.cuo);
    }
    return lie.map(daoFangAn).filter((t) => t.mingCheng);
}

/**
 * 保存一条方案：在 储存的语言API / 储存的绘图API 里写 <名称>.json（同名覆盖）
 * @param {object} tiao  { mingCheng, leiXing, houDuan, wangZhi, miYao, moXing, gongZuoLiu, beiZhu }
 * @param {'yuyan'|'huitu'} ku
 * @returns {Promise<{ xuHao: string, mingCheng: string, wenJian: string, fuGai: boolean }>}
 *   xuHao = 文件名（去 .json）；fuGai = 是否覆盖了同名旧方案
 */
export async function tianJiaTiaoMu(tiao, ku = KU_YU_YAN) {
    const mingCheng = String(tiao?.mingCheng || '').trim();
    if (!mingCheng) throw new Error('方案名称不能为空');
    const r = await qingQiu('/plans/save', 'POST', {
        ku,
        mingCheng,
        neiRong: zuFangAnNeiRong({ ...tiao, mingCheng }, ku),
    });
    return {
        xuHao: String(r.xuHao ?? mingCheng),
        mingCheng: String(r.mingCheng ?? mingCheng),
        wenJian: String(r.wenJian ?? ''),
        fuGai: !!r.fuGai,
    };
}

/**
 * 删除一条方案：删掉 储存的语言API / 储存的绘图API 里对应的 <文件名>
 * @param {string} xuHao 文件名（去 .json）
 * @param {'yuyan'|'huitu'} ku
 * @returns {Promise<boolean>} 删掉了返回 true（文件本来就不在返回 false）
 */
export async function shanChuTiaoMu(xuHao, ku = KU_YU_YAN) {
    const r = await qingQiu('/plans/delete', 'POST', { ku, xuHao: String(xuHao || '') });
    return !!r.yiShan;
}

/** 方案存在哪个文件夹（出错提示 / 副标题用） */
export function quMuLuMing(ku = KU_YU_YAN) {
    return KU_MU_LU_MING[ku] || KU_MU_LU_MING[KU_YU_YAN];
}

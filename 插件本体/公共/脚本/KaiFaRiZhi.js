/**
 * KaiFaRiZhi.js — 开发者日志（位置：插件本体/公共/脚本/）
 *
 * 记录两类内容，给开发者面板（主面板/开发者/）看：
 *   · 发给 API 的请求：地址、方法、请求头、请求体、返回状态、返回内容的前一段、耗时。
 *     请求体是在 fetch 发出之前记下的，就是实际发送的内容。
 *   · 错误：请求失败（网络错误、非 2xx 状态）、页面未捕获的错误、模块加载失败。
 *
 * 敏感信息（密钥、令牌、Cookie、Authorization 等）在记录时就替换成「（已隐藏）」，面板里看不到明文。
 * 只保留最近的记录（各 200 条），不写入磁盘；关掉酒馆就没了。
 *
 * 导出：
 *   faSong(laiYuan, lianJie, xuanXiang)   代替 fetch 使用，行为与 fetch 一致，并记录请求和返回
 *   jiLuCuo(laiYuan, xinXi, err)          记录一条错误
 *   anZhuangQuanJuJiLu()                  挂上页面级错误监听（可重复调用，只挂一次）
 *   dingYueRiZhi(fn)                      有新记录时回调，返回取消订阅的函数
 *   huoQuRiZhi()                          { api: [...], cuo: [...] }，都是最新在前
 *   qingKongRiZhi(leiXing)                清空 'api' 或 'cuo'
 */

const ZUI_DUO_JI_LU = 200;
const ZUI_DUO_NEI_RONG = 20000; // 单条请求体 / 错误细节最多保存的字符数
const FAN_HUI_YU_LAN = 4000; // 返回内容只读前这么多字符
const YIN_CANG = '（已隐藏）';
const MIN_GAN_JIAN = /key|token|secret|authorization|password|passwd|cookie|csrf/i;

const jiLu = { api: [], cuo: [] };
const dingYue = new Set();
let xuHao = 0;
let yiAnZhuangQuanJu = false;

/* ---------------- 内部工具 ---------------- */

function tongZhi() {
    for (const fn of dingYue) {
        try {
            fn();
        } catch {
            /* 订阅者出错不影响记录 */
        }
    }
}

function tianRu(leiXing, ji) {
    const lie = jiLu[leiXing];
    lie.unshift(ji);
    if (lie.length > ZUI_DUO_JI_LU) lie.length = ZUI_DUO_JI_LU;
    tongZhi();
}

function jieDuan(s, shangXian = ZUI_DUO_NEI_RONG) {
    const str = String(s ?? '');
    if (str.length <= shangXian) return str;
    return str.slice(0, shangXian) + `\n…（已截断，共 ${str.length} 字符）`;
}

/** 地址里 key= / token= 之类的查询参数也要藏起来 */
function tuoMinLianJie(url) {
    return String(url).replace(/([?&](?:key|api_key|token|secret)=)[^&#]*/gi, '$1' + YIN_CANG);
}

/** 递归替换敏感字段的值。{ key, value } 这种结构里的 value 也视为密钥 */
function tuoMin(zhi, shenDu = 0) {
    if (zhi === null || zhi === undefined) return zhi;
    if (shenDu > 12) return '（层级太深，已省略）';
    if (Array.isArray(zhi)) return zhi.map((x) => tuoMin(x, shenDu + 1));
    if (typeof zhi === 'object') {
        const jieGuo = {};
        const youKey = typeof zhi.key === 'string' && 'value' in zhi;
        for (const [k, v] of Object.entries(zhi)) {
            // 只藏字符串类型的值：max_tokens 这类数字参数不是密钥，照常显示
            const yinCang = (MIN_GAN_JIAN.test(k) && typeof v === 'string' && v.length > 0) || (youKey && k === 'value');
            jieGuo[k] = yinCang ? YIN_CANG : tuoMin(v, shenDu + 1);
        }
        return jieGuo;
    }
    if (typeof zhi === 'string') return zhi.replace(/Bearer\s+[^\s"']+/gi, 'Bearer ' + YIN_CANG);
    return zhi;
}

function qingQiuTouToObj(headers) {
    if (!headers) return {};
    if (typeof Headers !== 'undefined' && headers instanceof Headers) {
        const o = {};
        headers.forEach((v, k) => (o[k] = v));
        return o;
    }
    if (Array.isArray(headers)) return Object.fromEntries(headers);
    if (typeof headers === 'object') return { ...headers };
    return {};
}

/** 把请求体变成可以显示的文字：JSON 先脱敏再格式化，其他类型写明类型 */
function neiRongWenBen(body) {
    if (body === undefined || body === null) return '（无请求体）';
    if (typeof body === 'string') {
        try {
            return jieDuan(JSON.stringify(tuoMin(JSON.parse(body)), null, 2));
        } catch {
            return jieDuan(body);
        }
    }
    if (typeof FormData !== 'undefined' && body instanceof FormData) return '[FormData，无法展示]';
    if (typeof Blob !== 'undefined' && body instanceof Blob) return `[Blob ${body.size} 字节]`;
    if (typeof ArrayBuffer !== 'undefined' && body instanceof ArrayBuffer) return `[二进制 ${body.byteLength} 字节]`;
    return jieDuan(String(body));
}

/** 读返回内容的前一段（用 clone，不影响调用方再读一遍） */
async function fanHuiYuLan(res) {
    try {
        const kao = res.clone();
        const duQi = kao.body && kao.body.getReader ? kao.body.getReader() : null;
        if (!duQi) return jieDuan(await kao.text(), FAN_HUI_YU_LAN);
        const jieMa = new TextDecoder();
        let wen = '';
        while (wen.length < FAN_HUI_YU_LAN) {
            const { done, value } = await duQi.read();
            if (done) break;
            wen += jieMa.decode(value, { stream: true });
        }
        try {
            await duQi.cancel();
        } catch {
            /* 已经读完就不用取消 */
        }
        return jieDuan(wen, FAN_HUI_YU_LAN);
    } catch {
        return '（读取返回内容失败）';
    }
}

function xiJieWenBen(err) {
    if (!err) return '';
    if (err.stack) return jieDuan(err.stack);
    return jieDuan(String(err.message || err));
}

/* ---------------- 对外接口 ---------------- */

/**
 * 代替 fetch：发出请求并记录（请求体在发出前记下）。返回值与 fetch 相同。
 * @param {string} laiYuan 哪个功能发的（例如「语言API」「绘图API」「服务端插件」）
 */
export async function faSong(laiYuan, lianJie, xuanXiang = {}) {
    const ji = {
        id: ++xuHao,
        时间: Date.now(),
        来源: laiYuan,
        方法: String(xuanXiang.method || 'GET').toUpperCase(),
        地址: tuoMinLianJie(lianJie),
        请求头: JSON.stringify(tuoMin(qingQiuTouToObj(xuanXiang.headers)), null, 2),
        请求体: neiRongWenBen(xuanXiang.body),
        状态: '发送中',
        是否成功: null,
        耗时: null,
        返回: '',
    };
    tianRu('api', ji);
    const kaiShi = performance.now();

    let res;
    try {
        res = await fetch(lianJie, xuanXiang);
    } catch (err) {
        ji.状态 = '网络错误';
        ji.是否成功 = false;
        ji.耗时 = Math.round(performance.now() - kaiShi);
        ji.返回 = jieDuan(err?.message || String(err), FAN_HUI_YU_LAN);
        jiLuCuo(laiYuan, `${ji.方法} ${ji.地址} 没有收到返回：${err?.message || err}`, err);
        tongZhi();
        throw err;
    }

    ji.状态 = `${res.status}${res.statusText ? ' ' + res.statusText : ''}`;
    ji.是否成功 = res.ok;
    ji.返回 = await fanHuiYuLan(res);
    ji.耗时 = Math.round(performance.now() - kaiShi);
    if (!res.ok) {
        jiLuCuo(laiYuan, `${ji.方法} ${ji.地址} 返回 ${res.status}`, null, ji.返回);
    }
    tongZhi();
    return res;
}

/**
 * 记录一条错误。
 * @param {string} laiYuan 哪个功能出的错
 * @param {string} xinXi   一句话说明
 * @param {any}    [err]   原始错误（取堆栈）
 * @param {string} [xiJie] 额外细节文字（没有 err 时用）
 */
export function jiLuCuo(laiYuan, xinXi, err, xiJie) {
    tianRu('cuo', {
        id: ++xuHao,
        时间: Date.now(),
        来源: laiYuan || '未知',
        信息: jieDuan(xinXi || String(err?.message || err || '未知错误'), 500),
        细节: err ? xiJieWenBen(err) : jieDuan(xiJie || ''),
    });
}

/** 挂上页面级的错误监听：没被捕获的脚本错误、没被处理的 Promise 拒绝 */
export function anZhuangQuanJuJiLu() {
    if (yiAnZhuangQuanJu || typeof window === 'undefined') return;
    yiAnZhuangQuanJu = true;
    window.addEventListener('error', (e) => {
        jiLuCuo('页面脚本', e.message || '未捕获的脚本错误', e.error || null, e.error ? '' : `${e.filename || ''}:${e.lineno || ''}`);
    });
    window.addEventListener('unhandledrejection', (e) => {
        const r = e.reason;
        jiLuCuo('未处理的异步错误', r?.message || String(r), r instanceof Error ? r : null, r instanceof Error ? '' : String(r ?? ''));
    });
}

/** 有新记录时调用 fn；返回取消订阅的函数 */
export function dingYueRiZhi(fn) {
    dingYue.add(fn);
    return () => dingYue.delete(fn);
}

/** 最新在前的副本（改它不影响记录本身） */
export function huoQuRiZhi() {
    return { api: jiLu.api.slice(), cuo: jiLu.cuo.slice() };
}

export function qingKongRiZhi(leiXing) {
    if (leiXing === 'api' || leiXing === 'cuo') {
        jiLu[leiXing].length = 0;
        tongZhi();
    }
}

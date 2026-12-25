/**
 * KaiFaRiZhi.js — 开发者日志的记录与存储（位置：插件本体/公共/脚本/）
 *
 * 每条记录都带「类别」，开发者面板按类别分三个签页看：
 *   · 本插件   ：我的酒馆自己发出的请求、自己出的错
 *   · 主酒馆   ：酒馆本体的报错、酒馆接口失败、酒馆弹出的错误提示
 *   · 其他插件 ：别的第三方扩展发出的请求、出的错
 * 类别由 公共/开发者监测/ 判断（看是哪个脚本发出的），本文件只负责存。
 *
 * 记录两类内容：
 *   · 请求（api）：地址、方法、请求头、请求体、返回状态、返回内容的前一段、耗时。
 *     请求体是在 fetch 发出之前记下的，就是实际发送的内容。
 *   · 错误（cuo）：请求失败（网络错误、非 2xx 状态）、页面错误、模块加载失败、酒馆提示的错误。
 *
 * 敏感信息（密钥、令牌、Cookie、Authorization 等）在记录时就替换成「（已隐藏）」，面板里看不到明文。
 * 只保留最近的记录（每个类别各 200 条），不写入磁盘；关掉酒馆就没了。
 *
 * 导出：
 *   LEI_BIE                               类别名称常量
 *   faSong(laiYuan, lianJie, xuanXiang)   代替 fetch 使用（本插件的请求），行为与 fetch 一致，并记录
 *   jiLuCuo(laiYuan, xinXi, err, xiJie, leiBie)  记录一条错误（leiBie 缺省为「本插件」）
 *   kaiShiJiLuQingQiu(laiYuan, leiBie, lianJie, xuanXiang)  开始记一条请求，返回记录对象（给监测模块用）
 *   jiLuQingQiuShiBai(ji, err, kaiShi)    记录请求的网络错误
 *   jiLuQingQiuFanHui(ji, res, kaiShi)    记录请求的返回状态与返回内容前一段（不影响调用方再读 res）
 *   tuoMinNeiRong(zhi)                    脱敏（监测模块发送内容时也用）
 *   dingYueRiZhi(fn)                      有新记录时回调，返回取消订阅的函数
 *   huoQuRiZhi(leiBie?)                   { api: [...], cuo: [...] }，都是最新在前；不传类别则合并全部
 *   qingKongRiZhi(leiXing, leiBie?)       清空 'api' 或 'cuo'；传类别则只清那一类
 */

export const LEI_BIE = {
    BEN: '本插件',
    ZHU: '主酒馆',
    QI_TA: '其他插件',
};
const LEI_BIE_LIST = [LEI_BIE.BEN, LEI_BIE.ZHU, LEI_BIE.QI_TA];

const ZUI_DUO_JI_LU = 200; // 每个类别、每种记录各自最多保留
const ZUI_DUO_NEI_RONG = 20000; // 单条请求体 / 错误细节最多保存的字符数
const FAN_HUI_YU_LAN = 4000; // 返回内容只读前这么多字符
const YIN_CANG = '（已隐藏）';
const MIN_GAN_JIAN = /key|token|secret|authorization|password|passwd|cookie|csrf/i;

/** 结构：{ api: { 本插件: [], 主酒馆: [], 其他插件: [] }, cuo: { ... } } */
const jiLu = {
    api: Object.fromEntries(LEI_BIE_LIST.map((k) => [k, []])),
    cuo: Object.fromEntries(LEI_BIE_LIST.map((k) => [k, []])),
};
const dingYue = new Set();
let xuHao = 0;

/** fetch 正在由本模块发出时 > 0：监测模块看到这时就不再重复记录 */
let benChaJianFaSongShenDu = 0;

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

function tianRu(leiXing, leiBie, ji) {
    const lie = jiLu[leiXing][leiBie] || jiLu[leiXing][LEI_BIE.BEN];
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

/** 形状像请求头名字：ASCII token，长度合理 */
const QING_QIU_TOU_MING = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
/** 一看就是密钥的串（OpenAI / GitHub / Slack / Google 等前缀），出现在 key 字段里也照藏 */
const MI_YUE_XING_ZHUANG = /^(sk|pk|ghp|gho|ghs|github_pat|xoxb|xoxp|AIza|ya29|api|key|token|secret)[-_]/i;
/** 值本身就是常见密钥形状 */
const MI_YUE_ZHI = /^(?:sk|pk|ghp|gho|ghs|github_pat|xoxb|xoxp|AIza|ya29)[-_][\w-]{6,}$/i;

/**
 * { key: 'Authorization', value: 'Bearer xxx' } 这种结构里，key 存的是请求头名字，不是密钥。
 * 之前按字段名命中「key」，把名字和所有值一起藏了，日志里既看不出发了哪些头、也看不出头的值。
 * 现在：头名字一律保留；值只在「头名字敏感」或「值本身像密钥」时藏。
 */
function shiTouMing(zi) {
    return typeof zi === 'string' && QING_QIU_TOU_MING.test(zi) && !MI_YUE_XING_ZHUANG.test(zi);
}

/** 递归替换敏感字段的值。{ key, value } 里的 value 按头名字判断是否密钥，key 是头名字（保留） */
export function tuoMinNeiRong(zhi, shenDu = 0) {
    if (zhi === null || zhi === undefined) return zhi;
    if (shenDu > 12) return '（层级太深，已省略）';
    if (Array.isArray(zhi)) return zhi.map((x) => tuoMinNeiRong(x, shenDu + 1));
    if (typeof zhi === 'object') {
        const jieGuo = {};
        const touDuiXiang = typeof zhi.key === 'string' && 'value' in zhi;   // 形如 { key: 头名, value: 头值 }
        const touMing = touDuiXiang && shiTouMing(zhi.key) ? zhi.key : null;
        for (const [k, v] of Object.entries(zhi)) {
            const shiWenBen = typeof v === 'string' && v.length > 0;
            let yinCang;
            if (touMing && k === 'key') {
                yinCang = false;                       // 请求头名字不是密钥，照常显示
            } else if (touMing && k === 'value') {
                // 值藏不藏，看头名字敏不敏感；不敏感时再看值本身像不像密钥（如 X-Auth: sk-xxx）
                yinCang = shiWenBen && (MIN_GAN_JIAN.test(touMing) || MI_YUE_ZHI.test(v));
            } else if (touDuiXiang && k === 'value') {
                yinCang = true;                        // key 不是头名字（可能本身就是密钥串），值一律藏
            } else {
                // 只藏字符串类型的值：max_tokens 这类数字参数不是密钥，照常显示
                yinCang = MIN_GAN_JIAN.test(k) && shiWenBen;
            }
            jieGuo[k] = yinCang ? YIN_CANG : tuoMinNeiRong(v, shenDu + 1);
        }
        return jieGuo;
    }
    if (typeof zhi === 'string') return tuoMinLianJie(zhi.replace(/Bearer\s+[^\s"']+/gi, 'Bearer ' + YIN_CANG));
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
            return jieDuan(JSON.stringify(tuoMinNeiRong(JSON.parse(body)), null, 2));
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

/* ---------------- 请求记录（给 faSong 和监测模块共用） ---------------- */

/**
 * 开始记一条请求（请求体在发出前记下）。
 * @param {string} laiYuan 哪个功能发的
 * @param {string} leiBie  类别（本插件 / 主酒馆 / 其他插件）
 */
export function kaiShiJiLuQingQiu(laiYuan, leiBie, lianJie, xuanXiang = {}) {
    const ji = {
        id: ++xuHao,
        时间: Date.now(),
        来源: laiYuan,
        类别: leiBie,
        方法: String(xuanXiang.method || 'GET').toUpperCase(),
        地址: tuoMinLianJie(lianJie),
        请求头: JSON.stringify(tuoMinNeiRong(qingQiuTouToObj(xuanXiang.headers)), null, 2),
        请求体: neiRongWenBen(xuanXiang.body),
        状态: '发送中',
        是否成功: null,
        耗时: null,
        返回: '',
    };
    tianRu('api', leiBie, ji);
    return ji;
}

/** 请求没有收到返回（网络错误等） */
export function jiLuQingQiuShiBai(ji, err, kaiShi) {
    ji.状态 = '网络错误';
    ji.是否成功 = false;
    ji.耗时 = Math.round(performance.now() - kaiShi);
    ji.返回 = jieDuan(err?.message || String(err), FAN_HUI_YU_LAN);
    jiLuCuo(ji.来源, `${ji.方法} ${ji.地址} 没有收到返回：${err?.message || err}`, err, '', ji.类别);
    tongZhi();
}

/** 请求收到了返回：记下状态、返回前一段；非 2xx 另记一条错误 */
export async function jiLuQingQiuFanHui(ji, res, kaiShi) {
    ji.状态 = `${res.status}${res.statusText ? ' ' + res.statusText : ''}`;
    ji.是否成功 = res.ok;
    ji.返回 = await fanHuiYuLan(res);
    ji.耗时 = Math.round(performance.now() - kaiShi);
    if (!res.ok) {
        jiLuCuo(ji.来源, `${ji.方法} ${ji.地址} 返回 ${res.status}`, null, ji.返回, ji.类别);
    }
    tongZhi();
}

/* ---------------- 对外接口 ---------------- */

/**
 * 代替 fetch：发出请求并记录（请求体在发出前记下）。返回值与 fetch 相同。
 * @param {string} laiYuan 哪个功能发的（例如「语言API」「绘图API」「服务端插件」）
 */
export async function faSong(laiYuan, lianJie, xuanXiang = {}) {
    const ji = kaiShiJiLuQingQiu(laiYuan, LEI_BIE.BEN, lianJie, xuanXiang);
    const kaiShi = performance.now();

    let res;
    let p;
    benChaJianFaSongShenDu++;
    try {
        p = fetch(lianJie, xuanXiang);
    } finally {
        benChaJianFaSongShenDu--;
    }
    try {
        res = await p;
    } catch (err) {
        jiLuQingQiuShiBai(ji, err, kaiShi);
        throw err;
    }
    await jiLuQingQiuFanHui(ji, res, kaiShi);
    return res;
}

/** 本插件是否正在发请求（监测模块用：这时不重复记录） */
export function shiBenChaJianZhengZaiFaSong() {
    return benChaJianFaSongShenDu > 0;
}

/**
 * 记录一条错误。
 * @param {string} laiYuan 哪个功能出的错
 * @param {string} xinXi   一句话说明
 * @param {any}    [err]   原始错误（取堆栈）
 * @param {string} [xiJie] 额外细节文字（没有 err 时用）
 * @param {string} [leiBie] 类别，缺省为「本插件」
 */
export function jiLuCuo(laiYuan, xinXi, err, xiJie, leiBie = LEI_BIE.BEN) {
    tianRu('cuo', leiBie, {
        id: ++xuHao,
        时间: Date.now(),
        来源: laiYuan || '未知',
        类别: leiBie,
        信息: jieDuan(xinXi || String(err?.message || err || '未知错误'), 500),
        细节: err ? xiJieWenBen(err) : jieDuan(xiJie || ''),
    });
}

/** 有新记录时调用 fn；返回取消订阅的函数 */
export function dingYueRiZhi(fn) {
    dingYue.add(fn);
    return () => dingYue.delete(fn);
}

/** 最新在前的副本（改它不影响记录本身）。leiBie 不传则合并三个类别 */
export function huoQuRiZhi(leiBie) {
    const hebing = (leiXing) => {
        if (leiBie) return jiLu[leiXing][leiBie]?.slice() || [];
        return LEI_BIE_LIST.flatMap((k) => jiLu[leiXing][k]).sort((a, b) => b.id - a.id);
    };
    return { api: hebing('api'), cuo: hebing('cuo') };
}

export function qingKongRiZhi(leiXing, leiBie) {
    if (leiXing !== 'api' && leiXing !== 'cuo') return;
    if (leiBie) {
        jiLu[leiXing][leiBie] && (jiLu[leiXing][leiBie].length = 0);
    } else {
        for (const k of LEI_BIE_LIST) jiLu[leiXing][k].length = 0;
    }
    tongZhi();
}

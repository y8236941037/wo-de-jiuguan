/**
 * QuanJuJianCe.js — 全局监测：页面错误、酒馆提示、请求（位置：插件本体/公共/开发者监测/脚本/）
 *
 * 由 ChuanRuJianCe.js 在插件加载时挂上，只挂一次。挂上以后：
 *   · 页面没捕获的脚本错误、没处理的 Promise 拒绝 → 按出处归类记入日志
 *   · 酒馆弹出的错误提示（toastr.error）→ 记入日志（我的酒馆自己弹的归到本插件）
 *   · fetch 请求：
 *       - 其他插件发出的：每一条都记入「其他插件 · 发送内容」，并记录失败
 *       - 酒馆本体发出的：只记失败的（非 2xx、网络错误），不记每一次成功请求，免得刷屏
 *       - 本插件发出的：不在这里记（本插件走 faSong，已经记过）
 *   包装只做记录，不改变调用方拿到的结果；记录的读取都不阻塞请求返回。
 */
import {
    LEI_BIE,
    jiLuCuo,
    kaiShiJiLuQingQiu,
    jiLuQingQiuShiBai,
    jiLuQingQiuFanHui,
    shiBenChaJianZhengZaiFaSong,
} from '../../脚本/KaiFaRiZhi.js';
import { shiBieUrl, shiBieDuiZhan } from './ShiBie.js';

const BEN_WEN_JIAN = 'QuanJuJianCe.js'; // 调用栈里跳过本文件自己的帧
let yiAnZhuang = false;

function jieQu(s, n = 300) {
    const str = String(s ?? '');
    return str.length > n ? str.slice(0, n) + '…' : str;
}

function lujing(url) {
    try {
        const u = new URL(url, location.href);
        return u.pathname + u.search;
    } catch {
        return String(url);
    }
}

function guaPageError() {
    window.addEventListener('error', (e) => {
        const who = e.filename ? shiBieUrl(e.filename) : { leiBie: LEI_BIE.ZHU, mingCheng: '酒馆页面' };
        jiLuCuo(
            who.mingCheng,
            e.message || '未捕获的脚本错误',
            e.error || null,
            e.error ? '' : `${e.filename || ''}:${e.lineno || ''}`,
            who.leiBie
        );
    });
    window.addEventListener('unhandledrejection', (e) => {
        const r = e.reason;
        const who = shiBieDuiZhan(r?.stack || '', [BEN_WEN_JIAN]);
        jiLuCuo(
            who.mingCheng,
            r?.message || String(r),
            r instanceof Error ? r : null,
            r instanceof Error ? '' : String(r ?? ''),
            who.leiBie
        );
    });
}

/** 酒馆的 toastr 是全局对象；插件加载时可能还没有，所以多试几次 */
function guaToastr(tries = 0) {
    const t = globalThis.toastr;
    if (!t || typeof t.error !== 'function') {
        if (tries < 15) setTimeout(() => guaToastr(tries + 1), 1000);
        return;
    }
    if (t.__wdjgGua) return;
    t.__wdjgGua = true;
    const yuan = t.error;
    t.error = function (message, title, ...rest) {
        try {
            const who = shiBieDuiZhan(new Error().stack || '', [BEN_WEN_JIAN]);
            const xian = String(message ?? '').replace(/<[^>]+>/g, '');
            jiLuCuo(who.mingCheng, `提示：${title ? title + '：' : ''}${jieQu(xian, 500)}`, null, '', who.leiBie);
        } catch {
            /* 记录失败不影响弹窗 */
        }
        return yuan.call(this, message, title, ...rest);
    };
}

function guaFetch() {
    const yuan = window.fetch;
    if (!yuan || yuan.__wdjgGua) return;

    const hook = function (input, init) {
        // 本插件自己的请求由 faSong 记录，这里不重复记
        if (shiBenChaJianZhengZaiFaSong()) return yuan.call(this, input, init);

        const who = shiBieDuiZhan(new Error().stack || '', [BEN_WEN_JIAN]);
        if (who.leiBie === LEI_BIE.BEN) return yuan.call(this, input, init);

        const url = typeof input === 'string' ? input : input?.url || String(input);
        const opts = init || (input && typeof input === 'object' && input.url ? { method: input.method, headers: input.headers } : {});
        const method = String(opts.method || 'GET').toUpperCase();

        if (who.leiBie === LEI_BIE.QI_TA) {
            const ji = kaiShiJiLuQingQiu(who.mingCheng, LEI_BIE.QI_TA, url, opts);
            const kaiShi = performance.now();
            return yuan.call(this, input, init).then(
                (res) => {
                    // 不等待读完返回内容，免得拖慢调用方
                    jiLuQingQiuFanHui(ji, res, kaiShi);
                    return res;
                },
                (err) => {
                    jiLuQingQiuShiBai(ji, err, kaiShi);
                    throw err;
                }
            );
        }

        // 酒馆本体：只记失败
        return yuan.call(this, input, init).then(
            (res) => {
                if (!res.ok) {
                    res.clone()
                        .text()
                        .then((txt) => {
                            jiLuCuo('酒馆接口', `${method} ${lujing(url)} 返回 ${res.status}`, null, jieQu(txt, 1000), LEI_BIE.ZHU);
                        })
                        .catch(() => {
                            jiLuCuo('酒馆接口', `${method} ${lujing(url)} 返回 ${res.status}`, null, '', LEI_BIE.ZHU);
                        });
                }
                return res;
            },
            (err) => {
                // 用户主动停止（AbortError）不算错误
                if (err?.name !== 'AbortError') {
                    jiLuCuo('酒馆接口', `${method} ${lujing(url)} 没有收到返回：${err?.message || err}`, err, '', LEI_BIE.ZHU);
                }
                throw err;
            }
        );
    };
    hook.__wdjgGua = true;
    window.fetch = hook;
}

/** 挂上全局监测（只挂一次） */
export function anZhuangQuanJuJianCe() {
    if (yiAnZhuang || typeof window === 'undefined') return;
    yiAnZhuang = true;
    guaPageError();
    guaToastr();
    guaFetch();
}

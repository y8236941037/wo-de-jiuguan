/**
 * ShiBie.js — 判断一条请求或一个错误是哪一方出的（位置：插件本体/公共/开发者监测/脚本/）
 *
 * 三个类别：
 *   本插件   ：脚本文件在「我的酒馆」自己的目录里
 *   其他插件 ：脚本在 酒馆 extensions/third-party/<插件名>/ 下（别的第三方扩展）
 *   主酒馆   ：其余一切（酒馆本体、酒馆自带扩展 scripts/extensions/<名字>/ 不带 third-party）
 *
 * 导出：
 *   shiBieUrl(url)            按脚本地址判断，返回 { leiBie, mingCheng }
 *   shiBieDuiZhan(stack, skipUrls)  按调用栈判断：从最靠近调用处的那一帧开始找，跳过 skipUrls 里的帧
 */
import { LEI_BIE } from '../../脚本/KaiFaRiZhi.js';

/** 本插件根目录（…/third-party/wo-de-jiuguan/）的地址 */
const ZI_JI_GEN = new URL('../../../../', import.meta.url).href;
const ZI_JI_MING = 'wo-de-jiuguan';

function jieMa(s) {
    try {
        return decodeURIComponent(s);
    } catch {
        return s;
    }
}

export function shiBieUrl(url) {
    const u = String(url || '');
    if (!u) return { leiBie: LEI_BIE.ZHU, mingCheng: '酒馆页面' };
    if (u.startsWith(ZI_JI_GEN) || u.includes(`/third-party/${ZI_JI_MING}/`)) {
        return { leiBie: LEI_BIE.BEN, mingCheng: '我的酒馆' };
    }
    const m = u.match(/\/scripts\/extensions\/third-party\/([^/?#]+)/);
    if (m) {
        const ming = jieMa(m[1]);
        return { leiBie: LEI_BIE.QI_TA, mingCheng: ming };
    }
    return { leiBie: LEI_BIE.ZHU, mingCheng: '酒馆页面' };
}

/**
 * 从调用栈里找出最靠近调用处的一方。
 * @param {string} stack      new Error().stack 的文字
 * @param {string[]} skipUrls 要跳过的帧（例如监测模块自己的文件地址）
 */
export function shiBieDuiZhan(stack, skipUrls = []) {
    const hang = String(stack || '').split('\n');
    for (const line of hang) {
        if (skipUrls.some((s) => s && line.includes(s))) continue;
        const m = line.match(/https?:\/\/[^\s)]+/);
        if (!m) continue;
        // 去掉末尾的行号列号（:12:3）
        const url = m[0].replace(/:\d+:\d+$/, '');
        return shiBieUrl(url);
    }
    return { leiBie: LEI_BIE.ZHU, mingCheng: '酒馆页面' };
}

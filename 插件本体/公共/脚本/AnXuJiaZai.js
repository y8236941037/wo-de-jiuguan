/**
 * AnXuJiaZai.js — 按需加载脚本模块（位置：插件本体/公共/脚本/）
 *
 * 「哪里使用哪里启动」：酒馆加载时只执行入口 ZhuRuKou.js，
 * 其余界面模块都用 jiaZaiMoKuai(url) 动态 import，点到哪个界面才加载哪个模块。
 * 同一个 url 只 import 一次（浏览器本身也会缓存模块，这里再合并并发请求、
 * 并在加载失败时清掉缓存，方便重试）。
 */
import { jiLuCuo } from './KaiFaRiZhi.js';

const yiJiaZai = new Map();

/**
 * @param {string} url 模块地址（一般传 new URL('./Xxx.js', import.meta.url).href）
 * @returns {Promise<any>} 模块命名空间
 */
export function jiaZaiMoKuai(url) {
    if (!yiJiaZai.has(url)) {
        const p = import(url).catch((err) => {
            yiJiaZai.delete(url);
            jiLuCuo('模块加载', `动态加载失败：${url}`, err);
            throw err;
        });
        yiJiaZai.set(url, p);
    }
    return yiJiaZai.get(url);
}

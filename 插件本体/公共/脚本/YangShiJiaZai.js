/**
 * YangShiJiaZai.js — 动态加载样式表（位置：插件本体/公共/脚本/）
 * 各界面自己带自己的 css，加载时按需注入，不用把所有样式堆在一个文件里。
 */
const loaded = new Set();

export function loadCss(url) {
    if (loaded.has(url)) return;
    loaded.add(url);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = url;
    link.dataset.wdjg = '1';
    document.head.appendChild(link);
}

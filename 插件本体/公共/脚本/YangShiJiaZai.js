/**
 * YangShiJiaZai.js — 动态加载 / 卸载样式表（位置：插件本体/公共/脚本/）
 * 各界面自己带自己的 css，用到时才注入；面板关闭销毁时用 xieZaiCss 卸掉，
 * 不在页面里留一堆用不到的样式。
 */
const loaded = new Map();

/** 注入样式表（重复调用安全；被卸载后再调用会重新注入） */
export function loadCss(url) {
    if (!url) return;
    const old = loaded.get(url);
    if (old && old.isConnected) return;
    if (old) loaded.delete(url);

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = url;
    link.dataset.wdjg = '1';
    document.head.appendChild(link);
    loaded.set(url, link);
}

/** 卸载指定样式表（没加载过则无事发生） */
export function xieZaiCss(url) {
    const link = loaded.get(url);
    if (!link) return;
    link.remove();
    loaded.delete(url);
}

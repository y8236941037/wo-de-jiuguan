/**
 * QiDongAnNiu.js — 顶栏启动按钮（酒馆顶栏那个圆形图标按钮）
 * 位置：插件本体/按钮样式/脚本/
 * 样式：按钮样式/外观/QiDongAnNiu.css
 *
 * 用法：createTopButton({ iconUrl, onClick })
 *   在酒馆顶栏 #top-settings-holder 里插入一个按钮，点击回调 onClick。
 */
import { loadCss } from '../../公共/脚本/YangShiJiaZai.js';

export function createTopButton({ iconUrl, onClick } = {}) {
    if (document.getElementById('wdjg-top-btn')) return;

    const holder = document.getElementById('top-settings-holder');
    if (!holder) return;

    loadCss(new URL('../外观/QiDongAnNiu.css', import.meta.url).href);

    const wrap = document.createElement('div');
    wrap.id = 'wdjg-top-btn';
    wrap.className = 'wdjg-top-btn';
    wrap.title = '我的酒馆';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wdjg-top-button';
    btn.setAttribute('aria-label', '我的酒馆');

    const img = document.createElement('img');
    img.src = iconUrl || '';
    img.alt = '我的酒馆';
    img.draggable = false;

    btn.appendChild(img);
    wrap.appendChild(btn);
    holder.appendChild(wrap);

    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick?.();
    });
}

/**
 * Zhu-ChuangKou.js — 主窗口视图
 */
import { loadCss } from './YangShiJiaZai.js';

const SECTIONS = [
    { id: 'characters', icon: 'fa-solid fa-user-group', title: '角色收藏', desc: '收藏常用角色，一键切换' },
    { id: 'worldbook', icon: 'fa-solid fa-book-open', title: '世界书', desc: '快速查看与开关条目' },
    { id: 'commands', icon: 'fa-solid fa-bolt', title: '快捷指令', desc: '常用提示词一键发送' },
    { id: 'theme', icon: 'fa-solid fa-palette', title: '外观设置', desc: '面板主题与显示选项' },
];

export function mountMainView(container, ctx = {}) {
    loadCss(new URL('./Zhu-ChuangKou.css', import.meta.url).href);

    container.innerHTML = `
        <div class="wdjg-body">
            <div class="wdjg-grid">
                ${SECTIONS.map(
                    (s) => `
                    <button type="button" class="wdjg-card" data-section="${s.id}">
                        <div class="wdjg-card-icon"><i class="${s.icon}"></i></div>
                        <div class="wdjg-card-text">
                            <div class="wdjg-card-title">${s.title}</div>
                            <div class="wdjg-card-desc">${s.desc}</div>
                        </div>
                        <i class="fa-solid fa-chevron-right wdjg-card-arrow"></i>
                    </button>`
                ).join('')}
            </div>
        </div>
    `;

    container.querySelectorAll('.wdjg-card').forEach((card) => {
        card.addEventListener('click', () => {
            const sec = SECTIONS.find((s) => s.id === card.dataset.section);
            ctx.toast?.(`「${sec ? sec.title : card.dataset.section}」还在装修中，敬请期待`);
        });
    });
}

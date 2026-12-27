/**
 * Zhu-ChuangKou.js — 主面板（开始面板）视图 + 头部设置按钮
 * 位置：插件本体/主面板/脚本/
 * 样式：主面板/外观/Zhu-ChuangKou.css
 *
 * 导出：
 *   mountMainView(container, ctx)        渲染主面板卡片
 *   mountSettingsButton(actionsEl, ctx)  创建头部齿轮（设置）按钮，返回按钮元素
 *   setSettingsButtonActive(btn, active) 切换设置按钮的「设置 / 返回」状态
 */
import { loadCss } from '../../公共/脚本/YangShiJiaZai.js';

const SECTIONS = [
    { id: 'characters', icon: 'fa-solid fa-user-group', title: '当前世界', desc: '角色库 · 世界书 · 物品' },
    { id: 'jssx', icon: 'fa-solid fa-scroll', title: '角色属性', desc: '人物卡 · 五维 · 状态 · 战绩，一页一页翻' },
    { id: 'wanjie', icon: 'fa-solid fa-suitcase-rolling', title: '万界背包', desc: '通用存储区：从游戏里提取的物品、人物与技能' },
    { id: 'agent', icon: 'fa-solid fa-robot', title: '智能体', desc: '给任务，自己调工具：读图鉴、生图、写意见' },
    { id: 'tujian', icon: 'fa-solid fa-book-atlas', title: '世界图鉴', desc: '自动归档物品、角色、技能' },
    { id: 'commands', icon: 'fa-solid fa-bolt', title: '快捷指令', desc: '常用提示词一键发送' },
    { id: 'theme', icon: 'fa-solid fa-palette', title: '外观设置', desc: '面板主题与显示选项' },
    { id: 'dev', icon: 'fa-solid fa-code', title: '开发者', desc: '查看发给 API 的内容与错误日志' },
];

export function mountMainView(container, ctx = {}) {
    loadCss(new URL('../外观/Zhu-ChuangKou.css', import.meta.url).href);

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
            // 当前世界（v0.11.0 起）：一个面板收进 角色库 / 世界书 / 物品 三个签页 + 意见本页脚
            if (card.dataset.section === 'characters' && ctx.openCharacters) {
                ctx.openCharacters();
                return;
            }
            // 角色属性（v0.12.1 起）：线装书对页式人物卡 + 可翻页的属性册
            if (card.dataset.section === 'jssx' && ctx.openJiaoSeShuXing) {
                ctx.openJiaoSeShuXing();
                return;
            }
            // 万界背包（v0.10.0 起，v0.11.0 保留）：通用存储区（角色 / 物品 / 技能 / 意见本）
            if (card.dataset.section === 'wanjie' && ctx.openWanJie) {
                ctx.openWanJie();
                return;
            }
            // 智能体已接入：交给窗口运行时打开智能体视图
            if (card.dataset.section === 'agent' && ctx.openAgent) {
                ctx.openAgent();
                return;
            }
            // 世界图鉴已接入：交给窗口运行时打开图鉴视图
            if (card.dataset.section === 'tujian' && ctx.openTuJian) {
                ctx.openTuJian();
                return;
            }
            // 开发者已接入：交给窗口运行时打开开发者面板
            if (card.dataset.section === 'dev' && ctx.openDev) {
                ctx.openDev();
                return;
            }
            const sec = SECTIONS.find((s) => s.id === card.dataset.section);
            ctx.toast?.(`「${sec ? sec.title : card.dataset.section}」还在装修中，敬请期待`);
        });
    });
}

/* ---------------- 设置按钮（齿轮，属于主面板头部） ---------------- */

export function mountSettingsButton(actionsEl, ctx = {}) {
    if (!actionsEl) return null;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wdjg-icon-btn';
    btn.id = 'wdjg-btn-settings';
    btn.title = '设置';
    btn.innerHTML = '<i class="fa-solid fa-gear"></i>';
    btn.addEventListener('click', () => ctx.onToggle?.());

    actionsEl.appendChild(btn);
    return btn;
}

export function setSettingsButtonActive(btn, active) {
    if (!btn) return;
    btn.classList.toggle('active', active);
    btn.title = active ? '返回' : '设置';
    btn.innerHTML = active
        ? '<i class="fa-solid fa-chevron-left"></i>'
        : '<i class="fa-solid fa-gear"></i>';
}

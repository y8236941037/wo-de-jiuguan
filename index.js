/**
 * 我的酒馆 (wo-de-jiuguan) — SillyTavern 扩展
 * 顶部栏按钮 + 自定义面板
 */
import { getContext, extension_settings } from '../../../extensions.js';
import { saveSettingsDebounced } from '../../../../script.js';

const MODULE_NAME = 'wo-de-jiuguan';
const ICON_URL = new URL('./assets/icon.png', import.meta.url).href;

const DEFAULT_SETTINGS = {
    enabled: true,
};

/** 面板内的功能卡片：以后加功能往这里加就行 */
const SECTIONS = [
    { id: 'characters', icon: 'fa-solid fa-user-group', title: '角色收藏', desc: '收藏常用角色，一键切换' },
    { id: 'worldbook', icon: 'fa-solid fa-book-open', title: '世界书', desc: '快速查看与开关条目' },
    { id: 'commands', icon: 'fa-solid fa-bolt', title: '快捷指令', desc: '常用提示词一键发送' },
    { id: 'theme', icon: 'fa-solid fa-palette', title: '外观设置', desc: '面板主题与显示选项' },
];

function getSettings() {
    if (!extension_settings[MODULE_NAME]) {
        extension_settings[MODULE_NAME] = structuredClone(DEFAULT_SETTINGS);
    }
    return extension_settings[MODULE_NAME];
}

/* ---------------- 顶部栏按钮 ---------------- */

function createTopButton() {
    if (document.getElementById('wdjg-top-btn')) return;

    const holder = document.getElementById('top-settings-holder');
    if (!holder) return;

    const wrap = document.createElement('div');
    wrap.id = 'wdjg-top-btn';
    wrap.className = 'wdjg-top-btn';
    wrap.title = '我的酒馆';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wdjg-top-button';
    btn.setAttribute('aria-label', '我的酒馆');

    const img = document.createElement('img');
    img.src = ICON_URL;
    img.alt = '我的酒馆';
    img.draggable = false;

    btn.appendChild(img);
    wrap.appendChild(btn);
    holder.appendChild(wrap);

    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePanel();
    });
}

/* ---------------- 面板 ---------------- */

function createPanel() {
    if (document.getElementById('wdjg-overlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'wdjg-overlay';
    overlay.className = 'wdjg-overlay';

    const panel = document.createElement('div');
    panel.id = 'wdjg-panel';
    panel.className = 'wdjg-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', '我的酒馆');

    panel.innerHTML = `
        <header class="wdjg-header">
            <div class="wdjg-header-left">
                <div class="wdjg-logo"><img src="${ICON_URL}" alt="" draggable="false"></div>
                <div class="wdjg-title-wrap">
                    <div class="wdjg-title">我的酒馆</div>
                    <div class="wdjg-subtitle">WO DE JIU GUAN · 扩展面板</div>
                </div>
            </div>
            <button type="button" class="wdjg-close" title="关闭"><i class="fa-solid fa-xmark"></i></button>
        </header>
        <div class="wdjg-body">
            <div class="wdjg-grid">
                ${SECTIONS.map((s) => `
                    <button type="button" class="wdjg-card" data-section="${s.id}">
                        <div class="wdjg-card-icon"><i class="${s.icon}"></i></div>
                        <div class="wdjg-card-text">
                            <div class="wdjg-card-title">${s.title}</div>
                            <div class="wdjg-card-desc">${s.desc}</div>
                        </div>
                        <i class="fa-solid fa-chevron-right wdjg-card-arrow"></i>
                    </button>
                `).join('')}
            </div>
        </div>
        <footer class="wdjg-footer">
            <span class="wdjg-ver">v0.1.0</span>
            <span class="wdjg-dot"></span>
            <span>我的酒馆</span>
        </footer>
    `;

    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    // 关闭：按钮 / 点遮罩 / Esc
    panel.querySelector('.wdjg-close').addEventListener('click', closePanel);
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closePanel();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && overlay.classList.contains('open')) closePanel();
    });

    // 卡片点击
    panel.querySelectorAll('.wdjg-card').forEach((card) => {
        card.addEventListener('click', () => {
            const id = card.dataset.section;
            const sec = SECTIONS.find((s) => s.id === id);
            toast(`「${sec ? sec.title : id}」还在装修中，敬请期待`);
        });
    });
}

/* ---------------- 开关 ---------------- */

function openPanel() {
    const overlay = document.getElementById('wdjg-overlay');
    if (!overlay) return;
    overlay.classList.add('open');
}

function closePanel() {
    const overlay = document.getElementById('wdjg-overlay');
    if (!overlay) return;
    overlay.classList.remove('open');
}

function togglePanel() {
    const overlay = document.getElementById('wdjg-overlay');
    if (!overlay) return;
    overlay.classList.contains('open') ? closePanel() : openPanel();
}

/* ---------------- 小提示 ---------------- */

let toastTimer = null;
function toast(text) {
    let el = document.getElementById('wdjg-toast');
    if (!el) {
        el = document.createElement('div');
        el.id = 'wdjg-toast';
        el.className = 'wdjg-toast';
        document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

/* ---------------- 初始化 ---------------- */

jQuery(async () => {
    getSettings();

    const tryInit = () => {
        if (!document.getElementById('top-settings-holder')) {
            return setTimeout(tryInit, 300);
        }
        createTopButton();
        createPanel();
    };
    tryInit();

    // 酒馆切换聊天/重绘时，确保按钮还在
    try {
        const { eventSource, event_types } = getContext();
        if (eventSource && event_types) {
            [event_types.APP_READY, event_types.CHAT_CHANGED].forEach((t) => {
                if (t) eventSource.on(t, () => createTopButton());
            });
        }
    } catch (err) {
        console.warn('[我的酒馆] 事件挂载失败:', err);
    }

    saveSettingsDebounced?.();
    console.log('[我的酒馆] 扩展已加载');
});

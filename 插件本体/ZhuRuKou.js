/**
 * 我的酒馆 (wo-de-jiuguan) — SillyTavern 扩展
 * 0001 · v0.2.0
 *
 * 结构：
 *   index.js            入口：顶栏按钮 + 窗口壳 + 视图切换
 *   ChuangKou.js        浮动窗口（拖动 / 缩放）
 *   YangShiJiaZai.js    样式加载
 *   Zhu-ChuangKou.js    主窗口视图
 *   SheZhi-ChuangKou.js 设置窗口视图
 *   TuBiao.png          图标
 */
import { getContext, extension_settings } from '../../../../extensions.js';
import { saveSettingsDebounced } from '../../../../../script.js';
import { loadCss } from './YangShiJiaZai.js';
import { initFloatingWindow } from './ChuangKou.js';
import { mountMainView } from './Zhu-ChuangKou.js';
import { mountSettingsView } from './SheZhi-ChuangKou.js';

const MODULE_NAME = 'wo-de-jiuguan';
const VERSION = '0.2.0';
const ICON_URL = new URL('./TuBiao.png', import.meta.url).href;

/** 浮动窗口控制器（initFloatingWindow 的返回值） */
let floating = null;

/* ---------------- 设置 ---------------- */

function getSettings() {
    if (!extension_settings[MODULE_NAME]) {
        extension_settings[MODULE_NAME] = {};
    }
    const s = extension_settings[MODULE_NAME];
    if (s.rememberRect === undefined) s.rememberRect = true;
    return s;
}

function persist() {
    try {
        saveSettingsDebounced?.();
    } catch {
        /* 忽略 */
    }
}

/* ---------------- 顶栏按钮 ---------------- */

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
        toggleWindow();
    });
}

/* ---------------- 窗口 ---------------- */

function buildWindow() {
    if (document.getElementById('wdjg-window')) return;

    loadCss(new URL('./GongGongYangShi.css', import.meta.url).href);

    const win = document.createElement('div');
    win.id = 'wdjg-window';
    win.className = 'wdjg-window';
    win.setAttribute('role', 'dialog');
    win.setAttribute('aria-label', '我的酒馆');
    win.innerHTML = `
        <div class="wdjg-zoom" id="wdjg-zoom">
            <header class="wdjg-header" data-window-drag>
                <div class="wdjg-header-left">
                    <div class="wdjg-logo"><img src="${ICON_URL}" alt="" draggable="false"></div>
                    <div class="wdjg-title-wrap">
                        <div class="wdjg-title">我的酒馆</div>
                        <div class="wdjg-subtitle">WO DE JIU GUAN · 扩展面板</div>
                    </div>
                </div>
                <div class="wdjg-header-actions">
                    <button type="button" class="wdjg-icon-btn" id="wdjg-btn-settings" title="设置">
                        <i class="fa-solid fa-gear"></i>
                    </button>
                    <button type="button" class="wdjg-icon-btn" id="wdjg-btn-close" title="关闭">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            </header>
            <div class="wdjg-view" id="wdjg-view-main"></div>
            <div class="wdjg-view" id="wdjg-view-settings"></div>
            <footer class="wdjg-footer">
                <span class="wdjg-ver">v${VERSION}</span>
                <span class="wdjg-dot"></span>
                <span>我的酒馆</span>
            </footer>
        </div>
    `;
    document.body.appendChild(win);

    // 各界面自己渲染自己的内容
    mountMainView(win.querySelector('#wdjg-view-main'), { toast });
    mountSettingsView(win.querySelector('#wdjg-view-settings'), {
        version: VERSION,
        getSettings,
        persist,
        resetWindow: () => floating?.reset(),
        toast,
    });

    // 可拖动 / 可调整大小的浮动窗口
    floating = initFloatingWindow(win, {
        storageKey: 'main',
        baseWidth: 560,
        baseHeight: 540,
        shouldSave: () => getSettings().rememberRect !== false,
    });

    win.querySelector('#wdjg-btn-close').addEventListener('click', closeWindow);
    win.querySelector('#wdjg-btn-settings').addEventListener('click', () => {
        showView(currentView === 'settings' ? 'main' : 'settings');
    });

    showView('main');
}

/* ---------------- 视图切换 ---------------- */

let currentView = 'main';

function showView(name) {
    const win = document.getElementById('wdjg-window');
    if (!win) return;
    currentView = name;

    win.querySelector('#wdjg-view-main').classList.toggle('active', name === 'main');
    win.querySelector('#wdjg-view-settings').classList.toggle('active', name === 'settings');

    const btn = win.querySelector('#wdjg-btn-settings');
    if (btn) {
        btn.classList.toggle('active', name === 'settings');
        btn.title = name === 'settings' ? '返回' : '设置';
        btn.innerHTML = name === 'settings'
            ? '<i class="fa-solid fa-chevron-left"></i>'
            : '<i class="fa-solid fa-gear"></i>';
    }
}

/* ---------------- 开关 ---------------- */

function openWindow() {
    const win = document.getElementById('wdjg-window');
    if (!win) return;
    win.classList.add('open');
    floating?.refresh();
}

function closeWindow() {
    const win = document.getElementById('wdjg-window');
    if (!win) return;
    win.classList.remove('open');
    showView('main');
}

function toggleWindow() {
    const win = document.getElementById('wdjg-window');
    if (!win) return;
    win.classList.contains('open') ? closeWindow() : openWindow();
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
        loadCss(new URL('./GongGongYangShi.css', import.meta.url).href);
        createTopButton();
        buildWindow();
    };
    tryInit();

    // Esc 关闭
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && document.getElementById('wdjg-window')?.classList.contains('open')) {
            closeWindow();
        }
    });

    // 酒馆切换聊天 / 重绘时，确保按钮还在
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

    persist();
    console.log('[我的酒馆] 扩展已加载 v' + VERSION);
});

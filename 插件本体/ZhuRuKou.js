/**
 * 我的酒馆 (wo-de-jiuguan) — SillyTavern 扩展
 * 0001 · v0.2.0
 *
 * 目录结构（每个界面「外观 / 脚本」分开）：
 *   公共/脚本/ChuangKou.js                 浮动窗口（拖动 / 等比缩放）
 *   公共/脚本/YangShiJiaZai.js             按需加载样式
 *   公共/外观/GongGongYangShi.css          窗口壳 / 头部 / 底部 / 缩放手柄
 *   公共/资源/TuBiao.png                   图标
 *   按钮样式/脚本/QiDongAnNiu.js           顶栏启动按钮
 *   按钮样式/外观/QiDongAnNiu.css          顶栏启动按钮样式
 *   主面板/脚本/Zhu-ChuangKou.js           主面板（开始面板）+ 设置按钮
 *   主面板/外观/Zhu-ChuangKou.css          主面板外观（卡片 + 设置/关闭按钮）
 *   主面板/设置面板/脚本/SheZhi-ChuangKou.js 设置面板
 *   主面板/设置面板/外观/SheZhi-ChuangKou.css 设置面板外观
 *   主面板/设置面板/API设置面板/             API 系统（语言API设置 / 方案库 / 保存方案）
 *   公共/脚本/JiuGuanJieKou.js              酒馆文件接口（读写 API 档案文件夹）
 */
import { getContext, extension_settings } from '../../../../extensions.js';
import { saveSettingsDebounced } from '../../../../../script.js';
import { loadCss } from './公共/脚本/YangShiJiaZai.js';
import { initFloatingWindow } from './公共/脚本/ChuangKou.js';
import { createTopButton } from './按钮样式/脚本/QiDongAnNiu.js';
import { mountMainView, mountSettingsButton, setSettingsButtonActive } from './主面板/脚本/Zhu-ChuangKou.js';
import { mountSettingsView } from './主面板/设置面板/脚本/SheZhi-ChuangKou.js';
import { openYuYanAPIKu } from './主面板/设置面板/API设置面板/方案库/脚本/YuYanAPIKu.js';

const MODULE_NAME = 'wo-de-jiuguan';
const VERSION = '0.2.0';
const ICON_URL = new URL('./公共/资源/TuBiao.png', import.meta.url).href;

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

function ensureTopButton() {
    createTopButton({ iconUrl: ICON_URL, onClick: toggleWindow });
}

/* ---------------- 窗口 ---------------- */

function buildWindow() {
    if (document.getElementById('wdjg-window')) return;

    loadCss(new URL('./公共/外观/GongGongYangShi.css', import.meta.url).href);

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
                <div class="wdjg-header-actions" id="wdjg-header-actions">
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

    // API 系统共用上下文：方案库 ↔ 语言API设置 互相打开、回填都靠它
    const apiCtx = {
        iconUrl: ICON_URL,
        getSettings,
        persist,
        toast,
    };
    apiCtx.openApiLib = () => openYuYanAPIKu(apiCtx);

    mountSettingsView(win.querySelector('#wdjg-view-settings'), {
        version: VERSION,
        getSettings,
        persist,
        resetWindow: () => floating?.reset(),
        toast,
        openApiLib: apiCtx.openApiLib,
    });

    // 可拖动 / 可调整大小的浮动窗口
    floating = initFloatingWindow(win, {
        storageKey: 'main',
        baseWidth: 560,
        baseHeight: 540,
        shouldSave: () => getSettings().rememberRect !== false,
    });

    // 设置按钮（齿轮）由主面板脚本创建，插到关闭按钮前面
    const actionsEl = win.querySelector('#wdjg-header-actions');
    const settingsBtn = mountSettingsButton(actionsEl, {
        onToggle: () => showView(currentView === 'settings' ? 'main' : 'settings'),
    });
    if (settingsBtn) actionsEl.insertBefore(settingsBtn, win.querySelector('#wdjg-btn-close'));

    win.querySelector('#wdjg-btn-close').addEventListener('click', closeWindow);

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

    setSettingsButtonActive(win.querySelector('#wdjg-btn-settings'), name === 'settings');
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
        loadCss(new URL('./公共/外观/GongGongYangShi.css', import.meta.url).href);
        ensureTopButton();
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
                if (t) eventSource.on(t, () => ensureTopButton());
            });
        }
    } catch (err) {
        console.warn('[我的酒馆] 事件挂载失败:', err);
    }

    persist();
    console.log('[我的酒馆] 扩展已加载 v' + VERSION);
});

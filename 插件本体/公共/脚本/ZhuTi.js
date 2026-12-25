/**
 * ZhuTi.js — 面板运行时（位置：插件本体/公共/脚本/）
 *
 * 只有在玩家点击顶栏启动按钮后，入口 ZhuRuKou.js 才会动态 import 本模块。
 * 负责：
 *   · 建主窗口（标题栏 / 主面板 / 底部）
 *   · 主面板卡片（主面板/脚本/Zhu-ChuangKou.js，随本模块一起加载）
 *   · 设置面板：第一次点齿轮才动态 import 设置面板模块和样式
 *   · 方案库：点「语言 API 设置 → 打开」才动态 import 方案库模块
 *   · 关闭主窗口：销毁所有子面板（ZhuTiQingLi）、解绑全局监听、移除 DOM、卸载样式，
 *     只留下顶栏启动按钮；下次再点按钮重新启动
 *
 * 导出：qiDongZhuTi(options) → { guanBi, kaiQi, isOpen, reset }
 *   options: { iconUrl, version, getSettings, persist, onClose }
 */
import { loadCss, xieZaiCss } from './YangShiJiaZai.js';
import { jiaZaiMoKuai } from './AnXuJiaZai.js';
import { zhiXingQingLi } from './ZhuTiQingLi.js';
import { initFloatingWindow } from './ChuangKou.js';
import { mountMainView, mountSettingsButton, setSettingsButtonActive } from '../../主面板/脚本/Zhu-ChuangKou.js';

const GONG_GONG_CSS = new URL('../外观/GongGongYangShi.css', import.meta.url).href;
const ZHU_CSS = new URL('../../主面板/外观/Zhu-ChuangKou.css', import.meta.url).href;
const SHE_ZHI_CSS = new URL('../../主面板/设置面板/外观/SheZhi-ChuangKou.css', import.meta.url).href;
const SHE_ZHI_JS = new URL('../../主面板/设置面板/脚本/SheZhi-ChuangKou.js', import.meta.url).href;
const API_KU_JS = new URL('../../主面板/设置面板/API设置面板/方案库/脚本/YuYanAPIKu.js', import.meta.url).href;
const JIAO_SE_KU_JS = new URL('../../../插件功能区/故事区/人物/界面框架/角色库.js', import.meta.url).href;
const SHI_JIE_SHU_JS = new URL('../../../插件功能区/故事区/世界书/界面框架/世界书.js', import.meta.url).href;

export function qiDongZhuTi(options = {}) {
    const { iconUrl = '', version = '0.0.0', getSettings, persist, onClose } = options;

    let win = null;
    let floating = null;
    let currentView = 'main';
    let settingsMounted = false;
    let characterLib = null;
    let loadingCharacters = false;
    let worldBook = null;
    let loadingWorldBook = false;
    let toastTimer = null;
    let apiCtx = null;
    let destroyed = false;

    /* ---------------- 小提示 ---------------- */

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

    /* ---------------- 建窗口 ---------------- */

    function build() {
        loadCss(GONG_GONG_CSS);

        win = document.createElement('div');
        win.id = 'wdjg-window';
        win.className = 'wdjg-window';
        win.setAttribute('role', 'dialog');
        win.setAttribute('aria-label', '我的酒馆');
        win.innerHTML = `
            <div class="wdjg-zoom" id="wdjg-zoom">
                <header class="wdjg-header" data-window-drag>
                    <div class="wdjg-header-left">
                        <div class="wdjg-logo"><img src="${iconUrl}" alt="" draggable="false"></div>
                        <div class="wdjg-title-wrap">
                            <div class="wdjg-title">我的酒馆</div>
                            <div class="wdjg-subtitle">WO DE JIU GUAN · 扩展面板</div>
                        </div>
                    </div>
                    <div class="wdjg-header-actions" id="wdjg-header-actions">
                        <button type="button" class="wdjg-icon-btn" id="wdjg-btn-back" title="返回" style="display:none">
                            <i class="fa-solid fa-chevron-left"></i>
                        </button>
                        <button type="button" class="wdjg-icon-btn" id="wdjg-btn-close" title="关闭">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                </header>
                <div class="wdjg-view" id="wdjg-view-main"></div>
                <div class="wdjg-view" id="wdjg-view-settings"></div>
                <div class="wdjg-view" id="wdjg-view-characters"></div>
                <div class="wdjg-view" id="wdjg-view-worldbook"></div>
                <footer class="wdjg-footer">
                    <span class="wdjg-ver">v${version}</span>
                    <span class="wdjg-dot"></span>
                    <span>我的酒馆</span>
                </footer>
            </div>
        `;
        document.body.appendChild(win);

        // 主面板（卡片 + 齿轮按钮）
        mountMainView(win.querySelector('#wdjg-view-main'), {
            toast,
            openCharacters: dakaiJiaoSeKu,
            openWorldBook: dakaiShiJieShu,
        });

        // API 系统共用上下文：方案库 ↔ 语言API设置 互相打开、回填都靠它
        apiCtx = { iconUrl, getSettings, persist, toast };
        apiCtx.openApiLib = async (tab) => {
            try {
                const m = await jiaZaiMoKuai(API_KU_JS);
                m.openYuYanAPIKu(apiCtx, tab);
            } catch (err) {
                toast('API 库加载失败：' + (err?.message || err));
            }
        };

        // 可拖动 / 可调整大小的浮动窗口
        floating = initFloatingWindow(win, {
            storageKey: 'main',
            baseWidth: 560,
            baseHeight: 540,
            shouldSave: () => getSettings?.()?.rememberRect !== false,
        });

        // 设置按钮（齿轮）由主面板脚本创建，插到关闭按钮前面
        const actionsEl = win.querySelector('#wdjg-header-actions');
        const settingsBtn = mountSettingsButton(actionsEl, { onToggle: dianSheZhi });
        if (settingsBtn) actionsEl.insertBefore(settingsBtn, win.querySelector('#wdjg-btn-close'));

        win.querySelector('#wdjg-btn-close').addEventListener('click', guanBi);
        win.querySelector('#wdjg-btn-back').addEventListener('click', () => showView('main'));

        document.addEventListener('keydown', onKeydown);
        showView('main');
    }

    /* ---------------- 设置面板（按需加载） ---------------- */

    async function dianSheZhi() {
        if (currentView === 'settings') {
            showView('main');
            return;
        }
        if (!settingsMounted) {
            try {
                const m = await jiaZaiMoKuai(SHE_ZHI_JS);
                if (!win || destroyed) return;
                m.mountSettingsView(win.querySelector('#wdjg-view-settings'), {
                    version,
                    getSettings,
                    persist,
                    resetWindow: () => floating?.reset(),
                    toast,
                    openApiLib: apiCtx.openApiLib,
                });
                settingsMounted = true;
            } catch (err) {
                toast('设置面板加载失败：' + (err?.message || err));
                return;
            }
        }
        showView('settings');
    }

    /* ---------------- 角色库（按需加载） ---------------- */

    async function dakaiJiaoSeKu() {
        if (!win || destroyed || currentView === 'characters') return;
        if (!characterLib) {
            if (loadingCharacters) return;
            loadingCharacters = true;
            try {
                const m = await jiaZaiMoKuai(JIAO_SE_KU_JS);
                if (!win || destroyed) return;
                characterLib = m.mountCharacterLibrary(win.querySelector('#wdjg-view-characters'), { toast });
            } catch (err) {
                toast('角色库加载失败：' + (err?.message || err));
                return;
            } finally {
                loadingCharacters = false;
            }
        }
        showView('characters');
    }

    /* ---------------- 世界书（按需加载） ---------------- */

    async function dakaiShiJieShu() {
        if (!win || destroyed || currentView === 'worldbook') return;
        if (!worldBook) {
            if (loadingWorldBook) return;
            loadingWorldBook = true;
            try {
                const m = await jiaZaiMoKuai(SHI_JIE_SHU_JS);
                if (!win || destroyed) return;
                worldBook = m.mountWorldBook(win.querySelector('#wdjg-view-worldbook'), { toast });
            } catch (err) {
                toast('世界书面板加载失败：' + (err?.message || err));
                return;
            } finally {
                loadingWorldBook = false;
            }
        }
        showView('worldbook');
    }

    /* ---------------- 视图切换 ---------------- */

    function showView(name) {
        if (!win) return;
        currentView = name;
        win.querySelector('#wdjg-view-main').classList.toggle('active', name === 'main');
        win.querySelector('#wdjg-view-settings').classList.toggle('active', name === 'settings');
        win.querySelector('#wdjg-view-characters').classList.toggle('active', name === 'characters');
        win.querySelector('#wdjg-view-worldbook').classList.toggle('active', name === 'worldbook');
        setSettingsButtonActive(win.querySelector('#wdjg-btn-settings'), name === 'settings');
        const backBtn = win.querySelector('#wdjg-btn-back');
        if (backBtn) backBtn.style.display = name === 'characters' || name === 'worldbook' ? '' : 'none';
    }

    /* ---------------- 开关 / 销毁 ---------------- */

    function kaiQi() {
        if (!win) return;
        win.classList.add('open');
        floating?.refresh();
    }

    function onKeydown(e) {
        if (e.key === 'Escape' && win && win.classList.contains('open')) guanBi();
    }

    /** 关闭 = 退出：子面板 + 主窗口 + 样式 + 监听全部清掉，只留顶栏按钮 */
    function guanBi() {
        if (destroyed) return;
        destroyed = true;

        document.removeEventListener('keydown', onKeydown);

        // 先销毁登记过的子面板（方案库 / 语言API设置 / 它们自己的监听和样式）
        zhiXingQingLi();

        characterLib?.destroy?.();
        characterLib = null;

        worldBook?.destroy?.();
        worldBook = null;

        floating?.destroy();
        floating = null;

        win?.remove();
        win = null;

        clearTimeout(toastTimer);
        document.getElementById('wdjg-toast')?.remove();

        // 卸载面板用到的样式（顶栏按钮的样式保留）
        xieZaiCss(SHE_ZHI_CSS);
        xieZaiCss(ZHU_CSS);
        xieZaiCss(GONG_GONG_CSS);

        onClose?.();
    }

    build();
    kaiQi();

    return {
        guanBi,
        kaiQi,
        isOpen: () => !!win && win.classList.contains('open'),
        reset: () => floating?.reset(),
    };
}

/**
 * SheZhi-ChuangKou.js — 设置面板视图
 * 位置：插件本体/主面板/设置面板/脚本/
 * 样式：主面板/设置面板/外观/SheZhi-ChuangKou.css
 */
import { loadCss } from '../../../公共/脚本/YangShiJiaZai.js';
import { zhiJianJianCha, shengJiDao, tiXingShuaXin } from '../../../公共/脚本/GengXin.js';
import { huoQuKuanShi } from '../../款式/脚本/KuanShi.js';

function escHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/**
 * 发现新版本时的确认框：「立即更新」→「更新中…」→ 成功提示重启 / 失败显示原因。
 * 更新进行中不能关掉，避免用户以为没反应又重复点。
 */
function xianShiGengXinQueRen(xinBanBen, dangQianBanBen, ctx) {
    const mask = document.createElement('div');
    mask.className = 'wdjg-up-mask';
    mask.innerHTML = `
        <div class="wdjg-up-box" role="dialog" aria-modal="true">
            <div class="wdjg-up-title" data-role="title">发现新版本</div>
            <div class="wdjg-up-text" data-role="text">「我的酒馆」v${escHtml(xinBanBen)} 已发布，当前为 v${escHtml(dangQianBanBen)}。是否现在更新？</div>
            <div class="wdjg-up-actions" data-role="actions">
                <button type="button" class="wdjg-btn" data-act="later">以后再说</button>
                <button type="button" class="wdjg-btn wdjg-up-primary" data-act="go">立即更新</button>
            </div>
        </div>`;
    document.body.appendChild(mask);
    requestAnimationFrame(() => mask.classList.add('show'));

    let busy = false;
    const titleEl = mask.querySelector('[data-role="title"]');
    const textEl = mask.querySelector('[data-role="text"]');
    const actEl = mask.querySelector('[data-role="actions"]');

    function close() {
        if (busy) return;
        mask.classList.remove('show');
        setTimeout(() => mask.remove(), 200);
    }

    function showActions(html) {
        actEl.innerHTML = html;
        actEl.querySelector('[data-act="close"]')?.addEventListener('click', close);
    }

    async function geng() {
        busy = true;
        titleEl.textContent = '正在更新…';
        textEl.innerHTML = `<i class="fa-solid fa-rotate wdjg-up-spin"></i> 正在把「我的酒馆」更新到 v${escHtml(xinBanBen)}，请稍候（不要关闭酒馆）`;
        actEl.innerHTML = '';
        try {
            const r = await shengJiDao();
            busy = false;
            if (r.gengXinLe) {
                mask.classList.remove('show');
                setTimeout(() => mask.remove(), 200);
                tiXingShuaXin(r.xinBanBen || xinBanBen);
            } else {
                titleEl.textContent = '没有更新';
                textEl.textContent = '服务端插件认为当前已是最新版本，没有做任何改动。';
                showActions('<button type="button" class="wdjg-btn" data-act="close">关闭</button>');
            }
        } catch (err) {
            busy = false;
            titleEl.textContent = '更新失败';
            textEl.textContent = err?.message || String(err);
            showActions('<button type="button" class="wdjg-btn" data-act="close">关闭</button>');
        }
    }

    actEl.querySelector('[data-act="later"]').addEventListener('click', close);
    actEl.querySelector('[data-act="go"]').addEventListener('click', geng);
    mask.addEventListener('click', (e) => {
        if (e.target === mask) close();
    });
}

export function mountSettingsView(container, ctx = {}) {
    loadCss(new URL('../外观/SheZhi-ChuangKou.css', import.meta.url).href);

    const settings = ctx.getSettings ? ctx.getSettings() : { rememberRect: true };

    container.innerHTML = `
        <div class="wdjg-body">
            <div class="wdjg-set-group">
                <div class="wdjg-set-group-title" data-icon="朱印">外 观</div>
                <div class="wdjg-set-row" data-icon="折扇">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">界面款式</div>
                        <div class="wdjg-set-row-desc">当前：${escHtml(huoQuKuanShi(settings.skin).name)} · 点进去选择另一套</div>
                    </div>
                    <button type="button" class="wdjg-btn" id="wdjg-set-skin">选择</button>
                </div>
            </div>
            <div class="wdjg-set-group">
                <div class="wdjg-set-group-title" data-icon="沙漏">窗 口</div>
                <div class="wdjg-set-row" data-icon="窗棂">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">重置位置和大小</div>
                        <div class="wdjg-set-row-desc">把面板放回屏幕中间</div>
                    </div>
                    <button type="button" class="wdjg-btn" id="wdjg-set-reset">重置</button>
                </div>
                <div class="wdjg-set-row" data-icon="卷轴">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">记住窗口位置</div>
                        <div class="wdjg-set-row-desc">下次打开还在上次拖到的地方</div>
                    </div>
                    <label class="wdjg-switch">
                        <input type="checkbox" id="wdjg-set-remember" ${settings.rememberRect ? 'checked' : ''}>
                        <span class="wdjg-slider"></span>
                    </label>
                </div>
            </div>
            <div class="wdjg-set-group">
                <div class="wdjg-set-group-title" data-icon="书卷">API 设 置</div>
                <div class="wdjg-set-row" data-icon="毛笔">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">语言 API 设置</div>
                        <div class="wdjg-set-row-desc">管理 API 方案 · 网址 / 密钥 / 模型</div>
                    </div>
                    <button type="button" class="wdjg-btn" id="wdjg-set-api">打开</button>
                </div>
                <div class="wdjg-set-row" data-icon="画笔">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">绘图 API 设置</div>
                        <div class="wdjg-set-row-desc">本地绘图 / 中转站 / 官方 · 管理绘图方案</div>
                    </div>
                    <button type="button" class="wdjg-btn" id="wdjg-set-huitu">打开</button>
                </div>
                <div class="wdjg-set-row" data-icon="放大镜">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">字符串提取</div>
                        <div class="wdjg-set-row-desc">搜索聊天里的物品等字符串 · 自定义规则 · 告诉 API 的提示词</div>
                    </div>
                    <button type="button" class="wdjg-btn" id="wdjg-set-zifu">打开</button>
                </div>
                <div class="wdjg-set-row" data-icon="毛笔">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">提示词</div>
                        <div class="wdjg-set-row-desc">插件自带的提示词预设（世界简介）· 每份存档只第一次生效</div>
                    </div>
                    <button type="button" class="wdjg-btn" id="wdjg-set-tishi">打开</button>
                </div>
            </div>
            <div class="wdjg-set-group">
                <div class="wdjg-set-group-title" data-icon="齿轮">关 于</div>
                <div class="wdjg-set-row" data-icon="青云">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">自动检查并升级</div>
                        <div class="wdjg-set-row-desc">启动酒馆后检查 GitHub 新版本，有就自动升级</div>
                    </div>
                    <label class="wdjg-switch">
                        <input type="checkbox" id="wdjg-set-autoupdate" ${settings.autoUpdate !== false ? 'checked' : ''}>
                        <span class="wdjg-slider"></span>
                    </label>
                </div>
                <div class="wdjg-set-row" data-icon="铜铃">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">检查更新</div>
                        <div class="wdjg-set-row-desc">直接连接 GitHub 官方仓库检查新版本，有就自动升级</div>
                    </div>
                    <button type="button" class="wdjg-btn" id="wdjg-set-checkupdate">检查</button>
                </div>
                <div class="wdjg-set-row" data-icon="酒坛">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">我的酒馆</div>
                        <div class="wdjg-set-row-desc">SillyTavern 扩展 · v${ctx.version || '0.0.0'}</div>
                    </div>
                    <a class="wdjg-btn" href="https://github.com/y8236941037/wo-de-jiuguan" target="_blank" rel="noopener">GitHub</a>
                </div>
            </div>
        </div>
    `;

    container.querySelector('#wdjg-set-reset').addEventListener('click', () => {
        ctx.resetWindow?.();
        ctx.toast?.('已重置窗口位置和大小');
    });

    // 语言 API 设置 → 打开语言 API 库
    container.querySelector('#wdjg-set-api').addEventListener('click', () => {
        ctx.openApiLib?.('yuyan');
    });

    // 界面款式 → 打开款式选择视图（主窗口里的一个视图）
    container.querySelector('#wdjg-set-skin').addEventListener('click', () => {
        ctx.openKuanShi?.();
    });

    // 字符串提取 → 打开字符串提取面板（主窗口里的一个视图）
    container.querySelector('#wdjg-set-zifu').addEventListener('click', () => {
        ctx.openZiFu?.();
    });

    // 提示词 → 打开提示词面板（主窗口里的一个视图；v0.18.0）
    container.querySelector('#wdjg-set-tishi').addEventListener('click', () => {
        ctx.openTiShi?.();
    });

    // 绘图 API 设置 → 打开绘图 API 库（本地绘图页）
    container.querySelector('#wdjg-set-huitu').addEventListener('click', () => {
        ctx.openApiLib?.('local');
    });

    // 自动检查开关
    const autoUpdate = container.querySelector('#wdjg-set-autoupdate');
    autoUpdate.addEventListener('change', () => {
        const s = ctx.getSettings?.();
        if (s) s.autoUpdate = autoUpdate.checked;
        ctx.persist?.();
        ctx.toast?.(autoUpdate.checked ? '已开启：自动检查并升级' : '已关闭：自动检查并升级');
    });

    // 手动检查更新：只检查 → 有新版本先问一下 → 点「立即更新」才升级
    const checkBtn = container.querySelector('#wdjg-set-checkupdate');
    checkBtn.addEventListener('click', async () => {
        if (checkBtn.disabled) return;
        checkBtn.disabled = true;
        checkBtn.innerHTML = '<i class="fa-solid fa-rotate wdjg-up-spin"></i> 正在检查…';
        ctx.toast?.('正在检查新版本…');
        let r;
        try {
            r = await zhiJianJianCha(ctx.version);
        } catch (err) {
            ctx.toast?.('检查更新失败：' + (err?.message || err));
            return;
        } finally {
            checkBtn.disabled = false;
            checkBtn.textContent = '检查';
        }
        if (r.youGengXin) {
            xianShiGengXinQueRen(r.xinBanBen, r.dangQianBanBen || ctx.version, ctx);
        } else {
            ctx.toast?.(`已是最新版本 v${r.dangQianBanBen || ctx.version}`);
        }
    });

    const remember = container.querySelector('#wdjg-set-remember');
    remember.addEventListener('change', () => {
        const s = ctx.getSettings?.();
        if (s) s.rememberRect = remember.checked;
        ctx.persist?.();
        ctx.toast?.(remember.checked ? '已开启：记住窗口位置' : '已关闭：不再记住窗口位置');
    });
}

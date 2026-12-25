/**
 * SheZhi-ChuangKou.js — 设置面板视图
 * 位置：插件本体/主面板/设置面板/脚本/
 * 样式：主面板/设置面板/外观/SheZhi-ChuangKou.css
 */
import { loadCss } from '../../../公共/脚本/YangShiJiaZai.js';
import { jianChaBingShengJi, tiXingShuaXin } from '../../../公共/脚本/GengXin.js';

export function mountSettingsView(container, ctx = {}) {
    loadCss(new URL('../外观/SheZhi-ChuangKou.css', import.meta.url).href);

    const settings = ctx.getSettings ? ctx.getSettings() : { rememberRect: true };

    container.innerHTML = `
        <div class="wdjg-body">
            <div class="wdjg-set-group">
                <div class="wdjg-set-group-title">窗 口</div>
                <div class="wdjg-set-row">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">重置位置和大小</div>
                        <div class="wdjg-set-row-desc">把面板放回屏幕中间</div>
                    </div>
                    <button type="button" class="wdjg-btn" id="wdjg-set-reset">重置</button>
                </div>
                <div class="wdjg-set-row">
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
                <div class="wdjg-set-group-title">API 设 置</div>
                <div class="wdjg-set-row">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">语言 API 设置</div>
                        <div class="wdjg-set-row-desc">管理 API 方案 · 网址 / 密钥 / 模型</div>
                    </div>
                    <button type="button" class="wdjg-btn" id="wdjg-set-api">打开</button>
                </div>
                <div class="wdjg-set-row">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">绘图 API 设置</div>
                        <div class="wdjg-set-row-desc">本地绘图 / 中转站 / 官方 · 管理绘图方案</div>
                    </div>
                    <button type="button" class="wdjg-btn" id="wdjg-set-huitu">打开</button>
                </div>
            </div>
            <div class="wdjg-set-group">
                <div class="wdjg-set-group-title">关 于</div>
                <div class="wdjg-set-row">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">自动检查并升级</div>
                        <div class="wdjg-set-row-desc">启动酒馆后检查 GitHub 新版本，有就自动升级</div>
                    </div>
                    <label class="wdjg-switch">
                        <input type="checkbox" id="wdjg-set-autoupdate" ${settings.autoUpdate !== false ? 'checked' : ''}>
                        <span class="wdjg-slider"></span>
                    </label>
                </div>
                <div class="wdjg-set-row">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">检查更新</div>
                        <div class="wdjg-set-row-desc">直接连接 GitHub 官方仓库检查新版本，有就自动升级</div>
                    </div>
                    <button type="button" class="wdjg-btn" id="wdjg-set-checkupdate">检查</button>
                </div>
                <div class="wdjg-set-row">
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

    // 手动检查更新（直接连 GitHub 检查 + 有新版本就升级）
    const checkBtn = container.querySelector('#wdjg-set-checkupdate');
    checkBtn.addEventListener('click', async () => {
        if (checkBtn.disabled) return;
        checkBtn.disabled = true;
        checkBtn.textContent = '检查中…';
        try {
            const r = await jianChaBingShengJi(ctx.version);
            if (r.gengXinLe) {
                ctx.toast?.(`已升级到 v${r.xinBanBen}，刷新页面后生效`);
                tiXingShuaXin(r.xinBanBen);
            } else if (r.shengJiShiBai) {
                ctx.toast?.(`发现新版本 v${r.xinBanBen}，但升级失败：${r.shengJiShiBai}`);
            } else if (r.xinBanBen) {
                ctx.toast?.(`发现新版本 v${r.xinBanBen}，当前已是可用版本`);
            } else {
                ctx.toast?.(`已是最新版本 v${r.dangQianBanBen}`);
            }
        } catch (err) {
            ctx.toast?.('检查更新失败：' + (err?.message || err));
        } finally {
            checkBtn.disabled = false;
            checkBtn.textContent = '检查';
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

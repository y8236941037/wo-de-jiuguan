/**
 * SheZhi-ChuangKou.js — 设置面板视图
 * 位置：插件本体/主面板/设置面板/脚本/
 * 样式：主面板/设置面板/外观/SheZhi-ChuangKou.css
 */
import { loadCss } from '../../../公共/脚本/YangShiJiaZai.js';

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
                <div class="wdjg-set-group-title">语 言 API</div>
                <div class="wdjg-set-row">
                    <div class="wdjg-set-row-text">
                        <div class="wdjg-set-row-title">语言 API 设置</div>
                        <div class="wdjg-set-row-desc">管理 API 方案 · 网址 / 密钥 / 模型</div>
                    </div>
                    <button type="button" class="wdjg-btn" id="wdjg-set-api">打开</button>
                </div>
            </div>
            <div class="wdjg-set-group">
                <div class="wdjg-set-group-title">绘 图 API</div>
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

    // 语言 API 设置 → 打开方案库面板（语言 API 标签页）
    container.querySelector('#wdjg-set-api').addEventListener('click', () => {
        ctx.openApiLib?.('yuyan');
    });

    // 绘图 API 设置 → 打开方案库面板（本地绘图标签页）
    container.querySelector('#wdjg-set-huitu').addEventListener('click', () => {
        ctx.openApiLib?.('local');
    });

    const remember = container.querySelector('#wdjg-set-remember');
    remember.addEventListener('change', () => {
        const s = ctx.getSettings?.();
        if (s) s.rememberRect = remember.checked;
        ctx.persist?.();
        ctx.toast?.(remember.checked ? '已开启：记住窗口位置' : '已关闭：不再记住窗口位置');
    });
}

/**
 * KaiFaKuangJia.js — 开发者面板的框架（位置：插件本体/主面板/开发者/开发者框架面板/脚本/）
 *
 * 由 插件本体/公共/脚本/ZhuTi.js 在玩家点击主面板「开发者」时动态加载。
 *
 * 结构：
 *   顶部：面板版本、服务端插件状态（检查服务端按钮）
 *   三个顶层签页（每个标签上的数字是这一类的错误条数）：
 *     · 本插件   → 开发者界面本体脚本/脚本/BenChaJian.js   （日志 · 发送内容）
 *     · 主酒馆   → 开发者界面本体脚本/脚本/ZhuJiuGuan.js   （日志 · 即将发送的内容）
 *     · 其他插件 → 开发者界面本体脚本/脚本/QiTaChaJian.js  （日志 · 发送内容）
 *   每个签页的具体内容在 日志/ 与 即将发送的全部内容/ 两个文件夹里。
 * 样式：../外观/KaiFaKuangJia.css
 *
 * 导出：mountDeveloperView(container, ctx) → { reload, destroy }
 *   ctx.version            面板版本号（显示用）
 *   ctx.jianChaFuWu()      检查服务端插件，返回 { ok, zhengChang, banBen, shuoMing } 或 { ok:false, cuo }
 *   ctx.toast?.(text)      小提示
 *   ctx.getSettings()      插件设置（读取 API 配置用）
 *   ctx.getStContext()     酒馆的 getContext（读取聊天连接、预设用）
 *   ctx.openApiLib(tab)    打开 API 库（'yuyan' | 'local'）
 */
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';
import { LEI_BIE, dingYueRiZhi, huoQuRiZhi } from '../../../../公共/脚本/KaiFaRiZhi.js';
import { esc } from './KaiFaGongJu.js';
import { mountBenChaJian } from '../../开发者界面本体脚本/脚本/BenChaJian.js';
import { mountZhuJiuGuan } from '../../开发者界面本体脚本/脚本/ZhuJiuGuan.js';
import { mountQiTaChaJian } from '../../开发者界面本体脚本/脚本/QiTaChaJian.js';

const CSS_URL = new URL('../外观/KaiFaKuangJia.css', import.meta.url).href;

const TABS = [
    { id: LEI_BIE.BEN, ming: '本插件', mount: mountBenChaJian },
    { id: LEI_BIE.ZHU, ming: '主酒馆', mount: mountZhuJiuGuan },
    { id: LEI_BIE.QI_TA, ming: '其他插件', mount: mountQiTaChaJian },
];

export function mountDeveloperView(container, ctx = {}) {
    loadCss(CSS_URL);

    container.innerHTML = `
        <div class="wdjg-dev">
            <div class="wdjg-dev-top">
                <div class="wdjg-dev-info">
                    <div class="wdjg-dev-ver">面板 v${esc(ctx.version || '')}</div>
                    <div class="wdjg-dev-server" data-role="server">服务端插件：还没检查</div>
                </div>
                <button type="button" class="wdjg-dev-btn" data-act="server">
                    <i class="fa-solid fa-plug"></i> 检查服务端
                </button>
            </div>
            <div class="wdjg-dev-tabs" data-role="tabs">
                ${TABS.map(
                    (t) =>
                        `<button type="button" class="wdjg-dev-tab ${t.id === LEI_BIE.BEN ? 'active' : ''}" data-tab="${t.id}">
                            ${t.ming} <span class="wdjg-dev-count" data-count="${t.id}">0</span>
                        </button>`
                ).join('')}
            </div>
            <div class="wdjg-dev-body" data-role="body"></div>
        </div>`;

    const root = container.querySelector('.wdjg-dev');
    const bodyEl = container.querySelector('[data-role="body"]');
    const serverEl = container.querySelector('[data-role="server"]');
    let tab = LEI_BIE.BEN;
    let cur = null;
    let destroyed = false;
    let paiDui = null;

    function bodyCtx() {
        return {
            ...ctx,
            popHost: root,
            goTab: (id) => switchTab(id),
        };
    }

    /** 错误条数角标 */
    function updateBadges() {
        if (destroyed) return;
        for (const t of TABS) {
            const el = container.querySelector(`[data-count="${t.id}"]`);
            const n = huoQuRiZhi(t.id).cuo.length;
            if (el) el.textContent = String(n);
            const btn = container.querySelector(`[data-tab="${t.id}"]`);
            if (btn) btn.classList.toggle('has-err', n > 0 && t.id !== LEI_BIE.BEN);
        }
    }

    function switchTab(id) {
        if (destroyed) return;
        const t = TABS.find((x) => x.id === id) || TABS[0];
        tab = t.id;
        container.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
        cur?.destroy?.();
        cur = null;
        bodyEl.innerHTML = '';
        cur = t.mount(bodyEl, bodyCtx()) || null;
    }

    container.querySelectorAll('[data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    /* 检查服务端插件：结果显示在顶部 */
    container.querySelector('[data-act="server"]').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        serverEl.dataset.state = '';
        serverEl.textContent = '检查中…';
        let r;
        try {
            r = ctx.jianChaFuWu ? await ctx.jianChaFuWu() : { ok: false, cuo: '没有检查功能' };
        } catch (err) {
            r = { ok: false, cuo: err?.message || String(err) };
        }
        if (destroyed) return;
        if (r.ok) {
            serverEl.textContent = `服务端插件：${r.banBen ? 'v' + r.banBen : '旧版（没有版本号）'} · ${r.shuoMing}`;
            serverEl.dataset.state = r.zhengChang ? 'ok' : 'warn';
        } else {
            serverEl.textContent = `服务端插件：${r.cuo}`;
            serverEl.dataset.state = 'bad';
        }
        btn.disabled = false;
        // 这次检查本身也会出现在「本插件 · 日志」里，可以对照看
        if (tab === LEI_BIE.BEN) cur?.refresh?.();
        updateBadges();
    });

    /* 有新记录时更新角标（合并短时间内的多次变化） */
    const quXiaoRiZhi = dingYueRiZhi(() => {
        if (paiDui || destroyed) return;
        paiDui = setTimeout(() => {
            paiDui = null;
            updateBadges();
        }, 120);
    });

    switchTab(LEI_BIE.BEN);
    updateBadges();

    return {
        reload() {
            cur?.refresh?.();
            updateBadges();
        },
        destroy() {
            destroyed = true;
            quXiaoRiZhi();
            clearTimeout(paiDui);
            paiDui = null;
            cur?.destroy?.();
            cur = null;
            xieZaiCss(CSS_URL);
            container.innerHTML = '';
        },
    };
}

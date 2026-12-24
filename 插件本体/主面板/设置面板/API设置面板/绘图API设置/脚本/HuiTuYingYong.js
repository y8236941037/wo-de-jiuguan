/**
 * HuiTuYingYong.js — 绘图 API「应用选择」弹窗 + 应用到插件
 * 位置：插件本体/主面板/设置面板/API设置面板/绘图API设置/脚本/
 * 样式：绘图API设置/外观/HuiTuYingYong.css
 *
 * 绘图 API 只有一个去向：仅用于插件
 *   → 存进 extension_settings.wo-de-jiuguan.huiTuApi =
 *       { leiXing, houDuan, wangZhi, miYao, moXing, gongZuoLiu, mingCheng }
 *   → 状态记到 settings.huiTuZhuangTai[方案key] = { zt: 'applied' }，方案库卡片显示小字「已应用」
 *   → 只给「我的酒馆」用，不动酒馆本身的任何设置
 *
 * 用法：daKaiHuiTuYingYong(host, api, ctx)
 *   host: 调用方窗口的 .wdjg-zoom
 *   api : { leiXing, houDuan, mingCheng, wangZhi, miYao, moXing, gongZuoLiu, fangAnKey }
 */
import { loadCss, xieZaiCss } from '../../../../../公共/脚本/YangShiJiaZai.js';

const CSS_URL = new URL('../外观/HuiTuYingYong.css', import.meta.url).href;

/** 方案卡片上的状态小字 */
export const HUI_TU_ZHUANG_TAI_WEN_ZI = {
    applied: '已应用',
};

/**
 * 弹出「应用选择」小窗
 * @param {HTMLElement} host
 * @param {{leiXing?:string, mingCheng?:string, wangZhi:string, miYao:string, moXing:string, fangAnKey?:string}} api
 * @param {{getSettings?:Function, persist?:Function, toast?:Function}} ctx
 */
export function daKaiHuiTuYingYong(host, api = {}, ctx = {}) {
    loadCss(CSS_URL);
    if (!host) return;
    host.style.position = 'relative';
    host.querySelectorAll('.wdjg-ht-apply-mask').forEach((el) => el.remove());

    const ming = api.mingCheng || api.moXing || '当前配置';
    const leiXingWen = [api.leiXing, api.houDuan].filter(Boolean).join(' · ');
    const mask = document.createElement('div');
    mask.className = 'wdjg-ht-apply-mask';
    mask.innerHTML = `
        <div class="wdjg-ht-apply-panel" role="dialog" aria-label="应用选择">
            <div class="wdjg-ht-apply-title">应用「${escapeHtml(ming)}」</div>
            <div class="wdjg-ht-apply-sub">${escapeHtml(leiXingWen)}${leiXingWen ? ' · ' : ''}${escapeHtml(api.wangZhi || '')} · ${escapeHtml(api.moXing || '（未填模型）')}</div>
            <button type="button" class="wdjg-ht-apply-item" data-act="plugin">
                <span class="wdjg-ht-apply-item-title">仅用于插件</span>
                <span class="wdjg-ht-apply-item-desc">存给「我的酒馆」绘图用，不改酒馆本身的任何设置</span>
            </button>
            <button type="button" class="wdjg-ht-apply-cancel" data-act="cancel">取消</button>
        </div>
    `;
    host.appendChild(mask);
    requestAnimationFrame(() => mask.classList.add('show'));

    const guanBi = () => {
        mask.remove();
        if (!document.querySelector('.wdjg-ht-apply-mask')) xieZaiCss(CSS_URL);
    };
    mask.addEventListener('click', (e) => {
        if (e.target === mask) guanBi();
    });
    mask.querySelector('[data-act="cancel"]').addEventListener('click', guanBi);

    mask.querySelector('[data-act="plugin"]').addEventListener('click', () => {
        yingYongHuiTuDaoChaJian(api, ctx);
        jiLuZhuangTai(api, ctx, 'applied');
        guanBi();
    });
}

/* ---------------- 仅用于插件 ---------------- */

/** 把绘图配置写进插件设置（只给「我的酒馆」用） */
export function yingYongHuiTuDaoChaJian(api = {}, ctx = {}) {
    const s = ctx.getSettings?.();
    if (s) {
        s.huiTuApi = {
            leiXing: String(api.leiXing || '').trim(),
            houDuan: String(api.houDuan || '').trim(),
            wangZhi: String(api.wangZhi || '').trim(),
            miYao: String(api.miYao || '').trim(),
            moXing: String(api.moXing || '').trim(),
            gongZuoLiu: String(api.gongZuoLiu || '').trim(),
            chiCun: String(api.chiCun || '').trim(),
            mingCheng: api.mingCheng || '',
        };
        ctx.persist?.();
    }
    ctx.toast?.(`已应用到插件「${api.mingCheng || api.moXing || ''}」`);
}

/* ---------------- 状态记录（给方案卡片显示小字） ---------------- */

function jiLuZhuangTai(api, ctx, zt, msg = '') {
    const key = api.fangAnKey;
    const s = ctx.getSettings?.();
    if (s && key) {
        if (!s.huiTuZhuangTai || typeof s.huiTuZhuangTai !== 'object') {
            s.huiTuZhuangTai = {};
        }
        s.huiTuZhuangTai[key] = { zt, msg: String(msg || ''), ts: Date.now() };
        ctx.persist?.();
    }
    try {
        document.dispatchEvent(new CustomEvent('wdjg-api-zhuangtai', { detail: { key, zt, msg } }));
    } catch {
        /* 忽略 */
    }
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

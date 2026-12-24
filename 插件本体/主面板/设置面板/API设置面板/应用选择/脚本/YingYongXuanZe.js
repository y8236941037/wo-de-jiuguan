/**
 * YingYongXuanZe.js — 「应用选择」弹窗
 * 位置：插件本体/主面板/设置面板/API设置面板/应用选择/脚本/
 * 样式：应用选择/外观/YingYongXuanZe.css
 *
 * 两个去向：
 *   1) 仅应用到插件      → 存进 extension_settings.wo-de-jiuguan.api，只给「我的酒馆」用
 *   2) 替换 SillyTavern 整体 API
 *        → 改写酒馆「聊天补全」里跟自定义 API 相关的那几项（其余不动）：
 *            · 聊天补全来源          #chat_completion_source  → custom（自定义 兼容 OpenAI）
 *            · 自定义端点（基础 URL） #custom_api_url_text
 *            · 自定义 API 密钥        #api_key_custom → 点酒馆自己的「连接」存进密钥库
 *            · 输入模型名             #custom_model_id
 *            · 可用模型               #model_custom_select（等酒馆后端拉回来后补上选中的模型）
 */
import { loadCss } from '../../../../../公共/脚本/YangShiJiaZai.js';

const CSS_URL = new URL('../外观/YingYongXuanZe.css', import.meta.url).href;

/**
 * 弹出「应用选择」小窗
 * @param {HTMLElement} host  调用方窗口的 .wdjg-zoom
 * @param {{mingCheng?:string, wangZhi:string, miYao:string, moXing:string}} api
 * @param {{getSettings?:Function, persist?:Function, toast?:Function}} ctx
 */
export function daKaiYingYongXuanZe(host, api = {}, ctx = {}) {
    loadCss(CSS_URL);
    if (!host) return;
    host.style.position = 'relative';
    host.querySelectorAll('.wdjg-apply-mask').forEach((el) => el.remove());

    const ming = api.mingCheng || api.moXing || '当前配置';
    const mask = document.createElement('div');
    mask.className = 'wdjg-apply-mask';
    mask.innerHTML = `
        <div class="wdjg-apply-panel" role="dialog" aria-label="应用选择">
            <div class="wdjg-apply-title">应用「${escapeHtml(ming)}」</div>
            <div class="wdjg-apply-sub">${escapeHtml(api.wangZhi || '')} · ${escapeHtml(api.moXing || '')}</div>
            <button type="button" class="wdjg-apply-item" data-act="plugin">
                <span class="wdjg-apply-item-title">仅应用到插件</span>
                <span class="wdjg-apply-item-desc">只存给「我的酒馆」用，不改酒馆本身的 API 设置</span>
            </button>
            <button type="button" class="wdjg-apply-item" data-act="st">
                <span class="wdjg-apply-item-title">替换 SillyTavern 整体 API</span>
                <span class="wdjg-apply-item-desc">改写酒馆「聊天补全」：来源、自定义端点、密钥、模型</span>
            </button>
            <button type="button" class="wdjg-apply-cancel" data-act="cancel">取消</button>
        </div>
    `;
    host.appendChild(mask);
    requestAnimationFrame(() => mask.classList.add('show'));

    const guanBi = () => mask.remove();
    mask.addEventListener('click', (e) => {
        if (e.target === mask) guanBi();
    });
    mask.querySelector('[data-act="cancel"]').addEventListener('click', guanBi);

    // 1) 仅应用到插件
    mask.querySelector('[data-act="plugin"]').addEventListener('click', () => {
        yingYongDaoChaJian(api, ctx);
        guanBi();
    });

    // 2) 替换酒馆整体 API
    const stBtn = mask.querySelector('[data-act="st"]');
    const stDesc = stBtn.querySelector('.wdjg-apply-item-desc');
    stBtn.addEventListener('click', async () => {
        const btns = [...mask.querySelectorAll('button')];
        btns.forEach((b) => (b.disabled = true));
        stDesc.textContent = '正在写入酒馆设置…';
        try {
            // 插件这边也一起用上（静默，不弹中间提示）
            yingYongDaoChaJian(api, { ...ctx, toast: () => {} });
            await tiHuanJiuGuanAPI(api);
            ctx.toast?.(`已替换酒馆 API：${api.moXing || api.wangZhi || ''}`);
            guanBi();
        } catch (err) {
            ctx.toast?.('替换失败：' + (err?.message || err));
            btns.forEach((b) => (b.disabled = false));
            stDesc.textContent = '改写酒馆「聊天补全」：来源、自定义端点、密钥、模型';
        }
    });
}

/* ---------------- 仅应用到插件 ---------------- */

export function yingYongDaoChaJian(api = {}, ctx = {}) {
    const s = ctx.getSettings?.();
    if (s) {
        s.api = {
            wangZhi: String(api.wangZhi || '').trim(),
            miYao: String(api.miYao || '').trim(),
            moXing: String(api.moXing || '').trim(),
            mingCheng: api.mingCheng || '',
        };
        ctx.persist?.();
    }
    ctx.toast?.(`已应用到插件「${api.mingCheng || api.moXing || ''}」`);
}

/* ---------------- 替换 SillyTavern 整体 API ---------------- */

export async function tiHuanJiuGuanAPI(api = {}) {
    const wangZhi = String(api.wangZhi || '').trim();
    const miYao = String(api.miYao || '').trim();
    const moXing = String(api.moXing || '').trim();
    if (!wangZhi) throw new Error('网址不能为空');
    if (!moXing) throw new Error('模型名称不能为空');

    const st = globalThis.SillyTavern;
    const stCtx = st?.getContext?.();
    if (!stCtx) throw new Error('找不到酒馆上下文（SillyTavern.getContext）');
    const $ = globalThis.jQuery;
    if (!$) throw new Error('找不到酒馆的 jQuery');

    const oai = stCtx.chatCompletionSettings;
    if (!oai) throw new Error('找不到酒馆的聊天补全设置');

    // 酒馆当前如果挂着「扩展注册的命名 Custom 方案」，手动端点会被它盖掉，先让用户切回手动
    if (oai.custom_provider_state?.active) {
        throw new Error('酒馆当前用的是扩展提供的 Custom 方案，请先在酒馆 API 设置里点「Use these settings manually」切回手动再试');
    }

    const srcEl = document.getElementById('chat_completion_source');
    if (!srcEl) throw new Error('酒馆界面里找不到「聊天补全来源」下拉框');

    // ① 来源 → 自定义（兼容 OpenAI）
    oai.chat_completion_source = 'custom';
    oai.custom_url = wangZhi;
    oai.custom_model = moXing;
    $(srcEl).val('custom').trigger('change');

    // ② 自定义端点（基础 URL）
    const urlEl = document.getElementById('custom_api_url_text');
    if (urlEl) {
        urlEl.value = wangZhi;
        $(urlEl).trigger('input');
    }

    // ③ 自定义 API 密钥：先写进输入框，下面点酒馆自己的「连接」让它存进密钥库
    const keyEl = document.getElementById('api_key_custom');
    if (keyEl) keyEl.value = miYao;

    // ④ 输入模型名
    const modelEl = document.getElementById('custom_model_id');
    if (modelEl) {
        modelEl.value = moXing;
        $(modelEl).trigger('input');
    }

    stCtx.saveSettingsDebounced?.();

    // ⑤ 点酒馆自己的「连接」：保存密钥 + 让酒馆后端拉一次可用模型（走服务端，不受浏览器跨域限制）
    const connectBtn = document.getElementById('api_button_openai');
    if (connectBtn) {
        $(connectBtn).trigger('click');
    } else if (miYao) {
        await xieMiYao(miYao, stCtx);
    }

    // ⑥ 等酒馆后端把模型列表拉回来（最多 5 秒），再把选中的模型补进「可用模型」
    await dengDaiMoXing(5000);
    buQiMoXing(moXing, $);

    stCtx.saveSettingsDebounced?.();
    return { wangZhi, moXing };
}

/** 兜底：直接往酒馆密钥库写自定义 API 密钥 */
async function xieMiYao(miYao, stCtx) {
    const headers = stCtx.getRequestHeaders?.() || { 'Content-Type': 'application/json' };
    const res = await fetch('/api/secrets/write', {
        method: 'POST',
        headers,
        body: JSON.stringify({ key: 'api_key_custom', value: miYao }),
    });
    if (!res.ok) throw new Error('写入酒馆密钥库失败（' + res.status + '）');
}

/** 等「可用模型」下拉框出现选项（saveModelList 填进去的） */
function dengDaiMoXing(ms) {
    return new Promise((resolve) => {
        const start = Date.now();
        const tick = () => {
            const sel = document.getElementById('model_custom_select');
            const err = (document.getElementById('custom_provider_error')?.textContent || '').trim();
            if ((sel && sel.options.length > 1) || err || Date.now() - start > ms) return resolve();
            setTimeout(tick, 200);
        };
        setTimeout(tick, 400);
    });
}

/** 把选中的模型补进「可用模型」下拉框并选中，同步「输入模型名」和补全列表 */
function buQiMoXing(moXing, $) {
    const sel = document.getElementById('model_custom_select');
    if (sel) {
        if (![...sel.options].some((o) => o.value === moXing)) {
            const opt = document.createElement('option');
            opt.value = moXing;
            opt.textContent = moXing;
            sel.appendChild(opt);
        }
        sel.value = moXing;
        $(sel).trigger('change');
    }
    const fill = document.getElementById('model_custom_select_fill');
    if (fill && ![...fill.options].some((o) => o.value === moXing)) {
        const opt = document.createElement('option');
        opt.value = moXing;
        fill.appendChild(opt);
    }
    const idEl = document.getElementById('custom_model_id');
    if (idEl) {
        idEl.value = moXing;
        $(idEl).trigger('input');
    }
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

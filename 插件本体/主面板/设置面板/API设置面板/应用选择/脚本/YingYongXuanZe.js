/**
 * YingYongXuanZe.js — 「应用选择」弹窗
 * 位置：插件本体/主面板/设置面板/API设置面板/应用选择/脚本/
 * 样式：应用选择/外观/YingYongXuanZe.css
 *
 * 两个去向：
 *   1) 仅用于插件
 *        → 存进 extension_settings.wo-de-jiuguan.api，只给「我的酒馆」用，不动酒馆
 *   2) 应用全局 · 新建连接档案
 *        → 在酒馆「API 连接配置」里新建一份连接档案并启用，不改动原有档案；
 *          档案里插件界面没有的设置（预设 / 指令模板 / 上下文模板 / 停止词 / 正则…）
 *          全部照抄酒馆当前正在用的设置
 *        → 做法：
 *            · 先把当前聊天补全切到「自定义（兼容 OpenAI）」并填入网址 / 密钥 / 模型
 *            · 点酒馆自己的「连接」：密钥写进密钥库，后端拉一次模型列表
 *            · 用 /profile-create 把当前设置照抄成一份新档案（我的酒馆·xxx）
 *            · 用 /profile 启用新档案（酒馆会按档案恢复连接并重新连一次）
 *            · 拉不到模型列表 → 视为连接失败
 *        → 酒馆没装「API 连接配置」扩展时，退回旧做法：只改当前自定义连接
 *
 * 每次应用完会把结果记到 settings.yingYongZhuangTai[方案key]，
 * 方案库卡片据此显示小字：应用全局 / 仅用于插件 / 连接失败。
 */
import { faSong } from '../../../../../公共/脚本/KaiFaRiZhi.js';
import { loadCss, xieZaiCss } from '../../../../../公共/脚本/YangShiJiaZai.js';

const CSS_URL = new URL('../外观/YingYongXuanZe.css', import.meta.url).href;

/** 方案卡片上的状态小字 */
export const ZHUANG_TAI_WEN_ZI = {
    global: '应用全局',
    plugin: '仅用于插件',
    fail: '连接失败',
};

/** 本插件自动建的连接档案名前缀（用来认出自己建的档案） */
const DANG_AN_QIAN_ZHUI = '我的酒馆·';

/**
 * 弹出「应用选择」小窗
 * @param {HTMLElement} host  调用方窗口的 .wdjg-zoom
 * @param {{mingCheng?:string, wangZhi:string, miYao:string, moXing:string, fangAnKey?:string}} api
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
                <span class="wdjg-apply-item-title">仅用于插件</span>
                <span class="wdjg-apply-item-desc">只存给「我的酒馆」用，不改酒馆本身的 API 设置</span>
            </button>
            <button type="button" class="wdjg-apply-item" data-act="st">
                <span class="wdjg-apply-item-title">应用全局 · 新建连接档案</span>
                <span class="wdjg-apply-item-desc">在酒馆「API 连接配置」里新建一份档案并启用，其余设置照抄当前</span>
            </button>
            <button type="button" class="wdjg-apply-cancel" data-act="cancel">取消</button>
        </div>
    `;
    host.appendChild(mask);
    requestAnimationFrame(() => mask.classList.add('show'));

    // 关闭弹窗：移除 DOM；页面上没有别的应用选择弹窗了就把它的样式也卸掉
    const guanBi = () => {
        mask.remove();
        if (!document.querySelector('.wdjg-apply-mask')) xieZaiCss(CSS_URL);
    };
    mask.addEventListener('click', (e) => {
        if (e.target === mask) guanBi();
    });
    mask.querySelector('[data-act="cancel"]').addEventListener('click', guanBi);

    // 1) 仅用于插件
    mask.querySelector('[data-act="plugin"]').addEventListener('click', () => {
        yingYongDaoChaJian(api, ctx);
        jiLuZhuangTai(api, ctx, 'plugin');
        guanBi();
    });

    // 2) 应用全局：新建连接档案并启用
    const stBtn = mask.querySelector('[data-act="st"]');
    const stDesc = stBtn.querySelector('.wdjg-apply-item-desc');
    const yuanDesc = stDesc.textContent;
    stBtn.addEventListener('click', async () => {
        const btns = [...mask.querySelectorAll('button')];
        btns.forEach((b) => (b.disabled = true));
        stDesc.textContent = '正在新建连接档案并启用…';
        try {
            // 插件这边也一起用上（静默，不弹中间提示）
            yingYongDaoChaJian(api, { ...ctx, toast: () => {} });
            const r = await tiHuanJiuGuanAPI(api);
            jiLuZhuangTai(api, ctx, 'global', r?.dangAnMing || '');
            ctx.toast?.(`已新建并启用连接档案「${r?.dangAnMing || ''}」`);
            guanBi();
        } catch (err) {
            const msg = String(err?.message || err);
            jiLuZhuangTai(api, ctx, 'fail', msg);
            ctx.toast?.('应用全局失败：' + msg);
            btns.forEach((b) => (b.disabled = false));
            stDesc.textContent = yuanDesc;
        }
    });
}

/* ---------------- 状态记录（给方案卡片显示小字） ---------------- */

function jiLuZhuangTai(api, ctx, zt, msg = '') {
    const key = api.fangAnKey;
    const s = ctx.getSettings?.();
    if (s && key) {
        if (!s.yingYongZhuangTai || typeof s.yingYongZhuangTai !== 'object') {
            s.yingYongZhuangTai = {};
        }
        s.yingYongZhuangTai[key] = { zt, msg: String(msg || ''), ts: Date.now() };
        ctx.persist?.();
    }
    try {
        document.dispatchEvent(new CustomEvent('wdjg-api-zhuangtai', { detail: { key, zt, msg } }));
    } catch {
        /* 忽略 */
    }
}

/* ---------------- 仅用于插件 ---------------- */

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

/* ---------------- 应用全局：新建连接档案并启用 ---------------- */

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

    // ① 主 API 必须是「聊天补全」，否则连接档案的 mode 是 tc，抓不到聊天补全设置
    if (stCtx.mainApi !== 'openai') {
        const mainSel = document.getElementById('main_api');
        if (mainSel) {
            mainSel.value = 'openai';
            $(mainSel).trigger('change');
        }
        if (st.getContext?.().mainApi !== 'openai') {
            throw new Error('请先把酒馆的主 API 切到「聊天补全」再应用');
        }
    }

    // ② 把当前运行时切成插件的自定义 API（只改运行时，不动任何已保存的档案）
    await xieRuZiDingYiPeiZhi({ wangZhi, miYao, moXing, stCtx, oai, $ });

    // ③ 有「API 连接配置」扩展 → 新建一份档案并启用
    if (keYiJianDangAn(stCtx)) {
        return await xinJianBingQiYongDangAn({ api, wangZhi, miYao, moXing, stCtx, $ });
    }

    // ④ 没有该扩展 → 旧做法：直接改当前自定义连接
    return { wangZhi, moXing, dangAnMing: '', dangAnId: '' };
}

/** 把当前聊天补全切成「自定义（兼容 OpenAI）」，写好网址 / 密钥 / 模型并点酒馆自己的「连接」 */
async function xieRuZiDingYiPeiZhi({ wangZhi, miYao, moXing, stCtx, oai, $ }) {
    const srcEl = document.getElementById('chat_completion_source');
    if (!srcEl) throw new Error('酒馆界面里找不到「聊天补全来源」下拉框');

    // 当前若挂着扩展提供的命名 Custom 方案，先切回手动连接（只改当前运行时）
    if (oai.custom_provider_state?.active?.provider) {
        try {
            await stCtx.customProviders?.select?.(null);
        } catch {
            /* 忽略，下面照样写字段 */
        }
    }

    // 来源 → 自定义（兼容 OpenAI）
    oai.chat_completion_source = 'custom';
    oai.custom_url = wangZhi;
    oai.custom_model = moXing;
    $(srcEl).val('custom').trigger('change');

    // 自定义端点（基础 URL）
    const urlEl = document.getElementById('custom_api_url_text');
    if (urlEl) {
        urlEl.value = wangZhi;
        $(urlEl).trigger('input');
    }

    // 自定义 API 密钥：先写进输入框，下面点「连接」让酒馆存进密钥库
    const keyEl = document.getElementById('api_key_custom');
    if (keyEl) keyEl.value = miYao;

    // 输入模型名
    const modelEl = document.getElementById('custom_model_id');
    if (modelEl) {
        modelEl.value = moXing;
        $(modelEl).trigger('input');
    }

    stCtx.saveSettingsDebounced?.();

    // 点酒馆自己的「连接」：保存密钥 + 让后端拉一次可用模型（走服务端，不受浏览器跨域限制）
    const connectBtn = document.getElementById('api_button_openai');
    if (connectBtn) {
        $(connectBtn).trigger('click');
    } else if (miYao) {
        await xieMiYao(miYao, stCtx);
    }

    await dengDaiLianJie(6000);
    buQiMoXing(moXing, $);
    stCtx.saveSettingsDebounced?.();
}

/** 酒馆的「API 连接配置」（connection-manager 扩展）能不能用 */
function keYiJianDangAn(stCtx) {
    const cm = stCtx.extensionSettings?.connectionManager;
    const cmds = stCtx.SlashCommandParser?.commands;
    return Boolean(
        cm &&
            Array.isArray(cm.profiles) &&
            document.getElementById('connection_profiles') &&
            typeof stCtx.executeSlashCommandsWithOptions === 'function' &&
            cmds?.['profile-create'] &&
            cmds?.['profile']
    );
}

/** 新建连接档案（照抄当前设置）→ 启用它 → 校验连接 */
async function xinJianBingQiYongDangAn({ api, wangZhi, moXing, stCtx, $ }) {
    const cm = stCtx.extensionSettings.connectionManager;
    const zhiXing = (cmd) =>
        stCtx.executeSlashCommandsWithOptions(cmd, {
            handleParserErrors: false,
            handleExecutionErrors: false,
        });

    // 档案名：我的酒馆·xxx（不带空格，斜杠命令解析更稳）
    const baseName = shengChengDangAnMing(api.mingCheng || moXing);

    // 之前由本插件建的、同名的旧档案先移除，保证同名只留最新一份；用户自己的档案一律不动
    const jiu = cm.profiles.find((p) => p.name === baseName && p.woDeJiuGuan === true);
    if (jiu) {
        const idx = cm.profiles.indexOf(jiu);
        if (idx !== -1) cm.profiles.splice(idx, 1);
        if (cm.selectedProfile === jiu.id) cm.selectedProfile = null;
    }

    let ming = baseName;
    const yiZhan = (n) => cm.profiles.some((p) => p.name === n);
    if (yiZhan(ming)) {
        let i = 2;
        while (yiZhan(`${baseName} ${i}`)) i++;
        ming = `${baseName} ${i}`;
    }

    // 用酒馆自己的「新建连接档案」命令：把当前设置（含刚写好的自定义 API）照抄进新档案
    try {
        await zhiXing(`/profile-create ${ming}`);
    } catch (err) {
        throw new Error('新建连接档案失败：' + (err?.message || err));
    }
    const xin = cm.profiles.find((p) => p.name === ming);
    if (!xin) throw new Error('新建连接档案失败（酒馆没有生成档案，可能档案名不合法）');
    xin.woDeJiuGuan = true;
    stCtx.saveSettingsDebounced?.();

    // 启用新档案：酒馆会按档案恢复自定义连接并重新连接一次
    try {
        await zhiXing(`/profile ${ming}`);
    } catch (err) {
        throw new Error('启用新档案失败：' + (err?.message || err));
    }

    // 等酒馆把模型列表拉回来：拉到了才算连接成功
    await dengDaiLianJie(4000);
    const errTxt = (document.getElementById('custom_provider_error')?.textContent || '').trim();
    const sel = document.getElementById('model_custom_select');
    const moXingShu = sel ? [...sel.options].filter((o) => o.value).length : 0;
    if (errTxt) throw new Error(errTxt);
    if (moXingShu === 0) throw new Error('连接失败（酒馆没拉到模型列表，请检查网址 / 密钥）');

    return { wangZhi, moXing, dangAnMing: ming, dangAnId: xin.id };
}

/** 生成连接档案名：我的酒馆·xxx（去掉斜杠命令 / 文件名里不安全的字符） */
function shengChengDangAnMing(raw) {
    let n = String(raw || '').trim();
    n = n.replace(/\s+/g, '_');
    n = n.replace(/[\\/:*?"<>|{}\[\]`~!@#$%^&()+=,;']/g, '');
    n = n.slice(0, 24);
    return DANG_AN_QIAN_ZHUI + (n || 'API');
}

/** 兜底：直接往酒馆密钥库写自定义 API 密钥 */
async function xieMiYao(miYao, stCtx) {
    const headers = stCtx.getRequestHeaders?.() || { 'Content-Type': 'application/json' };
    const res = await faSong('应用选择', '/api/secrets/write', {
        method: 'POST',
        headers,
        body: JSON.stringify({ key: 'api_key_custom', value: miYao }),
    });
    if (!res.ok) throw new Error('写入酒馆密钥库失败（' + res.status + '）');
}

/**
 * 等酒馆这一轮「连接」结束：
 *   · 拉到模型（可用模型下拉出现选项）且不在加载中
 *   · 或出现错误提示
 *   · 或加载结束但没拉到模型
 *   · 或超时
 */
function dengDaiLianJie(ms) {
    return new Promise((resolve) => {
        const start = Date.now();
        let jianDaoJiaZai = false;
        const tick = () => {
            const sel = document.getElementById('model_custom_select');
            const err = (document.getElementById('custom_provider_error')?.textContent || '').trim();
            const jiaZai = !!document.querySelector('.api_button.disabled');
            if (jiaZai) jianDaoJiaZai = true;
            if (err) return resolve();
            if (sel && sel.options.length > 1 && !jiaZai) return resolve();
            if (jianDaoJiaZai && !jiaZai) return resolve();
            if (!jianDaoJiaZai && Date.now() - start > 1500) return resolve();
            if (Date.now() - start > ms) return resolve();
            setTimeout(tick, 150);
        };
        setTimeout(tick, 150);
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
        opt.textContent = moXing;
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

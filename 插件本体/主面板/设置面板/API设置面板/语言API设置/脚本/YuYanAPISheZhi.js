/**
 * YuYanAPISheZhi.js — 「语言 API 设置」面板
 * 位置：插件本体/主面板/设置面板/API设置面板/语言API设置/脚本/
 * 样式：语言API设置/外观/YuYanAPISheZhi.css
 * 对应 Godot：yu_yan_api_she_zhi.tscn（+ 获取模型 / 测试模型 / 应用模型 / 保存方案 按钮）
 *
 * 字段：网址 / 密钥 / 模型列表（下拉）/ 模型名称
 * 按钮：获取模型信息 / 测试模型 / 应用模型 / 保存方案 / 方案库
 * 流程：
 *   获取模型信息 → 请求 {网址}/models 拉列表填下拉框，选中的写进模型名称
 *   测试模型     → 向 {网址}/chat/completions 发「你好」，弹窗显示回复
 *   应用模型     → 把当前配置存进 extension_settings，下次打开自动回填
 *   保存方案     → 打开「保存为方案」子面板，输入名称后写进 API 档案文件夹
 */
import { loadCss } from '../../../../../公共/脚本/YangShiJiaZai.js';
import { initFloatingWindow } from '../../../../../公共/脚本/ChuangKou.js';
import { tianJiaTiaoMu } from '../../方案库/脚本/APIDangAn.js';
import { mountSaveDialog } from '../../保存方案/脚本/BaoCunFangAn.js';

let winEl = null;
let ctrl = null;
let saveDialog = null;
let ctxRef = {};
let els = {};

/**
 * 打开（或重新显示）语言 API 设置面板
 * ctx: { iconUrl, toast, getSettings, persist, openApiLib }
 */
export function openYuYanAPISheZhi(ctx = {}) {
    Object.assign(ctxRef, ctx);
    if (!winEl) build();

    winEl.classList.add('open');
    ctrl?.refresh();

    // 首次打开时回填上次「应用模型」保存的配置
    const api = ctxRef.getSettings?.()?.api;
    if (api && !els.url.value && !els.key.value && !els.model.value) {
        huiTian(api);
    }
}

/** 把方案库点选的方案填进输入框（面板没开会先打开） */
export function tianChongPeiZhi(tiao) {
    if (!tiao) return;
    if (!winEl) openYuYanAPISheZhi(ctxRef);
    huiTian({
        wangZhi: tiao.wangZhi || '',
        miYao: tiao.miYao || '',
        moXing: tiao.moXing || '',
    });
}

/* ---------------- 构建面板 ---------------- */

function build() {
    loadCss(new URL('../外观/YuYanAPISheZhi.css', import.meta.url).href);

    winEl = document.createElement('div');
    winEl.id = 'wdjg-api-set-win';
    winEl.className = 'wdjg-window wdjg-api-win';
    winEl.setAttribute('role', 'dialog');
    winEl.setAttribute('aria-label', '语言 API 设置');
    winEl.innerHTML = `
        <div class="wdjg-zoom">
            <header class="wdjg-header" data-window-drag>
                <div class="wdjg-header-left">
                    <div class="wdjg-logo"><img src="${ctxRef.iconUrl || ''}" alt="" draggable="false"></div>
                    <div class="wdjg-title-wrap">
                        <div class="wdjg-title">语言 API 设置</div>
                        <div class="wdjg-subtitle">网址 · 密钥 · 模型</div>
                    </div>
                </div>
                <div class="wdjg-header-actions">
                    <button type="button" class="wdjg-api-icon-btn" data-act="close" title="关闭">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            </header>
            <div class="wdjg-body wdjg-api-body">
                <div class="wdjg-api-field">
                    <label class="wdjg-api-label" for="wdjg-api-url">网址</label>
                    <input type="text" class="wdjg-api-input" id="wdjg-api-url" placeholder="网址输入" spellcheck="false" autocomplete="off">
                </div>
                <div class="wdjg-api-field">
                    <label class="wdjg-api-label" for="wdjg-api-key">密钥</label>
                    <input type="password" class="wdjg-api-input" id="wdjg-api-key" placeholder="密钥输入" spellcheck="false" autocomplete="off">
                </div>
                <div class="wdjg-api-field">
                    <label class="wdjg-api-label" for="wdjg-api-model-select">模型列表</label>
                    <select class="wdjg-api-select" id="wdjg-api-model-select">
                        <option value="">（点「获取模型信息」拉取，或手动填写）</option>
                    </select>
                </div>
                <div class="wdjg-api-field">
                    <label class="wdjg-api-label" for="wdjg-api-model">模型名称</label>
                    <input type="text" class="wdjg-api-input" id="wdjg-api-model" placeholder="模型名称输入" spellcheck="false" autocomplete="off">
                </div>
                <div class="wdjg-api-btns">
                    <button type="button" class="wdjg-api-btn" data-act="fetch">获取模型信息</button>
                    <button type="button" class="wdjg-api-btn" data-act="test">测试模型</button>
                    <button type="button" class="wdjg-api-btn" data-act="apply">应用模型</button>
                    <button type="button" class="wdjg-api-btn wdjg-api-btn-gold" data-act="save">保存方案</button>
                    <button type="button" class="wdjg-api-btn" data-act="lib">方案库</button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(winEl);

    els = {
        url: winEl.querySelector('#wdjg-api-url'),
        key: winEl.querySelector('#wdjg-api-key'),
        select: winEl.querySelector('#wdjg-api-model-select'),
        model: winEl.querySelector('#wdjg-api-model'),
    };

    // 下拉框选中 → 同步到模型名称输入框
    els.select.addEventListener('change', () => {
        if (els.select.value) els.model.value = els.select.value;
    });

    // 按钮排
    winEl.querySelector('[data-act="close"]').addEventListener('click', () => {
        winEl.classList.remove('open');
    });
    winEl.querySelector('[data-act="fetch"]').addEventListener('click', (e) => huoQuMoXing(e.currentTarget));
    winEl.querySelector('[data-act="test"]').addEventListener('click', (e) => ceShiMoXing(e.currentTarget));
    winEl.querySelector('[data-act="apply"]').addEventListener('click', yingYongMoXing);
    winEl.querySelector('[data-act="save"]').addEventListener('click', () => saveDialog?.open());
    winEl.querySelector('[data-act="lib"]').addEventListener('click', () => ctxRef.openApiLib?.());

    // 可拖动 / 可等比缩放的浮动小窗
    ctrl = initFloatingWindow(winEl, {
        storageKey: 'api-settings',
        baseWidth: 480,
        baseHeight: 480,
    });

    // 「保存为方案」子面板（盖在面板里面）
    saveDialog = mountSaveDialog(winEl.querySelector('.wdjg-zoom'), {
        onConfirm: async (mingCheng) => {
            const wangZhi = els.url.value.trim();
            const miYao = els.key.value.trim();
            const moXing = els.model.value.trim();
            if (!wangZhi) throw new Error('网址不能为空，先把网址填好');
            const xuHao = await tianJiaTiaoMu({ mingCheng, wangZhi, miYao, moXing });
            ctxRef.toast?.(`已保存方案「${mingCheng}」（${xuHao}）`);
            // 通知方案库刷新（库开着的话新按钮当场出现）
            document.dispatchEvent(new CustomEvent('wdjg-api-changed'));
        },
    });
}

/* ---------------- 回填 ---------------- */

function huiTian(api) {
    if (!api) return;
    if (api.wangZhi) els.url.value = api.wangZhi;
    if (api.miYao) els.key.value = api.miYao;
    if (api.moXing) xieRuMoXing(api.moXing);
}

/** 把模型名写进输入框；下拉框有同名项就选中，没有就补一项 */
function xieRuMoXing(ming) {
    els.model.value = ming;
    const opts = [...els.select.options];
    const hit = opts.find((o) => o.value === ming);
    if (hit) {
        els.select.value = ming;
    } else {
        const opt = document.createElement('option');
        opt.value = ming;
        opt.textContent = ming;
        els.select.appendChild(opt);
        els.select.value = ming;
    }
}

/* ---------------- 获取模型信息 ---------------- */

async function huoQuMoXing(btn) {
    const wangZhi = els.url.value.trim();
    if (!wangZhi) return ctxRef.toast?.('网址不能为空');
    const miYao = els.key.value.trim();

    const yuanWen = btn.textContent;
    btn.disabled = true;
    btn.textContent = '获取中…';
    try {
        const tou = { Accept: 'application/json' };
        if (miYao) tou.Authorization = 'Bearer ' + miYao;
        const res = await fetch(shengChengModelsLianJie(wangZhi), { headers: tou });
        if (!res.ok) throw new Error('服务器返回 ' + res.status);

        const shuJu = await res.json();
        let data = shuJu?.data;
        if (!Array.isArray(data)) data = shuJu?.models; // 兼容 Ollama
        if (!Array.isArray(data) || data.length === 0) throw new Error('没有可用的模型');

        const names = data
            .map((x) => (x && (x.id ?? x.name ?? x.model)) || '')
            .filter(Boolean)
            .map(String);
        if (names.length === 0) throw new Error('没有解析到模型');

        els.select.innerHTML = '';
        for (const n of names) {
            const opt = document.createElement('option');
            opt.value = n;
            opt.textContent = n;
            els.select.appendChild(opt);
        }
        els.select.value = names[0];
        els.model.value = names[0];
        ctxRef.toast?.(`获取到 ${names.length} 个模型`);
    } catch (err) {
        const msg = String(err?.message || err);
        ctxRef.toast?.(
            '获取失败：' + (/fetch|network/i.test(msg) ? '网络请求失败（可能被跨域拦截）' : msg)
        );
    } finally {
        btn.disabled = false;
        btn.textContent = yuanWen;
    }
}

/* ---------------- 测试模型 ---------------- */

async function ceShiMoXing(btn) {
    const wangZhi = els.url.value.trim();
    const miYao = els.key.value.trim();
    const moXing = els.model.value.trim();
    if (!wangZhi) return ctxRef.toast?.('网址不能为空');
    if (!moXing) return ctxRef.toast?.('请先填写模型名称（点「获取模型信息」选择，或手动输入）');

    const yuanWen = btn.textContent;
    btn.disabled = true;
    btn.textContent = '测试中…';
    try {
        const tou = { 'Content-Type': 'application/json', Accept: 'application/json' };
        if (miYao) tou.Authorization = 'Bearer ' + miYao;

        // 不设 max_tokens：思考型模型会把配额烧在思考上，content 可能为空
        const res = await fetch(shengChengChatLianJie(wangZhi), {
            method: 'POST',
            headers: tou,
            body: JSON.stringify({
                model: moXing,
                messages: [{ role: 'user', content: '你好' }],
            }),
        });

        const raw = await res.text();
        if (!res.ok) {
            throw new Error('服务器返回 ' + res.status + '：' + raw.slice(0, 120));
        }

        let shuJu;
        try {
            shuJu = JSON.parse(raw);
        } catch {
            throw new Error('返回数据格式不对：' + raw.slice(0, 120));
        }

        const choices = shuJu?.choices;
        if (!Array.isArray(choices) || choices.length === 0) {
            throw new Error('模型没有返回内容（' + raw.slice(0, 120) + '）');
        }
        const neiRong = String(choices[0]?.message?.content || '').trim();
        if (!neiRong) {
            throw new Error('模型回复为空（' + raw.slice(0, 120) + '）');
        }

        tanChuJieGuo('模型测试结果', `模型「${moXing}」回复：\n\n${neiRong}`);
    } catch (err) {
        const msg = String(err?.message || err);
        ctxRef.toast?.(
            '测试失败：' + (/fetch|network/i.test(msg) ? '网络请求失败（可能被跨域拦截）' : msg)
        );
    } finally {
        btn.disabled = false;
        btn.textContent = yuanWen;
    }
}

/* ---------------- 应用模型 ---------------- */

function yingYongMoXing() {
    const wangZhi = els.url.value.trim();
    const miYao = els.key.value.trim();
    const moXing = els.model.value.trim();
    if (!wangZhi) return ctxRef.toast?.('网址不能为空');
    if (!moXing) return ctxRef.toast?.('请先填写模型名称（点「获取模型信息」选择，或手动输入）');

    const s = ctxRef.getSettings?.();
    if (s) {
        s.api = { wangZhi, miYao, moXing };
        ctxRef.persist?.();
    }
    ctxRef.toast?.(`已应用模型「${moXing}」`);
}

/* ---------------- 小零件 ---------------- */

function shengChengModelsLianJie(wangZhi) {
    let url = wangZhi.trim().replace(/\/+$/, '');
    if (!url.endsWith('/models')) url += '/models';
    return url;
}

function shengChengChatLianJie(wangZhi) {
    let url = wangZhi.trim().replace(/\/+$/, '');
    if (!url.endsWith('/chat/completions')) url += '/chat/completions';
    return url;
}

/** 面板内的结果浮层（对应 Godot 的 AcceptDialog） */
function tanChuJieGuo(biaoTi, wenBen) {
    let mask = winEl.querySelector('.wdjg-api-result-mask');
    if (!mask) {
        mask = document.createElement('div');
        mask.className = 'wdjg-api-result-mask';
        mask.innerHTML = `
            <div class="wdjg-api-result-panel">
                <div class="wdjg-api-result-title"></div>
                <pre class="wdjg-api-result-text"></pre>
                <div class="wdjg-api-result-actions">
                    <button type="button" class="wdjg-api-btn wdjg-api-btn-gold">好的</button>
                </div>
            </div>
        `;
        winEl.querySelector('.wdjg-zoom').appendChild(mask);
        mask.querySelector('button').addEventListener('click', () => mask.classList.remove('show'));
    }
    mask.querySelector('.wdjg-api-result-title').textContent = biaoTi;
    mask.querySelector('.wdjg-api-result-text').textContent = wenBen;
    mask.classList.add('show');
}

/**
 * YuYanAPISheZhi.js — 「语言 API 设置」面板
 * 位置：插件本体/主面板/设置面板/API设置面板/语言API设置/脚本/
 * 样式：语言API设置/外观/YuYanAPISheZhi.css
 * 对应 Godot：yu_yan_api_she_zhi.tscn（+ 测试模型 / 应用选择 / 保存方案）
 *
 * 字段：网址 / 密钥 / 模型列表（点开自动拉取 + 可筛选）/ 模型名称
 * 按钮：测试模型 / 应用选择 / 保存方案 / 方案库
 * 流程：
 *   模型列表     → 点一下自动请求 {网址}/models 拉列表，选中的写进「模型名称」
 *   测试模型     → 向 {网址}/chat/completions 发「你好」，弹窗显示回复
 *   应用选择     → 弹窗选：仅应用到插件 / 替换 SillyTavern 整体 API
 *   保存方案     → 打开「保存为方案」子面板，输入名称后在 储存的语言API 里写 <名称>.json
 * 按需加载：
 *   本模块在方案库点「添加方案」/ 双击方案时动态 import；
 *   「保存方案」子面板和「应用选择」弹窗点到时才继续动态 import。
 * 关闭 / 退出：
 *   关闭按钮或主窗口关闭 → xiaoHuiYuYanAPISheZhi()：移除 DOM、解绑全局监听、卸载样式。
 */
import { faSong } from '../../../../../公共/脚本/KaiFaRiZhi.js';
import { loadCss, xieZaiCss } from '../../../../../公共/脚本/YangShiJiaZai.js';
import { jiaZaiMoKuai } from '../../../../../公共/脚本/AnXuJiaZai.js';
import { initFloatingWindow } from '../../../../../公共/脚本/ChuangKou.js';
import { zhuCeQingLi } from '../../../../../公共/脚本/ZhuTiQingLi.js';
import { tianJiaTiaoMu, KU_YU_YAN } from '../../方案库/脚本/APIDangAn.js';

const CSS_URL = new URL('../外观/YuYanAPISheZhi.css', import.meta.url).href;
const BAO_CUN_JS = new URL('../../保存方案/脚本/BaoCunFangAn.js', import.meta.url).href;
const YING_YONG_JS = new URL('../../应用选择/脚本/YingYongXuanZe.js', import.meta.url).href;

let winEl = null;
let ctrl = null;
let saveDialog = null;
let ctxRef = {};
let els = {};

/** 模型列表状态 */
let moXingLieBiao = [];
let moXingYiLaQu = false; // 当前网址+密钥是否已经拉取过
let laQuZhong = false;
let laQuCuo = '';
let guoLvCi = '';

/**
 * 打开（或重新显示）语言 API 设置面板
 * ctx: { iconUrl, toast, getSettings, persist, openApiLib }
 */
export function openYuYanAPISheZhi(ctx = {}) {
    Object.assign(ctxRef, ctx);
    if (!winEl) build();

    winEl.classList.add('open');
    ctrl?.refresh();

    // 首次打开时回填上次「应用」保存的配置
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
    loadCss(CSS_URL);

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
                    <div class="wdjg-api-combo">
                        <input type="text" class="wdjg-api-input wdjg-api-combo-input" id="wdjg-api-model-select"
                            placeholder="点击拉取模型列表" spellcheck="false" autocomplete="off">
                        <button type="button" class="wdjg-api-combo-btn" data-act="fetch" title="重新拉取模型列表">
                            <i class="fa-solid fa-rotate"></i>
                        </button>
                    </div>
                    <div class="wdjg-api-hint" id="wdjg-api-hint">点「模型列表」会自动拉取该网址下的模型</div>
                </div>
                <div class="wdjg-api-field">
                    <label class="wdjg-api-label" for="wdjg-api-model">模型名称</label>
                    <input type="text" class="wdjg-api-input" id="wdjg-api-model" placeholder="模型名称输入" spellcheck="false" autocomplete="off">
                </div>
                <div class="wdjg-api-btns wdjg-api-btns-2">
                    <button type="button" class="wdjg-api-btn" data-act="test">测试模型</button>
                    <button type="button" class="wdjg-api-btn" data-act="apply">应用选择</button>
                    <button type="button" class="wdjg-api-btn wdjg-api-btn-gold" data-act="save">保存方案</button>
                    <button type="button" class="wdjg-api-btn" data-act="lib">语言 API 库</button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(winEl);

    // 模型下拉列表挂在 body 上（position: fixed），不会被窗口的 overflow 裁掉
    const comboList = document.createElement('div');
    comboList.className = 'wdjg-api-combo-list';
    comboList.id = 'wdjg-api-combo-list';
    document.body.appendChild(comboList);

    els = {
        url: winEl.querySelector('#wdjg-api-url'),
        key: winEl.querySelector('#wdjg-api-key'),
        comboInput: winEl.querySelector('#wdjg-api-model-select'),
        comboBtn: winEl.querySelector('[data-act="fetch"]'),
        comboList,
        hint: winEl.querySelector('#wdjg-api-hint'),
        model: winEl.querySelector('#wdjg-api-model'),
    };

    // ---- 模型列表：点一下自动拉取 / 已拉取就展开 / 输入可筛选 ----
    els.comboInput.addEventListener('focus', () => {
        guoLvCi = '';
        if (moXingYiLaQu) {
            kaiQiXiaLa();
        } else if (!laQuZhong) {
            huoQuMoXing();
        }
    });
    els.comboInput.addEventListener('click', () => {
        if (moXingYiLaQu || laQuZhong) kaiQiXiaLa();
        else if (!laQuZhong) huoQuMoXing();
    });
    els.comboInput.addEventListener('input', () => {
        guoLvCi = els.comboInput.value.trim().toLowerCase();
        kaiQiXiaLa();
    });
    els.comboInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            guanBiXiaLa();
            els.comboInput.blur();
        } else if (e.key === 'Enter') {
            const first = els.comboList.querySelector('.wdjg-api-combo-item');
            if (first) first.click();
        }
    });
    els.comboBtn.addEventListener('click', (e) => {
        e.preventDefault();
        huoQuMoXing();
    });

    // 网址 / 密钥改了 → 旧列表作废
    const biaoJiGuoQi = () => {
        if (!moXingYiLaQu && !laQuCuo) return;
        moXingYiLaQu = false;
        laQuCuo = '';
        moXingLieBiao = [];
        guanBiXiaLa();
        tishi('网址或密钥改过了，点「模型列表」重新拉取', '');
    };
    els.url.addEventListener('input', biaoJiGuoQi);
    els.key.addEventListener('input', biaoJiGuoQi);

    // 点别处 / 滚动 / 窗口动过 → 收起下拉
    document.addEventListener('pointerdown', onDocPointerDown);
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    // 窗口拖动 / 缩放时收起，免得飘在原地
    winEl.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.wdjg-header') || e.target.closest('.wdjg-resize')) guanBiXiaLa();
    });

    // 按钮排
    winEl.querySelector('[data-act="close"]').addEventListener('click', xiaoHuiYuYanAPISheZhi);
    winEl.querySelector('[data-act="test"]').addEventListener('click', (e) => ceShiMoXing(e.currentTarget));
    winEl.querySelector('[data-act="apply"]').addEventListener('click', yingYongXuanZe);
    winEl.querySelector('[data-act="save"]').addEventListener('click', () => kaiQiBaoCun());
    winEl.querySelector('[data-act="lib"]').addEventListener('click', () => ctxRef.openApiLib?.('yuyan'));

    // 可拖动 / 可等比缩放的浮动小窗
    ctrl = initFloatingWindow(winEl, {
        storageKey: 'api-settings',
        baseWidth: 480,
        baseHeight: 490,
    });

    // 主窗口关闭时统一销毁本面板
    zhuCeQingLi(xiaoHuiYuYanAPISheZhi);
}

/* ---------------- 全局监听（销毁时解绑） ---------------- */

function onDocPointerDown(e) {
    if (!winEl || !winEl.classList.contains('open')) return;
    const t = e.target;
    if (t === els.comboInput || els.comboList?.contains(t) || els.comboBtn?.contains(t)) return;
    guanBiXiaLa();
}

function onScroll() {
    guanBiXiaLa();
}

function onResize() {
    guanBiXiaLa();
}

/* ---------------- 销毁 ---------------- */

/** 销毁语言 API 设置面板：移除 DOM、解绑全局监听、卸载样式、清空状态 */
export function xiaoHuiYuYanAPISheZhi() {
    document.removeEventListener('pointerdown', onDocPointerDown);
    document.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', onResize);

    saveDialog?.destroy?.();
    saveDialog = null;

    ctrl?.destroy();
    ctrl = null;

    winEl?.remove();
    winEl = null;

    // 模型下拉列表挂在 body 上，要单独移除
    els.comboList?.remove();
    els = {};

    moXingLieBiao = [];
    moXingYiLaQu = false;
    laQuZhong = false;
    laQuCuo = '';
    guoLvCi = '';

    xieZaiCss(CSS_URL);
}

/* ---------------- 保存方案子面板（按需加载） ---------------- */

async function kaiQiBaoCun() {
    if (saveDialog) {
        saveDialog.open();
        return;
    }
    try {
        const m = await jiaZaiMoKuai(BAO_CUN_JS);
        if (!winEl) return;
        saveDialog = m.mountSaveDialog(winEl.querySelector('.wdjg-zoom'), {
            onConfirm: async (mingCheng) => {
                const wangZhi = els.url.value.trim();
                const miYao = els.key.value.trim();
                const moXing = els.model.value.trim();
                if (!wangZhi) throw new Error('网址不能为空，先把网址填好');
                const cunChu = await tianJiaTiaoMu({ mingCheng, wangZhi, miYao, moXing }, KU_YU_YAN);
                ctxRef.toast?.(
                    cunChu.fuGai
                        ? `已覆盖同名方案「${mingCheng}」（${cunChu.wenJian}）`
                        : `已保存方案「${mingCheng}」（${cunChu.wenJian}）`
                );
                // 通知方案库刷新（库开着的话新按钮当场出现）
                document.dispatchEvent(new CustomEvent('wdjg-api-changed'));
            },
        });
        saveDialog.open();
    } catch (err) {
        ctxRef.toast?.('保存方案面板加载失败：' + (err?.message || err));
    }
}

/* ---------------- 回填 ---------------- */

function huiTian(api) {
    if (!api) return;
    if (api.wangZhi) els.url.value = api.wangZhi;
    if (api.miYao) els.key.value = api.miYao;
    if (api.moXing) xieRuMoXing(api.moXing);
}

/** 把模型名写进「模型名称」和「模型列表」 */
function xieRuMoXing(ming) {
    els.model.value = ming;
    els.comboInput.value = ming;
}

/* ---------------- 模型列表下拉 ---------------- */

function tishi(wenBen, zhuangTai) {
    if (!els.hint) return;
    els.hint.textContent = wenBen;
    els.hint.className = 'wdjg-api-hint' + (zhuangTai ? ' ' + zhuangTai : '');
}

function kaiQiXiaLa() {
    if (!els.comboList) return;
    const rect = els.comboInput.getBoundingClientRect();
    const kongJian = window.innerHeight - rect.bottom - 12;
    els.comboList.style.left = Math.round(rect.left) + 'px';
    els.comboList.style.top = Math.round(rect.bottom + 4) + 'px';
    els.comboList.style.width = Math.round(rect.width) + 'px';
    els.comboList.style.maxHeight = Math.max(96, Math.min(220, Math.round(kongJian))) + 'px';
    xuanRanXiaLa();
    els.comboList.classList.add('show');
}

function guanBiXiaLa() {
    els.comboList?.classList.remove('show');
}

function xuanRanXiaLa() {
    const list = els.comboList;
    if (!list) return;

    if (laQuZhong) {
        list.innerHTML = '<div class="wdjg-api-combo-tip">正在拉取模型…</div>';
        return;
    }
    if (laQuCuo) {
        list.innerHTML = `
            <div class="wdjg-api-combo-tip err">${escapeHtml(laQuCuo)}</div>
            <button type="button" class="wdjg-api-combo-retry">重试</button>
        `;
        list.querySelector('.wdjg-api-combo-retry').addEventListener('click', (e) => {
            e.stopPropagation();
            huoQuMoXing();
        });
        return;
    }
    if (!moXingLieBiao.length) {
        list.innerHTML = '<div class="wdjg-api-combo-tip">没有可选的模型，可直接在「模型名称」手动填写</div>';
        return;
    }

    const guo = guoLvCi
        ? moXingLieBiao.filter((n) => n.toLowerCase().includes(guoLvCi))
        : moXingLieBiao;
    if (!guo.length) {
        list.innerHTML = '<div class="wdjg-api-combo-tip">没有匹配的模型</div>';
        return;
    }

    list.innerHTML = '';
    const dangQian = els.model.value.trim();
    for (const n of guo) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'wdjg-api-combo-item' + (n === dangQian ? ' active' : '');
        item.textContent = n;
        item.title = n;
        item.addEventListener('click', () => {
            xieRuMoXing(n);
            guanBiXiaLa();
            tishi(`已选择模型：${n}`, 'ok');
        });
        list.appendChild(item);
    }
}

/* ---------------- 拉取模型列表 ---------------- */

async function huoQuMoXing() {
    if (laQuZhong) return;
    const wangZhi = els.url.value.trim();
    if (!wangZhi) {
        tishi('请先填写网址', 'err');
        els.url.focus();
        return;
    }
    const miYao = els.key.value.trim();

    laQuZhong = true;
    laQuCuo = '';
    moXingLieBiao = [];
    tishi('正在拉取模型…', 'loading');
    kaiQiXiaLa();

    const lianJieLieBiao = shengChengModelsLianJieLieBiao(wangZhi);
    let zuihouCuo = null;

    for (const lianJie of lianJieLieBiao) {
        try {
            const tou = { Accept: 'application/json' };
            if (miYao) tou.Authorization = 'Bearer ' + miYao;

            const res = await faSong('语言API', lianJie, { method: 'GET', headers: tou, cache: 'no-store' });
            const raw = await res.text();
            if (!res.ok) {
                const tiShi =
                    res.status === 401 || res.status === 403
                        ? '（密钥无效或没有权限）'
                        : res.status === 404
                          ? '（网址路径不对，试试在末尾加 /v1）'
                          : '';
                throw new Error(`HTTP ${res.status}${tiShi}：${raw.replace(/\s+/g, ' ').slice(0, 100)}`);
            }

            let shuJu;
            try {
                shuJu = JSON.parse(raw);
            } catch {
                throw new Error('返回的不是 JSON（可能是拦截页/错误页）：' + raw.replace(/\s+/g, ' ').slice(0, 80));
            }

            let data = shuJu?.data;
            if (!Array.isArray(data)) data = shuJu?.models; // 兼容 Ollama
            if (!Array.isArray(data)) {
                if (Array.isArray(shuJu)) data = shuJu;
                else throw new Error('返回里没有模型列表（缺少 data / models 字段）');
            }

            const names = data
                .map((x) => (x && (x.id ?? x.name ?? x.model)) || '')
                .filter(Boolean)
                .map(String);
            if (!names.length) throw new Error('模型列表是空的');

            moXingLieBiao = [...new Set(names)].sort((a, b) => a.localeCompare(b));
            moXingYiLaQu = true;
            laQuZhong = false;
            tishi(`已获取 ${moXingLieBiao.length} 个模型，点列表选择`, 'ok');
            if (els.comboInput.value.trim() === '') els.comboInput.placeholder = '输入可筛选，点击选择';
            kaiQiXiaLa();
            return;
        } catch (err) {
            zuihouCuo = err;
        }
    }

    laQuZhong = false;
    laQuCuo = cuoWenZi(zuihouCuo);
    tishi('拉取失败：' + laQuCuo, 'err');
    kaiQiXiaLa();
}

/** 把用户填的网址换算成几个可能的 /models 地址，逐个试 */
function shengChengModelsLianJieLieBiao(wangZhi) {
    let base = wangZhi.trim().replace(/\/+$/, '');
    base = base.replace(/\/chat\/completions$/i, '');
    base = base.replace(/\/models$/i, '');
    if (/\/v\d+(?:beta\d*)?$/i.test(base) || /\/api$/i.test(base)) {
        return [base + '/models'];
    }
    return [base + '/v1/models', base + '/models'];
}

function cuoWenZi(err) {
    const msg = String(err?.message || err || '未知错误');
    if (/failed to fetch|networkerror|load failed|network request failed|err_/i.test(msg)) {
        return '网络请求失败（浏览器直连被拦：跨域限制 / 网址不通 / 代理没开）';
    }
    return msg;
}

/* ---------------- 测试模型 ---------------- */

async function ceShiMoXing(btn) {
    const wangZhi = els.url.value.trim();
    const miYao = els.key.value.trim();
    const moXing = els.model.value.trim();
    if (!wangZhi) return ctxRef.toast?.('网址不能为空');
    if (!moXing) return ctxRef.toast?.('请先填写模型名称（点「模型列表」选择，或手动输入）');

    const yuanWen = btn.textContent;
    btn.disabled = true;
    btn.textContent = '测试中…';
    try {
        const tou = { 'Content-Type': 'application/json', Accept: 'application/json' };
        if (miYao) tou.Authorization = 'Bearer ' + miYao;

        // 不设 max_tokens：思考型模型会把配额烧在思考上，content 可能为空
        const res = await faSong('语言API', shengChengChatLianJie(wangZhi), {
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

/* ---------------- 应用选择 ---------------- */

async function yingYongXuanZe() {
    const wangZhi = els.url.value.trim();
    const miYao = els.key.value.trim();
    const moXing = els.model.value.trim();
    if (!wangZhi) return ctxRef.toast?.('网址不能为空');
    if (!moXing) return ctxRef.toast?.('请先填写模型名称（点「模型列表」选择，或手动输入）');

    guanBiXiaLa();
    try {
        const m = await jiaZaiMoKuai(YING_YONG_JS);
        if (!winEl) return;
        m.daKaiYingYongXuanZe(
            winEl.querySelector('.wdjg-zoom'),
            { mingCheng: moXing, wangZhi, miYao, moXing },
            ctxRef
        );
    } catch (err) {
        ctxRef.toast?.('应用选择加载失败：' + (err?.message || err));
    }
}

/* ---------------- 小零件 ---------------- */

function shengChengChatLianJie(wangZhi) {
    let url = wangZhi.trim().replace(/\/+$/, '');
    if (!url.endsWith('/chat/completions')) url += '/chat/completions';
    return url;
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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

/**
 * HuiTuAPISheZhi.js — 「绘图 API 设置」面板
 * 位置：插件本体/主面板/设置面板/API设置面板/绘图API设置/脚本/
 * 样式：绘图API设置/外观/HuiTuAPISheZhi.css
 * 比照：语言API设置/脚本/YuYanAPISheZhi.js
 *
 * 三种类型（由方案库标签页决定，打开时传入）：
 *   local 本地绘图 / relay 中转站 / official 官方
 * 字段：网址 / 密钥 / 模型列表（点开自动拉取 + 可筛选）/ 模型名称
 * 按钮：测试绘图 / 应用选择 / 保存方案 / 方案库
 * 流程：
 *   模型列表 → 点一下自动拉取（本地先试 SD WebUI，再试 OpenAI 兼容）
 *   测试绘图 → 发一张测试图，弹窗显示图片预览
 *   应用选择 → 弹窗：仅用于插件（存 settings.huiTuApi）
 *   保存方案 → 复用「保存方案」子面板，写进 HuiTuAPI001.md …（带「类型:」字段）
 * 关闭 / 退出：
 *   关闭按钮或主窗口关闭 → xiaoHuiHuiTuAPISheZhi()：移除 DOM、解绑全局监听、卸载样式。
 */
import { loadCss, xieZaiCss } from '../../../../../公共/脚本/YangShiJiaZai.js';
import { jiaZaiMoKuai } from '../../../../../公共/脚本/AnXuJiaZai.js';
import { initFloatingWindow } from '../../../../../公共/脚本/ChuangKou.js';
import { zhuCeQingLi } from '../../../../../公共/脚本/ZhuTiQingLi.js';
import { tianJiaTiaoMu, HUI_TU_QIAN_ZHUI } from '../../方案库/脚本/APIDangAn.js';
import { LEI_XING, leiXingId, huoQuHuiTuMoXing, ceShiHuiTu as qingQiuCeShi } from './HuiTuQingQiu.js';

const CSS_URL = new URL('../外观/HuiTuAPISheZhi.css', import.meta.url).href;
const BAO_CUN_JS = new URL('../../保存方案/脚本/BaoCunFangAn.js', import.meta.url).href;
const YING_YONG_JS = new URL('./HuiTuYingYong.js', import.meta.url).href;

/** 每种类型的界面文案 */
const LEI_XING_WEN_AN = {
    local: {
        urlPh: 'http://127.0.0.1:7860（SD WebUI）或 http://127.0.0.1:8188（ComfyUI）',
        keyPh: '本地一般不用填',
        modelPh: '如 v1-5-pruned.safetensors',
        hint: '点「模型列表」会自动拉取本地模型（SD WebUI / OpenAI 兼容网关）',
    },
    relay: {
        urlPh: 'https://你的中转站地址/v1',
        keyPh: '密钥输入',
        modelPh: '如 gpt-image-2',
        hint: '点「模型列表」会自动拉取该网址下的模型',
    },
    official: {
        urlPh: '留空 = https://api.openai.com/v1',
        keyPh: 'sk-…（官方必填）',
        modelPh: '如 gpt-image-1 / dall-e-3',
        hint: '点「模型列表」会自动拉取官方模型；留空网址默认走 api.openai.com',
    },
};

let winEl = null;
let ctrl = null;
let saveDialog = null;
let ctxRef = {};
let els = {};
let leiXingRef = 'local';

/** 模型列表状态 */
let moXingLieBiao = [];
let moXingYiLaQu = false;
let laQuZhong = false;
let laQuCuo = '';
let guoLvCi = '';

/**
 * 打开（或重新显示）绘图 API 设置面板
 * @param {object} ctx  { iconUrl, toast, getSettings, persist, openApiLib }
 * @param {string} leiXing  'local' | 'relay' | 'official'（也接受中文名）
 */
export function openHuiTuAPISheZhi(ctx = {}, leiXing = 'local') {
    Object.assign(ctxRef, ctx);
    const id = LEI_XING[leiXing] ? leiXing : leiXingId(leiXing) || 'local';

    if (!winEl) {
        leiXingRef = id;
        build();
    } else if (id !== leiXingRef) {
        // 面板开着时从另一个标签再打开：切类型并清空输入，免得把上一类的配置带过来
        leiXingRef = id;
        qingKongShuRu();
    }

    yingYongLeiXing();
    winEl.classList.add('open');
    ctrl?.refresh();

    // 首次打开且输入全空：回填上次「应用」保存的绘图配置（类型一致才回填）
    const api = ctxRef.getSettings?.()?.huiTuApi;
    if (api && (!api.leiXing || api.leiXing === LEI_XING[leiXingRef]) && !els.url.value && !els.key.value && !els.model.value) {
        huiTian(api);
    }
}

/** 把方案库双击的方案填进输入框（面板没开会先打开） */
export function tianChongHuiTuPeiZhi(tiao) {
    if (!tiao) return;
    const id = leiXingId(tiao.leiXing) || 'local';
    openHuiTuAPISheZhi(ctxRef, id);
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
    winEl.id = 'wdjg-ht-set-win';
    winEl.className = 'wdjg-window wdjg-ht-win';
    winEl.setAttribute('role', 'dialog');
    winEl.setAttribute('aria-label', '绘图 API 设置');
    winEl.innerHTML = `
        <div class="wdjg-zoom">
            <header class="wdjg-header" data-window-drag>
                <div class="wdjg-header-left">
                    <div class="wdjg-logo"><img src="${ctxRef.iconUrl || ''}" alt="" draggable="false"></div>
                    <div class="wdjg-title-wrap">
                        <div class="wdjg-title">绘图 API 设置</div>
                        <div class="wdjg-subtitle" id="wdjg-ht-sub">本地绘图 · 网址 · 密钥 · 模型</div>
                    </div>
                </div>
                <div class="wdjg-header-actions">
                    <button type="button" class="wdjg-ht-icon-btn" data-act="close" title="关闭">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            </header>
            <div class="wdjg-body wdjg-ht-body">
                <div class="wdjg-ht-field">
                    <label class="wdjg-ht-label" for="wdjg-ht-url">网址</label>
                    <input type="text" class="wdjg-ht-input" id="wdjg-ht-url" placeholder="网址输入" spellcheck="false" autocomplete="off">
                </div>
                <div class="wdjg-ht-field">
                    <label class="wdjg-ht-label" for="wdjg-ht-key">密钥</label>
                    <input type="password" class="wdjg-ht-input" id="wdjg-ht-key" placeholder="密钥输入" spellcheck="false" autocomplete="off">
                </div>
                <div class="wdjg-ht-field">
                    <label class="wdjg-ht-label" for="wdjg-ht-model-select">模型列表</label>
                    <div class="wdjg-ht-combo">
                        <input type="text" class="wdjg-ht-input wdjg-ht-combo-input" id="wdjg-ht-model-select"
                            placeholder="点击拉取模型列表" spellcheck="false" autocomplete="off">
                        <button type="button" class="wdjg-ht-combo-btn" data-act="fetch" title="重新拉取模型列表">
                            <i class="fa-solid fa-rotate"></i>
                        </button>
                    </div>
                    <div class="wdjg-ht-hint" id="wdjg-ht-hint">点「模型列表」会自动拉取该网址下的模型</div>
                </div>
                <div class="wdjg-ht-field">
                    <label class="wdjg-ht-label" for="wdjg-ht-model">模型名称</label>
                    <input type="text" class="wdjg-ht-input" id="wdjg-ht-model" placeholder="模型名称输入" spellcheck="false" autocomplete="off">
                </div>
                <div class="wdjg-ht-btns wdjg-ht-btns-2">
                    <button type="button" class="wdjg-ht-btn" data-act="test">测试绘图</button>
                    <button type="button" class="wdjg-ht-btn" data-act="apply">应用选择</button>
                    <button type="button" class="wdjg-ht-btn wdjg-ht-btn-gold" data-act="save">保存方案</button>
                    <button type="button" class="wdjg-ht-btn" data-act="lib">绘图 API 库</button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(winEl);

    // 模型下拉列表挂在 body 上（position: fixed），不会被窗口的 overflow 裁掉
    const comboList = document.createElement('div');
    comboList.className = 'wdjg-ht-combo-list';
    comboList.id = 'wdjg-ht-combo-list';
    document.body.appendChild(comboList);

    els = {
        sub: winEl.querySelector('#wdjg-ht-sub'),
        url: winEl.querySelector('#wdjg-ht-url'),
        key: winEl.querySelector('#wdjg-ht-key'),
        comboInput: winEl.querySelector('#wdjg-ht-model-select'),
        comboBtn: winEl.querySelector('[data-act="fetch"]'),
        comboList,
        hint: winEl.querySelector('#wdjg-ht-hint'),
        model: winEl.querySelector('#wdjg-ht-model'),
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
            const first = els.comboList.querySelector('.wdjg-ht-combo-item');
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
    winEl.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.wdjg-header') || e.target.closest('.wdjg-resize')) guanBiXiaLa();
    });

    // 按钮排
    winEl.querySelector('[data-act="close"]').addEventListener('click', xiaoHuiHuiTuAPISheZhi);
    winEl.querySelector('[data-act="test"]').addEventListener('click', (e) => ceShiHuiTu(e.currentTarget));
    winEl.querySelector('[data-act="apply"]').addEventListener('click', yingYongXuanZe);
    winEl.querySelector('[data-act="save"]').addEventListener('click', () => kaiQiBaoCun());
    winEl.querySelector('[data-act="lib"]').addEventListener('click', () => ctxRef.openApiLib?.(leiXingRef));

    // 可拖动 / 可等比缩放的浮动小窗
    ctrl = initFloatingWindow(winEl, {
        storageKey: 'huitu-settings',
        baseWidth: 480,
        baseHeight: 490,
    });

    // 主窗口关闭时统一销毁本面板
    zhuCeQingLi(xiaoHuiHuiTuAPISheZhi);
}

/* ---------------- 类型切换（更新文案） ---------------- */

function yingYongLeiXing() {
    if (!winEl || !els.url) return;
    const wa = LEI_XING_WEN_AN[leiXingRef] || LEI_XING_WEN_AN.local;
    const ming = LEI_XING[leiXingRef] || '本地绘图';

    if (els.sub) els.sub.textContent = `${ming} · 网址 · 密钥 · 模型`;
    els.url.placeholder = wa.urlPh;
    els.key.placeholder = wa.keyPh;
    els.model.placeholder = wa.modelPh;
    tishi(wa.hint, '');
}

function qingKongShuRu() {
    if (!els.url) return;
    els.url.value = '';
    els.key.value = '';
    els.model.value = '';
    els.comboInput.value = '';
    moXingLieBiao = [];
    moXingYiLaQu = false;
    laQuCuo = '';
    guanBiXiaLa();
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

/** 销毁绘图 API 设置面板：移除 DOM、解绑全局监听、卸载样式、清空状态 */
export function xiaoHuiHuiTuAPISheZhi() {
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
                const xuHao = await tianJiaTiaoMu(
                    { mingCheng, leiXing: LEI_XING[leiXingRef], wangZhi, miYao, moXing },
                    HUI_TU_QIAN_ZHUI
                );
                ctxRef.toast?.(`已保存绘图方案「${mingCheng}」（${xuHao}）`);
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
    els.hint.className = 'wdjg-ht-hint' + (zhuangTai ? ' ' + zhuangTai : '');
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
        list.innerHTML = '<div class="wdjg-ht-combo-tip">正在拉取模型…</div>';
        return;
    }
    if (laQuCuo) {
        list.innerHTML = `
            <div class="wdjg-ht-combo-tip err">${escapeHtml(laQuCuo)}</div>
            <button type="button" class="wdjg-ht-combo-retry">重试</button>
        `;
        list.querySelector('.wdjg-ht-combo-retry').addEventListener('click', (e) => {
            e.stopPropagation();
            huoQuMoXing();
        });
        return;
    }
    if (!moXingLieBiao.length) {
        list.innerHTML = '<div class="wdjg-ht-combo-tip">没有可选的模型，可直接在「模型名称」手动填写</div>';
        return;
    }

    const guo = guoLvCi ? moXingLieBiao.filter((n) => n.toLowerCase().includes(guoLvCi)) : moXingLieBiao;
    if (!guo.length) {
        list.innerHTML = '<div class="wdjg-ht-combo-tip">没有匹配的模型</div>';
        return;
    }

    list.innerHTML = '';
    const dangQian = els.model.value.trim();
    for (const n of guo) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'wdjg-ht-combo-item' + (n === dangQian ? ' active' : '');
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
    if (!wangZhi && leiXingRef !== 'official') {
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

    try {
        const names = await huoQuHuiTuMoXing({ leiXing: leiXingRef, wangZhi, miYao });
        if (!els.comboList) return; // 面板在拉取期间被关了
        moXingLieBiao = names;
        moXingYiLaQu = true;
        laQuZhong = false;
        tishi(`已获取 ${moXingLieBiao.length} 个模型，点列表选择`, 'ok');
        if (els.comboInput.value.trim() === '') els.comboInput.placeholder = '输入可筛选，点击选择';
        kaiQiXiaLa();
    } catch (err) {
        if (!els.comboList) return;
        laQuZhong = false;
        laQuCuo = cuoWenZi(err);
        tishi('拉取失败：' + laQuCuo, 'err');
        kaiQiXiaLa();
    }
}

function cuoWenZi(err) {
    const msg = String(err?.message || err || '未知错误');
    if (/failed to fetch|networkerror|load failed|network request failed|err_/i.test(msg)) {
        return '网络请求失败（浏览器直连被拦：跨域限制 / 网址不通 / 代理没开）';
    }
    return msg;
}

/* ---------------- 测试绘图 ---------------- */

async function ceShiHuiTu(btn) {
    const wangZhi = els.url.value.trim();
    const miYao = els.key.value.trim();
    const moXing = els.model.value.trim();
    if (!wangZhi && leiXingRef !== 'official') return ctxRef.toast?.('网址不能为空');
    if (leiXingRef === 'official' && !miYao) return ctxRef.toast?.('官方接口必须填写密钥');
    if (leiXingRef !== 'local' && !moXing) return ctxRef.toast?.('请先填写模型名称（点「模型列表」选择，或手动输入）');

    const yuanWen = btn.textContent;
    btn.disabled = true;
    btn.textContent = '绘图测试中…';
    try {
        const r = await qingQiuCeShi({ leiXing: leiXingRef, wangZhi, miYao, moXing });
        const moShiWen = r.moShi === 'sdwebui' ? 'SD WebUI' : 'OpenAI 兼容';
        tanChuJieGuo(
            '绘图测试结果',
            `接口：${moShiWen}\n模型：${moXing || '（未填）'}\n类型：${LEI_XING[leiXingRef]}\n图片已返回，见下方预览`,
            r.tuUrl
        );
    } catch (err) {
        const msg = String(err?.message || err);
        ctxRef.toast?.('测试失败：' + (/fetch|network/i.test(msg) ? '网络请求失败（可能被跨域拦截）' : msg));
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
    if (!wangZhi && leiXingRef !== 'official') return ctxRef.toast?.('网址不能为空');
    if (leiXingRef === 'official' && !miYao) return ctxRef.toast?.('官方接口必须填写密钥');
    if (leiXingRef !== 'local' && !moXing) return ctxRef.toast?.('请先填写模型名称（点「模型列表」选择，或手动输入）');

    guanBiXiaLa();
    try {
        const m = await jiaZaiMoKuai(YING_YONG_JS);
        if (!winEl) return;
        m.daKaiHuiTuYingYong(
            winEl.querySelector('.wdjg-zoom'),
            {
                leiXing: LEI_XING[leiXingRef],
                mingCheng: moXing || LEI_XING[leiXingRef],
                wangZhi,
                miYao,
                moXing,
            },
            ctxRef
        );
    } catch (err) {
        ctxRef.toast?.('应用选择加载失败：' + (err?.message || err));
    }
}

/* ---------------- 小零件 ---------------- */

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** 面板内的结果浮层（文字 + 图片预览） */
function tanChuJieGuo(biaoTi, wenBen, tuUrl) {
    let mask = winEl.querySelector('.wdjg-ht-result-mask');
    if (!mask) {
        mask = document.createElement('div');
        mask.className = 'wdjg-ht-result-mask';
        mask.innerHTML = `
            <div class="wdjg-ht-result-panel">
                <div class="wdjg-ht-result-title"></div>
                <pre class="wdjg-ht-result-text"></pre>
                <div class="wdjg-ht-result-img-wrap"><img class="wdjg-ht-result-img" alt="测试图"></div>
                <div class="wdjg-ht-result-actions">
                    <button type="button" class="wdjg-ht-btn wdjg-ht-btn-gold">好的</button>
                </div>
            </div>
        `;
        winEl.querySelector('.wdjg-zoom').appendChild(mask);
        mask.querySelector('button').addEventListener('click', () => mask.classList.remove('show'));
    }
    mask.querySelector('.wdjg-ht-result-title').textContent = biaoTi;
    mask.querySelector('.wdjg-ht-result-text').textContent = wenBen;
    const imgWrap = mask.querySelector('.wdjg-ht-result-img-wrap');
    const img = mask.querySelector('.wdjg-ht-result-img');
    if (tuUrl) {
        img.src = tuUrl;
        imgWrap.style.display = 'flex';
    } else {
        img.removeAttribute('src');
        imgWrap.style.display = 'none';
    }
    mask.classList.add('show');
}

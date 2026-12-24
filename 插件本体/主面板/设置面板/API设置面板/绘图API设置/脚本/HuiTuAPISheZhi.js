/**
 * HuiTuAPISheZhi.js — 绘图 API 设置面板
 * 位置：插件本体/主面板/设置面板/API设置面板/绘图API设置/脚本/
 * 样式：绘图API设置/外观/HuiTuAPISheZhi.css
 * 比照：语言API设置/脚本/YuYanAPISheZhi.js
 *
 * 三种类型（由方案库标签页决定，打开时传入），窗口标题直接显示类型名：
 *   local 本地绘图 → 标题「本地绘图」，顶部三个标签页：ComfyUI / SD WebUI / 其他
 *                    本地不需要密钥（不显示密钥输入框）
 *                    · ComfyUI：多一行「工作流」，可导入 ComfyUI「Save (API Format)」导出的 JSON；
 *                      不导入就用内置默认工作流；生图走 /prompt → /history → /view
 *                    · SD WebUI：走 /sdapi/v1/txt2img
 *                    · 其他：本地 OpenAI 兼容网关（/v1/images/generations）
 *   relay 中转站   → 标题「中转站」，字段：网址 / 密钥 / 模型列表 / 模型名称
 *   official 官方  → 标题「官方」，字段：网址 / 密钥 / 模型列表 / 模型名称
 * 按钮：测试绘图 / 应用选择 / 保存方案 / 绘图 API 库
 * 流程：
 *   模型列表 → 点一下自动拉取（按类型 / 本地后端）
 *   测试绘图 → 发一张测试图，弹窗显示图片预览
 *   应用选择 → 弹窗：仅用于插件（存 settings.huiTuApi）
 *   保存方案 → 复用「保存方案」子面板，写进 HuiTuAPI001.md …（带「类型:」「后端:」「工作流:」字段）
 * 关闭 / 退出：
 *   关闭按钮或主窗口关闭 → xiaoHuiHuiTuAPISheZhi()：移除 DOM、解绑全局监听、卸载样式。
 */
import { loadCss, xieZaiCss } from '../../../../../公共/脚本/YangShiJiaZai.js';
import { jiaZaiMoKuai } from '../../../../../公共/脚本/AnXuJiaZai.js';
import { initFloatingWindow } from '../../../../../公共/脚本/ChuangKou.js';
import { zhuCeQingLi } from '../../../../../公共/脚本/ZhuTiQingLi.js';
import { tianJiaTiaoMu, HUI_TU_QIAN_ZHUI } from '../../方案库/脚本/APIDangAn.js';
import {
    LEI_XING,
    HOU_DUAN,
    leiXingId,
    houDuanId,
    huoQuHuiTuMoXing,
    ceShiHuiTu as qingQiuCeShi,
} from './HuiTuQingQiu.js';
import { jieXiGongZuoLiu, xuLieHuaGongZuoLiu } from './GongZuoLiu.js';

const CSS_URL = new URL('../外观/HuiTuAPISheZhi.css', import.meta.url).href;
const BAO_CUN_JS = new URL('../../保存方案/脚本/BaoCunFangAn.js', import.meta.url).href;
const YING_YONG_JS = new URL('./HuiTuYingYong.js', import.meta.url).href;

/** 中转站 / 官方的界面文案（本地三种后端在 HOU_DUAN_WEN_AN） */
const LEI_XING_WEN_AN = {
    relay: {
        sub: '中转站 · 网址 · 密钥 · 模型',
        urlPh: 'https://你的中转站地址/v1',
        keyPh: '密钥输入',
        modelPh: '如 gpt-image-2',
        hint: '点「模型列表」会自动拉取该网址下的模型',
    },
    official: {
        sub: '官方 · 网址 · 密钥 · 模型',
        urlPh: '留空 = https://api.openai.com/v1',
        keyPh: 'sk-…（官方必填）',
        modelPh: '如 gpt-image-1 / dall-e-3',
        hint: '点「模型列表」会自动拉取官方模型；留空网址默认走 api.openai.com',
    },
};

/** 本地绘图的三个后端标签页 */
const HOU_DUAN_AN_NIU = [
    { id: 'comfyui', wen: 'ComfyUI' },
    { id: 'sdwebui', wen: 'SD WebUI' },
    { id: 'other', wen: '其他' },
];

/** 本地绘图每种后端的界面文案 */
const HOU_DUAN_WEN_AN = {
    comfyui: {
        sub: 'ComfyUI · 网址 · 模型 · 工作流',
        urlPh: 'http://127.0.0.1:8188',
        modelPh: '如 v1-5-pruned-emaonly.ckpt',
        hint: '点「模型列表」拉取 ComfyUI 的 checkpoint；不导入工作流时用内置默认工作流',
    },
    sdwebui: {
        sub: 'SD WebUI · 网址 · 模型',
        urlPh: 'http://127.0.0.1:7860',
        modelPh: '如 v1-5-pruned.safetensors',
        hint: '点「模型列表」拉取 SD WebUI 的模型；模型可不填，用 WebUI 当前的模型',
    },
    other: {
        sub: '其他 · 网址 · 模型',
        urlPh: 'http://127.0.0.1:8000/v1（OpenAI 兼容网关）',
        modelPh: '如 gpt-image-1',
        hint: '按 OpenAI 兼容接口（/v1/images/generations）调用本地网关',
    },
};

let winEl = null;
let ctrl = null;
let saveDialog = null;
let ctxRef = {};
let els = {};
let leiXingRef = 'local';
let houDuanRef = 'comfyui';
/** 当前导入的 ComfyUI 工作流：{ mingCheng, gongZuoLiu, jieDianShu, tiShiJieDian, moXingJieDian, youZhanWeiFu } | null */
let gongZuoLiuRef = null;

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
    if (
        api &&
        (!api.leiXing || api.leiXing === LEI_XING[leiXingRef]) &&
        !els.url.value &&
        !els.key.value &&
        !els.model.value &&
        !gongZuoLiuRef
    ) {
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
        // 旧的本地方案没有「后端:」字段 → 归到 SD WebUI（旧逻辑就是 SD WebUI / OpenAI 兼容）
        houDuan: tiao.houDuan || (id === 'local' ? 'sdwebui' : ''),
        gongZuoLiu: tiao.gongZuoLiu || '',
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
                        <div class="wdjg-title" id="wdjg-ht-title">本地绘图</div>
                        <div class="wdjg-subtitle" id="wdjg-ht-sub">ComfyUI · 网址 · 模型 · 工作流</div>
                    </div>
                </div>
                <div class="wdjg-header-actions">
                    <button type="button" class="wdjg-ht-icon-btn" data-act="close" title="关闭">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            </header>
            <div class="wdjg-ht-tabs" id="wdjg-ht-tabs" role="tablist">
                ${HOU_DUAN_AN_NIU.map(
                    (t) =>
                        `<button type="button" class="wdjg-ht-tab" role="tab" data-hd="${t.id}">${t.wen}</button>`
                ).join('')}
            </div>
            <div class="wdjg-body wdjg-ht-body">
                <div class="wdjg-ht-field">
                    <label class="wdjg-ht-label" for="wdjg-ht-url">网址</label>
                    <input type="text" class="wdjg-ht-input" id="wdjg-ht-url" placeholder="网址输入" spellcheck="false" autocomplete="off">
                </div>
                <div class="wdjg-ht-field" id="wdjg-ht-key-field">
                    <label class="wdjg-ht-label" for="wdjg-ht-key">密钥</label>
                    <input type="password" class="wdjg-ht-input" id="wdjg-ht-key" placeholder="密钥输入" spellcheck="false" autocomplete="off">
                </div>
                <div class="wdjg-ht-field" id="wdjg-ht-wf-field">
                    <div class="wdjg-ht-label">工作流</div>
                    <div class="wdjg-ht-wf-row">
                        <div class="wdjg-ht-wf-info" id="wdjg-ht-wf-info">未导入 · 使用内置默认工作流</div>
                        <button type="button" class="wdjg-ht-wf-btn" data-act="import-wf" title="导入 ComfyUI「Save (API Format)」导出的工作流 JSON">
                            <i class="fa-solid fa-file-import"></i>&nbsp;导入工作流
                        </button>
                    </div>
                    <div class="wdjg-ht-hint" id="wdjg-ht-wf-hint">在 ComfyUI 里用「Save (API Format)」导出 JSON 后导入</div>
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
                    <div class="wdjg-ht-hint" id="wdjg-ht-hint">点「模型列表」会自动拉取模型</div>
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
            <input type="file" id="wdjg-ht-wf-file" accept=".json,application/json" hidden>
        </div>
    `;
    document.body.appendChild(winEl);

    // 模型下拉列表挂在 body 上（position: fixed），不会被窗口的 overflow 裁掉
    const comboList = document.createElement('div');
    comboList.className = 'wdjg-ht-combo-list';
    comboList.id = 'wdjg-ht-combo-list';
    document.body.appendChild(comboList);

    els = {
        title: winEl.querySelector('#wdjg-ht-title'),
        sub: winEl.querySelector('#wdjg-ht-sub'),
        tabs: winEl.querySelector('#wdjg-ht-tabs'),
        url: winEl.querySelector('#wdjg-ht-url'),
        key: winEl.querySelector('#wdjg-ht-key'),
        keyField: winEl.querySelector('#wdjg-ht-key-field'),
        wfField: winEl.querySelector('#wdjg-ht-wf-field'),
        wfInfo: winEl.querySelector('#wdjg-ht-wf-info'),
        wfHint: winEl.querySelector('#wdjg-ht-wf-hint'),
        wfBtn: winEl.querySelector('[data-act="import-wf"]'),
        wfFile: winEl.querySelector('#wdjg-ht-wf-file'),
        comboInput: winEl.querySelector('#wdjg-ht-model-select'),
        comboBtn: winEl.querySelector('[data-act="fetch"]'),
        comboList,
        hint: winEl.querySelector('#wdjg-ht-hint'),
        model: winEl.querySelector('#wdjg-ht-model'),
    };

    // ---- 本地后端标签页：ComfyUI / SD WebUI / 其他 ----
    els.tabs.addEventListener('click', (e) => {
        const btn = e.target.closest('.wdjg-ht-tab');
        if (btn) qieHuanHouDuan(btn.dataset.hd);
    });

    // ---- 导入 ComfyUI 工作流 ----
    els.wfBtn.addEventListener('click', () => {
        els.wfFile.value = '';
        els.wfFile.click();
    });
    els.wfFile.addEventListener('change', onWenJianXuanZe);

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
        moXingLieBiao = [];
        moXingYiLaQu = false;
        laQuCuo = '';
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

    // 可拖动 / 可等比缩放的浮动小窗（比原来高一点，容得下标签栏和工作流行）
    ctrl = initFloatingWindow(winEl, {
        storageKey: 'huitu-settings',
        baseWidth: 480,
        baseHeight: 560,
    });

    // 主窗口关闭时统一销毁本面板
    zhuCeQingLi(xiaoHuiHuiTuAPISheZhi);
}

/* ---------------- 类型 / 后端切换（更新界面） ---------------- */

function yingYongLeiXing() {
    if (!winEl || !els.url) return;
    const isLocal = leiXingRef === 'local';
    const ming = LEI_XING[leiXingRef] || '本地绘图';

    if (els.title) els.title.textContent = ming;
    winEl.setAttribute('aria-label', ming);

    // 标签栏只在本地绘图显示
    els.tabs.classList.toggle('wdjg-ht-hidden', !isLocal);
    // 密钥：本地绘图不需要，直接不显示
    els.keyField.classList.toggle('wdjg-ht-hidden', isLocal);
    // 工作流：只有本地 ComfyUI 才有
    els.wfField.classList.toggle('wdjg-ht-hidden', !(isLocal && houDuanRef === 'comfyui'));

    if (isLocal) {
        const wa = HOU_DUAN_WEN_AN[houDuanRef] || HOU_DUAN_WEN_AN.comfyui;
        els.sub.textContent = wa.sub;
        els.url.placeholder = wa.urlPh;
        els.model.placeholder = wa.modelPh;
        tishi(wa.hint, '');
        gengXinHdBiaoQian();
    } else {
        const wa = LEI_XING_WEN_AN[leiXingRef] || LEI_XING_WEN_AN.relay;
        els.sub.textContent = wa.sub;
        els.url.placeholder = wa.urlPh;
        els.key.placeholder = wa.keyPh;
        els.model.placeholder = wa.modelPh;
        tishi(wa.hint, '');
    }
}

/** 高亮当前本地后端标签 */
function gengXinHdBiaoQian() {
    if (!els.tabs) return;
    els.tabs.querySelectorAll('.wdjg-ht-tab').forEach((btn) => {
        const active = btn.dataset.hd === houDuanRef;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
}

function qieHuanHouDuan(id) {
    if (!HOU_DUAN[id] || id === houDuanRef) return;
    houDuanRef = id;
    // 换了后端，模型列表来源不同：旧列表作废
    moXingLieBiao = [];
    moXingYiLaQu = false;
    laQuCuo = '';
    guanBiXiaLa();
    yingYongLeiXing();
    gengXinGongZuoLiuXianShi();
}

function qingKongShuRu() {
    if (!els.url) return;
    els.url.value = '';
    els.key.value = '';
    els.model.value = '';
    els.comboInput.value = '';
    gongZuoLiuRef = null;
    moXingLieBiao = [];
    moXingYiLaQu = false;
    laQuCuo = '';
    guanBiXiaLa();
    gengXinGongZuoLiuXianShi();
}

/* ---------------- ComfyUI 工作流 ---------------- */

function gengXinGongZuoLiuXianShi() {
    if (!els.wfInfo) return;
    if (!gongZuoLiuRef) {
        els.wfInfo.textContent = '未导入 · 使用内置默认工作流';
        els.wfInfo.className = 'wdjg-ht-wf-info';
        els.wfHint.textContent = '在 ComfyUI 里用「Save (API Format)」导出 JSON 后点右边导入；不导入也能直接用默认工作流';
        return;
    }
    const g = gongZuoLiuRef;
    let tishiWen = '未找到提示词节点';
    if (g.tiShiJieDian?.length) {
        tishiWen = g.youZhanWeiFu ? '用 {{prompt}} 占位符' : `提示词节点 #${g.tiShiJieDian[0]}`;
    }
    els.wfInfo.textContent = `已导入：${g.mingCheng} · ${g.jieDianShu} 个节点 · ${tishiWen}`;
    els.wfInfo.className = 'wdjg-ht-wf-info ok';
    els.wfHint.textContent = '生图时会把「模型名称」填进 Checkpoint 节点、把提示词填进提示词节点';
}

async function onWenJianXuanZe(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
        const wenBen = await file.text();
        const jieGuo = jieXiGongZuoLiu(wenBen);
        gongZuoLiuRef = { mingCheng: file.name, ...jieGuo };
        gengXinGongZuoLiuXianShi();
        ctxRef.toast?.(`已导入工作流「${file.name}」（${jieGuo.jieDianShu} 个节点）`);
    } catch (err) {
        ctxRef.toast?.('导入失败：' + (err?.message || err));
    }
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

    gongZuoLiuRef = null;
    houDuanRef = 'comfyui';
    moXingLieBiao = [];
    moXingYiLaQu = false;
    laQuZhong = false;
    laQuCuo = '';
    guoLvCi = '';

    xieZaiCss(CSS_URL);
}

/* ---------------- 当前输入整理 ---------------- */

/** 当前输入 → 统一配置（本地绘图强制空密钥、带上后端与工作流） */
function dangQianPeiZhi() {
    const wangZhi = els.url.value.trim();
    const miYao = leiXingRef === 'local' ? '' : els.key.value.trim();
    const moXing = els.model.value.trim();
    const houDuan = leiXingRef === 'local' ? houDuanRef : '';
    const gongZuoLiu = leiXingRef === 'local' && houDuanRef === 'comfyui' && gongZuoLiuRef ? gongZuoLiuRef.gongZuoLiu : null;
    return { wangZhi, miYao, moXing, houDuan, gongZuoLiu };
}

/** 校验输入，返回错误文案（空串 = 通过） */
function jiaoYan() {
    const wangZhi = els.url.value.trim();
    const miYao = els.key.value.trim();
    const moXing = els.model.value.trim();
    if (!wangZhi && leiXingRef !== 'official') return '网址不能为空';
    if (leiXingRef === 'official' && !miYao) return '官方接口必须填写密钥';
    if (leiXingRef !== 'local' && !moXing) return '请先填写模型名称（点「模型列表」选择，或手动输入）';
    if (leiXingRef === 'local' && houDuanRef === 'comfyui' && !moXing && !gongZuoLiuRef) {
        return '请填写模型名称，或先导入 ComfyUI 工作流';
    }
    return '';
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
                const p = dangQianPeiZhi();
                if (!p.wangZhi) throw new Error('网址不能为空，先把网址填好');
                const xuHao = await tianJiaTiaoMu(
                    {
                        mingCheng,
                        leiXing: LEI_XING[leiXingRef],
                        houDuan: p.houDuan ? HOU_DUAN[p.houDuan] : '',
                        wangZhi: p.wangZhi,
                        miYao: p.miYao,
                        moXing: p.moXing,
                        gongZuoLiu: p.gongZuoLiu ? xuLieHuaGongZuoLiu(p.gongZuoLiu) : '',
                    },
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
    if (leiXingRef === 'local') {
        const hd = houDuanId(api.houDuan);
        if (hd) houDuanRef = hd;
    }
    gongZuoLiuRef = null;
    if (api.gongZuoLiu) {
        try {
            const jie = jieXiGongZuoLiu(typeof api.gongZuoLiu === 'string' ? api.gongZuoLiu : JSON.stringify(api.gongZuoLiu));
            gongZuoLiuRef = { mingCheng: '方案自带的工作流', ...jie };
        } catch {
            gongZuoLiuRef = null;
            ctxRef.toast?.('方案里的工作流解析失败，已忽略');
        }
    }
    if (api.wangZhi) els.url.value = api.wangZhi;
    if (api.miYao) els.key.value = api.miYao;
    if (api.moXing) xieRuMoXing(api.moXing);
    yingYongLeiXing();
    gengXinGongZuoLiuXianShi();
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
    const miYao = leiXingRef === 'local' ? '' : els.key.value.trim();

    laQuZhong = true;
    laQuCuo = '';
    moXingLieBiao = [];
    tishi('正在拉取模型…', 'loading');
    kaiQiXiaLa();

    try {
        const names = await huoQuHuiTuMoXing({
            leiXing: leiXingRef,
            houDuan: leiXingRef === 'local' ? houDuanRef : '',
            wangZhi,
            miYao,
        });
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
    const cuo = jiaoYan();
    if (cuo) return ctxRef.toast?.(cuo);

    const p = dangQianPeiZhi();
    const yuanWen = btn.textContent;
    btn.disabled = true;
    btn.textContent = '绘图测试中…';
    try {
        const r = await qingQiuCeShi({
            leiXing: leiXingRef,
            houDuan: p.houDuan,
            wangZhi: p.wangZhi,
            miYao: p.miYao,
            moXing: p.moXing,
            gongZuoLiu: p.gongZuoLiu,
        });
        const moShiWen = r.moShi === 'comfyui' ? 'ComfyUI' : r.moShi === 'sdwebui' ? 'SD WebUI' : 'OpenAI 兼容';
        const leiXingWen = p.houDuan ? `${LEI_XING[leiXingRef]} · ${HOU_DUAN[p.houDuan]}` : LEI_XING[leiXingRef];
        tanChuJieGuo(
            '绘图测试结果',
            `接口：${moShiWen}\n模型：${p.moXing || '（未填）'}\n类型：${leiXingWen}\n图片已返回，见下方预览`,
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
    const cuo = jiaoYan();
    if (cuo) return ctxRef.toast?.(cuo);

    const p = dangQianPeiZhi();
    guanBiXiaLa();
    try {
        const m = await jiaZaiMoKuai(YING_YONG_JS);
        if (!winEl) return;
        m.daKaiHuiTuYingYong(
            winEl.querySelector('.wdjg-zoom'),
            {
                leiXing: LEI_XING[leiXingRef],
                houDuan: p.houDuan ? HOU_DUAN[p.houDuan] : '',
                mingCheng: p.moXing || (p.houDuan ? HOU_DUAN[p.houDuan] : '') || LEI_XING[leiXingRef],
                wangZhi: p.wangZhi,
                miYao: p.miYao,
                moXing: p.moXing,
                gongZuoLiu: p.gongZuoLiu ? xuLieHuaGongZuoLiu(p.gongZuoLiu) : '',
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

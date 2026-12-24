/**
 * HuiTuAPISheZhi.js — 绘图 API 设置面板
 * 位置：插件本体/主面板/设置面板/API设置面板/绘图API设置/脚本/
 * 样式：绘图API设置/外观/HuiTuAPISheZhi.css
 * 比照：语言API设置/脚本/YuYanAPISheZhi.js
 *
 * 三种类型（由方案库标签页决定，打开时传入），窗口标题直接显示类型名：
 *   local 本地绘图 → 标题「本地绘图」，顶部三个标签页：ComfyUI / SD WebUI / 其他
 *                    本地不需要密钥（不显示密钥输入框）
 *                    · ComfyUI：不填「模型列表 / 模型名称」，改成两个区域：
 *                        ① 尺寸设置：宽 × 高（写进工作流的 EmptyLatentImage）
 *                        ② 工作流参数：按节点聚合——一个节点一张卡片（同一节点的模型 / 权重类型 /
 *                           采样参数 / 提示词都放在同一张卡片里），点「读取节点选项」从 ComfyUI 拉
 *                           各节点可选的值；不导入工作流时按内置默认工作流显示
 *                      网址上方有「检测」按钮：自动探测正在运行的 ComfyUI 网址，并列出最近执行 /
 *                      已保存的工作流；有多个时弹出选择浮层让用户挑一个导入
 *                      工作流行仍可导入工作流 JSON（API 格式直接读；界面格式在填了网址时自动转换）
 *                      生图走 /prompt → /history → /view
 *                    · SD WebUI：走 /sdapi/v1/txt2img（仍用 模型列表 / 模型名称）
 *                    · 其他：本地 OpenAI 兼容网关（/v1/images/generations，仍用 模型列表 / 模型名称）
 *   relay 中转站   → 标题「中转站」，字段：网址 / 密钥 / 模型列表 / 模型名称
 *   official 官方  → 标题「官方」，字段：网址 / 密钥 / 模型列表 / 模型名称
 * 按钮：测试绘图 / 应用选择 / 保存方案 / 绘图 API 库
 * 流程：
 *   模型列表 → 点一下自动拉取（按类型 / 本地后端）
 *   测试绘图 → 发一张测试图，弹窗显示图片预览
 *   应用选择 → 弹窗：仅用于插件（存 settings.huiTuApi）
 *   保存方案 → 复用「保存方案」子面板，在 储存的绘图API 里写 <名称>.json（带「类型」「后端」「工作流」字段）
 * 关闭 / 退出：
 *   关闭按钮或主窗口关闭 → xiaoHuiHuiTuAPISheZhi()：移除 DOM、解绑全局监听、卸载样式。
 */
import { loadCss, xieZaiCss } from '../../../../../公共/脚本/YangShiJiaZai.js';
import { jiaZaiMoKuai } from '../../../../../公共/脚本/AnXuJiaZai.js';
import { initFloatingWindow } from '../../../../../公共/脚本/ChuangKou.js';
import { zhuCeQingLi } from '../../../../../公共/脚本/ZhuTiQingLi.js';
import { tianJiaTiaoMu, KU_HUI_TU } from '../../方案库/脚本/APIDangAn.js';
import {
    LEI_XING,
    HOU_DUAN,
    leiXingId,
    houDuanId,
    huoQuHuiTuMoXing,
    huoQuComfyUiJieDianKeXuan,
    jianCeComfyUi,
    lieChuComfyUiGongZuoLiu,
    duQuComfyUiGongZuoLiuWenJian,
    huoQuComfyUiObjectInfo,
    shiJianWen,
    ceShiHuiTu as qingQiuCeShi,
} from './HuiTuQingQiu.js';
import {
    MO_REN_GONG_ZUO_LIU,
    jieXiGongZuoLiu,
    shiJieMianGongZuoLiu,
    zhuanHuanJieMianGongZuoLiu,
    xuLieHuaGongZuoLiu,
    zhaoKeTiaoJieCanShu,
    zhaoKeTiaoJieDian,
    CAN_SHU_FEN_ZU,
    MEI_JU_SHU_RU,
    quChiCun,
    quMoXing,
    tianChongGongZuoLiu,
} from './GongZuoLiu.js';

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
        sub: 'ComfyUI · 网址 · 工作流 · 尺寸 · 节点',
        urlPh: 'http://127.0.0.1:8188',
        modelPh: '如 v1-5-pruned-emaonly.ckpt',
        hint: '不导入工作流时用内置默认工作流；工作流参数里可调提示词 / 采样参数 / 模型',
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

/** ComfyUI 尺寸（宽 × 高，写进 EmptyLatentImage） */
let chiCunRef = { width: 512, height: 512 };
/** ComfyUI 参数调整：{ 节点id: { 输入名: 值 } }（值保留类型：字符串 / 数字 / 布尔） */
let jieDianTiaoZheng = {};
/** ComfyUI 节点可选模型：{ 节点类型: { 输入名: [可选值…] } } */
let jieDianKeXuan = {};
let jieDianYiDuQu = false;
let jieDianJiaZaiZhong = false;

/** 检测中标记（防止连点） */
let jianCeZhong = false;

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
                <div class="wdjg-ht-field" id="wdjg-ht-url-field">
                    <div class="wdjg-ht-node-bar">
                        <label class="wdjg-ht-label" for="wdjg-ht-url">网址</label>
                        <button type="button" class="wdjg-ht-wf-btn wdjg-ht-detect-btn" data-act="detect" id="wdjg-ht-detect"
                            title="自动识别正在运行的 ComfyUI 网址和当前使用的工作流">
                            <i class="fa-solid fa-satellite-dish"></i>&nbsp;检测
                        </button>
                    </div>
                    <input type="text" class="wdjg-ht-input" id="wdjg-ht-url" placeholder="网址输入" spellcheck="false" autocomplete="off">
                    <div class="wdjg-ht-hint wdjg-ht-hidden" id="wdjg-ht-detect-hint"></div>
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
                <div class="wdjg-ht-field" id="wdjg-ht-size-field">
                    <div class="wdjg-ht-label">尺寸</div>
                    <div class="wdjg-ht-size-row">
                        <input type="number" class="wdjg-ht-input wdjg-ht-size-input" id="wdjg-ht-width" min="64" max="4096" step="64" placeholder="宽" inputmode="numeric" autocomplete="off">
                        <span class="wdjg-ht-size-x">×</span>
                        <input type="number" class="wdjg-ht-input wdjg-ht-size-input" id="wdjg-ht-height" min="64" max="4096" step="64" placeholder="高" inputmode="numeric" autocomplete="off">
                    </div>
                    <div class="wdjg-ht-hint" id="wdjg-ht-size-hint">宽 × 高，生图时写进工作流的 EmptyLatentImage 节点</div>
                </div>
                <div class="wdjg-ht-field" id="wdjg-ht-node-field">
                    <div class="wdjg-ht-node-bar">
                        <div class="wdjg-ht-label">工作流参数</div>
                        <button type="button" class="wdjg-ht-wf-btn wdjg-ht-node-refresh" data-act="fetch-nodes" title="从 ComfyUI 读取各节点可选的值（模型 / 采样器 / 调度器等）">
                            <i class="fa-solid fa-rotate"></i>&nbsp;读取节点选项
                        </button>
                    </div>
                    <div class="wdjg-ht-node-list" id="wdjg-ht-node-list"></div>
                    <div class="wdjg-ht-hint" id="wdjg-ht-node-hint">识别工作流里的提示词 / 采样参数 / 模型等节点参数，直接修改即可</div>
                </div>
                <div class="wdjg-ht-field" id="wdjg-ht-model-list-field">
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
                <div class="wdjg-ht-field" id="wdjg-ht-model-name-field">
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
        detectBtn: winEl.querySelector('#wdjg-ht-detect'),
        detectHint: winEl.querySelector('#wdjg-ht-detect-hint'),
        key: winEl.querySelector('#wdjg-ht-key'),
        keyField: winEl.querySelector('#wdjg-ht-key-field'),
        wfField: winEl.querySelector('#wdjg-ht-wf-field'),
        wfInfo: winEl.querySelector('#wdjg-ht-wf-info'),
        wfHint: winEl.querySelector('#wdjg-ht-wf-hint'),
        wfBtn: winEl.querySelector('[data-act="import-wf"]'),
        wfFile: winEl.querySelector('#wdjg-ht-wf-file'),
        sizeField: winEl.querySelector('#wdjg-ht-size-field'),
        width: winEl.querySelector('#wdjg-ht-width'),
        height: winEl.querySelector('#wdjg-ht-height'),
        sizeHint: winEl.querySelector('#wdjg-ht-size-hint'),
        nodeField: winEl.querySelector('#wdjg-ht-node-field'),
        nodeList: winEl.querySelector('#wdjg-ht-node-list'),
        nodeHint: winEl.querySelector('#wdjg-ht-node-hint'),
        nodeRefreshBtn: winEl.querySelector('[data-act="fetch-nodes"]'),
        modelListField: winEl.querySelector('#wdjg-ht-model-list-field'),
        modelNameField: winEl.querySelector('#wdjg-ht-model-name-field'),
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

    // ---- 检测：自动识别 ComfyUI 网址 + 当前工作流 ----
    els.detectBtn.addEventListener('click', dianJianCe);

    // ---- 导入 ComfyUI 工作流 ----
    els.wfBtn.addEventListener('click', () => {
        els.wfFile.value = '';
        els.wfFile.click();
    });
    els.wfFile.addEventListener('change', onWenJianXuanZe);

    // ---- ComfyUI 尺寸 / 工作流参数调整 ----
    const jieXiChiCun = () => {
        chiCunRef = quChiCunShuRu();
    };
    els.width.addEventListener('input', jieXiChiCun);
    els.height.addEventListener('input', jieXiChiCun);
    // 下拉用 change；数字框 / 文本框用 input 实时生效
    els.nodeList.addEventListener('change', onJieDianGaiBian);
    els.nodeList.addEventListener('input', (e) => {
        const t = e.target;
        if (t?.tagName === 'SELECT') return;
        onJieDianGaiBian(e);
    });
    els.nodeRefreshBtn.addEventListener('click', () => huoQuJieDianXuanXiang());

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
        if (moXingYiLaQu || laQuCuo) {
            moXingLieBiao = [];
            moXingYiLaQu = false;
            laQuCuo = '';
            guanBiXiaLa();
            tishi('网址或密钥改过了，点「模型列表」重新拉取', '');
        }
        // ComfyUI 节点可选模型也跟着作废
        if (leiXingRef === 'local' && houDuanRef === 'comfyui') {
            jieDianKeXuan = {};
            jieDianYiDuQu = false;
            if (els.nodeList) {
                xuanRanJieDianLieBiao();
                jieDianTishi('网址改过了，点「读取节点选项」重新读取', '');
            }
        }
    };
    els.url.addEventListener('input', biaoJiGuoQi);
    els.key.addEventListener('input', biaoJiGuoQi);
    // 网址填完离开输入框 → 自动读一次节点可选模型（只对 ComfyUI 生效）
    els.url.addEventListener('blur', ziDongDuQu);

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

    // 可拖动 / 可等比缩放的浮动小窗（比原来高一点，容得下标签栏 / 工作流 / 尺寸 / 节点）
    ctrl = initFloatingWindow(winEl, {
        storageKey: 'huitu-settings',
        baseWidth: 480,
        baseHeight: 720,
    });

    // 主窗口关闭时统一销毁本面板
    zhuCeQingLi(xiaoHuiHuiTuAPISheZhi);
}

/* ---------------- 类型 / 后端切换（更新界面） ---------------- */

function yingYongLeiXing() {
    if (!winEl || !els.url) return;
    const isLocal = leiXingRef === 'local';
    const isComfy = isLocal && houDuanRef === 'comfyui';
    const ming = LEI_XING[leiXingRef] || '本地绘图';

    if (els.title) els.title.textContent = ming;
    winEl.setAttribute('aria-label', ming);

    // 标签栏只在本地绘图显示
    els.tabs.classList.toggle('wdjg-ht-hidden', !isLocal);
    // 密钥：本地绘图不需要，直接不显示
    els.keyField.classList.toggle('wdjg-ht-hidden', isLocal);
    // 检测按钮：只有 ComfyUI 才有（自动识别 ComfyUI 网址 + 工作流）
    els.detectBtn?.classList.toggle('wdjg-ht-hidden', !isComfy);
    if (!isComfy) els.detectHint?.classList.add('wdjg-ht-hidden');
    else if (els.detectHint?.textContent) els.detectHint.classList.remove('wdjg-ht-hidden');
    // 工作流 / 尺寸 / 工作流节点：只有本地 ComfyUI 才有
    els.wfField.classList.toggle('wdjg-ht-hidden', !isComfy);
    els.sizeField.classList.toggle('wdjg-ht-hidden', !isComfy);
    els.nodeField.classList.toggle('wdjg-ht-hidden', !isComfy);
    // 模型列表 / 模型名称：ComfyUI 改用「尺寸 + 工作流节点」，这两个字段不显示
    els.modelListField.classList.toggle('wdjg-ht-hidden', isComfy);
    els.modelNameField.classList.toggle('wdjg-ht-hidden', isComfy);

    if (isLocal) {
        const wa = HOU_DUAN_WEN_AN[houDuanRef] || HOU_DUAN_WEN_AN.comfyui;
        els.sub.textContent = wa.sub;
        els.url.placeholder = wa.urlPh;
        els.model.placeholder = wa.modelPh;
        tishi(wa.hint, '');
        gengXinHdBiaoQian();
        if (isComfy) {
            tongBuChiCunShuRu();
            xuanRanJieDianLieBiao();
            gengXinChiCunTishi();
            ziDongDuQu();
        }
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
    chiCunRef = { width: 512, height: 512 };
    jieDianTiaoZheng = {};
    jieDianKeXuan = {};
    jieDianYiDuQu = false;
    jieDianJiaZaiZhong = false;
    moXingLieBiao = [];
    moXingYiLaQu = false;
    laQuCuo = '';
    guanBiXiaLa();
    tongBuChiCunShuRu();
    xuanRanJieDianLieBiao();
    gengXinChiCunTishi();
    gengXinGongZuoLiuXianShi();
}

/* ---------------- 检测：识别 ComfyUI 网址 + 当前工作流 ---------------- */

function detectTishi(wenBen, zhuangTai) {
    if (!els.detectHint) return;
    if (!wenBen) {
        els.detectHint.textContent = '';
        els.detectHint.className = 'wdjg-ht-hint wdjg-ht-hidden';
        return;
    }
    els.detectHint.textContent = wenBen;
    els.detectHint.className = 'wdjg-ht-hint' + (zhuangTai ? ' ' + zhuangTai : '');
}

/** 把解析好的工作流套进面板（清掉旧调整、回填尺寸、重画参数、自动读节点选项） */
function yingYongGongZuoLiu(jieGuo, ming) {
    gongZuoLiuRef = { mingCheng: ming, ...jieGuo };
    // 换工作流：旧的节点调整 / 可选模型作废，尺寸按新工作流的 EmptyLatentImage 回填
    jieDianTiaoZheng = {};
    jieDianKeXuan = {};
    jieDianYiDuQu = false;
    jieDianJiaZaiZhong = false;
    chiCunRef = quChiCun(jieGuo.gongZuoLiu);
    tongBuChiCunShuRu();
    xuanRanJieDianLieBiao();
    gengXinChiCunTishi();
    gengXinGongZuoLiuXianShi();
    jieDianTishi('已导入工作流，可点「读取节点选项」拉取各节点可选模型', '');
    ziDongDuQu();
}

/** 点「检测」：探测 ComfyUI 网址 → 列出最近执行 / 已保存的工作流 → 单个直接导入，多个弹选择浮层 */
async function dianJianCe() {
    if (jianCeZhong) return;
    jianCeZhong = true;
    const btn = els.detectBtn;
    if (btn) {
        btn.disabled = true;
        btn.textContent = '检测中…';
    }
    detectTishi('正在探测正在运行的 ComfyUI 网址…', 'loading');
    try {
        const jc = await jianCeComfyUi({ wangZhi: els.url?.value.trim() || '' });
        if (!winEl || !els.url) return;
        els.url.value = jc.wangZhi;
        // 网址变了：旧的节点选项作废，等新工作流导入后重读
        jieDianKeXuan = {};
        jieDianYiDuQu = false;
        const ban = jc.xiTong?.comfyui_version ? ' v' + jc.xiTong.comfyui_version : '';
        detectTishi(`已连接 ComfyUI${ban}：${jc.wangZhi}，正在读取工作流…`, 'loading');

        const { houXuan, tiShi } = await lieChuComfyUiGongZuoLiu({ wangZhi: jc.wangZhi });
        if (!winEl || !els.url) return;
        if (!houXuan.length) {
            detectTishi(tiShi || '已连接 ComfyUI，但没有找到最近执行或已保存的工作流，请手动导入工作流', 'err');
            ctxRef.toast?.(`已检测到 ComfyUI${ban}，但没有可导入的工作流`);
            return;
        }
        if (houXuan.length === 1) {
            await xuanZeGongZuoLiu(houXuan[0]);
            return;
        }
        detectTishi(`已连接 ComfyUI${ban}，找到 ${houXuan.length} 个工作流`, 'ok');
        tanChuGongZuoLiuXuanZe(houXuan, tiShi);
    } catch (err) {
        if (els.detectHint) detectTishi(cuoWenZi(err), 'err');
    } finally {
        jianCeZhong = false;
        if (els.detectBtn) {
            els.detectBtn.disabled = false;
            els.detectBtn.innerHTML = '<i class="fa-solid fa-satellite-dish"></i>&nbsp;检测';
        }
    }
}

/** 选中一个候选工作流：文件先读内容（界面格式自动转 API 格式），再套进面板 */
async function xuanZeGongZuoLiu(item) {
    const wangZhi = els.url?.value.trim() || '';
    let gongZuoLiu = item.gongZuoLiu || null;
    const ming = item.ming || '工作流';

    if (item.laiYuan === 'file') {
        detectTishi(`正在读取工作流「${ming}」…`, 'loading');
        const yuan = await duQuComfyUiGongZuoLiuWenJian({ wangZhi, luJing: item.luJing });
        if (shiJieMianGongZuoLiu(yuan)) {
            detectTishi('界面格式工作流，正在转换成 API 格式…', 'loading');
            let objectInfo = null;
            try {
                objectInfo = await huoQuComfyUiObjectInfo({ wangZhi });
            } catch {
                /* 拿不到节点定义就让下面的转换报错 */
            }
            gongZuoLiu = zhuanHuanJieMianGongZuoLiu(yuan, objectInfo || {});
        } else {
            gongZuoLiu = yuan;
        }
    }

    const jieGuo = jieXiGongZuoLiu(gongZuoLiu);
    if (!winEl) return false;
    yingYongGongZuoLiu(jieGuo, ming);
    detectTishi(`已导入：${ming}（${jieGuo.jieDianShu} 个节点）`, 'ok');
    ctxRef.toast?.(`已导入工作流「${ming}」（${jieGuo.jieDianShu} 个节点）`);
    return true;
}

/** 多个工作流时的选择浮层（场景界面） */
function tanChuGongZuoLiuXuanZe(houXuan, tiShi) {
    if (!winEl) return;
    winEl.querySelector('.wdjg-ht-pick-mask')?.remove();
    const mask = document.createElement('div');
    mask.className = 'wdjg-ht-pick-mask';
    mask.innerHTML = `
        <div class="wdjg-ht-pick-panel" role="dialog" aria-label="选择工作流">
            <div class="wdjg-ht-pick-head">
                <div class="wdjg-ht-pick-title">选择工作流（${houXuan.length}）</div>
                <div class="wdjg-ht-pick-sub">${escapeHtml(tiShi || '检测到多个工作流，选一个导入面板')}</div>
            </div>
            <div class="wdjg-ht-pick-list"></div>
            <div class="wdjg-ht-pick-foot">
                <button type="button" class="wdjg-ht-btn" data-act="cancel">取消</button>
            </div>
        </div>
    `;
    const list = mask.querySelector('.wdjg-ht-pick-list');

    const qiTa = (disabled) => list.querySelectorAll('.wdjg-ht-pick-item').forEach((b) => (b.disabled = disabled));

    for (const item of houXuan) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wdjg-ht-pick-item';
        btn.dataset.id = item.id;
        btn.dataset.laiYuan = item.laiYuan;

        const nameEl = document.createElement('span');
        nameEl.className = 'wdjg-ht-pick-name';
        nameEl.textContent = item.ming;
        nameEl.title = item.ming;

        const metaEl = document.createElement('span');
        metaEl.className = 'wdjg-ht-pick-meta';
        const bits = [item.laiYuan === 'history' ? '最近执行' : '已保存'];
        if (item.shiJian) bits.push(shiJianWen(item.shiJian));
        if (item.jieDianShu) bits.push(item.jieDianShu + ' 个节点');
        if (item.tiShiCi) bits.push(item.tiShiCi);
        metaEl.textContent = bits.filter(Boolean).join(' · ');
        metaEl.title = metaEl.textContent;

        btn.appendChild(nameEl);
        btn.appendChild(metaEl);
        btn.addEventListener('click', async () => {
            if (btn.disabled) return;
            qiTa(true);
            btn.classList.add('loading');
            try {
                const ok = await xuanZeGongZuoLiu(item);
                if (ok !== false) mask.remove();
                else {
                    qiTa(false);
                    btn.classList.remove('loading');
                }
            } catch (err) {
                ctxRef.toast?.('导入失败：' + (err?.message || err));
                detectTishi('导入失败：' + cuoWenZi(err), 'err');
                qiTa(false);
                btn.classList.remove('loading');
            }
        });
        list.appendChild(btn);
    }

    mask.querySelector('[data-act="cancel"]').addEventListener('click', () => mask.remove());
    winEl.querySelector('.wdjg-zoom').appendChild(mask);
}

/* ---------------- ComfyUI 工作流 ---------------- */

/** 当前 ComfyUI 工作流对象（没导入返回 null → 各函数内部按内置默认工作流处理） */
function dangQianGongZuoLiu() {
    return gongZuoLiuRef?.gongZuoLiu || null;
}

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
    els.wfHint.textContent = '下面「工作流参数」会列出提示词 / 采样参数 / 模型等节点参数，直接修改即可';
}

async function onWenJianXuanZe(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
        const wenBen = await file.text();
        let jieGuo;
        let yiZhuanHuan = false;
        try {
            jieGuo = jieXiGongZuoLiu(wenBen);
        } catch (err) {
            // 界面格式（ComfyUI 里直接「保存」出来的）：填了网址就拉节点定义自动转成 API 格式
            let yuan = null;
            try {
                yuan = JSON.parse(wenBen);
            } catch {
                /* 不是 JSON：按原错误提示 */
            }
            const wangZhi = els.url?.value.trim() || '';
            if (!shiJieMianGongZuoLiu(yuan) || !wangZhi) throw err;
            let objectInfo = null;
            try {
                objectInfo = await huoQuComfyUiObjectInfo({ wangZhi });
            } catch {
                /* 拿不到节点定义就按原错误提示 */
            }
            if (!objectInfo) throw err;
            const api = zhuanHuanJieMianGongZuoLiu(yuan, objectInfo);
            jieGuo = jieXiGongZuoLiu(api);
            yiZhuanHuan = true;
        }
        if (!winEl) return;
        yingYongGongZuoLiu(jieGuo, file.name);
        ctxRef.toast?.(
            `已导入工作流「${file.name}」（${jieGuo.jieDianShu} 个节点${yiZhuanHuan ? '，界面格式已自动转换' : ''}）`
        );
    } catch (err) {
        ctxRef.toast?.('导入失败：' + (err?.message || err));
    }
}

/* ---------------- ComfyUI 尺寸 ---------------- */

function tongBuChiCunShuRu() {
    if (!els.width || !els.height) return;
    els.width.value = String(chiCunRef.width || 512);
    els.height.value = String(chiCunRef.height || 512);
}

/** 读尺寸输入框（非法就退回上次的值，范围 64~4096） */
function quChiCunShuRu() {
    const jie = (v, moren) => {
        const n = parseInt(String(v ?? '').trim(), 10);
        if (!Number.isFinite(n) || n <= 0) return moren;
        return Math.max(64, Math.min(4096, n));
    };
    const width = jie(els.width?.value, chiCunRef.width || 512);
    const height = jie(els.height?.value, chiCunRef.height || 512);
    return { width, height };
}

function gengXinChiCunTishi() {
    if (!els.sizeHint) return;
    const wf = dangQianGongZuoLiu() || MO_REN_GONG_ZUO_LIU;
    const you = Object.values(wf || {}).some((n) => /^Empty.*LatentImage$/i.test(String(n?.class_type || '')));
    els.sizeHint.textContent = you
        ? '宽 × 高，生图时写进工作流的 EmptyLatentImage 节点'
        : '当前工作流里没有 EmptyLatentImage 节点，尺寸设置不会生效';
    els.sizeHint.className = 'wdjg-ht-hint' + (you ? '' : ' err');
}

/* ---------------- ComfyUI 工作流节点调整 ---------------- */

function jieDianTishi(wenBen, zhuangTai) {
    if (!els.nodeHint) return;
    els.nodeHint.textContent = wenBen;
    els.nodeHint.className = 'wdjg-ht-hint' + (zhuangTai ? ' ' + zhuangTai : '');
}

/** 当前参数的显示值（面板调整优先，没有就用工作流原值；注意 0 / false 是合法值） */
function dangQianCanShuZhi(j) {
    const gai = jieDianTiaoZheng[j.id]?.[j.input];
    return gai !== undefined ? gai : j.zhi;
}

/** 节点归属哪个分组：按节点里参数的类别优先级决定（整张卡片只放一个组，不拆开） */
const JIE_DIAN_ZU_YOU_XIAN = ['tishi', 'caiji', 'moxing', 'chicun', 'qita'];

/** 按当前工作流重画「工作流参数」列表：分组 → 节点卡片（一个节点一张卡片，卡片内逐行参数） */
function xuanRanJieDianLieBiao() {
    if (!els.nodeList) return;
    const canShu = zhaoKeTiaoJieCanShu(dangQianGongZuoLiu());
    els.nodeList.innerHTML = '';

    if (!canShu.length) {
        const tip = document.createElement('div');
        tip.className = 'wdjg-ht-node-empty';
        tip.textContent = '这个工作流里没有可调整的参数';
        els.nodeList.appendChild(tip);
        return;
    }

    // 按节点聚合：同一节点的所有参数（例如 UNetLoader 的模型 + 权重类型、CLIPLoader 的 CLIP + 类型）
    // 都放进同一张卡片，不再按参数类别拆到不同分组里
    const jieDianMap = new Map();
    for (const j of canShu) {
        if (!jieDianMap.has(j.id)) {
            jieDianMap.set(j.id, { id: j.id, classType: j.classType, biaoTi: j.biaoTi, items: [] });
        }
        jieDianMap.get(j.id).items.push(j);
    }
    for (const card of jieDianMap.values()) {
        const qunJi = new Set(card.items.map((x) => x.qun));
        card.qun = JIE_DIAN_ZU_YOU_XIAN.find((q) => qunJi.has(q)) || 'qita';
    }

    for (const zu of CAN_SHU_FEN_ZU) {
        const cards = [...jieDianMap.values()].filter((c) => c.qun === zu.id);
        if (!cards.length) continue;

        const group = document.createElement('div');
        group.className = 'wdjg-ht-node-group';

        const gt = document.createElement('div');
        gt.className = 'wdjg-ht-node-group-title';
        gt.textContent = zu.wen;
        group.appendChild(gt);

        for (const cardInfo of cards) {
            const { id, items } = cardInfo;
            const dan = items.length === 1;
            const card = document.createElement('div');
            card.className = 'wdjg-ht-node';
            card.dataset.node = id;

            const title = document.createElement('div');
            title.className = 'wdjg-ht-node-title';

            const ming = document.createElement('span');
            ming.className = 'wdjg-ht-node-name';
            ming.title = `#${id} ${cardInfo.classType}${cardInfo.biaoTi ? '（' + cardInfo.biaoTi + '）' : ''}`;
            ming.textContent = `#${id} ${cardInfo.biaoTi || cardInfo.classType}`;
            if (cardInfo.biaoTi && cardInfo.biaoTi !== cardInfo.classType) {
                const cls = document.createElement('span');
                cls.className = 'wdjg-ht-node-class';
                cls.textContent = cardInfo.classType;
                ming.appendChild(cls);
            }
            title.appendChild(ming);

            if (dan) {
                const tag = document.createElement('span');
                tag.className = 'wdjg-ht-node-tag';
                tag.textContent = items[0].biaoQian;
                title.appendChild(tag);
            }
            card.appendChild(title);

            for (const j of items) {
                const row = document.createElement('div');
                row.className = 'wdjg-ht-node-row' + (dan ? ' single' : '');
                if (!dan) {
                    const sub = document.createElement('span');
                    sub.className = 'wdjg-ht-node-sub';
                    sub.textContent = j.biaoQian;
                    sub.title = `${j.input}（${j.biaoQian}）`;
                    row.appendChild(sub);
                }
                row.appendChild(chuangJianCanShuKongJian(j));
                card.appendChild(row);
            }
            group.appendChild(card);
        }
        els.nodeList.appendChild(group);
    }
}

/** 按参数类型创建控件：模型 / 枚举 → 下拉；数字 → 数字框；提示词 → 多行文本；其他 → 单行文本 */
function chuangJianCanShuKongJian(j) {
    const zhi = dangQianCanShuZhi(j);
    const keXuan = jieDianKeXuan[j.classType]?.[j.input] || [];

    if (j.kind === 'model' || j.kind === 'enum' || j.kind === 'bool') {
        const xuan = [];
        const tian = (v) => {
            if (v === undefined || v === null || v === '') return;
            const s = String(v);
            if (!xuan.includes(s)) xuan.push(s);
        };
        if (j.kind === 'bool') {
            tian('true');
            tian('false');
        } else {
            tian(zhi);
            if (j.kind === 'enum') for (const v of MEI_JU_SHU_RU[j.input] || []) tian(v);
            for (const v of keXuan) tian(v);
        }

        // 枚举既没有内置候选也没读到选项 → 退成文本框，允许手动输入
        if (j.kind === 'enum' && xuan.length <= 1 && !MEI_JU_SHU_RU[j.input]) {
            return chuangJianWenBenKongJian(j, zhi);
        }

        const sel = document.createElement('select');
        sel.className = 'wdjg-ht-node-select';
        sel.dataset.node = j.id;
        sel.dataset.input = j.input;
        sel.dataset.kind = j.kind;
        sel.title = `${j.classType} · ${j.input}（${j.biaoQian}）`;
        for (const v of xuan) {
            const o = document.createElement('option');
            o.value = v;
            o.textContent = j.kind === 'bool' ? (v === 'true' ? 'true（开）' : 'false（关）') : v;
            sel.appendChild(o);
        }
        sel.value = String(zhi ?? '');
        return sel;
    }

    if (j.kind === 'number') {
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.step = 'any';
        inp.className = 'wdjg-ht-node-input';
        inp.dataset.node = j.id;
        inp.dataset.input = j.input;
        inp.dataset.kind = 'number';
        inp.value = String(zhi ?? '');
        inp.title = `${j.classType} · ${j.input}（${j.biaoQian}）`;
        inp.autocomplete = 'off';
        return inp;
    }

    return chuangJianWenBenKongJian(j, zhi);
}

function chuangJianWenBenKongJian(j, zhi) {
    const duo = j.qun === 'tishi';
    const el = document.createElement(duo ? 'textarea' : 'input');
    if (!duo) el.type = 'text';
    el.className = duo ? 'wdjg-ht-node-textarea' : 'wdjg-ht-node-input';
    if (duo) el.rows = 2;
    el.dataset.node = j.id;
    el.dataset.input = j.input;
    el.dataset.kind = 'text';
    el.value = String(zhi ?? '');
    el.placeholder = j.biaoQian;
    el.title = `${j.classType} · ${j.input}（${j.biaoQian}）`;
    el.spellcheck = false;
    el.autocomplete = 'off';
    return el;
}

function zhaoCanShuBiaoQian(id, input) {
    const j = zhaoKeTiaoJieCanShu(dangQianGongZuoLiu()).find((x) => x.id === id && x.input === input);
    return j?.biaoQian || input;
}

function onJieDianGaiBian(e) {
    const el = e.target;
    const id = el?.dataset?.node;
    const input = el?.dataset?.input;
    if (!id || !input) return;
    const kind = el.dataset.kind || 'text';
    const raw = el.value;

    // 数字：输到一半 / 非法值先不动
    if (kind === 'number') {
        if (raw === '' || !Number.isFinite(Number(raw))) return;
        const n = Number(raw);
        if (!jieDianTiaoZheng[id]) jieDianTiaoZheng[id] = {};
        jieDianTiaoZheng[id][input] = n;
        jieDianTishi(`已调整 #${id} ${zhaoCanShuBiaoQian(id, input)}：${n}`, 'ok');
        return;
    }

    if (kind === 'bool') {
        const b = raw === 'true';
        if (!jieDianTiaoZheng[id]) jieDianTiaoZheng[id] = {};
        jieDianTiaoZheng[id][input] = b;
        jieDianTishi(`已调整 #${id} ${zhaoCanShuBiaoQian(id, input)}：${b ? '开' : '关'}`, 'ok');
        return;
    }

    // 模型 / 枚举 / 文本：字符串
    if (!jieDianTiaoZheng[id]) jieDianTiaoZheng[id] = {};
    jieDianTiaoZheng[id][input] = raw;
    const xian = raw.length > 30 ? raw.slice(0, 30) + '…' : raw;
    jieDianTishi(`已调整 #${id} ${zhaoCanShuBiaoQian(id, input)}：${xian}`, 'ok');
}

/** 从 ComfyUI 拉各节点可选的值（模型 / 采样器 / 调度器…）；失败原因写进提示行（不弹 toast） */
async function huoQuJieDianXuanXiang() {
    if (jieDianJiaZaiZhong) return;
    const wangZhi = els.url?.value.trim() || '';
    if (!wangZhi) {
        jieDianTishi('请先填写网址，再读取节点选项', 'err');
        return;
    }
    const quanBu = zhaoKeTiaoJieCanShu(dangQianGongZuoLiu());
    // 只有模型类 / 枚举类参数需要向 ComfyUI 要可选列表
    const xuYao = quanBu.filter((j) => j.kind === 'model' || j.kind === 'enum');
    if (!xuYao.length) {
        jieDianTishi('这个工作流里没有需要读取选项的参数', '');
        return;
    }

    jieDianJiaZaiZhong = true;
    jieDianTishi('正在读取 ComfyUI 节点信息…', 'loading');
    if (els.nodeRefreshBtn) els.nodeRefreshBtn.disabled = true;

    try {
        const r = await huoQuComfyUiJieDianKeXuan({ wangZhi, jieDian: xuYao });
        if (!els.nodeList) return; // 拉取期间面板被关了
        jieDianJiaZaiZhong = false;
        jieDianKeXuan = r;
        jieDianYiDuQu = true;
        if (els.nodeRefreshBtn) els.nodeRefreshBtn.disabled = false;
        xuanRanJieDianLieBiao();
        let n = 0;
        for (const m of Object.values(r)) for (const l of Object.values(m)) n += l.length;
        jieDianTishi(`已读取节点选项（共 ${n} 个候选），下拉选择即可`, 'ok');
    } catch (err) {
        if (!els.nodeList) return;
        jieDianJiaZaiZhong = false;
        if (els.nodeRefreshBtn) els.nodeRefreshBtn.disabled = false;
        jieDianTishi('读取失败：' + cuoWenZi(err), 'err');
    }
}

/** 网址已有且还没读过 → 自动读一次节点选项（失败只提示，不打扰） */
function ziDongDuQu() {
    if (leiXingRef !== 'local' || houDuanRef !== 'comfyui') return;
    if (jieDianYiDuQu || jieDianJiaZaiZhong) return;
    if (!els.url?.value.trim()) return;
    if (!zhaoKeTiaoJieCanShu(dangQianGongZuoLiu()).some((j) => j.kind === 'model' || j.kind === 'enum')) return;
    huoQuJieDianXuanXiang();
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
    chiCunRef = { width: 512, height: 512 };
    jieDianTiaoZheng = {};
    jieDianKeXuan = {};
    jieDianYiDuQu = false;
    jieDianJiaZaiZhong = false;
    jianCeZhong = false;
    detectTishi('', '');
    houDuanRef = 'comfyui';
    moXingLieBiao = [];
    moXingYiLaQu = false;
    laQuZhong = false;
    laQuCuo = '';
    guoLvCi = '';

    xieZaiCss(CSS_URL);
}

/* ---------------- 当前输入整理 ---------------- */

/** 当前输入 → 统一配置（本地绘图强制空密钥；ComfyUI 带上尺寸与调整后的工作流） */
function dangQianPeiZhi() {
    const wangZhi = els.url.value.trim();
    const miYao = leiXingRef === 'local' ? '' : els.key.value.trim();
    const isComfy = leiXingRef === 'local' && houDuanRef === 'comfyui';

    if (isComfy) {
        const chiCun = quChiCunShuRu();
        const yuanWf = dangQianGongZuoLiu();
        const moXing = quMoXing(yuanWf, jieDianTiaoZheng);
        // 导入了工作流 / 调过节点 / 尺寸不是默认 512×512 → 物化成一份新工作流
        const youGai =
            !!gongZuoLiuRef ||
            Object.values(jieDianTiaoZheng).some((m) => m && Object.keys(m).length) ||
            chiCun.width !== 512 ||
            chiCun.height !== 512;
        const gongZuoLiu = youGai
            ? tianChongGongZuoLiu(yuanWf, { chiCun: `${chiCun.width}x${chiCun.height}`, jieDianTiaoZheng })
            : null;
        return {
            wangZhi,
            miYao,
            moXing,
            houDuan: houDuanRef,
            gongZuoLiu,
            chiCun: `${chiCun.width}x${chiCun.height}`,
            jieDianTiaoZheng,
        };
    }

    const moXing = els.model.value.trim();
    return {
        wangZhi,
        miYao,
        moXing,
        houDuan: leiXingRef === 'local' ? houDuanRef : '',
        gongZuoLiu: null,
        chiCun: '',
        jieDianTiaoZheng: null,
    };
}

/** 校验输入，返回错误文案（空串 = 通过） */
function jiaoYan() {
    const wangZhi = els.url.value.trim();
    const miYao = els.key.value.trim();
    const moXing = els.model.value.trim();
    if (!wangZhi && leiXingRef !== 'official') return '网址不能为空';
    if (leiXingRef === 'official' && !miYao) return '官方接口必须填写密钥';
    if (leiXingRef !== 'local' && !moXing) return '请先填写模型名称（点「模型列表」选择，或手动输入）';
    // ComfyUI：模型在「工作流参数」里选，工作流可导入可不导入，不强制模型名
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
                const cunChu = await tianJiaTiaoMu(
                    {
                        mingCheng,
                        leiXing: LEI_XING[leiXingRef],
                        houDuan: p.houDuan ? HOU_DUAN[p.houDuan] : '',
                        wangZhi: p.wangZhi,
                        miYao: p.miYao,
                        moXing: p.moXing,
                        gongZuoLiu: p.gongZuoLiu || '',
                    },
                    KU_HUI_TU
                );
                ctxRef.toast?.(
                    cunChu.fuGai
                        ? `已覆盖同名绘图方案「${mingCheng}」（${cunChu.wenJian}）`
                        : `已保存绘图方案「${mingCheng}」（${cunChu.wenJian}）`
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
    if (leiXingRef === 'local') {
        const hd = houDuanId(api.houDuan);
        if (hd) houDuanRef = hd;
    }
    gongZuoLiuRef = null;
    chiCunRef = { width: 512, height: 512 };
    jieDianTiaoZheng = {};
    jieDianKeXuan = {};
    jieDianYiDuQu = false;
    jieDianJiaZaiZhong = false;
    jianCeZhong = false;
    detectTishi('', '');

    if (api.gongZuoLiu) {
        try {
            const jie = jieXiGongZuoLiu(typeof api.gongZuoLiu === 'string' ? api.gongZuoLiu : JSON.stringify(api.gongZuoLiu));
            gongZuoLiuRef = { mingCheng: '方案自带的工作流', ...jie };
            chiCunRef = quChiCun(jie.gongZuoLiu);
        } catch {
            gongZuoLiuRef = null;
            ctxRef.toast?.('方案里的工作流解析失败，已忽略');
        }
    }
    if (api.wangZhi) els.url.value = api.wangZhi;
    if (api.miYao) els.key.value = api.miYao;
    if (api.moXing) {
        xieRuMoXing(api.moXing);
        // ComfyUI 旧方案只有模型名没存工作流（或工作流里的 Checkpoint 与模型名不一致）→ 填进 Checkpoint 节点
        if (leiXingRef === 'local' && houDuanRef === 'comfyui') {
            const ckpt = zhaoKeTiaoJieDian(dangQianGongZuoLiu()).find((j) => j.input === 'ckpt_name');
            if (ckpt && ckpt.zhi !== api.moXing) {
                jieDianTiaoZheng[ckpt.id] = { ckpt_name: api.moXing };
            }
        }
    }
    tongBuChiCunShuRu();
    yingYongLeiXing();
    xuanRanJieDianLieBiao();
    gengXinChiCunTishi();
    gengXinGongZuoLiuXianShi();
    ziDongDuQu();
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
            chiCun: p.chiCun,
        });
        const moShiWen = r.moShi === 'comfyui' ? 'ComfyUI' : r.moShi === 'sdwebui' ? 'SD WebUI' : 'OpenAI 兼容';
        const leiXingWen = p.houDuan ? `${LEI_XING[leiXingRef]} · ${HOU_DUAN[p.houDuan]}` : LEI_XING[leiXingRef];
        const hang = [`接口：${moShiWen}`, `模型：${p.moXing || '（未填）'}`];
        if (p.chiCun) hang.push(`尺寸：${p.chiCun}`);
        hang.push(`类型：${leiXingWen}`, '图片已返回，见下方预览');
        tanChuJieGuo('绘图测试结果', hang.join('\n'), r.tuUrl);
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
                chiCun: p.chiCun || '',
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

/**
 * YuYanAPIKu.js — API 库面板（语言 API 库 + 绘图 API 库，同一个窗口两种库）
 * 位置：插件本体/主面板/设置面板/API设置面板/方案库/脚本/
 * 样式：方案库/外观/YuYanAPIKu.css
 * 对应 Godot：yu_yan_api_ku_gen_jie_dian.tscn
 *
 * 两种库，各看各的标签页：
 *   · 语言 API 库 → 标题「语言 API 库」，只有「语言 API」页
 *     （扫 语言API设置/储存的语言API 里的 <名称>.json）
 *   · 绘图 API 库 → 标题「绘图 API 库」，只有「本地绘图 / 中转站 / 官方」三页
 *     （扫 绘图API设置/储存的绘图API 里的 <名称>.json，按 JSON 里的「类型」过滤）
 *   从设置面板「语言 API 设置」打开语言库；「绘图 API 设置」打开绘图库；
 *   各设置面板里的「方案库」按钮也回到各自对应的库。
 *
 * 方案按钮不是记在配置里，而是扫插件文件夹里的方案 JSON 生成的（文件 = 按钮）：
 *   - 文件在 → 按钮在（文件名就是按钮名）；删按钮 → 对应 JSON 文件同步删掉
 *   - 每次打开库都重新扫一遍文件夹，手动加 / 删 JSON 文件，刷新后按钮跟着变
 *   - 单击方案 → 选中（高亮），再点「应用选择」决定去向
 *   - 双击方案 → 打开对应设置面板回填（语言 API 设置 / 绘图 API 设置），方便改完再保存
 *   - 「删除方案」→ 进入删除模式（按钮变红变「取消删除」），再点方案 → 连档案一起删掉
 *   - 「添加方案」→ 打开对应设置面板去填网址/密钥/模型并保存
 *   - 「应用选择」→ 语言：仅用于插件 / 应用全局；绘图：仅用于插件
 *
 * 按需加载：
 *   本模块在点「语言 API 设置 / 绘图 API 设置 → 打开」时才被动态 import；
 *   各设置面板、应用选择弹窗点到时才继续动态 import。
 * 关闭 / 退出：
 *   关闭按钮或主窗口关闭 → xiaoHuiYuYanAPIKu()：移除 DOM、解绑 document 监听、卸载样式。
 */
import { loadCss, xieZaiCss } from '../../../../../公共/脚本/YangShiJiaZai.js';
import { jiaZaiMoKuai } from '../../../../../公共/脚本/AnXuJiaZai.js';
import { initFloatingWindow } from '../../../../../公共/脚本/ChuangKou.js';
import { zhuCeQingLi } from '../../../../../公共/脚本/ZhuTiQingLi.js';
import { saoTiaoMu, shanChuTiaoMu, quMuLuMing } from './APIDangAn.js';

const CSS_URL = new URL('../外观/YuYanAPIKu.css', import.meta.url).href;
const SHE_ZHI_JS = new URL('../../语言API设置/脚本/YuYanAPISheZhi.js', import.meta.url).href;
const YING_YONG_JS = new URL('../../应用选择/脚本/YingYongXuanZe.js', import.meta.url).href;
const HUI_TU_SHE_ZHI_JS = new URL('../../绘图API设置/脚本/HuiTuAPISheZhi.js', import.meta.url).href;
const HUI_TU_YING_YONG_JS = new URL('../../绘图API设置/脚本/HuiTuYingYong.js', import.meta.url).href;

/** 方案卡片上的状态小字 */
const ZHUANG_TAI_WEN_ZI = {
    global: '应用全局',
    plugin: '仅用于插件',
    fail: '连接失败',
    applied: '已应用',
};

/** 标签页定义（ku = 属于哪个库 / 扫哪个储存文件夹；leiXing = 按 JSON 里的「类型」过滤） */
const BIAO_QIAN = [
    { id: 'yuyan', ku: 'yuyan', wen: '语言 API' },
    { id: 'local', ku: 'huitu', wen: '本地绘图', leiXing: '本地绘图' },
    { id: 'relay', ku: 'huitu', wen: '中转站', leiXing: '中转站' },
    { id: 'official', ku: 'huitu', wen: '官方', leiXing: '官方' },
];

/** 各库的窗口标题 */
const KU_BIAO_TI = {
    yuyan: '语言 API 库',
    huitu: '绘图 API 库',
};

let kuWin = null;
let kuCtrl = null;
let ctxRef = {};
let kuEls = {};
let shanChuMoShi = false;
let dangQianLieBiao = [];
let xuanZhongXuHao = null;
let dangQianTab = 'yuyan';

function dangQianDingYi() {
    return BIAO_QIAN.find((t) => t.id === dangQianTab) || BIAO_QIAN[0];
}

/** 当前是哪个库：'yuyan' | 'huitu' */
function dangQianKu() {
    return dangQianDingYi().ku;
}

/** 当前库该显示的标签页（语言库只有语言 API；绘图库只有本地绘图 / 中转站 / 官方） */
function dangQianKuBiaoQian() {
    return BIAO_QIAN.filter((t) => t.ku === dangQianKu());
}

/**
 * 打开（或重新显示）API 库面板
 * @param {object} ctx  { iconUrl, toast, getSettings, persist, openApiLib }
 * @param {string} [tab]  可选：'yuyan' | 'local' | 'relay' | 'official'
 *                        传 'yuyan' 打开语言 API 库；传绘图三页之一打开绘图 API 库
 */
export function openYuYanAPIKu(ctx = {}, tab = '') {
    Object.assign(ctxRef, ctx);
    const kuBianLe = BIAO_QIAN.some((t) => t.id === tab) && BIAO_QIAN.find((t) => t.id === tab).ku !== dangQianKu();
    if (BIAO_QIAN.some((t) => t.id === tab)) dangQianTab = tab;
    if (!kuWin) build();

    // 换库了：清掉上一个库的选中，重画标题和标签页
    if (kuBianLe) xuanZhongXuHao = null;

    // 每次打开自动退出删除模式，避免忘记关
    sheZhiShanChuMoShi(false);
    gengXinKuTou();

    kuWin.classList.add('open');
    kuCtrl?.refresh();
    shuaXin(); // 以档案文件夹的真实状态为准
}

/* ---------------- 构建面板 ---------------- */

function build() {
    loadCss(CSS_URL);

    kuWin = document.createElement('div');
    kuWin.id = 'wdjg-api-ku-win';
    kuWin.className = 'wdjg-window wdjg-api-ku-win';
    kuWin.setAttribute('role', 'dialog');
    kuWin.setAttribute('aria-label', KU_BIAO_TI[dangQianKu()]);
    kuWin.innerHTML = `
        <div class="wdjg-zoom">
            <header class="wdjg-header" data-window-drag>
                <div class="wdjg-header-left">
                    <div class="wdjg-logo"><img src="${ctxRef.iconUrl || ''}" alt="" draggable="false"></div>
                    <div class="wdjg-title-wrap">
                        <div class="wdjg-title" id="wdjg-api-ku-title">${KU_BIAO_TI[dangQianKu()]}</div>
                        <div class="wdjg-subtitle" id="wdjg-api-ku-sub">点方案选中 · 双击编辑</div>
                    </div>
                </div>
                <div class="wdjg-header-actions">
                    <button type="button" class="wdjg-api-icon-btn" data-act="close" title="关闭">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            </header>
            <div class="wdjg-api-ku-tabs" id="wdjg-api-ku-tabs" role="tablist"></div>
            <div class="wdjg-body wdjg-api-ku-body">
                <div class="wdjg-api-ku-grid" id="wdjg-api-ku-grid"></div>
            </div>
            <footer class="wdjg-api-ku-foot">
                <button type="button" class="wdjg-api-btn wdjg-api-btn-gold" data-act="add">
                    <i class="fa-solid fa-plus"></i>&nbsp;添加方案
                </button>
                <button type="button" class="wdjg-api-btn" data-act="del" id="wdjg-api-del">
                    删除方案
                </button>
                <button type="button" class="wdjg-api-btn" data-act="apply" id="wdjg-api-apply">
                    应用选择
                </button>
            </footer>
        </div>
    `;
    document.body.appendChild(kuWin);

    kuEls = {
        grid: kuWin.querySelector('#wdjg-api-ku-grid'),
        del: kuWin.querySelector('#wdjg-api-del'),
        sub: kuWin.querySelector('#wdjg-api-ku-sub'),
        title: kuWin.querySelector('#wdjg-api-ku-title'),
        tabs: kuWin.querySelector('#wdjg-api-ku-tabs'),
    };

    xuanRanBiaoQian();

    kuEls.del.addEventListener('click', () => sheZhiShanChuMoShi(!shanChuMoShi));
    // 关闭按钮 = 退出：连 DOM / 监听 / 样式一起清掉，下次打开重新建
    kuWin.querySelector('[data-act="close"]').addEventListener('click', xiaoHuiYuYanAPIKu);
    kuWin.querySelector('[data-act="add"]').addEventListener('click', daKaiTianJia);
    kuWin.querySelector('[data-act="apply"]').addEventListener('click', dianYingYong);

    // 标签页：切换 = 换一个档案库（绘图库内：本地绘图 / 中转站 / 官方）
    kuEls.tabs.addEventListener('click', (e) => {
        const btn = e.target.closest('.wdjg-api-ku-tab');
        if (btn) qieHuanBiaoQian(btn.dataset.tab);
    });

    // 可拖动 / 可等比缩放的浮动小窗
    kuCtrl = initFloatingWindow(kuWin, {
        storageKey: 'api-lib',
        baseWidth: 460,
        baseHeight: 384,
    });

    // 「保存方案」存完档案 / 应用选择改完状态 → 库开着就当场刷新
    document.addEventListener('wdjg-api-changed', onApiChanged);
    document.addEventListener('wdjg-api-zhuangtai', onApiChanged);

    // 主窗口关闭时统一销毁本面板
    zhuCeQingLi(xiaoHuiYuYanAPIKu);
}

function onApiChanged() {
    if (kuWin && kuWin.classList.contains('open')) shuaXin();
}

/** 销毁方案库面板：移除 DOM、解绑监听、卸载样式、清空状态 */
export function xiaoHuiYuYanAPIKu() {
    document.removeEventListener('wdjg-api-changed', onApiChanged);
    document.removeEventListener('wdjg-api-zhuangtai', onApiChanged);
    kuCtrl?.destroy();
    kuCtrl = null;
    kuWin?.remove();
    kuWin = null;
    kuEls = {};
    shanChuMoShi = false;
    dangQianLieBiao = [];
    xuanZhongXuHao = null;
    xieZaiCss(CSS_URL);
}

/* ---------------- 标签页 ---------------- */

/** 只画当前库的标签页（语言库 1 个；绘图库 3 个） */
function xuanRanBiaoQian() {
    if (!kuEls.tabs) return;
    const lie = dangQianKuBiaoQian();
    kuEls.tabs.classList.toggle('single', lie.length === 1);
    kuEls.tabs.innerHTML = lie
        .map(
            (t) =>
                `<button type="button" class="wdjg-api-ku-tab" role="tab" data-tab="${t.id}">${t.wen}</button>`
        )
        .join('');
    gengXinBiaoQianAnNiu();
}

/** 刷新窗口标题 + 标签页（换库后调用） */
function gengXinKuTou() {
    const ku = dangQianKu();
    if (kuEls.title) kuEls.title.textContent = KU_BIAO_TI[ku];
    kuWin?.setAttribute('aria-label', KU_BIAO_TI[ku]);
    xuanRanBiaoQian();
}

function gengXinBiaoQianAnNiu() {
    if (!kuEls.tabs) return;
    kuEls.tabs.querySelectorAll('.wdjg-api-ku-tab').forEach((btn) => {
        const active = btn.dataset.tab === dangQianTab;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
}

function qieHuanBiaoQian(id) {
    // 只允许切到当前库里的标签（另一个库的标签不在 DOM 里，也切不过去）
    if (!dangQianKuBiaoQian().some((t) => t.id === id) || id === dangQianTab) return;
    dangQianTab = id;
    xuanZhongXuHao = null;
    sheZhiShanChuMoShi(false);
    gengXinBiaoQianAnNiu();
    shuaXin();
}

/* ---------------- 按当前标签扫描 ---------------- */

async function saoDangQian() {
    const tab = dangQianDingYi();
    const quanBu = await saoTiaoMu(tab.ku);
    return tab.leiXing ? quanBu.filter((t) => t.leiXing === tab.leiXing) : quanBu;
}

/** 方案的状态记录（语言 → yingYongZhuangTai；绘图 → huiTuZhuangTai） */
function quZhuangTai(tiao) {
    const s = ctxRef.getSettings?.();
    if (!s) return null;
    const key = fangAnKey(tiao);
    if (dangQianTab === 'yuyan') return s.yingYongZhuangTai?.[key] || null;
    return s.huiTuZhuangTai?.[key] || null;
}

/** 按需加载对应设置面板并打开 */
async function daKaiTianJia() {
    const tab = dangQianDingYi();
    if (tab.id === 'yuyan') {
        try {
            const m = await jiaZaiMoKuai(SHE_ZHI_JS);
            m.openYuYanAPISheZhi(ctxRef);
        } catch (err) {
            ctxRef.toast?.('语言 API 设置加载失败：' + (err?.message || err));
        }
        return;
    }
    try {
        const m = await jiaZaiMoKuai(HUI_TU_SHE_ZHI_JS);
        m.openHuiTuAPISheZhi(ctxRef, tab.id);
    } catch (err) {
        ctxRef.toast?.('绘图 API 设置加载失败：' + (err?.message || err));
    }
}

/** 方案的状态记录 key：编号 + 名称 + 网址 + 模型（方案内容变了就不沿用旧状态） */
function fangAnKey(tiao) {
    return [tiao.xuHao || '', tiao.mingCheng || '', tiao.wangZhi || '', tiao.moXing || ''].join('|');
}

/* ---------------- 扫描档案 → 生成按钮 ---------------- */

async function shuaXin() {
    if (!kuEls.grid) return;
    const tab = dangQianDingYi();
    kuEls.grid.innerHTML = '<div class="wdjg-api-ku-tip">正在读取方案…</div>';

    let lieBiao = [];
    try {
        lieBiao = await saoDangQian();
    } catch (err) {
        kuEls.grid.innerHTML = `<div class="wdjg-api-ku-tip err">读取方案失败：${err?.message || err}</div>`;
        return;
    }
    // 扫描期间面板可能已被关闭 / 切了标签
    if (!kuEls.grid || dangQianDingYi().id !== tab.id) return;

    dangQianLieBiao = lieBiao;

    // 选中的方案没了（被删 / 文件被删）→ 清掉选中
    if (xuanZhongXuHao && !lieBiao.some((t) => t.xuHao === xuanZhongXuHao)) {
        xuanZhongXuHao = null;
    }
    gengXinFuBiaoTi();

    kuEls.grid.innerHTML = '';
    if (lieBiao.length === 0) {
        const shuo = tab.id === 'yuyan' ? '还没有保存的方案' : `还没有${tab.wen}方案`;
        kuEls.grid.innerHTML = `<div class="wdjg-api-ku-tip">${shuo}<br>点下面「添加方案」新建一个</div>`;
        return;
    }

    for (const tiao of lieBiao) {
        const name = tiao.mingCheng || tiao.xuHao;
        const zt = quZhuangTai(tiao);
        const ztWen = zt && ZHUANG_TAI_WEN_ZI[zt.zt] ? ZHUANG_TAI_WEN_ZI[zt.zt] : '';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wdjg-api-plan-btn' + (tiao.xuHao === xuanZhongXuHao ? ' selected' : '');
        btn.dataset.xuhao = tiao.xuHao;
        btn.title =
            `文件：${quMuLuMing(tab.ku)}/${tiao.wenJian || tiao.xuHao + '.json'}\n模型：${tiao.moXing || ''}\n网址：${tiao.wangZhi || ''}\n单击选中 · 双击编辑` +
            (ztWen ? `\n状态：${ztWen}${zt.msg ? '（' + zt.msg + '）' : ''}` : '');

        const nameEl = document.createElement('span');
        nameEl.className = 'wdjg-api-plan-name';
        nameEl.textContent = name;

        // 第一行：方案名 + 状态小字（应用全局 / 仅用于插件 / 连接失败 / 已应用）
        const topEl = document.createElement('span');
        topEl.className = 'wdjg-api-plan-top';
        topEl.appendChild(nameEl);
        if (ztWen) {
            const badgeEl = document.createElement('span');
            badgeEl.className = 'wdjg-api-plan-badge ' + zt.zt;
            badgeEl.textContent = ztWen;
            topEl.appendChild(badgeEl);
        }

        const subEl = document.createElement('span');
        subEl.className = 'wdjg-api-plan-sub';
        subEl.textContent = tiao.moXing || tiao.houDuan || tiao.leiXing || '';

        btn.appendChild(topEl);
        btn.appendChild(subEl);
        btn.addEventListener('click', () => dianFangAn(tiao));
        btn.addEventListener('dblclick', (e) => {
            e.preventDefault();
            if (shanChuMoShi) return;
            bianJiFangAn(tiao);
        });
        kuEls.grid.appendChild(btn);
    }
}

/* ---------------- 点方案按钮 ---------------- */

async function dianFangAn(tiao) {
    // 删除模式：连档案一起删掉
    if (shanChuMoShi) {
        try {
            await shanChuTiaoMu(tiao.xuHao, dangQianKu());
            ctxRef.toast?.(`已删除方案「${tiao.mingCheng || tiao.xuHao}」和对应 JSON 文件`);
        } catch (err) {
            ctxRef.toast?.('删除失败：' + (err?.message || err));
        }
        shuaXin();
        return;
    }

    // 普通模式：选中 / 取消选中
    xuanZhongXuHao = xuanZhongXuHao === tiao.xuHao ? null : tiao.xuHao;
    kuEls.grid.querySelectorAll('.wdjg-api-plan-btn').forEach((btn) => {
        btn.classList.toggle('selected', btn.dataset.xuhao === xuanZhongXuHao);
    });
    gengXinFuBiaoTi();
}

/** 双击：打开对应设置面板回填，方便改完再保存 */
async function bianJiFangAn(tiao) {
    const tab = dangQianDingYi();
    if (tab.id === 'yuyan') {
        try {
            const m = await jiaZaiMoKuai(SHE_ZHI_JS);
            m.openYuYanAPISheZhi(ctxRef);
            m.tianChongPeiZhi(tiao);
            ctxRef.toast?.(`已回填方案「${tiao.mingCheng || tiao.xuHao}」到设置面板`);
        } catch (err) {
            ctxRef.toast?.('语言 API 设置加载失败：' + (err?.message || err));
        }
        return;
    }
    try {
        const m = await jiaZaiMoKuai(HUI_TU_SHE_ZHI_JS);
        m.openHuiTuAPISheZhi(ctxRef, tab.id);
        m.tianChongHuiTuPeiZhi(tiao);
        ctxRef.toast?.(`已回填方案「${tiao.mingCheng || tiao.xuHao}」到绘图设置面板`);
    } catch (err) {
        ctxRef.toast?.('绘图 API 设置加载失败：' + (err?.message || err));
    }
}

/* ---------------- 应用选择 ---------------- */

async function dianYingYong() {
    const tiao = dangQianLieBiao.find((t) => t.xuHao === xuanZhongXuHao);
    if (!tiao) {
        ctxRef.toast?.('先在下面点一个方案选中它，再点「应用选择」');
        return;
    }
    if (!kuWin) return;

    const tab = dangQianDingYi();
    const gongYong = {
        mingCheng: tiao.mingCheng || tiao.xuHao,
        wangZhi: tiao.wangZhi || '',
        miYao: tiao.miYao || '',
        moXing: tiao.moXing || '',
        fangAnKey: fangAnKey(tiao),
    };

    if (tab.id === 'yuyan') {
        try {
            const m = await jiaZaiMoKuai(YING_YONG_JS);
            m.daKaiYingYongXuanZe(kuWin.querySelector('.wdjg-zoom'), gongYong, ctxRef);
        } catch (err) {
            ctxRef.toast?.('应用选择加载失败：' + (err?.message || err));
        }
        return;
    }

    try {
        const m = await jiaZaiMoKuai(HUI_TU_YING_YONG_JS);
        m.daKaiHuiTuYingYong(
            kuWin.querySelector('.wdjg-zoom'),
            {
                ...gongYong,
                leiXing: tiao.leiXing || tab.leiXing,
                houDuan: tiao.houDuan || '',
                gongZuoLiu: tiao.gongZuoLiu || '',
            },
            ctxRef
        );
    } catch (err) {
        ctxRef.toast?.('应用选择加载失败：' + (err?.message || err));
    }
}

/* ---------------- 删除模式开关 ---------------- */

function sheZhiShanChuMoShi(kai) {
    shanChuMoShi = kai;
    if (!kuEls.del) return;
    kuEls.del.classList.toggle('active', kai);
    kuEls.del.textContent = kai ? '取消删除' : '删除方案';
    kuEls.del.title = kai
        ? '删除模式：点要删除的方案按钮即可删除；再点本按钮退出'
        : '点我进入删除模式，然后点库里不要的方案按钮即可删除';
    kuEls.grid?.classList.toggle('deleting', kai);
    gengXinFuBiaoTi();
}

/* ---------------- 副标题（显示当前选中） ---------------- */

function gengXinFuBiaoTi() {
    if (!kuEls.sub) return;
    if (shanChuMoShi) {
        kuEls.sub.textContent = '删除模式：点方案即删除';
        return;
    }
    const tiao = dangQianLieBiao.find((t) => t.xuHao === xuanZhongXuHao);
    kuEls.sub.textContent = tiao
        ? `已选中：${tiao.mingCheng || tiao.xuHao}`
        : '点方案选中 · 双击编辑';
}

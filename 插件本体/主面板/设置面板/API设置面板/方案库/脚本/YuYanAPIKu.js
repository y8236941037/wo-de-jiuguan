/**
 * YuYanAPIKu.js — 「方案库」面板
 * 位置：插件本体/主面板/设置面板/API设置面板/方案库/脚本/
 * 样式：方案库/外观/YuYanAPIKu.css
 * 对应 Godot：yu_yan_api_ku_gen_jie_dian.tscn
 *
 * 方案按钮不是记在配置里，而是扫酒馆用户文件目录里的 YuYanAPI001.md … 生成：
 *   - 文件在 → 按钮在；文件被删 / 条目被删 → 重新扫描后按钮就没了
 *   - 单击方案 → 选中（高亮），再点「应用选择」决定去向
 *   - 双击方案 → 打开「语言 API 设置」回填，方便改完再保存
 *   - 「删除方案」→ 进入删除模式（按钮变红变「取消删除」），再点方案 → 连档案一起删掉
 *   - 「添加方案」→ 打开「语言 API 设置」面板去填网址/密钥/模型并保存
 *   - 「应用选择」→ 弹窗选：仅用于插件 / 应用全局（新建连接档案并启用）
 *
 * 按需加载：
 *   本模块在点「语言 API 设置 → 打开」时才被动态 import；
 *   「语言 API 设置」与「应用选择」两个面板点到时才继续动态 import。
 * 关闭 / 退出：
 *   关闭按钮或主窗口关闭 → xiaoHuiYuYanAPIKu()：移除 DOM、解绑 document 监听、卸载样式。
 */
import { loadCss, xieZaiCss } from '../../../../../公共/脚本/YangShiJiaZai.js';
import { jiaZaiMoKuai } from '../../../../../公共/脚本/AnXuJiaZai.js';
import { initFloatingWindow } from '../../../../../公共/脚本/ChuangKou.js';
import { zhuCeQingLi } from '../../../../../公共/脚本/ZhuTiQingLi.js';
import { saoTiaoMu, shanChuTiaoMu } from './APIDangAn.js';

const CSS_URL = new URL('../外观/YuYanAPIKu.css', import.meta.url).href;
const SHE_ZHI_JS = new URL('../../语言API设置/脚本/YuYanAPISheZhi.js', import.meta.url).href;
const YING_YONG_JS = new URL('../../应用选择/脚本/YingYongXuanZe.js', import.meta.url).href;

/** 方案卡片上的状态小字（与 应用选择/脚本/YingYongXuanZe.js 的 ZHUANG_TAI_WEN_ZI 保持一致） */
const ZHUANG_TAI_WEN_ZI = {
    global: '应用全局',
    plugin: '仅用于插件',
    fail: '连接失败',
};

let kuWin = null;
let kuCtrl = null;
let ctxRef = {};
let kuEls = {};
let shanChuMoShi = false;
let dangQianLieBiao = [];
let xuanZhongXuHao = null;

/**
 * 打开（或重新显示）方案库面板
 * ctx: { iconUrl, toast, getSettings, persist, openApiLib }
 */
export function openYuYanAPIKu(ctx = {}) {
    Object.assign(ctxRef, ctx);
    if (!kuWin) build();

    // 每次打开自动退出删除模式，避免忘记关
    sheZhiShanChuMoShi(false);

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
    kuWin.setAttribute('aria-label', '方案库');
    kuWin.innerHTML = `
        <div class="wdjg-zoom">
            <header class="wdjg-header" data-window-drag>
                <div class="wdjg-header-left">
                    <div class="wdjg-logo"><img src="${ctxRef.iconUrl || ''}" alt="" draggable="false"></div>
                    <div class="wdjg-title-wrap">
                        <div class="wdjg-title">方案库</div>
                        <div class="wdjg-subtitle" id="wdjg-api-ku-sub">点方案选中 · 双击编辑</div>
                    </div>
                </div>
                <div class="wdjg-header-actions">
                    <button type="button" class="wdjg-api-icon-btn" data-act="close" title="关闭">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            </header>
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
    };

    kuEls.del.addEventListener('click', () => sheZhiShanChuMoShi(!shanChuMoShi));
    // 关闭按钮 = 退出：连 DOM / 监听 / 样式一起清掉，下次打开重新建
    kuWin.querySelector('[data-act="close"]').addEventListener('click', xiaoHuiYuYanAPIKu);
    kuWin.querySelector('[data-act="add"]').addEventListener('click', () => daKaiSheZhi());
    kuWin.querySelector('[data-act="apply"]').addEventListener('click', dianYingYong);

    // 可拖动 / 可等比缩放的浮动小窗
    kuCtrl = initFloatingWindow(kuWin, {
        storageKey: 'api-lib',
        baseWidth: 460,
        baseHeight: 360,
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

/** 按需加载「语言 API 设置」面板并打开 */
async function daKaiSheZhi() {
    try {
        const m = await jiaZaiMoKuai(SHE_ZHI_JS);
        m.openYuYanAPISheZhi(ctxRef);
    } catch (err) {
        ctxRef.toast?.('语言 API 设置加载失败：' + (err?.message || err));
    }
}

/** 方案的状态记录 key：编号 + 名称 + 网址 + 模型（方案内容变了就不沿用旧状态） */
function fangAnKey(tiao) {
    return [tiao.xuHao || '', tiao.mingCheng || '', tiao.wangZhi || '', tiao.moXing || ''].join('|');
}

/* ---------------- 扫描档案 → 生成按钮 ---------------- */

async function shuaXin() {
    if (!kuEls.grid) return;
    kuEls.grid.innerHTML = '<div class="wdjg-api-ku-tip">正在扫描档案…</div>';

    let lieBiao = [];
    try {
        lieBiao = await saoTiaoMu();
    } catch (err) {
        kuEls.grid.innerHTML = `<div class="wdjg-api-ku-tip err">扫描档案失败：${err?.message || err}</div>`;
        return;
    }
    // 扫描期间面板可能已被关闭
    if (!kuEls.grid) return;

    dangQianLieBiao = lieBiao;

    // 选中的方案没了（被删 / 文件被删）→ 清掉选中
    if (xuanZhongXuHao && !lieBiao.some((t) => t.xuHao === xuanZhongXuHao)) {
        xuanZhongXuHao = null;
    }
    gengXinFuBiaoTi();

    kuEls.grid.innerHTML = '';
    if (lieBiao.length === 0) {
        kuEls.grid.innerHTML =
            '<div class="wdjg-api-ku-tip">还没有保存的方案<br>点下面「添加方案」新建一个</div>';
        return;
    }

    for (const tiao of lieBiao) {
        const name = tiao.mingCheng || tiao.xuHao;
        const zt = ctxRef.getSettings?.()?.yingYongZhuangTai?.[fangAnKey(tiao)];
        const ztWen = zt && ZHUANG_TAI_WEN_ZI[zt.zt] ? ZHUANG_TAI_WEN_ZI[zt.zt] : '';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wdjg-api-plan-btn' + (tiao.xuHao === xuanZhongXuHao ? ' selected' : '');
        btn.dataset.xuhao = tiao.xuHao;
        btn.title =
            `${tiao.xuHao}｜模型：${tiao.moXing || ''}\n网址：${tiao.wangZhi || ''}\n单击选中 · 双击编辑` +
            (ztWen ? `\n状态：${ztWen}${zt.msg ? '（' + zt.msg + '）' : ''}` : '');

        const nameEl = document.createElement('span');
        nameEl.className = 'wdjg-api-plan-name';
        nameEl.textContent = name;

        // 第一行：方案名 + 状态小字（应用全局 / 仅用于插件 / 连接失败）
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
        subEl.textContent = tiao.moXing || tiao.xuHao;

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
            await shanChuTiaoMu(tiao.xuHao);
            ctxRef.toast?.(`已删除方案「${tiao.mingCheng || tiao.xuHao}」`);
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

/** 双击：打开「语言 API 设置」回填，方便改完再保存 */
async function bianJiFangAn(tiao) {
    try {
        const m = await jiaZaiMoKuai(SHE_ZHI_JS);
        m.openYuYanAPISheZhi(ctxRef);
        m.tianChongPeiZhi(tiao);
        ctxRef.toast?.(`已回填方案「${tiao.mingCheng || tiao.xuHao}」到设置面板`);
    } catch (err) {
        ctxRef.toast?.('语言 API 设置加载失败：' + (err?.message || err));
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
    try {
        const m = await jiaZaiMoKuai(YING_YONG_JS);
        m.daKaiYingYongXuanZe(
            kuWin.querySelector('.wdjg-zoom'),
            {
                mingCheng: tiao.mingCheng || tiao.xuHao,
                wangZhi: tiao.wangZhi || '',
                miYao: tiao.miYao || '',
                moXing: tiao.moXing || '',
                fangAnKey: fangAnKey(tiao),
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

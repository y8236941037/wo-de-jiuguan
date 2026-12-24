/**
 * YuYanAPIKu.js — 「方案库」面板
 * 位置：插件本体/主面板/设置面板/API设置面板/方案库/脚本/
 * 样式：方案库/外观/YuYanAPIKu.css
 * 对应 Godot：yu_yan_api_ku_gen_jie_dian.tscn
 *
 * 方案按钮不是记在配置里，而是扫酒馆用户文件目录里的 YuYanAPI001.md … 生成：
 *   - 文件在 → 按钮在；文件被删 / 条目被删 → 重新扫描后按钮就没了
 *   - 点「删除」进入删除模式（按钮变红变「取消」），再点方案按钮 → 连档案一起删掉
 *   - 点方案按钮（普通模式）→ 回填到「语言 API 设置」面板
 *   - 「＋ 添加方案」→ 打开「语言 API 设置」面板去填网址/密钥/模型并保存
 */
import { loadCss } from '../../../../../公共/脚本/YangShiJiaZai.js';
import { initFloatingWindow } from '../../../../../公共/脚本/ChuangKou.js';
import { saoTiaoMu, shanChuTiaoMu } from './APIDangAn.js';
import { openYuYanAPISheZhi, tianChongPeiZhi } from '../../语言API设置/脚本/YuYanAPISheZhi.js';

let kuWin = null;
let kuCtrl = null;
let ctxRef = {};
let kuEls = {};
let shanChuMoShi = false;
let yiJianTing = false;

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
    loadCss(new URL('../外观/YuYanAPIKu.css', import.meta.url).href);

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
                        <div class="wdjg-subtitle">点方案回填配置</div>
                    </div>
                </div>
                <div class="wdjg-header-actions">
                    <button type="button" class="wdjg-api-del-btn" id="wdjg-api-del">删除</button>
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
                <button type="button" class="wdjg-api-btn" data-act="set">
                    <i class="fa-solid fa-sliders"></i>&nbsp;语言 API 设置
                </button>
            </footer>
        </div>
    `;
    document.body.appendChild(kuWin);

    kuEls = {
        grid: kuWin.querySelector('#wdjg-api-ku-grid'),
        del: kuWin.querySelector('#wdjg-api-del'),
    };

    kuEls.del.addEventListener('click', () => sheZhiShanChuMoShi(!shanChuMoShi));
    kuWin.querySelector('[data-act="close"]').addEventListener('click', () => {
        kuWin.classList.remove('open');
    });
    kuWin.querySelector('[data-act="add"]').addEventListener('click', () => openYuYanAPISheZhi(ctxRef));
    kuWin.querySelector('[data-act="set"]').addEventListener('click', () => openYuYanAPISheZhi(ctxRef));

    // 可拖动 / 可等比缩放的浮动小窗
    kuCtrl = initFloatingWindow(kuWin, {
        storageKey: 'api-lib',
        baseWidth: 460,
        baseHeight: 360,
    });

    // 「保存方案」存完档案后会发这个事件 → 库开着就当场刷新
    if (!yiJianTing) {
        yiJianTing = true;
        document.addEventListener('wdjg-api-changed', () => {
            if (kuWin && kuWin.classList.contains('open')) shuaXin();
        });
    }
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

    kuEls.grid.innerHTML = '';
    if (lieBiao.length === 0) {
        kuEls.grid.innerHTML =
            '<div class="wdjg-api-ku-tip">还没有保存的方案<br>点下面「添加方案」新建一个</div>';
        return;
    }

    for (const tiao of lieBiao) {
        const name = tiao.mingCheng || tiao.xuHao;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wdjg-api-plan-btn';
        btn.dataset.xuhao = tiao.xuHao;
        btn.title = `${tiao.xuHao}｜模型：${tiao.moXing || ''}\n网址：${tiao.wangZhi || ''}\n点击把这份配置调回到「语言 API 设置」面板`;

        const nameEl = document.createElement('span');
        nameEl.className = 'wdjg-api-plan-name';
        nameEl.textContent = name;
        const subEl = document.createElement('span');
        subEl.className = 'wdjg-api-plan-sub';
        subEl.textContent = tiao.moXing || tiao.xuHao;

        btn.appendChild(nameEl);
        btn.appendChild(subEl);
        btn.addEventListener('click', () => dianFangAn(tiao));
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

    // 普通模式：回填到「语言 API 设置」面板
    openYuYanAPISheZhi(ctxRef);
    tianChongPeiZhi(tiao);
    ctxRef.toast?.(`已回填方案「${tiao.mingCheng || tiao.xuHao}」`);
}

/* ---------------- 删除模式开关 ---------------- */

function sheZhiShanChuMoShi(kai) {
    shanChuMoShi = kai;
    if (!kuEls.del) return;
    kuEls.del.classList.toggle('active', kai);
    kuEls.del.textContent = kai ? '取消' : '删除';
    kuEls.del.title = kai
        ? '删除模式：点要删除的方案按钮即可删除；再点本按钮退出'
        : '点我进入删除模式，然后点库里不要的方案按钮即可删除';
}

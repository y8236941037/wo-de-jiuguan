/**
 * DangQianShiJie.js — 「当前世界」面板（位置：插件本体/主面板/当前世界/框架/脚本/）
 * 样式：../外观/DangQianShiJie.css    素材：../../素材/（背景-当前世界.jpg、图标-当前世界.png、图标-玩家背包.png、图标-意见本.png）
 *
 * 主面板「当前世界」卡片打开（v0.11.0 起）。一个面板，三个签页 + 一个页脚链接：
 *   · 角色库 — 玩家属性（玩家卡 + 属性类别，可增删改、按存档保存）/ 非玩家（当前聊天的角色或群成员）
 *              挂 插件功能区/故事区/人物/界面的脚本/角色库.js 的 mountCharacterLibrary
 *   · 世界书 — 当前存档在用的世界书，查看与开关条目
 *              挂 插件功能区/故事区/世界书/界面框架/世界书.js 的 mountWorldBook
 *   · 物品   — 物品面板（按种类分签页）；签页顶部的「⬅ 玩家背包」链接按钮点开玩家背包（物品面板视图）
 *              挂 插件功能区/故事区/物品/脚本/WuPin.js 的 mountItemPanel
 *   · 意见本 — 卡片页脚链接「意见本 · 建议与问题」打开（原「万界背包 · 意见本」）；按存档存、可提交
 * 注：万界背包（通用存储区：从游戏里提取的物品 / 人物等）是另一回事，保留在主面板「万界背包」卡（主面板/万界背包/）。
 * 数据都按「当前存档」分开（走 公共/脚本/CunDang.js）。
 *
 * 导出：mountDangQianShiJie(container, ctx) → { reload, switchTo, destroy }
 *   ctx.toast(text)                 小提示
 *   ctx.getContext?()               酒馆 getContext（取当前存档）
 *   ctx.youXia                      角色库接口（saoMiaoYouXia / saoMiaoLeiBie / quGuShiMing / quLeiBie / baoCunLeiBie / loadCharacters）
 *   ctx.loadJiuGuanBooks?()         世界书接口（saoMiaoJiuGuanShiJieShu：当前存档在用的世界书）
 *   ctx.wuPin                       物品面板接口（api / toast）
 *   ctx.openPlayerBag?()            物品签页「⬅ 玩家背包」链接按钮点击时调用：打开物品面板视图
 *   ctx.openedWith?                 'opinion'：一打开就进意见本（智能体面板跳转用）
 */
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';
import { huoQuDangQianCunDang } from '../../../../公共/脚本/CunDang.js';
import { qingQiuChaJian } from '../../../../公共/脚本/JiuGuanShuJu.js';
import { mountCharacterLibrary } from '../../../../../插件功能区/故事区/人物/界面的脚本/角色库.js';
import { mountWorldBook } from '../../../../../插件功能区/故事区/世界书/界面框架/世界书.js';
import { mountItemPanel } from '../../../../../插件功能区/故事区/物品/脚本/WuPin.js';
import { shuJuXinXiMing, chongXinZhengLi, baoCunDangQian } from '../../../万界背包/框架/脚本/CangKuTongBu.js';

const CSS_URL = new URL('../外观/DangQianShiJie.css', import.meta.url).href;
/** 素材按模块地址算成绝对 URL：面板在别的目录下打开时，写在 HTML/CSS 里的相对路径会按文档地址解析而 404 */
const SU_CAI = (name) => new URL('../../素材/' + name, import.meta.url).href;
const SU_CAI_RENWU = (name) => new URL('../../../../../插件功能区/故事区/人物/素材/' + name, import.meta.url).href;

/** 外层签页：角色库 / 世界书 / 物品 / 我的背包；opinion 不在签页上（页脚链接进入） */
const QIAN_YE = [
    { id: 'jsk', label: '角色库', 图标: new URL('../../../../../插件功能区/故事区/人物/素材/图标-群侠.png', import.meta.url).href },
    { id: 'sjs', label: '世界书', 图标: new URL('../../../../../插件功能区/故事区/世界书/素材/图标-摊开书.png', import.meta.url).href },
    { id: 'wp', label: '物品', 图标: SU_CAI('图标-玩家背包.png') },
    { id: 'bag', label: '我的背包', 图标: SU_CAI('图标-玩家背包.png') },
];

function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function shiJianWenZi(ts) {
    if (!ts) return '—';
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function mountDangQianShiJie(container, ctx = {}) {
    loadCss(CSS_URL);

    let destroyed = false;
    let active = String(ctx.openedWith || '').startsWith('opinion') ? 'opinion' : 'jsk';
    let opinionList = [];
    let opinionText = '';
    let busy = false;
    let seq = 0;

    container.innerHTML = `
        <div class="wdjg-dqsj">
            <div class="wdjg-dqsj-head">
                <div class="wdjg-dqsj-title"><img src="${SU_CAI('图标-当前世界.png')}" alt="">当前世界</div>
                <div class="wdjg-dqsj-cun" data-role="cun"></div>
            </div>
            <div class="wdjg-dqsj-tabs" role="tablist" data-role="tabs"></div>
            <div class="wdjg-dqsj-main" data-role="main"></div>
            <div class="wdjg-dqsj-foot" data-role="foot"></div>
        </div>`;
    const root = container.querySelector('.wdjg-dqsj');
    root.style.setProperty('--wdjg-dqsj-bg', `url("${SU_CAI('背景-当前世界.jpg')}")`);
    const cunEl = root.querySelector('[data-role="cun"]');
    const tabsEl = root.querySelector('[data-role="tabs"]');
    const mainEl = root.querySelector('[data-role="main"]');
    const footEl = root.querySelector('[data-role="foot"]');

    const toast = (t) => ctx.toast?.(t);
    const curCun = () => huoQuDangQianCunDang(ctx.getContext);

    /* ---------------- 子面板（挂在 mainEl 里，同一时间只挂一个） ---------------- */

    let rolePanel = null; // 角色库（人物/界面的脚本/角色库.js）
    let bookPanel = null; // 世界书（世界书/界面框架/世界书.js）
    let itemPanel = null; // 物品面板（物品/脚本/WuPin.js）

    /** 卸掉已挂的子面板（切签页 / 进意见本 / 销毁时都要清，不留残余） */
    function xiaoHuiZi() {
        rolePanel?.destroy?.();
        rolePanel = null;
        bookPanel?.destroy?.();
        bookPanel = null;
        itemPanel?.destroy?.();
        itemPanel = null;
    }

    /** 已挂的子面板跟着换存档（不重建 DOM） */
    function shuaXinZi() {
        if (rolePanel) rolePanel.reload?.();
        else if (bookPanel) bookPanel.reload?.();
        else if (itemPanel) itemPanel.reload?.();
    }

    function zhuangZai() {
        if (destroyed || active === 'opinion') return;
        xiaoHuiZi();
        if (active === 'jsk') {
            rolePanel = mountCharacterLibrary(mainEl, {
                toast,
                ...(ctx.youXia || {}),
            });
        } else if (active === 'sjs') {
            // 世界书：读当前存档在用的世界书（酒馆加载的世界书），自定义世界书没有数据源时显示空态
            bookPanel = mountWorldBook(mainEl, {
                toast,
                loadJiuGuanBooks: ctx.loadJiuGuanBooks,
            });
        } else if (active === 'wp') {
            // 物品：签页顶部挂一条链接按钮「⬅ 玩家背包」，点它去物品面板视图（玩家背包 = 当前存档的物品）
            itemPanel = mountItemPanel(mainEl, {
                ...(ctx.wuPin || {}),
                toast,
                topLink: {
                    text: '玩家背包',
                    title: '打开玩家背包',
                    onClick: () => ctx.openPlayerBag?.(),
                },
            });
        } else if (active === 'bag') {
            loadBag().catch(() => {});
        }
    }

    /* ---------------- 渲染：我的背包（玩家 / NPC 的个人背包，只展示拥有物） ---------------- */

    let bagState = null; // { 载入中, 玩家背包:[], NPC:[], 属性:{}, cuo }
    let bagWho = '玩家';

    function renderBag() {
        if (!bagState || bagState.载入中) {
            mainEl.innerHTML = '<div class="wdjg-dqsj-empty"><i class="fa-solid fa-spinner fa-spin"></i><p>正在读当前世界的存档……</p></div>';
            return;
        }
        if (bagState.cuo) {
            mainEl.innerHTML = `<div class="wdjg-dqsj-empty"><i class="fa-solid fa-triangle-exclamation"></i><p>${esc(bagState.cuo)}</p></div>`;
            return;
        }
        const cun = curCun();
        const npcList = Array.isArray(bagState.NPC) ? bagState.NPC : [];
        const 列表 = bagWho === '玩家' ? (Array.isArray(bagState.玩家背包) ? bagState.玩家背包 : []) : (npcList.find((n) => n.名称 === bagWho)?.物品 || []);
        mainEl.innerHTML = `
            <div class="wdjg-dqsj-bag">
                <div class="wdjg-dqsj-bag-head">
                    <div class="wdjg-dqsj-bag-title"><img src="${SU_CAI('图标-玩家背包.png')}" alt="">我的背包</div>
                    <div class="wdjg-dqsj-bag-cun">${cun ? `存档：${esc(cun.ming)}　·　${esc(shuJuXinXiMing(cun))}` : '还没有打开聊天存档'}</div>
                </div>
                <div class="wdjg-dqsj-bag-whos">
                    <span class="wdjg-dqsj-bag-who-label">看谁的背包：</span>
                    <div class="wdjg-dqsj-bag-who${bagWho === '玩家' ? ' active' : ''}" data-bag-who="玩家">玩家</div>
                    ${npcList.map((n) => `<div class="wdjg-dqsj-bag-who${n.名称 === bagWho ? ' active' : ''}" data-bag-who="${esc(n.名称)}">${esc(n.名称)}</div>`).join('')}
                </div>
                <div class="wdjg-dqsj-bag-list">
                    ${列表.length
                        ? 列表.map((it) => `
                        <div class="wdjg-dqsj-bag-item">
                            <span class="wdjg-dqsj-bag-item-name">${esc(it.名称)}</span>
                            <span class="wdjg-dqsj-tag">${esc(it.数量 ?? 1)}</span>
                            <span class="wdjg-dqsj-hint">${esc(it.分类 || '')} ${esc(it.简介 || '')}</span>
                        </div>`).join('')
                        : `<div class="wdjg-dqsj-empty"><p>${bagWho === '玩家' ? '玩家背包还是空的。' : '这个 NPC 的背包还是空的。'}</p>
                           <p class="wdjg-dqsj-hint">当前世界只在存档里有内容：在「万界背包 → 从图鉴提取」或故事里把物品放进背包后，这里才会显示。</p></div>`}
                </div>
                <div class="wdjg-dqsj-bag-actions">
                    <button type="button" class="wdjg-btn" data-act="bag-sync"><i class="fa-solid fa-rotate"></i> 重新整理</button>
                    <button type="button" class="wdjg-btn primary" data-act="bag-save"><i class="fa-solid fa-floppy-disk"></i> 存档转移</button>
                </div>
            </div>`;
    }

    async function loadBag() {
        const cun = curCun();
        bagState = { 载入中: true, 玩家背包: [], NPC: [], 属性: {}, cuo: '' };
        if (active === 'bag') renderBag();
        if (!cun) {
            bagState = { 载入中: false, 玩家背包: [], NPC: [], 属性: {}, cuo: '' };
            if (active === 'bag') renderBag();
            return;
        }
        try {
            await chongXinZhengLi(ctx.getContext);
            const w = await qingQiuChaJian(`/tujian/world?存档=${encodeURIComponent(cun.jian)}`, undefined, 'GET');
            const dq = w?.当前世界 || {};
            bagState = {
                载入中: false,
                玩家背包: Array.isArray(dq.玩家背包) ? dq.玩家背包 : [],
                NPC: Array.isArray(dq.NPC) ? dq.NPC : [],
                属性: dq.属性 || {},
                cuo: '',
            };
            if (bagWho !== '玩家' && !bagState.NPC.some((n) => n.名称 === bagWho)) bagWho = '玩家';
        } catch (err) {
            bagState = { 载入中: false, 玩家背包: [], NPC: [], 属性: {}, cuo: String(err?.message || err) };
        }
        if (active === 'bag') renderBag();
    }

    /* ---------------- 渲染：头部 / 签页 / 卡片页脚 ---------------- */

    function renderHead() {
        const cun = curCun();
        cunEl.textContent = cun ? `当前存档：${cun.ming}` : '还没有打开聊天存档';
    }

    function renderTabs() {
        tabsEl.innerHTML = QIAN_YE.map(
            (z) => `<button type="button" class="wdjg-dqsj-tab${z.id === active ? ' active' : ''}" role="tab"
                aria-selected="${z.id === active}" data-tab="${z.id}">
                <img src="${z.图标}" alt=""><span class="wdjg-dqsj-tab-name">${z.label}</span>
            </button>`
        ).join('');
    }

    function renderFoot() {
        const n = opinionList.length;
        footEl.innerHTML = `
            <button type="button" class="wdjg-dqsj-foot-link" data-act="open-opinion">
                <img src="${SU_CAI('图标-意见本.png')}" alt="">
                <span>意见本 · 建议与问题</span>
                <b>${n}</b>
                <i class="fa-solid fa-chevron-right"></i>
            </button>`;
    }

    function renderMain() {
        if (active === 'opinion') return renderOpinion();
        tabsEl.style.display = '';
        footEl.style.display = '';
        renderHead();
        renderTabs();
        zhuangZai();
    }

    /* ---------------- 渲染：意见本（页脚链接进入） ---------------- */

    function renderOpinion() {
        tabsEl.style.display = 'none';
        footEl.style.display = 'none';
        renderHead();
        const rows = opinionList
            .map(
                (o) => `
                <div class="wdjg-dqsj-opinion">
                    <div class="wdjg-dqsj-opinion-t">${esc(o.标题 || '（无标题）')}${o.类型 ? `<span class="wdjg-dqsj-tag">${esc(o.类型)}</span>` : ''}${o.状态 === '已采纳' ? '<span class="wdjg-dqsj-tag ok">已采纳</span>' : ''}</div>
                    <p class="wdjg-dqsj-opinion-c">${esc((o.内容 || '').slice(0, 300))}</p>
                    <div class="wdjg-dqsj-meta">${esc(shiJianWenZi(o.时间))}　${esc(o.提交人 || '我')}</div>
                </div>`
            )
            .join('');
        mainEl.innerHTML = `
            <div class="wdjg-dqsj-opinion-bar">
                <button type="button" class="wdjg-btn" data-act="opinion-back"><i class="fa-solid fa-chevron-left"></i> 返回当前世界</button>
                <span class="wdjg-dqsj-opinion-title"><img src="${SU_CAI('图标-意见本.png')}" alt="">意见本 · 建议与问题</span>
            </div>
            <div class="wdjg-dqsj-opinion-form">
                <textarea class="wdjg-input" data-role="opinion" rows="3" maxlength="2000"
                    placeholder="对插件、面板、智能体的意见或建议，写在这里提交给开发者……">${esc(opinionText)}</textarea>
                <div class="wdjg-dqsj-opinion-act">
                    <button type="button" class="wdjg-btn primary" data-act="opinion-submit" ${busy ? 'disabled' : ''}><img class="wdjg-dqsj-ico" src="${SU_CAI('图标-意见本.png')}" alt=""> 提交意见</button>
                </div>
            </div>
            <div class="wdjg-dqsj-opinion-list">
                ${rows || `<div class="wdjg-dqsj-empty"><img src="${SU_CAI('图标-意见本.png')}" alt=""><p>还没有提交过意见。</p><p class="wdjg-dqsj-hint">写完后点「提交意见」，内容会存进插件目录 主面板/万界背包/意见本/。</p></div>`}
            </div>`;
    }

    /* ---------------- 数据 ---------------- */

    async function reloadOpinion() {
        const cun = curCun();
        if (!cun) {
            opinionList = [];
            renderFoot();
            if (active === 'opinion') renderOpinion();
            return;
        }
        const my = ++seq;
        try {
            const op = await qingQiuChaJian(`/opinion/list?存档=${encodeURIComponent(cun.jian)}`, undefined, 'GET');
            if (destroyed || my !== seq) return;
            opinionList = Array.isArray(op.条目) ? op.条目 : [];
        } catch {
            if (destroyed || my !== seq) return;
        }
        renderFoot();
        if (active === 'opinion') renderOpinion();
    }

    async function run(fn) {
        if (busy) return;
        busy = true;
        try {
            await fn();
        } catch (err) {
            toast(err?.message || String(err));
        } finally {
            busy = false;
        }
    }

    async function submitOpinion() {
        const ta = mainEl.querySelector('[data-role="opinion"]');
        const text = String(ta ? ta.value : opinionText || '').trim();
        if (!text) return toast('先写点意见再提交');
        const r = await qingQiuChaJian('/opinion/add', { 存档: curCun()?.jian || '', 内容: text }, 'POST');
        opinionText = '';
        toast(r.追加 ? '已追加到上次的意见里' : '已提交，谢谢你的意见');
        await reloadOpinion();
    }

    /* ---------------- 事件 ---------------- */

    function openOpinion(on) {
        if (destroyed) return;
        if (on) {
            if (active === 'opinion') return;
            active = 'opinion';
            xiaoHuiZi();
            mainEl.innerHTML = '<div class="wdjg-dqsj-empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
            renderHead();
            tabsEl.style.display = 'none';
            footEl.style.display = 'none';
            reloadOpinion().catch(() => {});
            return;
        }
        if (active !== 'opinion') return;
        active = 'jsk';
        renderMain();
    }

    function onClick(e) {
        const el = e.target.closest('[data-tab], [data-act], [data-bag-who]');
        if (!el || !root.contains(el)) return;
        if (el.dataset.bagWho !== undefined) {
            if (el.dataset.bagWho === bagWho) return;
            bagWho = el.dataset.bagWho;
            return renderBag();
        }
        // 只认当前世界自己的签页（外层 data-role="tabs"）：子面板（角色库 玩家/非玩家、物品…）也有带 data-tab 的
        // 按钮，冒泡上来若归本面板处理会把子面板整个卸掉 —— 子面板自己监听、自己切换
        if (el.dataset.tab !== undefined && !el.dataset.act && tabsEl.contains(el)) {
            const id = el.dataset.tab;
            if (id === active) return;
            active = id;
            renderMain();
            return;
        }
        switch (el.dataset.act) {
            case 'open-opinion':
                return openOpinion(true);
            case 'opinion-back':
                return openOpinion(false);
            case 'opinion-submit':
                return run(submitOpinion);
            case 'bag-sync':
                return run(async () => {
                    await loadBag();
                    toast('已按这份聊天的存档重新整理');
                });
            case 'bag-save':
                return run(async () => {
                    const r = await baoCunDangQian(ctx.getContext);
                    toast(r?.ok === false ? r.cuo : '已存档转移：当前世界 + 世界图鉴 → 数据信息存档');
                });
            default:
                return;
        }
    }

    function onInput(e) {
        if (e.target?.dataset?.role === 'opinion') opinionText = e.target.value || '';
    }

    function onKey(e) {
        if (e.key === 'Escape' && active === 'opinion') openOpinion(false);
    }

    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('keydown', onKey);

    /* ---------------- 启动 ---------------- */

    if (active === 'opinion') {
        mainEl.innerHTML = '<div class="wdjg-dqsj-empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
        renderOpinion();
    } else {
        renderMain();
    }
    renderFoot();
    reloadOpinion().catch(() => {});

    /**
     * 切到某个签页：'jsk' | 'sjs' | 'wp' | 'opinion'（也认中文名）
     * 智能体面板的「意见本」按钮传 'opinion'
     */
    function switchTo(id) {
        if (destroyed) return;
        const map = { 角色库: 'jsk', 世界书: 'sjs', 物品: 'wp', 意见本: 'opinion', player: 'jsk' };
        const key = map[id] || id;
        if (key === 'opinion') return openOpinion(true);
        if (!QIAN_YE.some((z) => z.id === key) || active === key) return;
        active = key;
        renderMain();
    }

    return {
        reload() {
            if (destroyed) return;
            renderHead();
            if (active === 'opinion') reloadOpinion().catch(() => {});
            else shuaXinZi();
        },
        switchTo,
        destroy() {
            if (destroyed) return;
            destroyed = true;
            root.removeEventListener('click', onClick);
            root.removeEventListener('input', onInput);
            root.removeEventListener('keydown', onKey);
            xiaoHuiZi();
            container.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

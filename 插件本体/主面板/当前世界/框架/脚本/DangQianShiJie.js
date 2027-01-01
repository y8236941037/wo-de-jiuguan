/**
 * DangQianShiJie.js — 「当前世界」面板（位置：插件本体/主面板/当前世界/框架/脚本/）
 * 样式：../外观/DangQianShiJie.css    素材：../../素材/（背景-当前世界.jpg、图标-当前世界.png、图标-意见本.png）
 *
 * 主面板「当前世界」卡片打开（v0.11.0 起）。一个面板，四个签页 + 一个页脚链接（v0.20.0 起加「提示词」）：
 *   · 角色库 — 玩家（线装书对页同风格的人物卡 + 紧凑的玩家属性）/ 非玩家（当前聊天的角色或群成员）
 *              挂 插件功能区/故事区/人物/界面的脚本/角色库.js 的 mountCharacterLibrary
 *   · 世界书 — 内层两个签页：「酒馆加载的世界书」「自定义世界书」（自定义世界书条目 + 插件预设世界书）
 *              挂 插件功能区/故事区/世界书/界面框架/世界书.js 的 mountWorldBook
 *   · 物品   — 物品面板（按种类分签页：「点心 / 日用品 / 武器 / 药剂 …」是物品册，不是背包）
 *              挂 插件功能区/故事区/物品/脚本/WuPin.js 的 mountItemPanel
 *   · 提示词 — （v0.20.0）当前世界预设指令 + 语言 API 接入（沿用酒馆预设 / 独立 API 方案）+ 开局状态对话 + 写入开局状态
 *              挂 当前世界/框架/脚本/TiShi.js 的 mountTiShi
 *   · 意见本 — 卡片页脚链接「意见本 · 建议与问题」打开（原「万界背包 · 意见本」）；按存档存、可提交
 * 注（v0.16.0）：原「我的背包」签页已移走 —— 「背包」（玩家 / NPC 的个人背包）放进「角色属性」面板右页页脚的方钮里，
 *    不跟角色库 / 世界书 / 物品这些签页排在一起；物品签页顶部原来的「⬅ 玩家背包」链接按钮也一并去掉。
 *    万界背包（通用存储区：从游戏里提取的物品 / 人物等）是另一回事，保留在主面板「万界背包」卡（主面板/万界背包/）。
 * 数据都按「当前存档」分开（走 公共/脚本/CunDang.js）。
 *
 * 导出：mountDangQianShiJie(container, ctx) → { reload, switchTo, destroy }
 *   ctx.toast(text)                 小提示
 *   ctx.getContext?()               酒馆 getContext（取当前存档）
 *   ctx.youXia                      角色库接口（saoMiaoYouXia / saoMiaoLeiBie / quGuShiMing / quLeiBie / baoCunLeiBie / loadCharacters）
 *   ctx.loadJiuGuanBooks?()         世界书接口（saoMiaoJiuGuanShiJieShu：当前存档在用的世界书）
 *   ctx.wuPin                       物品面板接口（api / toast）
 *   ctx.getSettings? / persist?     插件设置读写（提示词签页存预设指令 / API 选择 / 动态注入开关）
 *   ctx.openApiLib?(tab)            打开 API 方案库（提示词签页「API 库」按钮）
 *   ctx.onSynced?(结果)             写入开局状态成功后的回调（通知主面板刷新）
 *   ctx.openJiaoSeShuXing?()        角色属性面板（v0.20.0）：角色库玩家页人物卡上的入口用
 *   ctx.openedWith?                 'opinion'：一打开就进意见本（智能体面板跳转用）
 */
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';
import { huoQuDangQianCunDang } from '../../../../公共/脚本/CunDang.js';
import { qingQiuChaJian } from '../../../../公共/脚本/JiuGuanShuJu.js';
import { saoMiaoYuSheShiJieShu } from '../../../../公共/字符串规则/脚本/YuSheShiJieShu.js';
import { saoMiaoZiDingBooks, ziDingShanChu, ziDingTongBu } from '../../../../公共/字符串规则/脚本/ZiDingZhuRu.js';
import { mountTiShi } from './TiShi.js';
import { kaiZiDingBianJi } from './ZiDingBianJi.js';
import { mountCharacterLibrary } from '../../../../../插件功能区/故事区/人物/界面的脚本/角色库.js';
import { mountWorldBook } from '../../../../../插件功能区/故事区/世界书/界面框架/世界书.js';
import { mountItemPanel } from '../../../../../插件功能区/故事区/物品/脚本/WuPin.js';

const CSS_URL = new URL('../外观/DangQianShiJie.css', import.meta.url).href;
/** 素材按模块地址算成绝对 URL：面板在别的目录下打开时，写在 HTML/CSS 里的相对路径会按文档地址解析而 404 */
const SU_CAI = (name) => new URL('../../素材/' + name, import.meta.url).href;
const SU_CAI_RENWU = (name) => new URL('../../../../../插件功能区/故事区/人物/素材/' + name, import.meta.url).href;
const SU_CAI_WUPIN = (name) => new URL('../../../../../插件功能区/故事区/物品/素材/' + name, import.meta.url).href;

/** 外层签页：角色库 / 世界书 / 物品 / 提示词（四段并列）；opinion 不在签页上（页脚链接进入） */
const QIAN_YE = [
    { id: 'jsk', label: '角色库', 图标: SU_CAI_RENWU('图标-群侠.png') },
    { id: 'sjs', label: '世界书', 图标: new URL('../../../../../插件功能区/故事区/世界书/素材/图标-摊开书.png', import.meta.url).href },
    { id: 'wp', label: '物品', 图标: SU_CAI_WUPIN('图标-行囊.png') },
    // v0.20.0：第 4 签页「提示词」—— 当前世界预设指令 + 语言 API 接入 + 开局状态对话
    { id: 'tishi', label: '提示词', 图标: new URL('../../../../../插件功能区/故事区/世界书/素材/图标-摊开书.png', import.meta.url).href },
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
    let itemPanel = null; // 物品（物品/脚本/WuPin.js）
    let tiShiPanel = null; // 提示词（当前世界/框架/脚本/TiShi.js，v0.20.0）

    /** 卸掉已挂的子面板（切签页 / 进意见本 / 销毁时都要清，不留残余） */
    function xiaoHuiZi() {
        rolePanel?.destroy?.();
        rolePanel = null;
        bookPanel?.destroy?.();
        bookPanel = null;
        itemPanel?.destroy?.();
        itemPanel = null;
        tiShiPanel?.destroy?.();
        tiShiPanel = null;
    }

    /** 已挂的子面板跟着换存档（不重建 DOM） */
    function shuaXinZi() {
        if (rolePanel) rolePanel.reload?.();
        else if (bookPanel) bookPanel.reload?.();
        else if (itemPanel) itemPanel.reload?.();
        else if (tiShiPanel) tiShiPanel.reload?.();
    }

    function zhuangZai() {
        if (destroyed || active === 'opinion') return;
        xiaoHuiZi();
        if (active === 'jsk') {
            rolePanel = mountCharacterLibrary(mainEl, {
                toast,
                ...(ctx.youXia || {}),
                // v0.20.0：玩家页人物卡上的「角色属性」入口 → 打开角色属性面板
                openJiaoSeShuXing: ctx.openJiaoSeShuXing,
            });
        } else if (active === 'sjs') {
            // 世界书：读当前存档在用的世界书（酒馆加载的世界书）+ 自定义世界书（自定义世界书条目 + 插件预设世界书）
            bookPanel = mountWorldBook(mainEl, {
                toast,
                loadJiuGuanBooks: ctx.loadJiuGuanBooks,
                loadYuSheShu: () => saoMiaoYuSheShiJieShu(ctx.getContext),
                loadZiDingBooks: () => saoMiaoZiDingBooks(),
                openRenWu: (名称) => {
                    const c = huoQuDangQianCunDang(ctx.getContext);
                    if (c) ctx.openJiaoSeShuXing?.({ 类型: 'npc', 名称, 存档: c.jian });
                },
                ziDing: {
                    编辑: (条目) => kaiZiDingBianJi(子面板Ctx(), 条目, { onSaved: 刷新世界书, onDeleted: 刷新世界书, onSynced: 刷新世界书 }),
                    新建: () => kaiZiDingBianJi(子面板Ctx(), null, { onSaved: 刷新世界书, onDeleted: 刷新世界书, onSynced: 刷新世界书 }),
                    删除: async (id) => {
                        const 是物品条目 = /^物品_/.test(String(id || ''));
                        const 问 = 是物品条目
                            ? '删除这张自定义世界书物品条目？\n（会连万界仓库里的规则文件夹一起删掉；删除前旧文件夹会备份到「自定义世界书/.冲突备份/」，误删可从那里找回）'
                            : '删除这张自定义世界书条目？';
                        if (!globalThis.confirm?.(问)) return;
                        try {
                            const r = await ziDingShanChu(id);
                            toast(r?.删仓库?.删除了 ? '已删除条目（连规则文件夹，已备份）' : '已删除条目');
                            刷新世界书();
                        } catch (err) {
                            toast('删除失败：' + (err?.message || err));
                        }
                    },
                    同步: async () => {
                        try {
                            const r = await ziDingTongBu();
                            const 更 = r.更新 || [];
                            const 冲 = r.冲突 || [];
                            toast(`同步完成：更新 ${更.length} 条${冲.length ? `，冲突 ${冲.length} 条（以文件夹为准，旧条目已备份）` : ''}`);
                            刷新世界书();
                        } catch (err) {
                            toast('同步失败：' + (err?.message || err));
                        }
                    },
                },
            });
        } else if (active === 'wp') {
            // 物品：物品册（按种类分签页），不是背包；「背包」入口在角色属性面板的页脚
            itemPanel = mountItemPanel(mainEl, {
                ...(ctx.wuPin || {}),
                toast,
            });
        } else if (active === 'tishi') {
            // 提示词（v0.20.0）：当前世界预设指令 + 语言 API 接入 + 开局状态对话
            tiShiPanel = mountTiShi(mainEl, {
                toast,
                getContext: ctx.getContext,
                getSettings: ctx.getSettings,
                persist: ctx.persist,
                openApiLib: ctx.openApiLib,
                loadJiuGuanBooks: ctx.loadJiuGuanBooks,
                onSynced: (r) => {
                    ctx.onSynced?.(r);
                    // 世界书签页若挂着就重扫一遍
                    bookPanel?.reload?.();
                    rolePanel?.reload?.();
                },
            });
        }
    }

    /** 给自定义世界书编辑浮层用的小 ctx */
    function 子面板Ctx() {
        return { toast, getContext: ctx.getContext, getSettings: ctx.getSettings, persist: ctx.persist };
    }

    /** 世界书签页挂着就重扫（自定义世界书条目变了之后） */
    function 刷新世界书() {
        bookPanel?.reload?.();
        try {
            globalThis.dispatchEvent(new CustomEvent('wdjg-ziding-changed'));
        } catch {
            /* 忽略 */
        }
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
        const el = e.target.closest('[data-tab], [data-act]');
        if (!el || !root.contains(el)) return;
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
        const map = { 角色库: 'jsk', 世界书: 'sjs', 物品: 'wp', 提示词: 'tishi', 意见本: 'opinion', player: 'jsk' };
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

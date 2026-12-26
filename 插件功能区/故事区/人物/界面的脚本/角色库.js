/**
 * 角色库.js — 角色库面板（位置：插件功能区/故事区/人物/界面的脚本/）
 * 样式：插件功能区/故事区/人物/界面的外观/角色库.css
 *
 * 由 插件本体/公共/脚本/ZhuTi.js 在玩家点击主面板「角色库」时动态加载；
 * 面板内有两个标签页：「玩家」「非玩家」。
 *
 * 「玩家」标签页 = 玩家属性界面框架：
 *   · 自动扫描玩家信息（头像 / 名称 / 简介）生成玩家卡片
 *   · 属性类别不写死：先读已保存的类别，再可从世界书扫描类别合并进来
 *   · 类别 / 属性都能按故事自行添加、改名、删除、改值，改动自动保存
 *
 * 导出：mountCharacterLibrary(container, ctx) → { destroy }
 *   ctx.toast?.(text)                          小提示（可选）
 *   注意：所有数据都按「当前存档」区分（见 插件本体/公共/脚本/CunDang.js）。
 *   没打开聊天存档时，两个标签页都会提示先打开一个存档，不显示别的存档的数据。
 *   reload()  切换存档后由 ZhuTi.js 调用，按当前存档重新取数据
 *
 *   ctx.saoMiaoYouXia?.()                      扫描玩家信息（可选，返回 Promise）
 *     返回: { name, avatar?, desc?, shuXing?: [{ 类别, 名, 值 }] } 或 null
 *   ctx.saoMiaoLeiBie?.()                      扫描世界书里的属性分类（可选，返回 Promise）
 *     返回: string[]（如 ['灵气', '真气']，已去重）
 *   ctx.quGuShiMing?.()                        读取当前故事名（可选，返回 Promise）
 *   ctx.quLeiBie?.(guShiMing)                  读取已保存的属性类别（可选，返回 Promise）
 *     返回: [{ 名称, 属性: [{ 名, 值 }] }]
 *   ctx.baoCunLeiBie?.(guShiMing, leiBie)     保存属性类别（可选，返回 Promise）
 *   ctx.loadCharacters?.('npc')                非玩家角色列表（可选，返回 Promise）
 *     返回: Array<{ name, desc?, avatar? }>
 *   未提供扫描函数时，玩家页显示空状态并给出提示。
 */
import { loadCss, xieZaiCss } from '../../../../插件本体/公共/脚本/YangShiJiaZai.js';

const CSS_URL = new URL('../界面的外观/角色库.css', import.meta.url).href;

const TABS = [
    { id: 'player', label: '玩家', empty: '还没有扫描到玩家信息', icon: 'fa-solid fa-user' },
    { id: 'npc', label: '非玩家', empty: '还没有非玩家角色', icon: 'fa-solid fa-user-group' },
];

function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** 新类别的默认空结构 */
function xinLeiBie(mingCheng) {
    return { 名称: String(mingCheng ?? '').trim(), 属性: [] };
}

/** 解析 data 属性里存的 JSON；坏了就返回 null */
function safeJson(str) {
    try {
        return JSON.parse(str);
    } catch {
        return null;
    }
}

export function mountCharacterLibrary(container, ctx = {}) {
    loadCss(CSS_URL);

    let activeTab = TABS[0].id;
    let destroyed = false;
    let reqSeq = 0;

    // 玩家页状态
    let youXia = null;        // { name, avatar?, desc? }
    let youXiaLoaded = false;
    let guShiMing = '';       // 当前存档的分开键（没有存档时为空）
    let leiBie = [];          // [{ 名称, 属性: [{ 名, 值 }] }]
    let leiBieLoaded = false;

    container.innerHTML = `
        <div class="wdjg-cl">
            <div class="wdjg-cl-tabs" role="tablist">
                ${TABS.map(
                    (t) => `
                    <button type="button" class="wdjg-cl-tab${t.id === activeTab ? ' active' : ''}"
                            role="tab" data-tab="${t.id}" aria-selected="${t.id === activeTab}">
                        <i class="${t.icon}"></i><span>${t.label}</span>
                    </button>`
                ).join('')}
            </div>
            <div class="wdjg-cl-body" role="tabpanel"></div>
        </div>
    `;

    const bodyEl = container.querySelector('.wdjg-cl-body');

    container.querySelectorAll('.wdjg-cl-tab').forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    container.addEventListener('click', onClick);
    container.addEventListener('change', onChange);

    /* ---------------- 交互 ---------------- */

    function markTabs() {
        container.querySelectorAll('.wdjg-cl-tab').forEach((btn) => {
            const on = btn.dataset.tab === activeTab;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-selected', String(on));
        });
    }

    function switchTab(id) {
        if (destroyed || id === activeTab) return;
        activeTab = id;
        markTabs();
        if (id === 'player') initPlayer();
        else renderNPC();
    }

    async function onClick(e) {
        if (destroyed) return;

        // 重新扫描玩家信息
        if (e.target.closest('[data-rescan-youXia]')) {
            await rescanYouXia();
            return;
        }

        // 扫描世界书类别
        if (e.target.closest('[data-scan-leiBie]')) {
            const scanBtn = e.target.closest('[data-scan-leiBie]');
            scanBtn?.setAttribute('disabled', '1');
            scanBtn.textContent = '扫描中…';
            try {
                const found = (await ctx.saoMiaoLeiBie?.()) || [];
                let xin = 0;
                for (const ming of found) {
                    if (!leiBie.some((l) => l.名称 === ming)) {
                        leiBie.push(xinLeiBie(ming));
                        xin++;
                    }
                }
                await saveLeiBie();
                renderPlayer();
                ctx.toast?.(xin ? `从世界书扫描到 ${xin} 个新类别` : '世界书里没有扫到新类别');
            } catch (err) {
                ctx.toast?.('扫描世界书失败：' + (err?.message || err));
            } finally {
                renderPlayer();
            }
            return;
        }

        // 添加类别
        if (e.target.closest('[data-tian-jia-leiBie]')) {
            const ming = bodyEl.querySelector('[data-xin-leiBie]')?.value?.trim();
            if (!ming) {
                ctx.toast?.('请先填写类别名称');
                return;
            }
            if (leiBie.some((l) => l.名称 === ming)) {
                ctx.toast?.(`类别「${ming}」已经存在`);
                return;
            }
            leiBie.push(xinLeiBie(ming));
            await saveLeiBie();
            renderPlayer();
            return;
        }

        // 删除类别
        const delLeiBie = e.target.closest('[data-shan-leiBie]');
        if (delLeiBie) {
            const xuHao = Number(delLeiBie.dataset.shanLeiBie);
            const { 名称 } = leiBie[xuHao] || {};
            leiBie.splice(xuHao, 1);
            await saveLeiBie();
            renderPlayer();
            ctx.toast?.(`已删除类别「${名称 || ''}」`);
            return;
        }

        // 添加属性（某个类别下）
        if (e.target.closest('[data-tian-jia-shuXing]')) {
            const leiBieXuHao = Number(e.target.closest('[data-tian-jia-shuXing]').dataset.leiBie);
            const ming = bodyEl.querySelector(`[data-xin-shuXing-leiBie="${leiBieXuHao}"]`)?.value?.trim();
            if (!ming) {
                ctx.toast?.('请先填写属性名称');
                return;
            }
            const target = leiBie[leiBieXuHao];
            if (!target) return;
            if (target.属性.some((s) => s.名 === ming)) {
                ctx.toast?.(`属性「${ming}」已经存在`);
                return;
            }
            target.属性.push({ 名: ming, 值: '' });
            await saveLeiBie();
            renderPlayer();
            return;
        }

        // 删除属性
        const delShuXing = e.target.closest('[data-shan-shuXing]');
        if (delShuXing) {
            const pos = safeJson(delShuXing.dataset.shanShuXing) || {};
            const target = leiBie[Number(pos.lei)];
            if (!target) return;
            target.属性.splice(Number(pos.shuXing), 1);
            await saveLeiBie();
            renderPlayer();
            return;
        }

        // 非玩家角色点击（保留：选中高亮）
        const npcItem = e.target.closest('.wdjg-cl-item');
        if (npcItem) {
            container.querySelectorAll('.wdjg-cl-item').forEach((it) => it.classList.remove('sel'));
            npcItem.classList.add('sel');
        }
    }

    /** 输入框改动：类别名 / 属性名 / 属性值 → 更新状态并自动保存 */
    async function onChange(e) {
        if (destroyed) return;
        const el = e.target;

        if (el.dataset.leiBieName !== undefined) {
            const leiBieXuHao = Number(el.dataset.leiBieName);
            const ming = el.value.trim();
            if (leiBie[leiBieXuHao] && ming) {
                leiBie[leiBieXuHao].名称 = ming;
                await saveLeiBie();
            }
            return;
        }
        if (el.dataset.shuXingMing !== undefined) {
            const pos = safeJson(el.dataset.shuXingMing) || {};
            const ming = el.value.trim();
            const target = leiBie[Number(pos.lei)]?.属性[Number(pos.shuXing)];
            if (target && ming) {
                target.名 = ming;
                await saveLeiBie();
            }
            return;
        }
        if (el.dataset.shuXingZhi !== undefined) {
            const pos = safeJson(el.dataset.shuXingZhi) || {};
            const target = leiBie[Number(pos.lei)]?.属性[Number(pos.shuXing)];
            if (target) {
                target.值 = el.value;
                await saveLeiBie();
            }
        }
    }

    /* ---------------- 数据 ---------------- */

    async function saveLeiBie() {
        try {
            await ctx.baoCunLeiBie?.(guShiMing, leiBie);
        } catch (err) {
            /* 保存失败不打断界面，但要告诉用户没存上 */
            ctx.toast?.('保存失败：' + (err?.message || err));
        }
    }

    /** 没有当前存档时的提示（玩家页、非玩家页共用） */
    function noSaveHtml() {
        return `
            <div class="wdjg-cl-empty">
                <i class="fa-solid fa-bookmark"></i>
                <div>请先打开一个聊天存档</div>
                <div class="wdjg-cl-hint">在酒馆里选中角色或群聊，打开它的聊天记录，这里就会显示那份存档的数据。</div>
            </div>`;
    }

    /** 把扫描到的属性合并进类别：类别不存在就新建，属性不存在就追加 */
    function heBingShuXing(shuXing = []) {
        for (const { 类别, 名, 值 } of shuXing) {
            const leiMing = String(类别 ?? '').trim();
            if (!leiMing) continue;
            const cur = leiBie.find((l) => l.名称 === leiMing);
            if (!cur) {
                leiBie.push({ 名称: leiMing, 属性: [{ 名: String(名 ?? leiMing).trim(), 值: String(值 ?? '') }] });
                continue;
            }
            const shuXingMing = String(名 ?? '').trim();
            if (shuXingMing && !cur.属性.some((s) => s.名 === shuXingMing)) {
                cur.属性.push({ 名: shuXingMing, 值: String(值 ?? '') });
            }
        }
    }

    async function initPlayer() {
        const seq = ++reqSeq;
        if (!leiBieLoaded) {
            bodyEl.innerHTML = '<div class="wdjg-cl-empty">加载中…</div>';
            try {
                guShiMing = (await ctx.quGuShiMing?.()) || '';
                leiBie = (await ctx.quLeiBie?.(guShiMing)) || [];
            } catch {
                leiBie = [];
            }
            leiBieLoaded = true;
        }
        if (!youXiaLoaded) {
            try {
                youXia = await ctx.saoMiaoYouXia?.();
            } catch {
                youXia = null;
            }
            youXiaLoaded = true;
        }
        if (seq !== reqSeq || destroyed) return;
        if (youXia?.shuXing?.length) heBingShuXing(youXia.shuXing);
        renderPlayer();
    }

    async function rescanYouXia() {
        try {
            const fresh = await ctx.saoMiaoYouXia?.();
            if (!fresh) {
                youXia = null;
                ctx.toast?.('没有扫描到玩家信息');
            } else {
                youXia = fresh;
                if (fresh.shuXing?.length) heBingShuXing(fresh.shuXing);
            }
            await saveLeiBie();
            renderPlayer();
        } catch (err) {
            ctx.toast?.('扫描玩家信息失败：' + (err?.message || err));
        }
    }

    /* ---------------- 渲染：玩家页 ---------------- */

    function renderPlayer() {
        if (!youXiaLoaded || destroyed) return;
        if (!guShiMing) {
            bodyEl.innerHTML = noSaveHtml();
            return;
        }

        if (!youXia) {
            bodyEl.innerHTML = `
                <div class="wdjg-cl-empty">
                    <i class="${TABS[0].icon}"></i>
                    <div>${esc(TABS[0].empty)}</div>
                    ${ctx.saoMiaoYouXia ? '<button type="button" class="wdjg-cl-btn" data-rescan-youXia>重新扫描</button>' : '<div>请先在酒馆里准备玩家角色卡</div>'}
                </div>`;
            return;
        }

        bodyEl.innerHTML = `
            <div class="wdjg-cl-player">
                <div class="wdjg-cl-player-card">
                    <div class="wdjg-cl-avatar">
                        ${youXia.avatar ? `<img src="${esc(youXia.avatar)}" alt="" draggable="false">` : `<i class="${TABS[0].icon}"></i>`}
                    </div>
                    <div class="wdjg-cl-text">
                        <div class="wdjg-cl-name">${esc(youXia.name || '未命名玩家')}</div>
                        ${youXia.desc ? `<div class="wdjg-cl-desc">${esc(youXia.desc)}</div>` : '<div class="wdjg-cl-desc">（简介为空）</div>'}
                    </div>
                    ${ctx.saoMiaoYouXia ? '<button type="button" class="wdjg-cl-btn" data-rescan-youXia title="重新扫描玩家信息"><i class="fa-solid fa-rotate"></i> 重新扫描</button>' : ''}
                </div>
                <div class="wdjg-cl-shuXing">
                    <div class="wdjg-cl-shuXing-head">
                        <div class="wdjg-cl-shuXing-title">玩家属性</div>
                        <div class="wdjg-cl-guShi">当前故事：${esc(guShiMing || '默认')}</div>
                        <button type="button" class="wdjg-cl-btn" data-scan-leiBie title="扫描世界书里的属性分类">
                            <i class="fa-solid fa-magnifying-glass"></i> 扫描世界书类别
                        </button>
                    </div>
                    ${leiBie.length
                        ? leiBie.map((l, i) => leiBieHtml(l, i)).join('')
                        : '<div class="wdjg-cl-leiBie-empty">还没有属性类别，点「扫描世界书类别」或自己添加</div>'}
                    <div class="wdjg-cl-tian-jia">
                        <input type="text" class="wdjg-cl-input" data-xin-leiBie placeholder="新类别名称，如：灵气 / 真气">
                        <button type="button" class="wdjg-cl-btn" data-tian-jia-leiBie><i class="fa-solid fa-plus"></i> 添加类别</button>
                    </div>
                </div>
            </div>`;
    }

    function leiBieHtml(lei, i) {
        return `
            <div class="wdjg-cl-leiBie">
                <div class="wdjg-cl-leiBie-head">
                    <input type="text" class="wdjg-cl-input wdjg-cl-leiBie-name" data-leiBie-name="${i}"
                           value="${esc(lei.名称)}" placeholder="类别名称">
                    <button type="button" class="wdjg-cl-btn wdjg-cl-btn-del" data-shan-leiBie="${i}" title="删除类别">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
                ${lei.属性.length
                    ? `<div class="wdjg-cl-shuXing-list">
                        ${lei.属性
                            .map(
                                (s, j) => `
                            <div class="wdjg-cl-shuXing-row">
                                <input type="text" class="wdjg-cl-input wdjg-cl-shuXing-ming"
                                    data-shuXing-ming='${esc(JSON.stringify({ lei: i, shuXing: j }))}'
                                    value="${esc(s.名)}" placeholder="属性名">
                                <input type="text" class="wdjg-cl-input wdjg-cl-shuXing-zhi"
                                    data-shuXing-zhi='${esc(JSON.stringify({ lei: i, shuXing: j }))}'
                                    value="${esc(s.值)}" placeholder="数值">
                                <button type="button" class="wdjg-cl-btn wdjg-cl-btn-del"
                                    data-shan-shuXing='${esc(JSON.stringify({ lei: i, shuXing: j }))}' title="删除属性">
                                    <i class="fa-solid fa-xmark"></i>
                                </button>
                            </div>`
                            )
                            .join('')}
                    </div>`
                    : '<div class="wdjg-cl-leiBie-empty">该类别下还没有属性</div>'}
                <div class="wdjg-cl-tian-jia wdjg-cl-tian-jia-shuXing">
                    <input type="text" class="wdjg-cl-input" data-xin-shuXing-leiBie="${i}" placeholder="新属性名，如：金丹期">
                    <button type="button" class="wdjg-cl-btn" data-tian-jia-shuXing="${i}" data-leiBie="${i}"><i class="fa-solid fa-plus"></i> 添加属性</button>
                </div>
            </div>`;
    }

    /* ---------------- 渲染：非玩家页 ---------------- */

    async function renderNPC() {
        const seq = ++reqSeq;
        const tab = TABS[1];
        if (!guShiMing) {
            bodyEl.innerHTML = noSaveHtml();
            return;
        }
        bodyEl.innerHTML = '<div class="wdjg-cl-empty">加载中…</div>';

        let list = [];
        try {
            list = (await ctx.loadCharacters?.('npc')) || [];
        } catch (err) {
            if (destroyed || seq !== reqSeq) return;
            bodyEl.innerHTML = `<div class="wdjg-cl-empty">读取失败：${esc(err?.message || err)}</div>`;
            return;
        }
        if (destroyed || seq !== reqSeq) return;

        if (!list.length) {
            bodyEl.innerHTML = `
                <div class="wdjg-cl-empty">
                    <i class="${tab.icon}"></i>
                    <div>${esc(tab.empty)}</div>
                </div>`;
            return;
        }

        bodyEl.innerHTML = `
            <div class="wdjg-cl-list">
                ${list
                    .map(
                        (c) => `
                    <div class="wdjg-cl-item">
                        <div class="wdjg-cl-avatar">
                            ${c.avatar ? `<img src="${esc(c.avatar)}" alt="" draggable="false">` : `<i class="${tab.icon}"></i>`}
                        </div>
                        <div class="wdjg-cl-text">
                            <div class="wdjg-cl-name">${esc(c.name)}</div>
                            ${c.desc ? `<div class="wdjg-cl-desc">${esc(c.desc)}</div>` : ''}
                        </div>
                    </div>`
                    )
                    .join('')}
            </div>`;
    }

    initPlayer();

    return {
        /** 切换存档后重新取数据（当前在哪个标签页就刷新哪个） */
        reload() {
            if (destroyed) return;
            reqSeq++;
            youXia = null;
            youXiaLoaded = false;
            leiBie = [];
            leiBieLoaded = false;
            if (activeTab === 'player') initPlayer();
            else renderNPC();
        },
        /** 切到某个内部签页：'player' | 'npc'（角色库外层「角色库」面板的玩家 / 非玩家签页用） */
        switchTab,
        destroy() {
            if (destroyed) return;
            destroyed = true;
            reqSeq++;
            container.removeEventListener('click', onClick);
            container.removeEventListener('change', onChange);
            container.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

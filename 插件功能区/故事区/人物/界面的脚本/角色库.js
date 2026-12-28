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
 * v0.16.0 玩家页重做（放进「当前世界 → 角色库」这种签页里，不再占半屏）：
 *   · 人物卡：跟「角色属性」线装书对页同风格（枯笔墨圈头像 / 楷体姓名 / 身份 · 所属 / 墨线 / 编号 / 朱印）；
 *     人物卡底下「简介」一行，点一下/「展开」再展开全文并显示「重新扫描」
 *   · 玩家属性：紧凑两栏 —— 左边类别签（带条数），右边当前类别的条目格（名 / 值，点格直接改值当输入框）；
 *     平时只显示一屏；「管理」展开编辑态（类别改名 / 删除、属性名 / 值 / 删除、新增类别 / 新增属性），
 *     改动仍自动保存到 youXiaLeiBie[存档]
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
 *   非玩家只取当前存档的故事人物，绝不回退到酒馆角色卡。
 *     返回: Array<{ name, desc?, avatar? }>
 *   ctx.openJiaoSeShuXing?.()                  v0.20.0：玩家页人物卡上的「角色属性」入口点下去调它
 *     （由 当前世界 → DangQianShiJie → ZhuTi.dakaiJiaoSeShuXing 注入；没注入时不显示这个入口）
 *   未提供扫描函数时，玩家页显示空状态并给出提示。
 */
import { loadCss, xieZaiCss } from '../../../../插件本体/公共/脚本/YangShiJiaZai.js';
import { duRenWu } from '../../../../插件本体/公共/字符串规则/脚本/RenWu.js';
import { huoQuDangQianCunDang } from '../../../../插件本体/公共/脚本/CunDang.js';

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
    let curLei = 0;           // 当前选中的类别下标（紧凑属性区）
    let guanLi = false;       // 是否展开「管理」编辑态
    let jianJieKai = false;   // 人物简介是否展开
    let npcMap = new Map(); // 下标 → 故事人物；存档切换后旧按钮不可跨档打开
    let npcJian = '';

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

        // 打开「角色属性」面板（v0.20.0：入口从主面板卡片挪到玩家页人物卡上；非玩家页每个 NPC 也能开各自的册子）
        if (e.target.closest('[data-open-jssx]')) {
            if (!ctx.openJiaoSeShuXing) {
                ctx.toast?.('角色属性面板还没准备好');
                return;
            }
            const npcEl = e.target.closest('[data-open-npc-jssx]');
            if (npcEl) {
                const c = npcMap.get(npcEl.getAttribute('data-open-npc-jssx'));
                if (!c || npcJian !== huoQuDangQianCunDang()?.jian) return renderNPC();
                ctx.openJiaoSeShuXing({
                    类型: 'npc',
                    名称: c.姓名,
                    存档: npcJian,
                });
                return;
            }
            ctx.openJiaoSeShuXing();
            return;
        }

        // 重新扫描玩家信息
        if (e.target.closest('[data-rescan-youxia]')) {
            await rescanYouXia();
            return;
        }

        // 选类别（紧凑属性区左边的类别签）
        const leiTab = e.target.closest('[data-lei-tab]');
        if (leiTab) {
            const k = Number(leiTab.dataset.leiTab);
            if (Number.isInteger(k) && k >= 0 && k < leiBie.length && k !== curLei) {
                curLei = k;
                renderPlayer({ keepScroll: true });
            }
            return;
        }

        // 展开 / 收起「管理」编辑态
        if (e.target.closest('[data-toggle-guanli]')) {
            guanLi = !guanLi;
            if (guanLi) jianJieKai = false;
            renderPlayer({ keepScroll: true });
            return;
        }

        // 简介展开 / 收起
        if (e.target.closest('[data-toggle-jianjie]')) {
            jianJieKai = !jianJieKai;
            renderPlayer({ keepScroll: true });
            return;
        }

        // 扫描世界书类别
        if (e.target.closest('[data-scan-leibie]')) {
            const scanBtn = e.target.closest('[data-scan-leibie]');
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

        // 添加类别（管理态底部的输入框）
        if (e.target.closest('[data-tian-jia-leibie]')) {
            const ming = bodyEl.querySelector('[data-xin-leibie]')?.value?.trim();
            if (!ming) {
                ctx.toast?.('请先填写类别名称');
                return;
            }
            if (leiBie.some((l) => l.名称 === ming)) {
                ctx.toast?.(`类别「${ming}」已经存在`);
                return;
            }
            leiBie.push(xinLeiBie(ming));
            curLei = leiBie.length - 1;
            await saveLeiBie();
            renderPlayer();
            return;
        }

        // 删除类别
        const delLeiBie = e.target.closest('[data-shan-leibie]');
        if (delLeiBie) {
            const xuHao = Number(delLeiBie.getAttribute('data-shan-leibie'));
            const { 名称 } = leiBie[xuHao] || {};
            leiBie.splice(xuHao, 1);
            if (curLei >= leiBie.length) curLei = Math.max(0, leiBie.length - 1);
            await saveLeiBie();
            renderPlayer();
            ctx.toast?.(`已删除类别「${名称 || ''}」`);
            return;
        }

        // 添加属性（管理态里某个类别下）
        if (e.target.closest('[data-tian-jia-shuxing]')) {
            const btn = e.target.closest('[data-tian-jia-shuxing]');
            const leiBieXuHao = Number(btn.getAttribute('data-tian-jia-shuxing'));
            const ming = bodyEl.querySelector(`[data-xin-shuxing-leibie="${leiBieXuHao}"]`)?.value?.trim();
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
            curLei = leiBieXuHao;
            await saveLeiBie();
            renderPlayer();
            return;
        }

        // 删除属性
        const delShuXing = e.target.closest('[data-shan-shuxing]');
        if (delShuXing) {
            const pos = safeJson(delShuXing.getAttribute('data-shan-shuxing')) || {};
            /* 用 getAttribute 读（属性名含大写字母时 dataset 键会被浏览器小写成 shanshuxing，取不到；v0.16.0 踩过坑） */
            if (pos.lei === undefined || pos.shuXing === undefined) return;
            const target = leiBie[Number(pos.lei)];
            if (!target) return;
            target.属性.splice(Number(pos.shuXing), 1);
            renderPlayer({ keepScroll: true });
            await saveLeiBie();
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
        if (!el || !el.dataset) return;
        // v0.16.0：HTML 属性名大小写坑——标签里写 data-shuXingZhi 时，浏览器会把属性名整段小写成
        // data-shuxingzhi；写 data-shuxing-zhi 则变成 data-shuxing-zhi。dataset.shuXingZhi / getAttribute('data-shuxingzhi')
        // 都取不到！所以这里统一按「连字符小写名」读：data-shuxing-zhi / data-shuxing-ming / data-leibie-name。
        const du = (name) => {
            const raw = el.getAttribute('data-' + name);
            return raw === undefined ? null : raw;
        };
        const has = (name) => du(name) !== null;

        if (has('leibie-name')) {
            const leiBieXuHao = Number(du('leibie-name'));
            const ming = String(el.value ?? '').trim();
            if (leiBie[leiBieXuHao] && ming) {
                leiBie[leiBieXuHao].名称 = ming;
                await saveLeiBie();
            }
            return;
        }
        if (has('shuxing-ming')) {
            const pos = safeJson(du('shuxing-ming')) || {};
            const ming = String(el.value ?? '').trim();
            const target = leiBie[Number(pos.lei)]?.属性[Number(pos.shuXing)];
            if (target && ming) {
                target.名 = ming;
                await saveLeiBie();
            }
            return;
        }
        if (has('shuxing-zhi')) {
            const pos = safeJson(du('shuxing-zhi')) || {};
            const target = leiBie[Number(pos.lei)]?.属性[Number(pos.shuXing)];
            if (target) {
                target.值 = el.value ?? '';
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

    /**
     * 玩家页渲染。
     * @param {{ keepScroll?: boolean }} opt  keepScroll：只改选中的类别 / 展开收起管理时保留滚动位置
     */
    function renderPlayer(opt = {}) {
        if (!youXiaLoaded || destroyed) return;
        if (!guShiMing) {
            bodyEl.innerHTML = noSaveHtml();
            return;
        }

        const prevScroll = opt.keepScroll ? bodyEl.scrollTop : 0;

        if (!youXia) {
            bodyEl.innerHTML = `
                <div class="wdjg-cl-empty">
                    <i class="${TABS[0].icon}"></i>
                    <div>${esc(TABS[0].empty)}</div>
                    ${ctx.saoMiaoYouXia ? '<button type="button" class="wdjg-cl-btn" data-rescan-youxia>重新扫描</button>' : '<div>请先在酒馆里准备玩家角色卡</div>'}
                </div>`;
            return;
        }

        if (curLei >= leiBie.length) curLei = Math.max(0, leiBie.length - 1);
        if (curLei < 0) curLei = 0;

        bodyEl.innerHTML = `
            <div class="wdjg-cl-player">
                ${renWuKaHtml()}
                ${shuXingQuHtml()}
            </div>`;
        bodyEl.scrollTop = prevScroll;
    }

    /** 人物卡：跟「角色属性」线装书对页同风格（枯笔墨圈头像 / 楷体姓名 / 身份 · 所属 / 墨线 / 编号 / 朱印） */
    function renWuKaHtml() {
        const xing = String(youXia.name || '未命名玩家').trim().slice(0, 1) || '侠';
        const tou = String(youXia.avatar || '').trim();
        // 身份 · 所属：有头衔（persona title）优先当头衔行，否则用描述里拆出的 身份 · 所属
        const touXian = String(youXia.title || '').trim();
        const shenFen = String(youXia.身份 || '').trim();
        const suoShu = String(youXia.所属 || '').trim();
        let hang = '';
        if (touXian) hang = `${esc(touXian)}${shenFen || suoShu ? `<span>·</span>${esc(shenFen)}${shenFen && suoShu ? '<span>·</span>' : ''}${esc(suoShu)}` : ''}`;
        else if (shenFen || suoShu) hang = `${esc(shenFen)}${shenFen && suoShu ? '<span>·</span>' : ''}${esc(suoShu)}`;
        const desc = String(youXia.desc || '').replace(/\s+/g, ' ').trim();
        const 编号 = String(youXia.编号 || '').trim();
        const 故事 = String(guShiMing || '').trim();
        const rescanBtn = ctx.saoMiaoYouXia
            ? '<button type="button" class="wdjg-cl-link wdjg-cl-link-rescan" data-rescan-youxia title="重新扫描玩家信息"><i class="fa-solid fa-rotate"></i> 重新扫描</button>'
            : '';
        // v0.20.0：「角色属性」入口（主面板那张卡挪到这里）；回调没注入时不显示
        const jssxBtn = ctx.openJiaoSeShuXing
            ? '<button type="button" class="wdjg-cl-link wdjg-cl-link-jssx" data-open-jssx title="打开角色属性面板（人物卡 · 五维 · 状态 · 战绩）"><i class="fa-solid fa-book-open"></i> 角色属性 <span class="wdjg-cl-link-gt">›</span></button>'
            : '';
        const zuoBtns = [jssxBtn, desc ? `<button type="button" class="wdjg-cl-link" data-toggle-jianjie>${jianJieKai ? '收起简介' : '展开简介'}</button>` : '']
            .filter(Boolean)
            .join('');
        const actHtml = zuoBtns || rescanBtn
            ? `<div class="wdjg-cl-card-act${zuoBtns ? '' : ' is-end'}">
                    ${zuoBtns ? `<span class="wdjg-cl-card-act-l">${zuoBtns}</span>` : ''}
                    ${rescanBtn}
                </div>`
            : '';
        return `
            <div class="wdjg-cl-card" data-role="renwu-ka">
                <div class="wdjg-cl-card-main">
                    <div class="wdjg-cl-huan">
                        ${tou ? `<img src="${esc(tou)}" alt="" draggable="false" onerror="this.style.display='none'">` : `<span class="wdjg-cl-huan-zi">${esc(xing)}</span>`}
                    </div>
                    <div class="wdjg-cl-card-wen">
                        <div class="wdjg-cl-name">${esc(youXia.name || '未命名玩家')}</div>
                        ${hang ? `<div class="wdjg-cl-role">${hang}</div>` : ''}
                        <div class="wdjg-cl-rule"></div>
                        <div class="wdjg-cl-meta">
                            <span class="wdjg-cl-no">编号 <b>${esc(编号 || '—')}</b></span>
                            ${故事 ? `<span class="wdjg-cl-story">故事 <b>${esc(故事)}</b></span>` : ''}
                        </div>
                        ${desc ? `<div class="wdjg-cl-jianJie${jianJieKai ? ' open' : ''}" data-role="jianJie">${esc(desc)}</div>` : ''}
                    </div>
                    <div class="wdjg-cl-yin" title="印" aria-hidden="true"></div>
                </div>
                ${actHtml}
            </div>`;
    }

    /** 玩家属性：紧凑两栏（左类别签 / 右条目格），管理态展开编辑 */
    function shuXingQuHtml() {
        if (!leiBie.length) {
            return `
                <div class="wdjg-cl-sx">
                    <div class="wdjg-cl-sx-head">
                        <div class="wdjg-cl-sx-title">玩家属性</div>
                        <div class="wdjg-cl-sx-tools">
                            <button type="button" class="wdjg-cl-btn wdjg-cl-btn-sm" data-scan-leibie title="扫描世界书里的属性分类"><i class="fa-solid fa-magnifying-glass"></i> 扫描世界书</button>
                            <button type="button" class="wdjg-cl-btn wdjg-cl-btn-sm" data-toggle-guanli>${guanLi ? '完成' : '管理'}</button>
                        </div>
                    </div>
                    <div class="wdjg-cl-leiBie-empty">还没有属性类别${guanLi ? '' : '。点「扫描世界书」或「管理」自己加'}。</div>
                    ${guanLi ? `<div class="wdjg-cl-xin">
                        <input type="text" class="wdjg-cl-input" data-xin-leibie placeholder="新类别名称，如：灵气 / 真气">
                        <button type="button" class="wdjg-cl-btn wdjg-cl-btn-sm" data-tian-jia-leibie><i class="fa-solid fa-plus"></i> 添加类别</button>
                    </div>` : ''}
                </div>`;
        }
        const cur = leiBie[curLei] || leiBie[0];
        return `
            <div class="wdjg-cl-sx${guanLi ? ' is-guanLi' : ''}">
                <div class="wdjg-cl-sx-head">
                    <div class="wdjg-cl-sx-title">玩家属性</div>
                    <div class="wdjg-cl-sx-tools">
                        <button type="button" class="wdjg-cl-btn wdjg-cl-btn-sm" data-scan-leibie title="扫描世界书里的属性分类"><i class="fa-solid fa-magnifying-glass"></i> 扫描世界书</button>
                        <button type="button" class="wdjg-cl-btn wdjg-cl-btn-sm${guanLi ? ' is-on' : ''}" data-toggle-guanli>${guanLi ? '完成' : '管理'}</button>
                    </div>
                </div>
                <div class="wdjg-cl-sx-body">
                    <div class="wdjg-cl-sx-tabs" role="tablist">
                        ${leiBie.map((l, i) => `
                            <button type="button" class="wdjg-cl-sx-tab${i === curLei ? ' active' : ''}" role="tab" aria-selected="${i === curLei}" data-lei-tab="${i}">
                                <span class="wdjg-cl-sx-tab-name">${esc(l.名称 || '未命名')}</span><span class="wdjg-cl-sx-tab-n">${l.属性.length}</span>
                            </button>`).join('')}
                    </div>
                    <div class="wdjg-cl-sx-panel">
                        ${guanLi ? leiGuanLiHtml(cur, curLei) : leiGeZiHtml(cur)}
                    </div>
                </div>
                ${guanLi ? `<div class="wdjg-cl-xin">
                    <input type="text" class="wdjg-cl-input" data-xin-leibie placeholder="新类别名称，如：灵气 / 真气">
                    <button type="button" class="wdjg-cl-btn wdjg-cl-btn-sm" data-tian-jia-leibie><i class="fa-solid fa-plus"></i> 添加类别</button>
                </div>` : ''}
            </div>`;
    }

    /** 只看态：当前类别的条目格（名 / 值；值可点击直接改，失焦自动保存） */
    function leiGeZiHtml(lei) {
        if (!lei.属性.length) {
            return `<div class="wdjg-cl-leiBie-empty">「${esc(lei.名称)}」下还没有属性。${guanLi ? '' : '点「管理」加一条。'}</div>`;
        }
        return `<div class="wdjg-cl-gezi">
            ${lei.属性.map((s, j) => {
                const pos = esc(JSON.stringify({ lei: curLei, shuXing: j }));
                const kong = !String(s.值 || '').trim();
                return `<div class="wdjg-cl-ge">
                    <span class="wdjg-cl-ge-k" title="${esc(s.名)}">${esc(s.名 || '—')}</span>
                    <input type="text" class="wdjg-cl-ge-v${kong ? ' kong' : ''}" data-shuxing-zhi='${pos}' value="${esc(s.值)}" placeholder="—" aria-label="${esc(s.名)}" spellcheck="false">
                </div>`;
            }).join('')}
        </div>`;
    }

    /** 管理态：当前类别改名 / 删除 + 属性行（名 / 值 / 删）+ 加属性 */
    function leiGuanLiHtml(lei, i) {
        return `
            <div class="wdjg-cl-leiBie">
                <div class="wdjg-cl-leiBie-head">
                    <input type="text" class="wdjg-cl-input wdjg-cl-leiBie-name" data-leibie-name="${i}" value="${esc(lei.名称)}" placeholder="类别名称">
                    <button type="button" class="wdjg-cl-btn wdjg-cl-btn-sm wdjg-cl-btn-del" data-shan-leibie="${i}" title="删除类别"><span class="wdjg-cl-x">×</span></button>
                </div>
                ${lei.属性.length
                    ? `<div class="wdjg-cl-shuXing-list">
                        ${lei.属性.map((s, j) => `
                            <div class="wdjg-cl-shuXing-row">
                                <input type="text" class="wdjg-cl-input wdjg-cl-shuXing-ming" data-shuxing-ming='${esc(JSON.stringify({ lei: i, shuXing: j }))}' value="${esc(s.名)}" placeholder="属性名">
                                <input type="text" class="wdjg-cl-input wdjg-cl-shuXing-zhi" data-shuxing-zhi='${esc(JSON.stringify({ lei: i, shuXing: j }))}' value="${esc(s.值)}" placeholder="数值">
                                <button type="button" class="wdjg-cl-btn wdjg-cl-btn-sm wdjg-cl-btn-del" data-shan-shuxing='${esc(JSON.stringify({ lei: i, shuXing: j }))}' title="删除属性"><span class="wdjg-cl-x">×</span></button>
                            </div>`).join('')}
                    </div>`
                    : '<div class="wdjg-cl-leiBie-empty">该类别下还没有属性</div>'}
                <div class="wdjg-cl-tian-jia wdjg-cl-tian-jia-shuXing">
                    <input type="text" class="wdjg-cl-input" data-xin-shuxing-leibie="${i}" placeholder="新属性名，如：金丹期">
                    <button type="button" class="wdjg-cl-btn wdjg-cl-btn-sm" data-tian-jia-shuxing="${i}"><i class="fa-solid fa-plus"></i> 添加属性</button>
                </div>
            </div>`;
    }

    /* ---------------- 渲染：非玩家页 ---------------- */

    function renderNPC() {
        reqSeq++;
        npcMap.clear();
        npcJian = huoQuDangQianCunDang()?.jian || '';
        const tab = TABS[1];
        if (!npcJian) {
            bodyEl.innerHTML = noSaveHtml();
            return;
        }
        const list = duRenWu();

        if (!list.length) {
            bodyEl.innerHTML = `
                <div class="wdjg-cl-empty">
                    <i class="${tab.icon}"></i>
                    <div>${esc(tab.empty)}</div>
                    <div>在「提示词」中启用人物卡，故事回复出现 &lt;人物&gt; 信息后将在这里收录。</div>
                </div>`;
            return;
        }

        bodyEl.innerHTML = `
            <div class="wdjg-cl-story-count">本篇人物志 · ${list.length} 人</div>
            <div class="wdjg-cl-list wdjg-cl-story-list">
                ${list
                    .map(
                        (c, i) => `
                    <div class="wdjg-cl-item">
                        <div class="wdjg-cl-avatar" aria-hidden="true">${esc(Array.from(c.姓名)[0])}</div>
                        <div class="wdjg-cl-text">
                            <div class="wdjg-cl-name" title="${esc(c.姓名)}">${esc(c.姓名)}</div>
                            <div class="wdjg-cl-desc">${esc([c.职业, c.种族, c.性别, c.年龄].filter(Boolean).join(' · ') || c.人物介绍 || '身份未详')}</div>
                            ${c.性格条?.length ? `<div class="wdjg-cl-story-traits">${c.性格条.slice(0, 3).map(t => `<span>${esc(t.词)} ${esc(t.比重)}%</span>`).join('')}</div>` : ''}
                        </div>
                        ${ctx.openJiaoSeShuXing
                            ? `<button type="button" class="wdjg-cl-link wdjg-cl-link-jssx wdjg-cl-npc-jssx" data-open-jssx data-open-npc-jssx="${i}" title="打开「${esc(c.姓名)}」的角色属性面板"><i class="fa-solid fa-book-open"></i> 角色属性 <span class="wdjg-cl-link-gt">›</span></button>`
                            : ''}
                    </div>`
                    )
                    .join('')}
            </div>`;
        npcMap = new Map(list.map((c, i) => [String(i), c]));
    }

    function onRenWu() {
        if (!destroyed && activeTab === 'npc') renderNPC();
    }
    window.addEventListener('wdjg-renwu', onRenWu);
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
            curLei = 0;
            guanLi = false;
            jianJieKai = false;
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
            window.removeEventListener('wdjg-renwu', onRenWu);
            npcMap.clear();
            container.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

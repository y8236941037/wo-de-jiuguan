/**
 * TuJian.js — 世界图鉴面板（位置：插件功能区/故事区/图鉴/框架/脚本/）
 * 样式：../面板/TuJian.css
 *
 * 由主窗口的「世界图鉴」卡片打开（ZhuTi.js 动态加载，关闭主窗口即销毁）。
 * 面板只负责「看」：识别和归档在 TuJianZiDong.js 里常驻运行，面板关着也在工作。
 *   · 顶部：当前存档、自动识别 / 开局扫描开关、扫描本局按钮（弹出扫描框架）、上次识别状态
 *   · 页签：物品 / 角色 / 技能（数量来自服务端）
 *   · 列表：可搜索；点一条看详情（内容、来源、首次出现），可以删除这一条
 *
 * 导出：mountTuJian(container, ctx) → { reload, destroy }
 *   ctx.getContext()   酒馆的 getContext（取当前存档）
 *   ctx.getSettings()  扩展设置
 *   ctx.persist()      保存设置
 *   ctx.toast(text)    小提示
 */
import { loadCss, xieZaiCss } from '../../../../../插件本体/公共/脚本/YangShiJiaZai.js';
import { dingYueCunDang, huoQuDangQianCunDang, CUN_DANG_TISHI } from '../../../../../插件本体/公共/脚本/CunDang.js';
import { qingQiuChaJian } from '../../../../../插件本体/公共/脚本/JiuGuanShuJu.js';
import { TU_JIAN_ZHONG_LEI } from './TuJianShiBie.js';
import {
    huoQuTuJianSheZhi,
    huoQuTuJianZhuangTai,
    dingYueTuJian,
    zhiXingSaoMiao,
} from './TuJianZiDong.js';
import { qingQiuAPIFangAn, zhiXingAITiQu } from './TuJianTiQu.js';

const CSS_URL = new URL('../面板/TuJian.css', import.meta.url).href;
const LIE_BIAO_ZUI_DUO = 500; // 列表最多显示多少条（服务端最多 1000 条，这里再限一下）

const ZHONG_LEI_TU_BIAO = { 物品: 'fa-solid fa-box-open', 角色: 'fa-solid fa-user', 技能: 'fa-solid fa-bolt' };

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

export function mountTuJian(container, ctx = {}) {
    loadCss(CSS_URL);

    let destroyed = false;
    let journal = !!ctx.journal;
    let zhongLei = journal ? '角色' : '物品';
    let loadedKey = '';
    let saving = false;
    let keyWord = '';
    let shuJu = []; // 当前页签的条目
    let counts = { 物品: 0, 角色: 0, 技能: 0 };
    let cuo = '';
    let xiangQing = null; // 详情中的条目
    let reloadSeq = 0;
    let reloadTimer = null;

    container.innerHTML = `
        <div class="wdjg-tj">
            <div class="wdjg-tj-head">
                <div class="wdjg-tj-title"><i class="fa-solid fa-book-atlas"></i> 世界图鉴</div>
                <div class="wdjg-tj-cun" data-role="cun"></div>
            </div>
            <div class="wdjg-tj-nav">
                <span data-role="purpose"></span>
                <button type="button" class="wdjg-btn" data-act="switch"></button>
            </div>
            <div class="wdjg-tj-bar">
                <label class="wdjg-tj-switch" title="打开后，聊天消息会自动识别归档">
                    <input type="checkbox" data-role="auto" /> 自动识别
                </label>
                <label class="wdjg-tj-switch" title="插件加载或切换存档时，若本局还没扫过这份存档，自动扫描一次">
                    <input type="checkbox" data-role="kaiju" /> 开局扫描
                </label>
                <button type="button" class="wdjg-btn" data-act="scan"><i class="fa-solid fa-rotate"></i> 扫描本局</button>
            </div>
            <div class="wdjg-tj-dlg" data-role="dlg" hidden></div>
            <div class="wdjg-tj-status" data-role="status"></div>
            <div class="wdjg-tj-tabs" data-role="tabs"></div>
            <div class="wdjg-tj-search"><input type="search" data-role="kw" placeholder="搜索名称或分类" /></div>
            <div class="wdjg-tj-list" data-role="list"></div>
            <div class="wdjg-tj-detail" data-role="detail" hidden></div>
        </div>`;

    const cunEl = container.querySelector('[data-role="cun"]');
    const autoEl = container.querySelector('[data-role="auto"]');
    const kaiJuEl = container.querySelector('[data-role="kaiju"]');
    const dlgEl = container.querySelector('[data-role="dlg"]');
    let dlgAbort = null;
    let dlgOpen = false;
    const statusEl = container.querySelector('[data-role="status"]');
    const tabsEl = container.querySelector('[data-role="tabs"]');
    const kwEl = container.querySelector('[data-role="kw"]');
    const listEl = container.querySelector('[data-role="list"]');
    const detailEl = container.querySelector('[data-role="detail"]');
    const scanBtn = container.querySelector('[data-act="scan"]');

    function toast(t) {
        ctx.toast?.(t);
    }

    function curCun() {
        return huoQuDangQianCunDang(ctx.getContext);
    }

    function renderHead() {
        const cun = curCun();
        cunEl.textContent = cun ? `当前存档：${cun.ming}` : '还没有打开聊天存档';
        container.querySelector('.wdjg-tj-title').innerHTML = journal
            ? '<i class="fa-solid fa-address-book"></i> 玩家记录' : '<i class="fa-solid fa-book-atlas"></i> 世界图鉴';
        container.querySelector('[data-role="purpose"]').textContent = journal
            ? '记录本局已接触的 NPC、稀有和剧情物品。实际持有量请看角色属性里的背包。'
            : '收录本局已识别的资料。打开条目可标记玩家关系，或提取到万界背包。';
        container.querySelector('[data-act="switch"]').textContent = journal ? '查看世界图鉴' : '查看玩家记录';
        container.querySelector('.wdjg-tj-bar').hidden = journal;
        const sz = huoQuTuJianSheZhi(ctx.getSettings);
        autoEl.checked = sz.ziDongShiBie !== false;
        kaiJuEl.checked = sz.kaiJuSaoMiao !== false;
    }

    function renderStatus() {
        const z = huoQuTuJianZhuangTai();
        const parts = [];
        if (z.zhengZai) parts.push('正在识别…');
        else if (z.zuiHou) parts.push(`上次识别 ${shiJianWenZi(z.zuiHou)}：新增 ${z.xinZeng} 条，更新 ${z.gengXin} 条`);
        else parts.push('还没有识别过。打开聊天或发一条消息后会自动识别，也可以点「扫描本局」。');
        if (cuo) parts.push('⚠ ' + cuo);
        if (journal) {
            statusEl.textContent = cuo || '未自动识别的关系，可在世界图鉴中手动标记。';
            return;
        }
        statusEl.textContent = parts.join('　');
        scanBtn.disabled = !!z.zhengZai;
    }

    function renderTabs() {
        tabsEl.innerHTML = (journal ? ['角色', '物品'] : TU_JIAN_ZHONG_LEI).map(
            (zl) => `
            <button type="button" class="wdjg-tj-tab${zl === zhongLei ? ' active' : ''}" data-zl="${zl}">
                <i class="${ZHONG_LEI_TU_BIAO[zl]}"></i> ${journal ? (zl === '角色' ? '已接触 NPC' : '稀有与剧情物品') : zl} <span>${counts[zl] ?? 0}</span>
            </button>`
        ).join('');
    }

    function renderList() {
        const q = keyWord.trim().toLowerCase();
        const list = q
            ? shuJu.filter((x) => (x.名称 + ' ' + (x.分类 || '')).toLowerCase().includes(q))
            : shuJu;
        if (cuo && !shuJu.length) {
            listEl.innerHTML = `<div class="wdjg-tj-empty">${esc(cuo)}</div>`;
            return;
        }
        if (!curCun()) {
            listEl.innerHTML = `<div class="wdjg-tj-empty">${esc(CUN_DANG_TISHI)}</div>`;
            return;
        }
        if (!list.length) {
            listEl.innerHTML = `<div class="wdjg-tj-empty">${q ? '没有符合搜索的条目' : journal ? (zhongLei === '角色' ? '暂无接触记录。在世界图鉴里选中人物，点击「标记已接触」。' : '暂无相关物品。可在世界图鉴中标记稀有或剧情物品。') : `还没有识别到${zhongLei}。`}</div>`;
            return;
        }
        const show = list.slice(0, LIE_BIAO_ZUI_DUO);
        listEl.innerHTML =
            show
                .map(
                    (x) => `
                <button type="button" class="wdjg-tj-card" data-id="${esc(x.id)}">
                    <div class="wdjg-tj-card-name">${esc(x.名称)} ${x.玩家记录 ? `<span class="wdjg-tj-tag">${esc(x.玩家记录)}</span>` : ''}</div>
                    <div class="wdjg-tj-card-meta">${x.分类 ? `<span class="wdjg-tj-tag">${esc(x.分类)}</span>` : ''}<span>${esc(x.来源?.[0] || '')}</span></div>
                    <div class="wdjg-tj-card-desc">${esc((x.描述 || x.内容 || '').replace(/\s+/g, ' ').slice(0, 80))}</div>
                </button>`
                )
                .join('') +
            (list.length > show.length ? `<div class="wdjg-tj-empty">还有 ${list.length - show.length} 条，请用搜索缩小范围</div>` : '');
    }

    function renderDetail() {
        if (!xiangQing) {
            detailEl.hidden = true;
            detailEl.innerHTML = '';
            listEl.hidden = false;
            return;
        }
        const x = xiangQing;
        listEl.hidden = true;
        detailEl.hidden = false;
        detailEl.innerHTML = `
            <button type="button" class="wdjg-btn" data-act="back"><i class="fa-solid fa-arrow-left"></i> 返回列表</button>
            <div class="wdjg-tj-dt-name">${esc(x.名称)}</div>
            <div class="wdjg-tj-meta-row">
                <span class="wdjg-tj-tag">${esc(x.种类)}</span>
                ${x.分类 ? `<span class="wdjg-tj-tag">分类：${esc(x.分类)}</span>` : ''}
            </div>
            <div class="wdjg-tj-dt-text">${esc(x.描述 || x.内容 || '（没有内容）')}</div>
            ${x.效果 ? `<div class="wdjg-tj-dt-sub">${esc(x.效果名 || '效果')}</div><div class="wdjg-tj-dt-text">${esc(x.效果)}</div>` : ''}
            ${x.种类 === '技能' ? '' : `<div class="wdjg-tj-dt-sub">玩家记录 · ${esc(x.玩家记录 || '未收录')}${x.玩家标记 ? '（手动）' : ''}</div>
            <div class="wdjg-tj-actions">
                ${(x.种类 === '角色' ? ['已接触'] : ['稀有物品', '剧情物品']).filter(t => x.玩家记录 !== t).map(t =>
                    `<button type="button" class="wdjg-btn" data-act="mark" data-mark="${t}">标记${t}</button>`).join('')}
                ${x.玩家记录 ? '<button type="button" class="wdjg-btn" data-act="mark" data-mark="忽略">从玩家记录移除</button>' : ''}
                ${x.玩家标记 ? '<button type="button" class="wdjg-btn" data-act="mark" data-mark="自动">恢复自动判断</button>' : ''}
            </div>`}
            <div class="wdjg-tj-dt-sub">来源</div>
            <ul class="wdjg-tj-src">${(x.来源 || []).map((s) => `<li>${esc(s)}</li>`).join('') || '<li>—</li>'}</ul>
            <div class="wdjg-tj-dt-time">首次出现：${shiJianWenZi(x.首次)}　最近更新：${shiJianWenZi(x.更新)}</div>
            <div class="wdjg-tj-actions">
                ${x.已消失 || x.唯一性 ? '' : '<button type="button" class="wdjg-btn primary" data-act="extract">提取到万界背包</button>'}
                ${journal ? '' : '<button type="button" class="wdjg-btn" data-act="del"><i class="fa-solid fa-trash-can"></i> 从图鉴删除</button>'}
            </div>`;
    }

    /** 从服务端取当前页签的数据和各页签数量（只在面板打开时请求） */
    async function reload() {
        if (destroyed) return;
        const seq = ++reloadSeq;
        renderHead();
        renderStatus();
        cuo = '';
        const cun = curCun();
        if (!cun || loadedKey !== cun.jian) {
            loadedKey = '';
            xiangQing = null;
            shuJu = [];
            renderDetail();
            renderList();
        }
        if (!cun) {
            shuJu = [];
            counts = { 物品: 0, 角色: 0, 技能: 0 };
            renderTabs();
            renderList();
            return;
        }
        const cq = encodeURIComponent(cun.jian);
        try {
            const kinds = journal ? ['角色', '物品'] : [zhongLei];
            const [st, ...lists] = await Promise.all([
                journal ? null : qingQiuChaJian(`/tujian/state?存档=${cq}`, undefined, 'GET'),
                ...kinds.map(z => qingQiuChaJian(`/tujian/list?存档=${cq}&种类=${encodeURIComponent(z)}${journal ? '&journal=1' : ''}`, undefined, 'GET')),
            ]);
            if (destroyed || seq !== reloadSeq || cun.jian !== curCun()?.jian) return;
            loadedKey = cun.jian;
            counts = { ...counts, ...st?.数量 };
            if (journal) kinds.forEach((z, i) => { counts[z] = lists[i].总数 ?? 0; });
            shuJu = lists[kinds.indexOf(zhongLei)].条目 || [];
            if (journal) shuJu = shuJu.filter(x => x.玩家记录);
            if (xiangQing) xiangQing = shuJu.find((x) => x.id === xiangQing.id) || null;
        } catch (err) {
            if (destroyed || seq !== reloadSeq) return;
            shuJu = [];
            xiangQing = null;
            cuo = String(err?.message || err);
        }
        renderTabs();
        renderStatus();
        renderList();
        renderDetail();
    }

    function scheduleReload() {
        if (reloadTimer) clearTimeout(reloadTimer);
        reloadTimer = setTimeout(() => {
            reloadTimer = null;
            reload().catch(() => {});
        }, 300);
    }

    /* ---------------- 事件 ---------------- */

    function setJournal(next) {
        if (destroyed) return;
        if (dlgOpen) closeScanDialog();
        journal = !!next;
        zhongLei = journal ? '角色' : '物品';
        loadedKey = keyWord = kwEl.value = '';
        counts = {};
        renderTabs();
        reload();
    }

    async function recordAction(b) {
        const x = xiangQing;
        const cun = curCun();
        if (!x || saving || !cun || cun.jian !== loadedKey) return;
        saving = true;
        try {
            if (b.dataset.act === 'mark') {
                await qingQiuChaJian('/tujian/journal', { 存档: cun.jian, 种类: x.种类, id: x.id, 名称: x.名称, 标记: b.dataset.mark });
                if (destroyed || curCun()?.jian !== cun.jian) return;
                toast(b.dataset.mark === '忽略' ? '已移出玩家记录，世界图鉴仍保留资料' : '玩家记录已更新');
                await reload();
            } else {
                const { tiQuTuJian } = await import('../../../../../插件本体/主面板/万界背包/框架/脚本/CangKuJieXian.js');
                if (destroyed || curCun()?.jian !== cun.jian) return;
                const r = await tiQuTuJian(x, { 存档: cun.jian, 来源世界: cun.ming });
                if (!destroyed) toast(`「${x.名称}」${r.结果}`);
            }
        } catch (err) {
            if (!destroyed) toast(err.message || '操作失败，请刷新后重试');
        } finally { saving = false; }
    }

    function onClick(e) {
        const tab = e.target.closest('[data-zl]');
        if (tab && container.contains(tab)) {
            loadedKey = '';
            zhongLei = tab.dataset.zl;
            xiangQing = null;
            reload();
            return;
        }
        const card = e.target.closest('.wdjg-tj-card');
        if (card) {
            const id = card.dataset.id;
            xiangQing = shuJu.find((x) => x.id === id) || null;
            renderDetail();
            return;
        }
        const b = e.target.closest('[data-act]');
        if (!b) return;
        if (b.dataset.act === 'switch') return setJournal(!journal);
        if (['extract', 'mark'].includes(b.dataset.act)) return recordAction(b);
        if (b.dataset.act === 'back') {
            xiangQing = null;
            renderDetail();
        } else if (b.dataset.act === 'del' && xiangQing) {
            deleteCurrent();
        } else if (b.dataset.act === 'scan') {
            openScanDialog();
        } else if (b.dataset.act === 'dlg-close') {
            closeScanDialog();
        } else if (b.dataset.act === 'dlg-rule') {
            closeScanDialog();
            scanNow();
        } else if (b.dataset.act === 'dlg-ai') {
            runAI();
        } else if (b.dataset.act === 'dlg-cancel') {
            if (dlgAbort) dlgAbort.abort();
        }
    }

    /* ---------------- 扫描框架 ---------------- */

    let apiList = null; // 语言 API 库（打开框架时读一次）

    async function openScanDialog() {
        dlgOpen = true;
        dlgEl.hidden = false;
        dlgEl.innerHTML = `
            <div class="wdjg-tj-dlg-box">
                <div class="wdjg-tj-dlg-title"><i class="fa-solid fa-wand-magic-sparkles"></i> 扫描本局</div>
                <div class="wdjg-tj-dlg-sub">用语言 API 提取物品、角色、技能，并整理进图鉴。</div>
                <div class="wdjg-tj-dlg-h">1. 选择 API（来自「语言 API 库」）</div>
                <div class="wdjg-tj-dlg-api" data-role="apis"><div class="wdjg-tj-empty">正在读取…</div></div>
                <div class="wdjg-tj-dlg-h">2. 发送哪些材料</div>
                <label class="wdjg-tj-chk"><input type="checkbox" data-role="m-liao" checked /> 当前聊天记录（最近的部分）</label>
                <label class="wdjg-tj-chk"><input type="checkbox" data-role="m-wi" /> 正在使用的世界书</label>
                <label class="wdjg-tj-chk"><input type="checkbox" data-role="m-yu" /> 聊天补全预设（带上预设里的提示词）</label>
                <div class="wdjg-tj-dlg-prog" data-role="prog"></div>
                <div class="wdjg-tj-actions">
                    <button type="button" class="wdjg-btn" data-act="dlg-ai" data-role="go-ai"><i class="fa-solid fa-robot"></i> 用 API 提取</button>
                    <button type="button" class="wdjg-btn" data-act="dlg-cancel" data-role="go-cancel" hidden>取消提取</button>
                    <button type="button" class="wdjg-btn" data-act="dlg-rule"><i class="fa-solid fa-rotate"></i> 只做规则识别</button>
                    <button type="button" class="wdjg-btn" data-act="dlg-close">关闭</button>
                </div>
            </div>`;
        renderApis();
        if (!apiList) {
            try {
                apiList = await qingQiuAPIFangAn();
            } catch (err) {
                apiList = [];
                setProg('读取 API 库失败：' + (err?.message || err));
            }
            if (dlgOpen) renderApis();
        }
    }

    function renderApis() {
        const box = dlgEl.querySelector('[data-role="apis"]');
        if (!box || !apiList) return;
        if (!apiList.length) {
            box.innerHTML = '<div class="wdjg-tj-empty">还没有保存的语言 API。请到「设置 → API 设置 → 语言 API」里保存一个。</div>';
            return;
        }
        const keep = box.dataset.pick || '0';
        box.innerHTML = apiList
            .map(
                (a, i) => `
            <label class="wdjg-tj-api"><input type="radio" name="wdjg-api" value="${i}" ${String(i) === keep ? 'checked' : ''} />
                <span class="wdjg-tj-api-name">${esc(a.mingCheng)}</span>
                <span class="wdjg-tj-api-meta">${esc(a.moXing || '未填模型')}</span>
            </label>`
            )
            .join('');
        box.dataset.pick = keep;
        box.onchange = (e) => {
            if (e.target.name === 'wdjg-api') box.dataset.pick = e.target.value;
        };
    }

    function setProg(t) {
        const el = dlgEl.querySelector('[data-role="prog"]');
        if (el) el.textContent = t || '';
    }

    function setBusy(busy) {
        const go = dlgEl.querySelector('[data-role="go-ai"]');
        const cancel = dlgEl.querySelector('[data-role="go-cancel"]');
        if (go) go.disabled = busy;
        if (cancel) cancel.hidden = !busy;
        scanBtn.disabled = busy || !!huoQuTuJianZhuangTai().zhengZai;
    }

    async function runAI() {
        if (dlgAbort) return;
        const box = dlgEl.querySelector('[data-role="apis"]');
        const idx = Number(box?.dataset.pick);
        const plan = apiList && apiList[idx];
        if (!plan) {
            setProg('请先选择一个 API。若列表为空，请先到语言 API 设置里保存一个。');
            return;
        }
        const laiYuan = {
            liaoTian: !!dlgEl.querySelector('[data-role="m-liao"]').checked,
            shiJieShu: !!dlgEl.querySelector('[data-role="m-wi"]').checked,
            yuSe: !!dlgEl.querySelector('[data-role="m-yu"]').checked,
        };
        dlgAbort = new AbortController();
        setBusy(true);
        setProg(`正在用「${plan.mingCheng}」提取，可能需要几十秒…`);
        try {
            const r = await zhiXingAITiQu({
                plan,
                laiYuan,
                getContext: ctx.getContext,
                getSettings: ctx.getSettings,
                signal: dlgAbort.signal,
            });
            if (destroyed) return;
            const msg = `提取完成：识别 ${r.shiBie} 条，新增 ${r.xinZeng}，更新 ${r.gengXin}，未变 ${r.weiBian}`;
            setProg(msg + (r.caiLiao.jieDuan ? '（材料超过上限，只用了最近的部分）' : ''));
            toast(msg);
            reload();
        } catch (err) {
            if (destroyed) return;
            setProg(String(err?.message || err));
        } finally {
            dlgAbort = null;
            if (!destroyed) setBusy(false);
        }
    }

    function closeScanDialog() {
        if (dlgAbort) dlgAbort.abort();
        dlgOpen = false;
        dlgEl.hidden = true;
        dlgEl.innerHTML = '';
    }

    async function deleteCurrent() {
        const cun = curCun();
        if (journal || !cun || !xiangQing || cun.jian !== loadedKey) return;
        if (!window.confirm(`从图鉴删除「${xiangQing.名称}」？下次识别到同样内容时会重新出现。`)) return;
        try {
            await qingQiuChaJian(
                '/tujian/delete',
                { 存档: cun.jian, 种类: xiangQing.种类, id: xiangQing.id },
                'POST'
            );
            toast('已删除');
            xiangQing = null;
            await reload();
        } catch (err) {
            toast('删除失败：' + (err?.message || err));
        }
    }

    async function scanNow() {
        const r = await zhiXingSaoMiao({ shouDong: true });
        if (destroyed) return;
        if (!r.ok) {
            cuo = r.cuo || '识别失败';
            toast(cuo);
        } else {
            cuo = '';
            toast(`识别完成：新增 ${r.xinZeng} 条，更新 ${r.gengXin} 条`);
        }
        reload();
    }

    function onChange(e) {
        if (e.target === autoEl) {
            huoQuTuJianSheZhi(ctx.getSettings).ziDongShiBie = !!autoEl.checked;
            ctx.persist?.();
            toast(autoEl.checked ? '已开启自动识别' : '已关闭自动识别（仍可手动扫描）');
        } else if (e.target === kaiJuEl) {
            huoQuTuJianSheZhi(ctx.getSettings).kaiJuSaoMiao = !!kaiJuEl.checked;
            ctx.persist?.();
            toast(kaiJuEl.checked ? '已开启开局扫描' : '已关闭开局扫描');
        }
    }

    function onInput(e) {
        if (e.target === kwEl) {
            keyWord = kwEl.value;
            renderList();
        }
    }

    container.addEventListener('click', onClick);
    container.addEventListener('change', onChange);
    container.addEventListener('input', onInput);

    // 识别有新结果时，面板打开着就刷新
    const unsub = dingYueTuJian(() => {
        if (!destroyed) scheduleReload();
    });

    const offSave = dingYueCunDang(() => setJournal(journal));
    reload();

    return {
        setJournal,
        reload() {
            if (!destroyed) reload();
        },
        destroy() {
            if (destroyed) return;
            destroyed = true;
            if (dlgAbort) dlgAbort.abort();
            unsub();
            offSave();
            if (reloadTimer) clearTimeout(reloadTimer);
            container.removeEventListener('click', onClick);
            container.removeEventListener('change', onChange);
            container.removeEventListener('input', onInput);
            container.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

/**
 * WanJieBeiBao.js — 万界背包面板（位置：插件本体/主面板/万界背包/框架/脚本/）
 * 样式：../外观/WanJieBeiBao.css    素材：../素材/（图标、背景、九宫格源图）
 *
 * 主面板「万界背包」卡片打开。一个面板，四个子签页：
 *   · 角色库 — 万界仓库「角色」条目（/warehouse/list?种类=角色）
 *   · 物品   — 万界仓库「物品」条目（/warehouse/list?种类=物品）
 *   · 技能   — 万界仓库「技能」条目（/warehouse/list?种类=技能）
 *   · 意见本 — 用户对插件 / 游戏的意见与建议（服务端 /opinion/*，存在 插件本体/主面板/万界背包/意见本/）
 *
 * 数据边界（用户定的三条线）：
 *   ① 世界图鉴 = 扫当前聊天世界里已存在的东西（聊天 / 世界书 / 预设），最先建立资料 → 「从图鉴提取」按钮读 /tujian/list，
 *      玩家点「提取」才把那一份复制进万界背包（可复制：复制资料；唯一：图鉴与仓库都标「已消失」）。
 *   ② 万界背包（万界仓库）= 通用存储区，不主动扫描；只有玩家「丢弃」才销毁；新游戏不革新。
 *   ③ 当前世界 = 玩家 / NPC 的个人背包（只展示拥有物，见「当前世界」面板）；
 *      存档文件夹 = 插件本体/主面板/万界背包/数据信息/<聊天存档名>数据信息/<存档>/当前世界/（见 CangKuTongBu.js）。
 *
 * 合并显示：同名同物品、属性完全一致 → 「同类物品 x2」；属性不一致 → 「柳叶刀A / 柳叶刀B」并注明出自哪个世界。
 *
 * 导出：mountWanJieBeiBao(container, ctx) → { reload, switchTo, destroy }
 *   ctx.toast(text)                     小提示
 *   ctx.getContext?()                   酒馆 getContext（取当前存档）
 *   ctx.openedWith?                    'opinion' 时一打开就切到意见本（智能体面板跳转用）
 */
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';
import { dingYueCunDang, huoQuDangQianCunDang, CUN_DANG_TISHI } from '../../../../公共/脚本/CunDang.js';
import { qingQiuChaJian } from '../../../../公共/脚本/JiuGuanShuJu.js';
import { tiQuTuJian } from './CangKuJieXian.js';
import { chongXinZhengLi, shuJuXinXiMing } from './CangKuTongBu.js';

const CSS_URL = new URL('../外观/WanJieBeiBao.css', import.meta.url).href;
const SU_CAI = (name) => new URL('../../素材/' + name, import.meta.url).href;
const TU_BIAO_WJBB = SU_CAI('图标-万界背包.png');

const ZI_QIAN_YE = [
    { id: '角色', 图标: SU_CAI('图标-角色名帖.png'), 空: '还没有角色。', 占位: '角色名，如 白衣剑客' },
    { id: '物品', 图标: SU_CAI('图标-药瓶.png'), 空: '还没有物品。', 占位: '物品名，如 回春丹' },
    { id: '技能', 图标: SU_CAI('图标-技能竹简.png'), 空: '还没有技能。', 占位: '技能名，如 御剑术' },
    { id: '意见本', 图标: SU_CAI('图标-意见本.png'), 空: '意见本还是空的。', 占位: '' },
];
const ZUI_DUO = 500;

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

/** 「效果」字段的标签：角色叫简介，其余叫效果 */
function xiaoGuoBiaoQian(lei) {
    return lei === '角色' ? '简介' : '效果';
}

/** 属性/材料 → 指纹（判定「同名同属性」） */
function shuXingZhiWen(x) {
    const sx = (Array.isArray(x?.属性) ? x.属性 : [])
        .map((a) => ({ 名: String(a?.名 ?? '').trim(), 值: String(a?.值 ?? '').trim() }))
        .filter((a) => a.名)
        .sort((a, b) => a.名.localeCompare(b.名, 'zh'));
    return JSON.stringify(sx);
}

/**
 * 合并：同名同物品、属性完全一致 → 一条，数量累加（「同类物品 x2」）；
 * 同名但属性不一致 → 拆成 A / B…（「柳叶刀A / 柳叶刀B」），各自注明出自哪个世界。
 */
export function heBingLie(列表) {
    const list = Array.isArray(列表) ? 列表 : [];
    const zu = new Map();
    for (const x of list) {
        const k = (x.种类 || '物品') + '\n' + String(x.名称 || '').trim();
        if (!zu.has(k)) zu.set(k, []);
        zu.get(k).push(x);
    }
    const out = [];
    for (const [, items] of zu) {
        const dui = [];
        for (const it of items) {
            const f = shuXingZhiWen(it);
            const hit = dui.find((d) => d.指纹 === f);
            if (hit) {
                hit.成员.push(it);
                hit.数量 += Math.max(1, Number(it.数量) || 1);
                if (it.来源世界 && !hit.世界.includes(it.来源世界)) hit.世界.push(it.来源世界);
            } else {
                dui.push({ 指纹: f, 成员: [it], 数量: Math.max(1, Number(it.数量) || 1), 世界: it.来源世界 ? [it.来源世界] : [] });
            }
        }
        const 多版本 = dui.length > 1;
        dui.forEach((d, i) => {
            const 主 = d.成员[0];
            const 版本 = 多版本 ? String.fromCharCode(65 + i) : '';
            out.push({
                ...主,
                显示名: 多版本 ? `${主.名称}${版本}` : 主.名称,
                版本,
                数量: d.数量,
                来源世界: d.世界.join('、'),
                合并自: d.成员.map((m) => ({ 编号: m.编号, 地址: m.地址, 来源世界: m.来源世界 || '', 已消失: !!m.已消失 })),
            });
        });
    }
    out.sort((a, b) => Number(a.编号) - Number(b.编号));
    return out;
}

export function mountWanJieBeiBao(container, ctx = {}) {
    loadCss(CSS_URL);

    let destroyed = false;
    let active = ctx.openedWith === 'opinion' ? '意见本' : '角色';
    let keyword = '';
    let list = []; // 当前签页条目（已合并：带 显示名/数量/来源世界/合并自）
    let opinionList = [];
    let counts = { 角色: 0, 物品: 0, 技能: 0, 意见本: 0 };
    let error = '';
    let detail = null; // 展开的条目（合并后的）
    let form = null; // { 模式:'解析'|'新建'|'编辑', 条目:{…}, 文本:'' }
    let opinionText = '';
    let tujian = null; // 从图鉴提取：{ 载入中, 条目:[…], cuo }
    let busy = false;
    let loading = false;
    let seq = 0;

    container.innerHTML = `
        <div class="wdjg-wjbb">
            <div class="wdjg-wjbb-head">
                <div class="wdjg-wjbb-title"><img src="${TU_BIAO_WJBB}" alt="">万界背包</div>
                <div class="wdjg-wjbb-cun" data-role="cun"></div>
            </div>
            <div class="wdjg-wjbb-tabs" role="tablist" data-role="tabs"></div>
            <div class="wdjg-wjbb-bar" data-role="bar">
                <input type="search" class="wdjg-input" data-role="kw" placeholder="搜索名称或分类" autocomplete="off" />
                <button type="button" class="wdjg-btn" data-act="parse-open"><i class="fa-solid fa-code"></i><span>解析字符串</span></button>
                <button type="button" class="wdjg-btn" data-act="tujian-open"><i class="fa-solid fa-database"></i><span>从图鉴提取</span></button>
                <button type="button" class="wdjg-btn" data-act="add"><i class="fa-solid fa-plus"></i><span>新建</span></button>
            </div>
            <div class="wdjg-wjbb-list" data-role="list"></div>
            <div class="wdjg-wjbb-form-host" data-role="form"></div>
        </div>`;
    const root = container.querySelector('.wdjg-wjbb');
    // 背景图按模块地址解析成绝对 URL（CSS 被注入进首页文档，相对 url 会按首页地址解析而 404）
    root.style.setProperty('--wdjg-wjbb-bg', `url("${SU_CAI('背景-万界.jpg')}")`);
    const cunEl = root.querySelector('[data-role="cun"]');
    const tabsEl = root.querySelector('[data-role="tabs"]');
    const barEl = root.querySelector('[data-role="bar"]');
    const kwEl = root.querySelector('[data-role="kw"]');
    const listEl = root.querySelector('[data-role="list"]');
    const formHost = root.querySelector('[data-role="form"]');

    const toast = (t) => ctx.toast?.(t);
    const curCun = () => huoQuDangQianCunDang(ctx.getContext);

    /* ---------------- 渲染：头部 / 签页 ---------------- */

    function renderHead() {
        const cun = curCun();
        cunEl.textContent = cun ? `当前存档：${cun.ming}　·　存档文件夹：${shuJuXinXiMing(cun)}` : '还没有打开聊天存档';
    }

    function renderTabs() {
        tabsEl.innerHTML = ZI_QIAN_YE.map((z) => {
            const s = `<button type="button" class="wdjg-wjbb-tab${z.id === active ? ' active' : ''}" role="tab"
                        aria-selected="${z.id === active}" data-tab="${z.id}">
                        <img src="${z.图标}" alt=""><span class="wdjg-wjbb-tab-name">${z.id}</span><b>${counts[z.id] ?? 0}</b>
                    </button>`;
            return s;
        }).join('');
    }

    function renderBar() {
        const isOpinion = active === '意见本';
        barEl.style.display = isOpinion ? 'none' : '';
        kwEl.placeholder = active === '角色' ? '搜索角色名或分类' : active === '物品' ? '搜索物品名或分类' : '搜索技能名或分类';
    }

    /* ---------------- 渲染：列表 ---------------- */

    function renderList() {
        if (destroyed) return;
        if (tujian) return renderTuJian();
        if (active === '意见本') return renderOpinion();
        if (error && !list.length) {
            listEl.innerHTML = `<div class="wdjg-wjbb-empty"><i class="fa-solid fa-triangle-exclamation"></i><p>加载失败：${esc(error)}</p></div>`;
            return;
        }
        const q = keyword.trim().toLowerCase();
        const shown = q
            ? list.filter((x) => (x.显示名 + ' ' + x.名称 + ' ' + (x.分类 || '')).toLowerCase().includes(q))
            : list;
        if (!shown.length) {
            const z = ZI_QIAN_YE.find((x) => x.id === active);
            const 提示 = !curCun() ? CUN_DANG_TISHI : q ? '换个词试试。' : '点「解析字符串」把故事里的物品/角色/技能存进来，或点「从图鉴提取」把当前世界图鉴里的一份复制进来。';
            listEl.innerHTML = `<div class="wdjg-wjbb-empty"><img src="${z ? z.图标 : ''}" alt=""><p>${q ? '没有符合搜索的条目' : esc(z?.空 || '')}</p><p class="wdjg-wjbb-hint">${提示}</p></div>`;
            return;
        }
        const show = shown.slice(0, ZUI_DUO);
        listEl.innerHTML =
            show
                .map((x) => {
                    const open = detail && detail.编号 === x.编号;
                    const attrs = Array.isArray(x.属性) ? x.属性 : [];
                    const 同类 = x.数量 > 1 ? `<span class="wdjg-wjbb-tag ok">同类${esc(active === '角色' ? '角色' : active)} x${esc(x.数量)}</span>` : '';
                    const 版本 = x.版本 ? `<span class="wdjg-wjbb-tag">版本 ${esc(x.版本)}</span>` : '';
                    const 消失 = x.已消失 ? `<span class="wdjg-wjbb-tag danger">已消失</span>` : '';
                    const 来源 = x.来源世界 ? `<span class="wdjg-wjbb-tag world">出自 ${esc(x.来源世界)}</span>` : '';
                    const extra = open
                        ? `<div class="wdjg-wjbb-body">
                            <p class="wdjg-wjbb-desc">${x.简介 ? esc(x.简介) : '<span class="muted">（没有简介）</span>'}</p>
                            ${x.效果 ? `<div class="wdjg-wjbb-kuai"><div class="wdjg-wjbb-kuai-t">${esc(xiaoGuoBiaoQian(x.种类))}</div><p>${esc(x.效果)}</p></div>` : ''}
                            ${attrs.length ? `<dl class="wdjg-wjbb-attrs">${attrs.map((a) => `<div><dt>${esc(a.名)}</dt><dd>${esc(a.值)}</dd></div>`).join('')}</dl>` : ''}
                            ${Array.isArray(x.材料构成) && x.材料构成.length ? `<div class="wdjg-wjbb-kuai"><div class="wdjg-wjbb-kuai-t">材料构成</div><p>${x.材料构成.map((m, i) => `${i + 1}. ${esc(m.名)}：${esc(m.占比)}`).join('　')}</p></div>` : ''}
                            <div class="wdjg-wjbb-meta">编号 ${esc(x.编号 || '')}${x.数量 !== undefined ? `　数量 ${esc(x.数量)}` : ''}${x.地址 ? `　地址 ${esc(x.地址)}` : ''}</div>
                            <div class="wdjg-wjbb-meta">首次 ${esc(shiJianWenZi(x.创建时间))}　更新 ${esc(shiJianWenZi(x.更新时间))}</div>
                            <div class="wdjg-wjbb-src">来源世界：${x.来源世界 ? esc(x.来源世界) : '—'}　·　来源：${(x.来源 || []).length ? (x.来源 || []).map(esc).join('；') : '—'}</div>
                            ${x.合并自 && x.合并自.length > 1 ? `<div class="wdjg-wjbb-src">合并自：${x.合并自.map((m) => `${esc(m.编号)}${m.来源世界 ? '（' + esc(m.来源世界) + '）' : ''}`).join('；')}</div>` : ''}
                            <div class="wdjg-wjbb-actions">
                                ${x.已消失 ? '' : `<button type="button" class="wdjg-btn" data-act="to-tujian" data-id="${esc(x.编号)}"><i class="fa-solid fa-cloud-arrow-up"></i> ${x.种类 === '物品' ? '投放到玩家背包' : x.种类 === '角色' ? '投放到本局 NPC' : '投放到本局图鉴'}</button>`}
                                ${x.已消失 ? '' : `<button type="button" class="wdjg-btn danger" data-act="discard" data-id="${esc(x.编号)}"><i class="fa-solid fa-trash-can"></i> 丢弃</button>`}
                            </div>
                        </div>`
                        : '';
                    return `
                    <div class="wdjg-wjbb-item${open ? ' open' : ''}${x.已消失 ? ' gone' : ''}">
                        <button type="button" class="wdjg-wjbb-item-head" data-act="toggle" data-id="${esc(x.编号)}">
                            <span class="wdjg-wjbb-item-name">${esc(x.显示名)}</span>
                            ${x.分类 ? `<span class="wdjg-wjbb-tag">${esc(x.分类)}</span>` : ''}
                            ${同类}${版本}${来源}${消失}
                            <span class="wdjg-wjbb-item-desc">${esc((x.简介 || x.效果 || '').replace(/\s+/g, ' ').slice(0, 40))}</span>
                            <i class="fa-solid fa-chevron-${open ? 'up' : 'down'} wdjg-wjbb-chev"></i>
                        </button>
                        ${extra}
                    </div>`;
                })
                .join('') + (shown.length > show.length ? `<div class="wdjg-wjbb-more">还有 ${shown.length - show.length} 条，请用搜索缩小范围</div>` : '');
    }

    /* ---------------- 渲染：从图鉴提取 ---------------- */

    function renderTuJian() {
        const z = ZI_QIAN_YE.find((x) => x.id === active);
        if (!tujian) return;
        if (tujian.载入中) {
            listEl.innerHTML = '<div class="wdjg-wjbb-empty"><i class="fa-solid fa-spinner fa-spin"></i><p>正在读世界图鉴……</p></div>';
            return;
        }
        if (tujian.cuo) {
            listEl.innerHTML = `<div class="wdjg-wjbb-empty"><i class="fa-solid fa-triangle-exclamation"></i><p>${esc(tujian.cuo)}</p>
                <button type="button" class="wdjg-btn" data-act="tujian-back">返回列表</button></div>`;
            return;
        }
        const q = keyword.trim().toLowerCase();
        const 列表 = (tujian.条目 || []).filter(x => !q || (x.名称 + ' ' + x.分类).toLowerCase().includes(q)).slice(0, ZUI_DUO);
        if (!列表.length) {
            listEl.innerHTML = `<div class="wdjg-wjbb-empty"><img src="${z ? z.图标 : ''}" alt=""><p>${q ? '没有匹配的条目，请更换搜索词。' : '世界图鉴里还没有「' + esc(active) + '」。'}</p>
                <p class="wdjg-wjbb-hint">先在「主面板 → 世界图鉴」扫描当前聊天（聊天 / 世界书 / 预设），再来这里提取。</p>
                <button type="button" class="wdjg-btn" data-act="tujian-back">返回列表</button></div>`;
            return;
        }
        listEl.innerHTML = `
            <div class="wdjg-wjbb-opinion-form">
                <div class="wdjg-wjbb-form-title">从世界图鉴提取「${esc(active)}」</div>
                <p class="wdjg-wjbb-hint">点「提取」把这一份复制进万界背包（万界仓库）：可复制的保留图鉴原资料；唯一的提取后图鉴里标记「已消失」。</p>
                <div class="wdjg-wjbb-actions"><button type="button" class="wdjg-btn" data-act="tujian-back">返回列表</button></div>
            </div>` +
            列表
                .map((x) => {
                    const 唯一 = !!x.唯一性;
                    const 消失 = !!x.已消失;
                    return `
                    <div class="wdjg-wjbb-item${消失 ? ' gone' : ''}">
                        <div class="wdjg-wjbb-item-head" style="cursor:default">
                            <span class="wdjg-wjbb-item-name">${esc(x.名称)}</span>
                            ${x.分类 ? `<span class="wdjg-wjbb-tag">${esc(x.分类)}</span>` : ''}
                            ${唯一 ? '<span class="wdjg-wjbb-tag world">唯一</span>' : '<span class="wdjg-wjbb-tag ok">可复制</span>'}
                            ${消失 ? '<span class="wdjg-wjbb-tag danger">已消失</span>' : ''}
                            <span class="wdjg-wjbb-item-desc">${esc((x.描述 || x.效果 || '').replace(/\s+/g, ' ').slice(0, 36))}</span>
                            <button type="button" class="wdjg-btn primary" data-act="tujian-take" data-name="${esc(x.名称)}" data-id="${esc(x.id)}" ${busy || 消失 ? 'disabled' : ''}><i class="fa-solid fa-hand"></i> ${消失 ? '已消失' : '提取'}</button>
                        </div>
                    </div>`;
                })
                .join('');
    }

    /* ---------------- 渲染：意见本 ---------------- */

    function renderOpinion() {
        const rows = opinionList
            .map(
                (o) => `
                <div class="wdjg-wjbb-opinion">
                    <div class="wdjg-wjbb-opinion-t">${esc(o.标题 || '（无标题）')}${o.类型 ? `<span class="wdjg-wjbb-tag">${esc(o.类型)}</span>` : ''}${o.状态 === '已采纳' ? '<span class="wdjg-wjbb-tag ok">已采纳</span>' : ''}</div>
                    <p class="wdjg-wjbb-opinion-c">${esc((o.内容 || '').slice(0, 300))}</p>
                    <div class="wdjg-wjbb-meta">${esc(shiJianWenZi(o.时间))}　${esc(o.提交人 || '我')}</div>
                </div>`
            )
            .join('');
        listEl.innerHTML = `
            <div class="wdjg-wjbb-opinion-form">
                <textarea class="wdjg-input" data-role="opinion" rows="3" maxlength="2000"
                    placeholder="对插件、面板、智能体的意见或建议，写在这里提交给开发者……">${esc(opinionText)}</textarea>
                <div class="wdjg-wjbb-opinion-act">
                    <button type="button" class="wdjg-btn primary" data-act="opinion-submit" ${busy ? 'disabled' : ''}><img class="wdjg-wjbb-btn-ico" src="${SU_CAI('图标-意见本.png')}" alt=""> 提交意见</button>
                </div>
            </div>
            <div class="wdjg-wjbb-opinion-list">
                ${rows || `<div class="wdjg-wjbb-empty"><img src="${SU_CAI('图标-意见本.png')}" alt=""><p>还没有提交过意见。</p><p class="wdjg-wjbb-hint">写完后点「提交意见」，内容会存进插件目录 主面板/万界背包/意见本/。</p></div>`}
            </div>`;
    }

    /* ---------------- 渲染：表单（解析字符串 / 新建 / 编辑） ---------------- */

    function openForm(mode, it) {
        const b = it || {};
        form = {
            模式: mode,
            条目: {
                编号: b.编号 || '',
                名称: b.名称 || '',
                分类: b.分类 || '',
                来源世界: b.来源世界 || '',
                简介: b.简介 || '',
                效果: b.效果 || '',
                唯一性: !!b.唯一性,
            },
            属性: Array.isArray(b.属性) ? b.属性.map((a) => ({ 名: a.名, 值: a.值 })) : [],
            文本: '',
            解析结果: '',
        };
        renderForm();
        formHost.querySelector(form?.模式 === '解析' ? '[name="文本"]' : '[name="名称"]')?.focus();
    }

    function readForm() {
        if (!form || !formHost.querySelector('.wdjg-wjbb-form')) return;
        const q = (s) => formHost.querySelector(s);
        if (form.模式 === '解析') {
            form.文本 = q('[name="文本"]')?.value ?? form.文本;
            return;
        }
        form.条目.名称 = q('[name="名称"]')?.value ?? form.条目.名称;
        form.条目.分类 = q('[name="分类"]')?.value ?? form.条目.分类;
        form.条目.来源世界 = q('[name="来源世界"]')?.value ?? form.条目.来源世界;
        form.条目.简介 = q('[name="简介"]')?.value ?? form.条目.简介;
        form.条目.效果 = q('[name="效果"]')?.value ?? form.条目.效果;
        const ns = formHost.querySelectorAll('[name="属性名"]');
        const vs = formHost.querySelectorAll('[name="属性值"]');
        form.属性 = Array.from(ns).map((n, i) => ({ 名: n.value, 值: vs[i]?.value ?? '' }));
    }

    function renderForm() {
        if (!form) {
            formHost.innerHTML = '';
            root.classList.remove('form-open');
            return;
        }
        root.classList.add('form-open');
        if (form.模式 === '解析') {
            formHost.innerHTML = `
                <div class="wdjg-wjbb-form">
                    <div class="wdjg-wjbb-form-title">解析字符串</div>
                    <p class="wdjg-wjbb-hint">粘贴故事里的 &lt;物品&gt;…&lt;/物品&gt;（或 &lt;角色&gt;/&lt;技能&gt;）块，会按规范解析成 名称 / 分类 / 属性 / 简介 / 材料构成 / 重量 / 评价 / 来源世界 / 唯一性 / 可复制性，并自动建目录、更新各级索引。重复解析同一段 = 不重复建目录、不重复计数。</p>
                    <label class="wdjg-wjbb-field"><span>字符串</span>
                        <textarea class="wdjg-input" name="文本" rows="8" maxlength="500000" placeholder="&lt;物品&gt;名称：&lt;名称&gt;柳叶刀&lt;名称&gt;属性：…&lt;/物品&gt;">${esc(form.文本)}</textarea></label>
                    ${form.解析结果 ? `<div class="wdjg-wjbb-hint">${esc(form.解析结果)}</div>` : ''}
                    <div class="wdjg-wjbb-form-actions">
                        <button type="button" class="wdjg-btn" data-act="form-cancel">取消</button>
                        <button type="button" class="wdjg-btn primary" data-act="parse-run" ${busy ? 'disabled' : ''}>解析并保存</button>
                    </div>
                </div>`;
            return;
        }
        const z = ZI_QIAN_YE.find((x) => x.id === active);
        const f = form.条目;
        formHost.innerHTML = `
            <div class="wdjg-wjbb-form">
                <div class="wdjg-wjbb-form-title">${form.模式}${active}${f.编号 ? '（' + esc(f.编号) + '）' : ''}</div>
                <label class="wdjg-wjbb-field"><span>名称</span>
                    <input type="text" class="wdjg-input" name="名称" maxlength="60" value="${esc(f.名称)}" placeholder="${esc(z?.占位 || '名称')}"></label>
                <div class="wdjg-wjbb-row2">
                    <label class="wdjg-wjbb-field"><span>分类（分类路径，可空）</span>
                        <input type="text" class="wdjg-input" name="分类" maxlength="60" value="${esc(f.分类)}" placeholder="如 装备/武器/近战/刀"></label>
                    <label class="wdjg-wjbb-field"><span>来源世界</span>
                        <input type="text" class="wdjg-input" name="来源世界" maxlength="40" value="${esc(f.来源世界)}" placeholder="如 大明"></label>
                </div>
                <label class="wdjg-wjbb-field"><span>简介</span>
                    <textarea class="wdjg-input" name="简介" rows="2" placeholder="外观、来历……">${esc(f.简介)}</textarea></label>
                <label class="wdjg-wjbb-field"><span>${esc(xiaoGuoBiaoQian(active))}</span>
                    <textarea class="wdjg-input" name="效果" rows="2" placeholder="${active === '角色' ? '这个角色的简介' : '这个' + active + '的效果'}">${esc(f.效果)}</textarea></label>
                <div class="wdjg-wjbb-attr-head"><span>属性</span>
                    <button type="button" class="wdjg-btn" data-act="attr-add"><i class="fa-solid fa-plus"></i> 添加属性</button></div>
                <div class="wdjg-wjbb-attr-rows">
                    ${form.属性.map((a, i) => `
                        <div class="wdjg-wjbb-attr-row">
                            <input type="text" class="wdjg-input" name="属性名" maxlength="20" placeholder="属性名，如 攻击力" value="${esc(a.名)}">
                            <input type="text" class="wdjg-input" name="属性值" maxlength="60" placeholder="值，如 +3" value="${esc(a.值)}">
                            <button type="button" class="wdjg-btn danger wdjg-wjbb-attr-del" data-act="attr-del" data-i="${i}" title="删除这一条"><i class="fa-solid fa-xmark"></i></button>
                        </div>`).join('') || '<div class="wdjg-wjbb-hint">还没有属性，点「添加属性」加一条。</div>'}
                </div>
                <div class="wdjg-wjbb-form-actions">
                    <button type="button" class="wdjg-btn" data-act="form-cancel">取消</button>
                    <button type="button" class="wdjg-btn primary" data-act="form-save" ${busy ? 'disabled' : ''}>保存</button>
                </div>
            </div>`;
    }

    /* ---------------- 数据 ---------------- */

    async function reloadAll() {
        if (destroyed) return;
        renderHead();
        renderTabs();
        renderBar();
        const cun = curCun();
        // 意见本按存档分开；万界仓库是通用存储区，不跟存档走
        const cq = cun ? encodeURIComponent(cun.jian) : '';
        const my = ++seq;
        try {
            const [st, op, sum] = await Promise.all([
                cun ? qingQiuChaJian(`/tujian/state?存档=${cq}`, undefined, 'GET').catch(() => ({})) : Promise.resolve({}),
                cun ? qingQiuChaJian(`/opinion/list?存档=${cq}`, undefined, 'GET').catch(() => ({ 条目: [] })) : Promise.resolve({ 条目: [] }),
                qingQiuChaJian('/warehouse/state', undefined, 'GET').catch(() => ({ 数量: {} })),
            ]);
            if (destroyed || my !== seq) return;
            counts = { ...counts, ...(sum?.数量 || {}) };
            opinionList = Array.isArray(op.条目) ? op.条目 : [];
            counts.意见本 = opinionList.length;
            error = '';
            if (active === '意见本') {
                renderTabs();
                renderList();
                return;
            }
            if (tujian) return; // 正在「从图鉴提取」子视图，不覆盖
            const r = await qingQiuChaJian(`/warehouse/summary?种类=${encodeURIComponent(active)}`, undefined, 'GET');
            if (destroyed || my !== seq) return;
            list = Array.isArray(r.条目) ? r.条目 : [];
            if (detail) detail = list.find((x) => x.编号 === detail.编号) || null;
        } catch (err) {
            if (destroyed || my !== seq) return;
            error = String(err?.message || err);
            if (active !== '意见本') list = [];
        }
        renderTabs();
        renderList();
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
            if (!destroyed && tujian) renderTuJian();
        }
    }

    async function saveForm() {
        readForm();
        const f = form.条目;
        const name = String(f.名称 || '').trim();
        if (!name) return toast('名称不能为空');
        const 属性 = form.属性.map((a) => ({ 名: a.名.trim(), 值: a.值.trim() })).filter((a) => a.名);
        const 条目 = {
            种类: active,
            名称: name,
            分类: String(f.分类 || '').trim(),
            来源世界: String(f.来源世界 || '').trim(),
            简介: String(f.简介 || '').trim(),
            效果: String(f.效果 || '').trim(),
            属性,
            来源: ['万界背包'],
        };
        if (f.编号) 条目.编号 = f.编号; // 编辑 = 按编号更新
        const r = await qingQiuChaJian('/warehouse/upsert', { 条目 }, 'POST');
        form = null;
        renderForm();
        toast(r.新增 ? `已添加到「${active}」` : '已保存');
        await reloadAll();
    }

    async function parseRun() {
        readForm();
        const 文本 = String(form?.文本 || '').trim();
        if (!文本) return toast('先把字符串贴上再解析');
        const r = await qingQiuChaJian('/warehouse/parse', { 文本, 来源: ['万界背包'], 来源世界: '' }, 'POST');
        const n = (r.新增 || 0) + (r.更新 || 0) + (r.未变 || 0);
        const cuo = Array.isArray(r.错误) ? r.错误 : [];
        form.解析结果 = `新增 ${r.新增 || 0}　更新 ${r.更新 || 0}　未变 ${r.未变 || 0}${cuo.length ? '　错误：' + cuo.join('；') : ''}`;
        renderForm();
        if (!n && cuo.length) toast('解析有错误：' + cuo[0]);
        else toast(`解析完成：新增 ${r.新增 || 0}，更新 ${r.更新 || 0}，未变 ${r.未变 || 0}`);
        await reloadAll();
    }

    async function openTuJian() {
        const cun = curCun();
        if (!cun) return toast(CUN_DANG_TISHI);
        const pending = { 载入中: true, 条目: [], cuo: '', 存档: cun.jian };
        tujian = pending;
        keyword = kwEl.value = '';
        renderList();
        try {
            const r = await qingQiuChaJian(`/tujian/list?存档=${encodeURIComponent(cun.jian)}&种类=${encodeURIComponent(active)}`, undefined, 'GET');
            if (destroyed || tujian !== pending || curCun()?.jian !== cun.jian) return;
            tujian = { 载入中: false, 存档: cun.jian, 条目: Array.isArray(r.条目) ? r.条目 : [], cuo: '' };
        } catch (err) {
            if (destroyed || tujian !== pending) return;
            tujian = { 载入中: false, 条目: [], cuo: String(err?.message || err) };
        }
        renderList();
    }

    async function takeFromTuJian(name) {
        const cun = curCun();
        if (!cun) return toast(CUN_DANG_TISHI);
        if (cun.jian !== tujian?.存档) return toast('存档已切换，请重新打开图鉴');
        const hit = (tujian?.条目 || []).find((x) => x.名称 === name);
        if (!hit) return;
        // 唯一物品：给用户一个明确的心理预期（提取后会从图鉴「已消失」）
        if (hit.唯一性 && typeof globalThis.confirm === 'function' && !globalThis.confirm(`「${name}」是唯一物品，提取后原图鉴资料会标记「已消失」（挪进 已消失/，保留索引），确定提取？`)) return;
        const r = await tiQuTuJian(hit, { 存档: cun.jian, 来源世界: cun.ming });
        if (destroyed || curCun()?.jian !== cun.jian) return;
        toast(r.唯一 ? `「${name}」是唯一的，已标记「已消失」` : `「${name}」${r.结果}`);
        tujian = null;
        keyword = kwEl.value = '';
        await reloadAll();
    }

    async function submitOpinion() {
        const ta = listEl.querySelector('[data-role="opinion"]');
        const text = String(ta ? ta.value : opinionText || '').trim();
        if (!text) return toast('先写点意见再提交');
        const r = await qingQiuChaJian('/opinion/add', { 存档: curCun()?.jian || '', 内容: text }, 'POST');
        opinionText = '';
        toast(r.追加 ? '已追加到上次的意见里' : '已提交，谢谢你的意见');
        await reloadAll();
    }

    /* ---------------- 事件 ---------------- */

    async function onClick(e) {
        const el = e.target.closest('[data-tab], [data-act]');
        if (!el || !root.contains(el)) return;
        if (el.dataset.tab !== undefined && !el.dataset.act) {
            if (el.dataset.tab === active) return;
            active = el.dataset.tab;
            detail = null;
            form = null;
            tujian = null;
            keyword = '';
            kwEl.value = '';
            renderForm();
            renderTabs();
            renderBar();
            listEl.innerHTML = '<div class="wdjg-wjbb-empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
            return reloadAll();
        }
        const act = el.dataset.act;
        switch (act) {
            case 'add':
                return openForm('新建');
            case 'parse-open':
                if (active === '意见本') return;
                return openForm('解析');
            case 'parse-run':
                return run(parseRun);
            case 'tujian-open':
                if (active === '意见本') return;
                return run(openTuJian);
            case 'tujian-back':
                tujian = null;
                return reloadAll();
            case 'tujian-take':
                return run(() => takeFromTuJian(el.dataset.name));
            case 'toggle': {
                const id = el.dataset.id;
                detail = detail && detail.编号 === id ? null : list.find((x) => x.编号 === id) || null;
                return renderList();
            }
            case 'edit': {
                const it = list.find((x) => x.编号 === el.dataset.id);
                if (it) openForm('编辑', it);
                return;
            }
            case 'to-tujian': {
                const it = list.find((x) => x.编号 === el.dataset.id);
                if (!it) return;
                return run(async () => {
                    const cun = curCun();
                    if (!cun) throw new Error(CUN_DANG_TISHI);
                    const target = it.种类 === '角色' ? '本局 NPC' : it.种类 === '物品' ? '玩家背包（1 件）' : '世界图鉴';
                    if (!globalThis.confirm(`将「${it.名称}」投放到「${cun.ming}」的${target}？\n万界背包保留原件，本局图鉴同步收录。`)) return;
                    if (curCun()?.jian !== cun.jian) throw new Error('存档已切换，请重新确认');
                    const r = await qingQiuChaJian('/tujian/deploy', {
                        存档: cun.jian, 名称: cun.ming, 编号: it.编号, 条目名: it.名称, 种类: it.种类,
                    }, 'POST');
                    if (destroyed || curCun()?.jian !== cun.jian) return;
                    toast(r.结果 === '已投放' ? '本局已经投放过，未重复添加' : `「${it.名称}」已加入${target}`);
                    if (it.种类 === '角色') await chongXinZhengLi(ctx.getContext);
                    await reloadAll();
                });
            }
            case 'discard': {
                const it = list.find((x) => x.编号 === el.dataset.id);
                if (!it) return;
                return run(async () => {
                    await qingQiuChaJian('/warehouse/delete', { 编号: it.编号 }, 'POST');
                    detail = null;
                    toast(`已丢弃「${it.显示名}」`);
                    await reloadAll();
                });
            }
            case 'form-cancel':
                form = null;
                return renderForm();
            case 'form-save':
                return run(saveForm);
            case 'attr-add':
                readForm();
                form.属性.push({ 名: '', 值: '' });
                return renderForm();
            case 'attr-del':
                readForm();
                form.属性.splice(Number(el.dataset.i), 1);
                return renderForm();
            case 'opinion-submit':
                return run(submitOpinion);
            default:
                return;
        }
    }

    function onInput(e) {
        if (e.target === kwEl) {
            keyword = kwEl.value || '';
            renderList();
        } else if (e.target?.dataset?.role === 'opinion') {
            opinionText = e.target.value || '';
        }
    }

    function onKey(e) {
        if (e.key === 'Escape' && form) {
            form = null;
            renderForm();
        }
    }

    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('keydown', onKey);

    listEl.innerHTML = '<div class="wdjg-wjbb-empty"><i class="fa-solid fa-spinner fa-spin"></i></div>';
    const offSave = dingYueCunDang(() => {
        if (destroyed) return;
        tujian = detail = form = null;
        opinionList = [];
        opinionText = keyword = kwEl.value = '';
        renderForm();
        renderList();
        reloadAll();
    });
    // 打开面板：把这份聊天的存档同步回当前世界（重新整理），再拉列表
    chongXinZhengLi(ctx.getContext).catch(() => {}).finally(() => reloadAll().catch(() => {}));

    /** 切到某个签页（'角色' / '物品' / '技能' / '意见本'）；智能体面板的「意见本」按钮用 */
    function switchTo(id) {
        if (destroyed || !ZI_QIAN_YE.some((z) => z.id === id) || id === active) return;
        active = id;
        detail = null;
        form = null;
        tujian = null;
        keyword = '';
        kwEl.value = '';
        renderForm();
        renderTabs();
        renderBar();
        reloadAll();
    }

    return {
        reload() {
            if (!destroyed) reloadAll().catch(() => {});
        },
        switchTo,
        destroy() {
            if (destroyed) return;
            destroyed = true;
            offSave();
            root.removeEventListener('click', onClick);
            root.removeEventListener('input', onInput);
            root.removeEventListener('keydown', onKey);
            container.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

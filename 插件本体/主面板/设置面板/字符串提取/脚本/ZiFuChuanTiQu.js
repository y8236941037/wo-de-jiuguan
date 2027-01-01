/**
 * ZiFuChuanTiQu.js — 「字符串提取」面板（位置：插件本体/主面板/设置面板/字符串提取/脚本/）
 * 样式：../外观/ZiFuChuanTiQu.css
 *
 * 由 设置面板 里的「字符串提取 · 打开」按钮进入（ZhuTi.js 动态加载，关闭即销毁）。
 * 字符串展示库，以及原有三块：
 *   1) 搜索当前聊天：找出聊天里所有被字符串规则包起来的内容（点按钮才搜，不常驻）
 *   2) 自定义字符串：增加 / 删除自己的开始、结束标记（内置的物品、物品种类不能删）
 *   3) 提示词：告诉 API 按这些规则生成内容，可以开关，也可以补充说明
 *
 * 规则与提取、注入的逻辑在 插件本体/公共/字符串规则/脚本/ZiFuGuiZe.js。
 *
 * 导出：mountZiFuChuanTiQu(container, ctx) → { reload, destroy }
 *   ctx.getContext()        酒馆的 getContext（读聊天消息与当前存档）
 *   ctx.getSettings()       扩展设置对象
 *   ctx.persist()           保存设置
 *   ctx.toast?.(text)       小提示
 */
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';
import { ziFuZongBiao } from './ZiFuZongBiao.js';
import { huoQuDangQianCunDang } from '../../../../公共/脚本/CunDang.js';
import {
    huoQuGuiZe,
    huoQuZiFuSheZhi,
    jiaoYanZiDingYi,
    shanChuZiDingYi,
    chouQu,
    shengChengTiShi,
    shuaXinTiShi,
} from '../../../../公共/字符串规则/脚本/ZiFuGuiZe.js';

const CSS_URL = new URL('../外观/ZiFuChuanTiQu.css', import.meta.url).href;

function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function mountZiFuChuanTiQu(container, ctx = {}) {
    loadCss(CSS_URL);

    let destroyed = false;
    let lastResult = null; // 最近一次搜索结果（切换页面时保留）

    container.innerHTML = `
        <div class="wdjg-zf">
            <div class="wdjg-zf-head">
                <div class="wdjg-zf-title"><i class="fa-solid fa-tags"></i> 字符串提取</div>
                <label class="wdjg-zf-switch" title="打开后，插件会把下面的字符串规则告诉 API">
                    <input type="checkbox" data-role="kai" /> 向 API 发送通用规则
                </label>
            </div>

            <details class="wdjg-zf-library">
                <summary><i class="fa-solid fa-book-open"></i> 字符串展示库 <span data-role="lib-total"></span></summary>
                <p class="wdjg-zf-note">此处只展示标记。故事人物用相同标签包住内容，自动建档请在「当前世界 → 提示词」开关。下面的搜索与通用提示词仅使用内置和自定义规则。</p>
                <input class="wdjg-input" type="search" data-role="lib-filter" placeholder="查找名称、标签或分类" aria-label="筛选字符串" />
                <div data-role="lib-rows"></div>
            </details>

            <section class="wdjg-zf-sec">
                <div class="wdjg-zf-sec-head">
                    <span>1 · 搜索当前聊天</span>
                    <button type="button" class="wdjg-btn" data-act="search"><i class="fa-solid fa-magnifying-glass"></i> 搜索</button>
                </div>
                <div class="wdjg-zf-note" data-role="chatInfo"></div>
                <div class="wdjg-zf-chips" data-role="sum"></div>
                <div class="wdjg-zf-result" data-role="result"></div>
            </section>

            <section class="wdjg-zf-sec">
                <div class="wdjg-zf-sec-head"><span>2 · 自定义字符串</span></div>
                <div class="wdjg-zf-rules" data-role="rules"></div>
                <form class="wdjg-zf-form" data-role="form">
                    <input type="text" name="ming" placeholder="名称，如 任务" maxlength="20" />
                    <input type="text" name="kai" placeholder="开始标记，如 [任务]" maxlength="40" />
                    <input type="text" name="jie" placeholder="结束标记，如 [/任务]" maxlength="40" />
                    <button type="submit" class="wdjg-btn"><i class="fa-solid fa-plus"></i> 添加</button>
                </form>
            </section>

            <section class="wdjg-zf-sec">
                <div class="wdjg-zf-sec-head"><span>3 · 提示词</span></div>
                <div class="wdjg-zf-note">下面是发给 API 的规则说明（自动生成）。可以在最下面补充说明，保存后生效。</div>
                <pre class="wdjg-zf-pre" data-role="yulan"></pre>
                <label class="wdjg-zf-label">补充说明（可选）</label>
                <textarea class="wdjg-zf-text" data-role="fu" rows="3" placeholder="例如：物品名称用中文，种类只用 食物 / 武器 / 药剂 / 其它"></textarea>
                <div class="wdjg-zf-actions">
                    <button type="button" class="wdjg-btn" data-act="copy"><i class="fa-regular fa-copy"></i> 复制提示词</button>
                    <button type="button" class="wdjg-btn primary" data-act="save"><i class="fa-solid fa-floppy-disk"></i> 保存补充说明</button>
                </div>
            </section>
        </div>`;

    const kaiEl = container.querySelector('[data-role="kai"]');
    const chatInfoEl = container.querySelector('[data-role="chatInfo"]');
    const sumEl = container.querySelector('[data-role="sum"]');
    const resultEl = container.querySelector('[data-role="result"]');
    const rulesEl = container.querySelector('[data-role="rules"]');
    const formEl = container.querySelector('[data-role="form"]');
    const yulanEl = container.querySelector('[data-role="yulan"]');
    const fuEl = container.querySelector('[data-role="fu"]');
    const filterEl = container.querySelector('[data-role="lib-filter"]');
    const rowsEl = container.querySelector('[data-role="lib-rows"]');

    function renderLibrary() {
        const filter = filterEl.value.trim().toLowerCase();
        let total = 0;
        rowsEl.innerHTML = ziFuZongBiao(settings).map(({ 分类, 条目 }) => {
            const rows = 条目.filter((g) => `${分类} ${g.名称} ${g.开始} ${g.结束}`.toLowerCase().includes(filter));
            total += rows.length;
            if (!rows.length) return '';
            return `<div class="wdjg-zf-lib-section"><b>${esc(分类)} · ${rows.length}</b>${rows.map((g) =>
                `<div class="wdjg-zf-lib-row"><span>${esc(g.名称)}</span><code>${esc(g.开始)}…${esc(g.结束)}</code></div>`
            ).join('')}</div>`;
        }).join('') || '<p class="wdjg-zf-note">没有匹配的标记，请换一个关键词。</p>';
        container.querySelector('[data-role="lib-total"]').textContent = `· ${total} 条`;
    }

    function toast(t) {
        ctx.toast?.(t);
    }

    function settings() {
        return ctx.getSettings?.();
    }

    function chatList() {
        const c = ctx.getContext?.() || globalThis.SillyTavern?.getContext?.() || {};
        return Array.isArray(c.chat) ? c.chat : [];
    }

    function renderTop() {
        const z = huoQuZiFuSheZhi(settings);
        kaiEl.checked = !!z.tiShiKaiGuan;
        fuEl.value = z.tiShiFuJia || '';
        const cun = huoQuDangQianCunDang(ctx.getContext);
        chatInfoEl.textContent = cun
            ? `当前存档：${cun.ming} · 共 ${chatList().length} 条消息`
            : '还没有打开聊天存档。在酒馆里选中角色或群聊、打开聊天记录后再搜索。';
    }

    function renderRules() {
        const list = huoQuGuiZe(settings);
        rulesEl.innerHTML = list
            .map(
                (g) => `
                <div class="wdjg-zf-rule">
                    <span class="wdjg-zf-rule-name">${esc(g.名称)}</span>
                    <code>${esc(g.开始)} … ${esc(g.结束)}</code>
                    ${g.内置 ? '<span class="wdjg-zf-tag">内置</span>' : `<button type="button" class="wdjg-zf-del" data-del="${esc(g.id)}" title="删除"><i class="fa-solid fa-trash-can"></i></button>`}
                </div>`
            )
            .join('');
    }

    function renderYulan() {
        yulanEl.textContent = shengChengTiShi(huoQuGuiZe(settings), huoQuZiFuSheZhi(settings).tiShiFuJia);
    }

    function renderResult() {
        if (!lastResult) {
            sumEl.innerHTML = '';
            resultEl.innerHTML = '<div class="wdjg-zf-empty">点「搜索」，列出当前聊天里所有被字符串包起来的内容。</div>';
            return;
        }
        const { 规则, 总数 } = lastResult;
        sumEl.innerHTML =
            `<span class="wdjg-zf-chip">共 ${总数} 处</span>` +
            规则.map((g) => `<span class="wdjg-zf-chip">${esc(g.名称)} ${g.数量}${g.未闭合 ? ` · 未闭合 ${g.未闭合}` : ''}</span>`).join('');
        if (!总数) {
            resultEl.innerHTML = '<div class="wdjg-zf-empty">这份聊天里没有找到被字符串规则包起来的内容。</div>';
            return;
        }
        resultEl.innerHTML = 规则
            .filter((g) => g.数量)
            .map(
                (g) => `
                <details class="wdjg-zf-group" open>
                    <summary>${esc(g.名称)} <span>${g.数量} 处</span>${g.截断 ? ' <em>（只列出前 500 条）</em>' : ''}</summary>
                    <div class="wdjg-zf-items">
                        ${g.项
                            .map(
                                (x) => `
                            <div class="wdjg-zf-item${x.未闭合 ? ' open' : ''}">
                                <div class="wdjg-zf-item-head">
                                    <span class="wdjg-zf-no">#${x.序号}</span>
                                    <span class="wdjg-zf-who">${esc(x.说话人)}</span>
                                    ${x.物品种类 ? `<span class="wdjg-zf-tag ok">种类：${esc(x.物品种类)}</span>` : ''}
                                    ${x.未闭合 ? '<span class="wdjg-zf-tag warn">未闭合</span>' : ''}
                                </div>
                                <div class="wdjg-zf-item-text">${esc(x.内容) || '（空）'}${x.内容截断 ? '…' : ''}</div>
                            </div>`
                            )
                            .join('')}
                    </div>
                </details>`
            )
            .join('');
    }

    function renderAll() {
        if (destroyed) return;
        renderTop();
        renderLibrary();
        renderRules();
        renderYulan();
        renderResult();
    }

    /** 设置变了：保存并重新注入提示词 */
    function applyAndSave() {
        ctx.persist?.();
        const r = shuaXinTiShi(ctx.getContext, settings);
        if (!r.ok) toast(r.cuo);
    }

    /* ---------------- 事件（委托到容器上，destroy 时整体移除） ---------------- */

    function onClick(e) {
        const b = e.target.closest('[data-act],[data-del]');
        if (!b) return;
        if (b.dataset.del !== undefined) {
            if (shanChuZiDingYi(settings, b.dataset.del)) {
                applyAndSave();
                renderAll();
                toast('已删除');
            }
            return;
        }
        if (b.dataset.act === 'search') {
            const cun = huoQuDangQianCunDang(ctx.getContext);
            if (!cun) {
                lastResult = null;
                renderResult();
                toast('请先打开一个聊天存档');
                return;
            }
            lastResult = chouQu(chatList(), huoQuGuiZe(settings));
            renderResult();
            toast(`找到 ${lastResult.总数} 处`);
        } else if (b.dataset.act === 'save') {
            const z = huoQuZiFuSheZhi(settings);
            z.tiShiFuJia = String(fuEl.value || '').slice(0, 1000);
            applyAndSave();
            renderYulan();
            toast('已保存补充说明');
        } else if (b.dataset.act === 'copy') {
            const text = yulanEl.textContent || '';
            navigator.clipboard?.writeText(text).then(
                () => toast('已复制提示词'),
                () => toast('复制失败，请手动选中复制')
            );
        }
    }

    function onChange(e) {
        if (e.target === kaiEl) {
            huoQuZiFuSheZhi(settings).tiShiKaiGuan = !!kaiEl.checked;
            applyAndSave();
            renderYulan();
            toast(kaiEl.checked ? '已开启通用规则提示词' : '已关闭通用规则提示词');
        }
    }

    function onSubmit(e) {
        e.preventDefault();
        const fd = new FormData(formEl);
        const r = jiaoYanZiDingYi({ 名称: fd.get('ming'), 开始: fd.get('kai'), 结束: fd.get('jie') }, settings);
        if (!r.ok) {
            toast(r.cuo);
            return;
        }
        huoQuZiFuSheZhi(settings).zidingYi.push(r.规则);
        formEl.reset();
        applyAndSave();
        renderAll();
        toast(`已添加「${r.规则.名称}」`);
    }

    container.addEventListener('click', onClick);
    filterEl.addEventListener('input', renderLibrary);
    container.addEventListener('change', onChange);
    formEl.addEventListener('submit', onSubmit);

    renderAll();

    return {
        reload() {
            if (destroyed) return;
            renderAll();
        },
        destroy() {
            if (destroyed) return;
            destroyed = true;
            container.removeEventListener('click', onClick);
            filterEl.removeEventListener('input', renderLibrary);
            container.removeEventListener('change', onChange);
            formEl.removeEventListener('submit', onSubmit);
            container.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

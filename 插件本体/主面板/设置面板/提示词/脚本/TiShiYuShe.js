/**
 * TiShiYuShe.js — 「提示词」面板（位置：插件本体/主面板/设置面板/提示词/脚本/）
 * 样式：../外观/TiShiYuShe.css
 *
 * 由 设置面板 里的「提示词 · 打开」按钮进入（ZhuTi.js 动态加载，关闭即销毁）。
 * 区域：
 *   1 · 预设列表：插件自己写好的提示词预设（目前第一个：世界简介）
 *   2 · 当前存档：这份聊天是否已经拿到世界简介（每份存档只触发一次）
 *   3 · 提示词预览：此刻真的会注入给 API 的文字（世界简介拿到后自动消失）
 *
 * 逻辑在 插件本体/公共/字符串规则/脚本/TiShiYuShe.js（提取 / 存档记录）与 ZiFuGuiZe.js（生成 / 注入）。
 *
 * 导出：mountTiShiYuShe(container, ctx) → { reload, destroy }
 *   ctx.getContext()        酒馆的 getContext（读聊天消息与当前存档）
 *   ctx.getSettings()       扩展设置对象
 *   ctx.persist()           保存设置
 *   ctx.toast?.(text)       小提示
 */
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';
import { huoQuDangQianCunDang } from '../../../../公共/脚本/CunDang.js';
import {
    huoQuGuiZe,
    huoQuZiFuSheZhi,
    shengChengTiShi,
    shuaXinTiShi,
} from '../../../../公共/字符串规则/脚本/ZiFuGuiZe.js';
import {
    huoQuTiShiSheZhi,
    huoQuShiJieJianJie,
    qingChuShiJieJianJie,
    dingYueShiJieJianJie,
    tiQuShiJieJianJie,
} from '../../../../公共/字符串规则/脚本/TiShiYuShe.js';
import { qingQiuChaJian } from '../../../../公共/脚本/JiuGuanShuJu.js';
import { shuaXinYuSheKu, quYuSheKu, yuSheKuYiJiaZai, tongBuYuSheBianHua } from '../../../../公共/字符串规则/脚本/TiShiYuSheKu.js';

const CSS_URL = new URL('../外观/TiShiYuShe.css', import.meta.url).href;

function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function shiJian(yuan) {
    if (!yuan) return '';
    const d = new Date(yuan);
    if (Number.isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function mountTiShiYuShe(container, ctx = {}) {
    loadCss(CSS_URL);

    let destroyed = false;
    let lastExtract = ''; // 最近一次手动提取的结果提示
    let yuSheKu = quYuSheKu();
    let kuError = '';

    container.innerHTML = `
        <div class="wdjg-ts">
            <div class="wdjg-ts-head">
                <div class="wdjg-ts-title"><i class="fa-solid fa-feather-pointed"></i> 提示词</div>
                <label class="wdjg-ts-switch" title="打开后，才会把下面的预设注入给 API">
                    <input type="checkbox" data-role="kai" /> 把提示词告诉 API
                </label>
            </div>

            <section class="wdjg-ts-sec">
                <div class="wdjg-ts-sec-head">
                    <span>1 · 预设文本库（一个预设一个文本 · 每条可编辑）</span>
                </div>
                <div class="wdjg-ts-note">每个预设对应「预设文本」文件夹里的同名 Markdown；文内每个 <code>## 条目标题</code> 是一条。面板保存或删除会同步改文件，文件改动后重新打开面板也会同步显示。</div>
                <div class="wdjg-ts-list" data-role="yuShe"></div>
            </section>

            <section class="wdjg-ts-sec">
                <div class="wdjg-ts-sec-head">
                    <span>2 · 当前存档</span>
                    <button type="button" class="wdjg-btn" data-act="extract"><i class="fa-solid fa-magnifying-glass"></i> 重新提取</button>
                </div>
                <div class="wdjg-ts-note" data-role="cunInfo"></div>
                <div class="wdjg-ts-jianJie" data-role="jianJie"></div>
                <div class="wdjg-ts-actions">
                    <button type="button" class="wdjg-btn" data-act="reset"><i class="fa-solid fa-rotate-left"></i> 清除本存档记录（下次对话重新生成）</button>
                </div>
            </section>

            <section class="wdjg-ts-sec">
                <div class="wdjg-ts-sec-head"><span>3 · 提示词预览</span></div>
                <div class="wdjg-ts-note">下面是此刻真的会注入给 API 的文字（自动生成，随存档变化）。</div>
                <pre class="wdjg-ts-pre" data-role="yulan"></pre>
                <div class="wdjg-ts-actions">
                    <button type="button" class="wdjg-btn" data-act="copy"><i class="fa-regular fa-copy"></i> 复制提示词</button>
                </div>
            </section>
        </div>`;

    const kaiEl = container.querySelector('[data-role="kai"]');
    const yuSheEl = container.querySelector('[data-role="yuShe"]');
    const cunInfoEl = container.querySelector('[data-role="cunInfo"]');
    const jianJieEl = container.querySelector('[data-role="jianJie"]');
    const yulanEl = container.querySelector('[data-role="yulan"]');

    function toast(t) {
        ctx.toast?.(t);
    }

    function settings() {
        return ctx.getSettings?.();
    }

    function ctxNow() {
        return ctx.getContext?.() || globalThis.SillyTavern?.getContext?.() || {};
    }

    function cunNow() {
        return huoQuDangQianCunDang(ctx.getContext);
    }

    function chatList() {
        const c = ctxNow();
        return Array.isArray(c.chat) ? c.chat : [];
    }

    function renderTop() {
        const z = huoQuZiFuSheZhi(settings);
        kaiEl.checked = !!z.tiShiKaiGuan;
    }

    function renderYuShe() {
        const y = huoQuTiShiSheZhi(settings);
        const cun = cunNow();
        const jie = cun ? huoQuShiJieJianJie(settings, cun.jian) : null;
        const 世界状态 = (p) => {
            const kai = y.shiJieJianJie.启用 !== false && p.元数据?.启用 !== false;
            return !kai ? '已关闭' : jie ? '本存档已生成 · 不再注入' : '等待第一次回复';
        };
        yuSheEl.innerHTML = yuSheKu.map((p) => {
            const m = p.元数据 || {};
            const 是世界 = m.id === 'shiJieJianJie' || p.名称 === '世界简介';
            const 是人 = m.id === 'renWu' || p.名称 === '人物卡';
            const kai = m.启用 !== false;
            const 条目 = Array.isArray(p.条目) ? p.条目 : [];
            const 状态 = 是世界 ? 世界状态(p) : 是人 ? (kai ? '故事与图鉴共用' : '已关闭') : (kai ? '启用 · 追加注入' : '已关闭');
            return `
                <div class="wdjg-ts-yu">
                    <div class="wdjg-ts-yu-head">
                        <span class="wdjg-ts-yu-name">${esc(p.名称)}</span>
                        ${m.优先级 ? `<span class="wdjg-ts-tag">优先级：${esc(m.优先级)}</span>` : ''}
                        ${m.只第一次 ? '<span class="wdjg-ts-tag">只第一次</span>' : ''}
                        <span class="wdjg-ts-tag ${kai ? 'ok' : ''}">${esc(状态)}</span>
                        <label class="wdjg-ts-switch">
                            <input type="checkbox" data-role="yuShe-kai" data-name="${esc(p.名称)}" ${kai ? 'checked' : ''} /> 启用
                        </label>
                    </div>
                    <div class="wdjg-ts-meta">
                        <label>说明<input class="wdjg-input" data-meta="说明" value="${esc(m.说明 || '')}" placeholder="这个预设何时生效"></label>
                        <label>触发词<input class="wdjg-input" data-meta="触发词" value="${esc(m.触发词 || '')}" placeholder="留空常驻；多个用顿号/逗号分隔，可相互触发"></label>
                        <label class="wdjg-ts-switch"><input type="checkbox" data-meta="只第一次" ${m.只第一次 ? 'checked' : ''} /> 只第一次</label>
                    </div>
                    ${m.开始 || m.结束 ? `<div class="wdjg-ts-yu-fmt">格式：<code>${esc(m.开始 || '')} … ${esc(m.结束 || '')}</code></div>` : ''}
                    <div class="wdjg-ts-entries">
                        ${条目.length ? 条目.map((e, i) => `
                            <div class="wdjg-ts-entry" data-entry="${i}">
                                <input class="wdjg-input" data-entry-title value="${esc(e.名称 || '')}" placeholder="条目标题" />
                                <textarea class="wdjg-input" data-entry-content rows="3" placeholder="条目正文">${esc(e.内容 || '')}</textarea>
                                <div class="wdjg-ts-actions">
                                    <button type="button" class="wdjg-btn" data-act="entry-save" data-name="${esc(p.名称)}" data-i="${i}">保存这条</button>
                                    <button type="button" class="wdjg-btn" data-act="entry-delete" data-name="${esc(p.名称)}" data-i="${i}">删除这条</button>
                                </div>
                            </div>`).join('') : '<div class="wdjg-ts-empty">还没有条目，点下面「添加条目」。</div>'}
                    </div>
                    <div class="wdjg-ts-actions">
                        <button type="button" class="wdjg-btn" data-act="entry-add" data-name="${esc(p.名称)}">＋ 添加条目</button>
                        <button type="button" class="wdjg-btn primary" data-act="preset-save" data-name="${esc(p.名称)}">保存预设</button>
                        <button type="button" class="wdjg-btn danger" data-act="preset-delete" data-name="${esc(p.名称)}">删除预设</button>
                    </div>
                    ${m.示例 ? `<div class="wdjg-ts-yu-ex">示例：${esc(m.示例)}</div>` : ''}
                </div>`
        }).join('') + `<div class="wdjg-ts-actions"><button type="button" class="wdjg-btn primary" data-act="preset-add">＋ 新增预设文本</button>${kuError ? `<span class="wdjg-ts-note">文件库读取失败：${esc(kuError)}</span>` : ''}</div>`;
    }

    function renderCun() {
        const cun = cunNow();
        if (!cun) {
            cunInfoEl.textContent = '还没有打开聊天存档。在酒馆里选中角色或群聊、打开聊天记录后再看。';
            jianJieEl.innerHTML = '';
            return;
        }
        const jie = huoQuShiJieJianJie(settings, cun.jian);
        const n = chatList().length;
        cunInfoEl.textContent = `当前存档：${cun.ming} · 共 ${n} 条消息`;
        if (!jie) {
            jianJieEl.innerHTML = `<div class="wdjg-ts-empty">这份存档还没拿到世界简介。${
                lastExtract ? esc(lastExtract) : '下一次对话时，会按「世界简介」预设让 AI 先写出 <世界简介>…</世界简介>，插件自动提取。'
            }</div>`;
            return;
        }
        jianJieEl.innerHTML = `
            <div class="wdjg-ts-get">
                <div class="wdjg-ts-get-head">
                    <span class="wdjg-ts-get-title">已拿到世界简介</span>
                    <span class="wdjg-ts-tag ok">来自第 ${esc(jie.消息序号)} 条消息</span>
                    <span class="wdjg-ts-get-time">${esc(shiJian(jie.时间))}</span>
                </div>
                <div class="wdjg-ts-get-text">${esc(jie.文本)}</div>
            </div>`;
    }

    function renderYulan() {
        const z = huoQuZiFuSheZhi(settings);
        if (!z.tiShiKaiGuan) {
            yulanEl.textContent = '（已关闭：不会注入任何提示词）';
            return;
        }
        const cun = cunNow();
        yulanEl.textContent = shengChengTiShi(huoQuGuiZe(settings), z.tiShiFuJia, settings, cun);
    }

    function renderAll() {
        if (destroyed) return;
        renderTop();
        renderYuShe();
        renderCun();
        renderYulan();
    }

    /** 设置变了：保存并重新注入提示词 */
    function applyAndSave() {
        ctx.persist?.();
        const r = shuaXinTiShi(ctx.getContext, settings);
        if (!r.ok) toast(r.cuo);
        return r;
    }

    async function reloadKu() {
        try {
            await shuaXinYuSheKu();
            yuSheKu = quYuSheKu();
            kuError = '';
        } catch (err) {
            yuSheKu = quYuSheKu();
            kuError = String(err?.message || err);
        }
        if (!destroyed) renderAll();
    }

    function cardOf(name) {
        return [...yuSheEl.querySelectorAll('.wdjg-ts-yu')].find((el) => el.querySelector('.wdjg-ts-yu-name')?.textContent === name);
    }

    function collectRecord(name, 从卡片 = true) {
        const 旧 = yuSheKu.find((x) => x.名称 === name) || { 名称: name, 元数据: {}, 条目: [] };
        const 新 = JSON.parse(JSON.stringify(旧));
        const card = 从卡片 ? cardOf(name) : null;
        if (card) {
            for (const el of card.querySelectorAll('[data-meta]')) {
                const key = el.dataset.meta;
                if (el.type === 'checkbox') 新.元数据[key] = !!el.checked;
                else 新.元数据[key] = el.value;
            }
            新.条目 = [...card.querySelectorAll('.wdjg-ts-entry')].map((row) => ({
                名称: row.querySelector('[data-entry-title]')?.value || '',
                内容: row.querySelector('[data-entry-content]')?.value || '',
            })).filter((e) => e.名称.trim() || e.内容.trim());
        }
        return 新;
    }

    async function saveRecord(record) {
        try {
            await qingQiuChaJian('/tiShiYuShe/save', { 名称: record.名称, 元数据: record.元数据, 条目: record.条目 }, 'POST');
            await tongBuYuSheBianHua(ctx.getContext, settings);
            applyAndSave();
            await reloadKu();
        } catch (err) {
            toast('保存预设失败：' + String(err?.message || err));
        }
    }

    async function deletePreset(name) {
        if (!globalThis.confirm?.(`删除预设文本「${name}」？\n会同时删除「预设文本」文件夹里的同名文件。`)) return;
        try {
            await qingQiuChaJian('/tiShiYuShe/delete', { 名称: name }, 'POST');
            const 记录 = yuSheKu.find((x) => x.名称 === name);
            if (记录?.元数据?.id === 'shiJieJianJie' || name === '世界简介') {
                huoQuTiShiSheZhi(settings).shiJieJianJie.启用 = false;
                ctx.persist?.();
            }
            await tongBuYuSheBianHua(ctx.getContext, settings);
            applyAndSave();
            await reloadKu();
            toast('已删除预设文本并同步文件');
        } catch (err) {
            toast('删除预设失败：' + String(err?.message || err));
        }
    }

    /* ---------------- 事件 ---------------- */

    function onClick(e) {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const act = b.dataset.act;
        if (act === 'preset-add') {
            const name = String(globalThis.prompt?.('新预设文本名称（同时是文件名）：') || '').trim();
            if (!name) return;
            if (/[\\/:*?"<>|]/.test(name)) return toast('名称不能包含路径字符');
            if (yuSheKu.some((x) => x.名称 === name)) return toast('同名预设已经存在');
            void saveRecord({ 名称: name, 元数据: { id: '', 启用: true, 只第一次: false, 优先级: '普通', 顺序: 100, 说明: '', 触发词: '', 开始: '', 结束: '', 示例: '' }, 条目: [{ 名称: '正文', 内容: '' }] });
            return;
        }
        if (act === 'preset-save') {
            const name = b.dataset.name;
            const rec = collectRecord(name);
            rec.元数据.启用 = !!cardOf(name)?.querySelector('[data-role="yuShe-kai"]')?.checked;
            if (rec.元数据.id === 'shiJieJianJie' || name === '世界简介') {
                huoQuTiShiSheZhi(settings).shiJieJianJie.启用 = rec.元数据.启用;
                ctx.persist?.();
            }
            void saveRecord(rec);
            return;
        }
        if (act === 'preset-delete') { void deletePreset(b.dataset.name); return; }
        if (act === 'entry-save') {
            const name = b.dataset.name;
            const rec = collectRecord(name);
            void saveRecord(rec);
            return;
        }
        if (act === 'entry-delete') {
            const name = b.dataset.name;
            const i = Number(b.dataset.i);
            const rec = collectRecord(name);
            if (Number.isInteger(i) && i >= 0 && i < rec.条目.length) rec.条目.splice(i, 1);
            else rec.条目 = [];
            void saveRecord(rec);
            return;
        }
        if (act === 'entry-add') {
            const name = b.dataset.name;
            const rec = collectRecord(name);
            rec.条目.push({ 名称: `条目${rec.条目.length + 1}`, 内容: '' });
            void saveRecord(rec);
            return;
        }
        if (act === 'extract') {
            const cun = cunNow();
            if (!cun) {
                toast('请先打开一个聊天存档');
                return;
            }
            const r = tiQuShiJieJianJie(ctx.getContext, settings);
            if (!r.ok) {
                lastExtract = r.cuo;
                renderCun();
                toast(r.cuo);
                return;
            }
            lastExtract = '';
            applyAndSave();
            renderAll();
            toast(r.刚刚存下 ? '已提取到世界简介' : '这份存档已经记过这条世界简介');
        } else if (act === 'reset') {
            const cun = cunNow();
            if (!cun) {
                toast('请先打开一个聊天存档');
                return;
            }
            if (!huoQuShiJieJianJie(settings, cun.jian)) {
                toast('这份存档还没有世界简介记录');
                return;
            }
            qingChuShiJieJianJie(settings, cun.jian);
            lastExtract = '';
            applyAndSave();
            renderAll();
            toast('已清除：下次对话会重新生成世界简介');
        } else if (act === 'copy') {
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
            renderAll();
            toast(kaiEl.checked ? '已开启：会告诉 API' : '已关闭：不再告诉 API');
            return;
        }
        if (e.target?.dataset?.role === 'yuShe-kai') {
            const name = e.target.dataset.name;
            const rec = yuSheKu.find((x) => x.名称 === name);
            if (rec) {
                rec.元数据 = { ...(rec.元数据 || {}), 启用: !!e.target.checked };
                if (rec.元数据.id === 'shiJieJianJie' || name === '世界简介') {
                    huoQuTiShiSheZhi(settings).shiJieJianJie.启用 = !!e.target.checked;
                    ctx.persist?.();
                }
                void saveRecord(rec);
            }
            return;
        }
    }

    container.addEventListener('click', onClick);
    container.addEventListener('change', onChange);

    // 自动提取到世界简介时，面板里的状态跟着刷新
    const quXiaoDingYue = dingYueShiJieJianJie(() => {
        if (destroyed) return;
        renderAll();
    });
    function onYuSheChanged() {
        if (destroyed) return;
        yuSheKu = quYuSheKu();
        renderAll();
    }
    window.addEventListener('wdjg-yushe-changed', onYuSheChanged);

    renderAll();
    void reloadKu();

    return {
        reload() {
            if (destroyed) return;
            void reloadKu();
        },
        destroy() {
            if (destroyed) return;
            destroyed = true;
            container.removeEventListener('click', onClick);
            container.removeEventListener('change', onChange);
            quXiaoDingYue?.();
            window.removeEventListener('wdjg-yushe-changed', onYuSheChanged);
            container.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

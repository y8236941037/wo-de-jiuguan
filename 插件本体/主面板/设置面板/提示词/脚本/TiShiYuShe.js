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
    YU_SHE_SHEN_MING,
    huoQuTiShiSheZhi,
    huoQuShiJieJianJie,
    qingChuShiJieJianJie,
    dingYueShiJieJianJie,
    tiQuShiJieJianJie,
} from '../../../../公共/字符串规则/脚本/TiShiYuShe.js';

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
                    <span>1 · 预设（插件自带）</span>
                </div>
                <div class="wdjg-ts-note">我们自己的预设，按先后顺序注入；标着「只第一次」的只在第一份聊天里生效一次。</div>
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
        const kai = y.shiJieJianJie.启用 !== false;
        const cun = cunNow();
        const jie = cun ? huoQuShiJieJianJie(settings, cun.jian) : null;
        const zhuangTai = !kai ? '已关闭' : jie ? '本存档已生成 · 不再注入' : '等待第一次回复';
        yuSheEl.innerHTML = YU_SHE_SHEN_MING.map(
            (p) => `
                <div class="wdjg-ts-yu">
                    <div class="wdjg-ts-yu-head">
                        <span class="wdjg-ts-yu-name">${esc(p.名称)}</span>
                        <span class="wdjg-ts-tag">优先级：${esc(p.优先级)}</span>
                        <span class="wdjg-ts-tag">只第一次</span>
                        <span class="wdjg-ts-tag ${kai && !jie ? 'ok' : ''}">${esc(zhuangTai)}</span>
                        <label class="wdjg-ts-switch">
                            <input type="checkbox" data-role="yuShe-kai" ${kai ? 'checked' : ''} /> 启用
                        </label>
                    </div>
                    <div class="wdjg-ts-yu-desc">${esc(p.说明)}</div>
                    <div class="wdjg-ts-yu-fmt">
                        格式：<code>${esc(p.开始)} … ${esc(p.结束)}</code>
                    </div>
                    <div class="wdjg-ts-yu-ex">示例：${esc(p.示例)}</div>
                </div>`
        ).join('');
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

    /* ---------------- 事件 ---------------- */

    function onClick(e) {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const act = b.dataset.act;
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
            huoQuTiShiSheZhi(settings).shiJieJianJie.启用 = !!e.target.checked;
            applyAndSave();
            renderAll();
            toast(e.target.checked ? '已启用「世界简介」预设' : '已关闭「世界简介」预设');
        }
    }

    container.addEventListener('click', onClick);
    container.addEventListener('change', onChange);

    // 自动提取到世界简介时，面板里的状态跟着刷新
    const quXiaoDingYue = dingYueShiJieJianJie(() => {
        if (destroyed) return;
        renderAll();
    });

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
            container.removeEventListener('change', onChange);
            quXiaoDingYue?.();
            container.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

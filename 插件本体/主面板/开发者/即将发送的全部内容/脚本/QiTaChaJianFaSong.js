/**
 * QiTaChaJianFaSong.js — 「其他插件 · 发送内容」签页（位置：插件本体/主面板/开发者/即将发送的全部内容/脚本/）
 *
 * 别的第三方扩展发出的请求，按插件名分组：每个插件一块，显示它发了几次请求、几次失败，
 * 下面是每一条请求的详情（可展开）。请求由 公共/开发者监测/QuanJuJianCe.js 记录，
 * 归属靠调用栈判断（看是哪个扩展的脚本发出的）。
 *
 * 导出：mountQiTaChaJianFaSong(container, ctx) → { refresh, destroy }
 */
import { esc } from '../../开发者框架面板/脚本/KaiFaGongJu.js';
import { huoQuRiZhi, dingYueRiZhi, qingKongRiZhi, LEI_BIE } from '../../../../公共/脚本/KaiFaRiZhi.js';
import { huaJiLuHang, bangDingJiLuDianJi } from '../../日志/脚本/RiZhiLieBiao.js';
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';

const CSS_URL = new URL('../外观/FaSong.css', import.meta.url).href;

export function mountQiTaChaJianFaSong(container, ctx = {}) {
    loadCss(CSS_URL);
    container.innerHTML = `
        <div class="wdjg-fs wdjg-fs-qita">
            <div class="wdjg-fs-toolbar">
                <div class="wdjg-fs-sum" data-role="sum"></div>
                <button type="button" class="wdjg-dev-btn" data-act="clear"><i class="fa-solid fa-trash-can"></i> 清空请求记录</button>
            </div>
            <div class="wdjg-fs-note wdjg-fs-note-top">这里是其他插件发出的请求。归属靠调用栈判断：看是哪个扩展的脚本发出的。</div>
            <div class="wdjg-fs-groups" data-role="groups"></div>
        </div>`;

    const sumEl = container.querySelector('[data-role="sum"]');
    const groupsEl = container.querySelector('[data-role="groups"]');
    const zhanKai = new Set();
    let destroyed = false;
    let paiDui = null;

    function getItem(kind, id) {
        const { api } = huoQuRiZhi(LEI_BIE.QI_TA);
        return api.find((x) => x.id === id);
    }

    function render() {
        if (destroyed) return;
        const { api } = huoQuRiZhi(LEI_BIE.QI_TA);
        const { cuo } = huoQuRiZhi(LEI_BIE.QI_TA);
        const zu = new Map();
        for (const ji of api) {
            if (!zu.has(ji.来源)) zu.set(ji.来源, []);
            zu.get(ji.来源).push(ji);
        }
        const fail = api.filter((x) => x.是否成功 === false).length;
        sumEl.innerHTML = `共 ${zu.size} 个插件 · ${api.length} 次请求${fail ? ` · <span class="wdjg-fs-warn-txt">${fail} 次失败</span>` : ''}${cuo.length ? ` · ${cuo.length} 条错误（看「日志」）` : ''}`;

        if (!zu.size) {
            groupsEl.innerHTML = `<div class="wdjg-dev-empty">还没有记录到其他插件发出的请求。</div>`;
            return;
        }

        const groups = [...zu.entries()].sort((a, b) => b[1][0].id - a[1][0].id);
        groupsEl.innerHTML = groups
            .map(([name, arr]) => {
                const bad = arr.filter((x) => x.是否成功 === false).length;
                const items = arr.map((ji) => huaJiLuHang('api', ji, zhanKai)).join('');
                return `
                <section class="wdjg-fs-qgroup">
                    <header class="wdjg-fs-qgroup-head">
                        <span class="wdjg-fs-qgroup-name">${esc(name)}</span>
                        <span class="wdjg-fs-tag ok">${arr.length} 次请求</span>
                        ${bad ? `<span class="wdjg-fs-tag bad">${bad} 次失败</span>` : ''}
                    </header>
                    <div class="wdjg-rz-list">${items}</div>
                </section>`;
            })
            .join('');
    }

    function schedule() {
        if (paiDui || destroyed) return;
        paiDui = setTimeout(() => {
            paiDui = null;
            render();
        }, 120);
    }

    const quXiaoDianJi = bangDingJiLuDianJi(groupsEl, zhanKai, getItem, render, ctx.toast);
    const quXiaoRiZhi = dingYueRiZhi(schedule);

    container.querySelector('[data-act="clear"]').addEventListener('click', () => {
        qingKongRiZhi('api', LEI_BIE.QI_TA);
        zhanKai.clear();
        render();
    });

    render();

    return {
        refresh: render,
        destroy() {
            destroyed = true;
            quXiaoRiZhi();
            quXiaoDianJi();
            clearTimeout(paiDui);
            paiDui = null;
            xieZaiCss(CSS_URL);
            container.innerHTML = '';
        },
    };
}

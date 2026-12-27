/**
 * ZhiNengTi-GongYong.js — 双智能体面板的公共小件（位置：插件本体/主面板/智能体/脚本/）
 *
 * 导出：
 *   esc / duanWen / 时分          文本转义、截断、时间显示
 *   chuangJianQiao(quShangXiaWen)  浏览器端「工具执行桥」：面板运行期间长轮询 /agent2/tool/next，
 *                                  取到活儿就用 zhiXingGongJu 执行，再 POST /agent2/tool/result 交回
 *   SI_KAO_XUAN / MO_SHI_XUAN     下拉选项
 *   配置表单(角色, 共享)            故事 / 总控共用的设置抽屉表单（HTML）
 *   读配置改动(角色, el, 配置)       把一次 change 事件翻成 PATCH 补丁（给 /agent2/config）
 */
import { qingQiuChaJian } from '../../../公共/脚本/JiuGuanShuJu.js';
import { GONG_JU_MIAO_SHU, zhiXingGongJu } from './ZhiNengTi-GongJu.js';

export function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function duanWen(s, n = 80) {
    const t = String(s || '').replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n) + '…' : t;
}

/** '2026-12-27 10:41:52' → '10:41'；别的原样返回 */
export function 时分(s) {
    const m = String(s || '').match(/(\d{2}):(\d{2})/);
    return m ? m[0] : String(s || '');
}

export const SI_KAO_XUAN = [
    { id: '关', 说明: '不想，最快' },
    { id: '少', 说明: '想一点' },
    { id: '中', 说明: '正常想' },
    { id: '多', 说明: '想得久' },
];

export const MO_SHI_XUAN = [
    { id: 'json', 名: 'JSON 模式', 说明: '模型回整段 JSON：{ 回复, 任务列表 }' },
    { id: 'tools', 名: 'Tools 模式', 说明: '给模型 submit_reply / 工具，真调用' },
];

/** 等一会儿 */
export const 等 = (毫秒) => new Promise((r) => setTimeout(r, 毫秒));

/**
 * 浏览器端「工具执行桥」。
 * 服务端编排循环调工具时不会直接执行（工具都在浏览器里），而是把活儿放进队列；
 * 这里在面板跑任务期间不停地长轮询取活儿 → 执行 → 交回。
 * 多个签页共用一个计数：第一个开始跑才起轮询，最后一个跑完才停。
 * @param {() => object} quShangXiaWen 返回 zhiXingGongJu 需要的 ctx（getContext / agentCtx 等）
 */
export function chuangJianQiao(quShangXiaWen) {
    let 在用 = 0;
    let 停 = null; // 当前长轮询的 AbortController
    let 工具已注册 = false;

    async function 注册工具() {
        if (工具已注册) return;
        try {
            await qingQiuChaJian('/agent2/tools', { 工具: GONG_JU_MIAO_SHU }, 'POST');
            工具已注册 = true;
        } catch {
            /* 注册失败：下次开始跑时再试 */
        }
    }

    async function 轮询() {
        while (在用 > 0) {
            const 控 = new AbortController();
            停 = 控;
            let 活儿 = null;
            try {
                const r = await qingQiuChaJian('/agent2/tool/next?等待=20000', undefined, 'GET', { signal: 控.signal });
                活儿 = r?.活儿 || null;
            } catch {
                if (在用 <= 0 || 控.signal.aborted) break;
                await 等(1200);
                continue;
            }
            if (!活儿 || 在用 <= 0) continue;
            let 内容 = '';
            try {
                内容 = await zhiXingGongJu(String(活儿.名 || ''), 活儿.参数 || {}, quShangXiaWen?.() || {});
            } catch (err) {
                内容 = '（工具执行出错：' + (err?.message || err) + '）';
            }
            try {
                await qingQiuChaJian('/agent2/tool/result', { id: 活儿.id, 内容: String(内容 ?? '') }, 'POST');
            } catch {
                /* 结果交不回去：服务端那边的等待会超时给提示 */
            }
        }
        停 = null;
    }

    return {
        注册工具,
        开始() {
            在用++;
            if (在用 === 1) {
                注册工具();
                轮询();
            }
        },
        结束() {
            在用 = Math.max(0, 在用 - 1);
            if (在用 === 0) {
                try {
                    停?.abort();
                } catch {
                    /* 已结束 */
                }
            }
        },
        清空() {
            在用 = 0;
            try {
                停?.abort();
            } catch {
                /* 已结束 */
            }
        },
    };
}

/** 方案下拉选项（语言 / 绘图） */
function fangAnXuan(列表, 当前, 空名) {
    let html = `<option value="">${esc(空名)}</option>`;
    for (const p of 列表 || []) {
        const 名 = p.名称 ?? p.mingCheng ?? '';
        const 型 = p.模型 ?? p.moXing ?? '';
        html += `<option value="${esc(名)}"${名 === 当前 ? ' selected' : ''}>${esc(名)}${型 ? ' · ' + esc(型) : ''}</option>`;
    }
    if (!列表 || !列表.length) html += '<option value="" disabled>（方案库是空的，先到 设置 → API 设置 里添加）</option>';
    return html;
}

/** 名字下拉（酒馆预设 / 世界书 / 故事 NPC）：先列在线/可用的，当前值不在列表里也保留 */
function mingDanXuan(列表, 当前, 空名, 空提示 = '（没有可选项）') {
    const 名们 = [...new Set((列表 || []).map(String).filter(Boolean))];
    if (当前 && !名们.includes(当前)) 名们.unshift(当前);
    let html = `<option value="">${esc(空名)}</option>`;
    for (const 名 of 名们) {
        html += `<option value="${esc(名)}"${名 === 当前 ? ' selected' : ''}>${esc(名)}</option>`;
    }
    if (!名们.length) html += `<option value="" disabled>${esc(空提示)}</option>`;
    return html;
}

/**
 * 设置抽屉里的表单（两个角色共用；总控多「最大步数」「绘图方案」）。
 * 字段用 data-set="字段名" 标记，改完由 读配置改动 生成补丁。
 */
export function 配置表单(角色, 共享) {
    const 状态 = 共享.状态 || {};
    const c = (角色 === '故事' ? 状态.故事配置 : 状态.总控配置) || {};
    const 注入 = c.提示词注入 || {};
    const 提示词 = 状态.提示词 || {};
    const 说明 = 提示词.说明 || {};
    const 是总控 = 角色 === '总控';
    const 世界书选 = new Set(Array.isArray(注入.世界书) ? 注入.世界书 : []);
    const 预设列表 = 提示词.酒馆预设 || [];
    const 世界书列表 = 提示词.世界书 || [];
    const 在线 = 共享.注入信息 || {};
    const 预设名 = [...new Set([...(预设列表 || []), ...((在线.酒馆预设 || []).map((p) => p.name))])];
    const 世界书名 = [...new Set([...(世界书列表 || []), ...((在线.世界书 || []).map((b) => b.name))])];
    const npc列表 = Array.isArray(提示词.NPC) ? 提示词.NPC : [];
    const 模式 = MO_SHI_XUAN.find((x) => x.id === c.响应模式) || MO_SHI_XUAN[0];
    return `
        <div class="wdjg-znt-field">
            <span>语言方案（来自 设置 → 语言 API 库）</span>
            <select class="wdjg-input" data-set="语言方案">${fangAnXuan(共享.方案?.yuyan || [], c.语言方案 || '', '默认（方案库第一个）')}</select>
        </div>
        <div class="wdjg-znt-field-row">
            <div class="wdjg-znt-field">
                <span>响应模式</span>
                <select class="wdjg-input" data-set="响应模式">
                    ${MO_SHI_XUAN.map((x) => `<option value="${x.id}"${x.id === c.响应模式 ? ' selected' : ''}>${esc(x.名)}（${esc(x.说明)}）</option>`).join('')}
                </select>
            </div>
            <div class="wdjg-znt-field">
                <span>思考档位</span>
                <select class="wdjg-input" data-set="思考">
                    ${SI_KAO_XUAN.map((s) => `<option value="${s.id}"${s.id === c.思考 ? ' selected' : ''}>${s.id}（${s.说明}）</option>`).join('')}
                </select>
            </div>
        </div>
        <div class="wdjg-znt-field-row">
            <div class="wdjg-znt-field">
                <span>温度 <b data-role="wenduVal">${Number(c.温度 ?? 0.3).toFixed(1)}</b></span>
                <input type="range" class="wdjg-znt-range" data-set="温度" min="0" max="1" step="0.1" value="${Number(c.温度 ?? 0.3)}">
            </div>
            ${是总控 ? `<div class="wdjg-znt-field">
                <span>最大步数（到上限留「进行中」，可续跑）</span>
                <input type="number" class="wdjg-input" data-set="最大步数" min="1" max="60" step="1" value="${Number(c.最大步数 ?? 16)}">
            </div>` : ''}
        </div>
        ${是总控 ? `<div class="wdjg-znt-field">
            <span>绘图方案（来自 设置 → 绘图 API 库，生图工具用；一张约两分钱）</span>
            <select class="wdjg-input" data-set="绘图方案">${fangAnXuan(共享.方案?.huitu || [], c.绘图方案 || '', '默认（方案库第一个）')}</select>
        </div>` : ''}
        <div class="wdjg-znt-field">
            <span>补充人设（追加在核心.md 之后；空 = 只用核心提示词）</span>
            <textarea class="wdjg-input" data-set="人设" rows="4">${esc(c.人设 || '')}</textarea>
        </div>
        ${!是总控 ? `<div class="wdjg-znt-field wdjg-znt-check">
            <label><input type="checkbox" data-set="反馈用模板" ${c.反馈用模板 ? 'checked' : ''}> 反馈那次模型调用改用模板（省一次模型调用 / token）</label>
            <div class="wdjg-znt-drawer-hint">总控干完活回传后，故事智能体本来要再调一次模型写反馈；打开后直接用一行模板回复。</div>
        </div>` : ''}
        <div class="wdjg-znt-inject">
            <div class="wdjg-znt-drawer-hint"><b>提前注入（已真正接入酒馆与当前存档）</b>：打开面板时由浏览器扫描酒馆当前预设与在用世界书传给服务端；NPC 读当前世界 + 世界图鉴「角色」。</div>
            <div class="wdjg-znt-field">
                <span>酒馆预设（聊天补全预设里的一条，按名称匹配）</span>
                <select class="wdjg-input" data-set="酒馆预设角色名">${mingDanXuan(预设名, 注入.酒馆预设角色名 || '', '不用', '（酒馆里没有可用的预设）')}</select>
            </div>
            <div class="wdjg-znt-field">
                <span>酒馆世界书（当前在用的书，可多选；只取启用条目）</span>
                <select class="wdjg-input" data-set="世界书" multiple size="${Math.min(4, Math.max(2, 世界书名.length || 2))}">
                    ${世界书名.length ? 世界书名.map((名) => `<option value="${esc(名)}"${世界书选.has(名) ? ' selected' : ''}>${esc(名)}</option>`).join('') : '<option value="" disabled>（当前没有在用世界书）</option>'}
                </select>
            </div>
            <div class="wdjg-znt-field">
                <span>故事 NPC（不是酒馆角色卡；来自当前世界 NPC / 世界图鉴「角色」，可多首选一个）</span>
                <select class="wdjg-input" data-set="NPC">${mingDanXuan(npc列表, 注入.NPC || '', '不用', '（当前存档还没有 NPC 资料）')}</select>
            </div>
        </div>
        <div class="wdjg-znt-drawer-hint">
            当前响应模式：<b>${esc(模式.名)}</b>。核心提示词：故事 ${提示词.故事核心 ? '已放置' : '未放置（用默认人设）'} · 总控 ${提示词.总控核心 ? '已放置' : '未放置（用默认人设）'}。<br>
            ${esc(说明.位置 || '插件本体/主面板/智能体/提示词/')}：${esc(说明.结构 || '')}<br>
            ${esc(说明.写法 || '')}<br>
            ${esc(说明.接入点 || '')}
        </div>
        <div class="wdjg-znt-drawer-act">
            <button type="button" class="wdjg-btn" data-act="resetRect" title="把主窗口恢复成默认大小">恢复窗口大小</button>
            <button type="button" class="wdjg-btn" data-act="drawer-close">收起</button>
        </div>`;
}

/** 把一次 change 事件翻成 PATCH 补丁（只含改动的字段） */
export function 读配置改动(el, 配置) {
    const key = el?.dataset?.set;
    if (!key) return null;
    const c = 配置 || {};
    const 注入 = c.提示词注入 || {};
    const v = el.value;
    switch (key) {
        case '响应模式':
        case '语言方案':
        case '绘图方案':
        case '思考':
        case '人设':
            return { [key]: v };
        case '温度':
            return { 温度: Number(v) };
        case '最大步数':
            return { 最大步数: Number(v) };
        case '酒馆预设角色名':
            return { 提示词注入: { ...注入, 酒馆预设角色名: v } };
        case '世界书':
            return { 提示词注入: { ...注入, 世界书: [...(el.selectedOptions || [])].map((o) => o.value).filter(Boolean) } };
        case 'NPC':
            return { 提示词注入: { ...注入, NPC: v } };
        case '反馈用模板':
            return { 反馈用模板: !!el.checked };
        default:
            return null;
    }
}

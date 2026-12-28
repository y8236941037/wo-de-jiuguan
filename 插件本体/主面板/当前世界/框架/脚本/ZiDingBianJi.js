/**
 * ZiDingBianJi.js — 自定义世界书 · 条目编辑面板（位置：插件本体/主面板/当前世界/框架/脚本/）
 *
 * 世界书签页「自定义世界书」里，插件预设世界书下面列出「自定义世界书」条目（人物 / 物品 / 其他），
 * 点「查看条目」展开后每条右侧有「编辑 / 删除 / 新建」按钮 —— 由世界书.js 的 ctx.ziDing 回调打开本面板（浮层）。
 *
 * 功能：
 *   · 新建 / 编辑 / 删除条目（物品 → 保存时同步写万界仓库规则文件夹；人物 / 其他只存条目）
 *   · 物品条目显示分类 / 属性 / 材料构成 / 重量 / 评价 / 效果 / 来源世界 / 专属字符串
 *   · 「与规则文件夹同步」按钮：POST /ziDing/sync → 外部改过文件夹的条目回写，显示 更新 / 冲突
 *   · 「动态提示词」开关 + 最近条数 / 上限（settings.ziDing）：聊天里提到条目时是否注入
 *   · 最近命中列表（settings.ziDing.上次命中）
 *
 * 导出：kaiZiDingBianJi(ctx, 条目|null, { onSaved, onDeleted, onSynced }) → { close }
 *   ctx.toast?.(text)
 *   ctx.getContext?() / ctx.getSettings?() / ctx.persist?
 */

function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

import { qingQiuChaJian } from '../../../../公共/脚本/JiuGuanShuJu.js';
import { ziDingBaoCun, ziDingShanChu, ziDingTongBu, huoQuZiDingZhuRuSheZhi } from '../../../../公共/字符串规则/脚本/ZiDingZhuRu.js';

let 当前浮层 = null;

function guanBiFuCeng() {
    try {
        当前浮层?.close?.();
    } catch {
        /* 忽略 */
    }
    当前浮层 = null;
}

/** 读可选字段（编辑时从服务端 /ziDing/get 取最新） */
async function duTiaoMu(id) {
    if (!id) return null;
    try {
        const r = await qingQiuChaJian(`/ziDing/get?id=${encodeURIComponent(id)}`, undefined, 'GET');
        return r.条目 || null;
    } catch {
        return null;
    }
}

export function kaiZiDingBianJi(ctx = {}, 条目 = null, 回调 = {}) {
    guanBiFuCeng();
    const 新建 = !条目 || !条目.id;
    let tiao = 条目 ? JSON.parse(JSON.stringify(条目)) : { 类别: '其他', 名称: '', 别称: [], 简介: '', 身份: '', 标签: '', 正文: '', 分类: '其他', 属性: [], 材料构成: [], 重量: '', 评价: '', 效果: '', 来源世界: '', 专属字符串: '' };
    const 可选类别 = ['物品', '其他', ...(tiao.类别 === '人物' ? ['人物'] : [])];
    let 保存中 = false;

    const 层 = document.createElement('div');
    层.className = 'wdjg-zd-bj-mask';
    层.setAttribute('role', 'dialog');
    层.setAttribute('aria-label', '自定义世界书 · 编辑条目');
    层.innerHTML = `
        <div class="wdjg-zd-bj">
            <div class="wdjg-zd-bj-h">
                <b><i class="fa-solid fa-book-bookmark"></i> ${新建 ? '新建自定义世界书条目' : '编辑自定义世界书条目'}</b>
                <button type="button" class="wdjg-btn" data-act="close" title="关闭">✕</button>
            </div>
            <div class="wdjg-zd-bj-body">
                <div class="wdjg-zd-bj-form">
                    <div class="wdjg-zd-bj-grid">
                        <label>类别<select data-f="类别" class="wdjg-input">
                            ${可选类别.map((x) => `<option value="${x}" ${tiao.类别 === x ? 'selected' : ''}>${x}</option>`).join('')}
                        </select></label>
                        <label>名称<input data-f="名称" class="wdjg-input" maxlength="60" value="${esc(tiao.名称 || '')}" placeholder="物品名 / NPC 名 / 条目名"></label>
                        <label>别称<input data-f="别称" class="wdjg-input" value="${esc((tiao.别称 || []).join('、'))}" placeholder="用、分隔（聊天里提到别称也算命中）"></label>
                        <label>标签<input data-f="标签" class="wdjg-input" value="${esc(tiao.标签 || '')}" placeholder="如：武器、唯一、玩家"></label>
                    </div>
                    <label>身份<input data-f="身份" class="wdjg-input" value="${esc(tiao.身份 || '')}" placeholder="人物身份（如 掌柜 / 玩家）"></label>
                    <label>简介<textarea data-f="简介" class="wdjg-input" rows="2" placeholder="一句话简介（注入聊天时用）">${esc(tiao.简介 || '')}</textarea></label>
                    <div class="wdjg-zd-bj-wp">
                        <div class="wdjg-zd-bj-grid">
                            <label>分类<input data-f="分类" class="wdjg-input" value="${esc(tiao.分类 || '')}" placeholder="武器 / 药剂 / 点心 / 杂物…"></label>
                            <label>重量<input data-f="重量" class="wdjg-input" value="${esc(tiao.重量 || '')}" placeholder="0.5kg"></label>
                            <label>来源世界<input data-f="来源世界" class="wdjg-input" value="${esc(tiao.来源世界 || '')}"></label>
                        </div>
                        <label>属性（每行一条：名：值）<textarea data-f="属性" class="wdjg-input" rows="2" placeholder="锋利：8&#10;耐久：6">${esc((tiao.属性 || []).map((x) => `${x.名}：${x.值}`).join('\n'))}</textarea></label>
                        <label>材料构成（每行一条：名：占比）<textarea data-f="材料构成" class="wdjg-input" rows="2" placeholder="精铁：80%&#10;木柄：20%">${esc((tiao.材料构成 || []).map((x) => `${x.名}：${x.占比}`).join('\n'))}</textarea></label>
                        <div class="wdjg-zd-bj-grid">
                            <label>评价<input data-f="评价" class="wdjg-input" value="${esc(tiao.评价 || '')}"></label>
                            <label>效果<input data-f="效果" class="wdjg-input" value="${esc(tiao.效果 || '')}"></label>
                        </div>
                        <label>专属字符串<textarea data-f="专属字符串" class="wdjg-input" rows="2" placeholder="<柳叶刀>名称：柳叶刀；属性：锋利：8</柳叶刀>">${esc(tiao.专属字符串 || '')}</textarea></label>
                    </div>
                    <label>正文（其他类别可写任意资料 / Markdown；人物可写补充设定）<textarea data-f="正文" class="wdjg-input" rows="3">${esc(tiao.正文 || '')}</textarea></label>
                    <div class="wdjg-zd-bj-hint" data-role="meta"></div>
                </div>
                <div class="wdjg-zd-bj-side">
                    <div class="wdjg-zd-bj-side-h">动态提示词（聊天里提到才注入）</div>
                    <label class="wdjg-zd-bj-switch"><input type="checkbox" data-role="zd-on"> 启用自定义世界书动态注入</label>
                    <label>看最近<input data-role="zd-num" type="number" min="1" max="12" class="wdjg-input" value="${huoQuZiDingZhuRuSheZhi(ctx.getSettings).最近条数}"> 条消息</label>
                    <label>最长<input data-role="zd-cap" type="number" min="500" max="20000" step="500" class="wdjg-input" value="${huoQuZiDingZhuRuSheZhi(ctx.getSettings).上限}"> 字</label>
                    <div class="wdjg-zd-bj-side-h">最近命中</div>
                    <div class="wdjg-zd-bj-hits" data-role="hits"></div>
                    <button type="button" class="wdjg-btn" data-act="sync" title="外部改了万界仓库规则文件夹 → 写回这里"><i class="fa-solid fa-arrows-rotate"></i> 与规则文件夹同步</button>
                </div>
            </div>
            <div class="wdjg-zd-bj-f" data-role="foot">
                <button type="button" class="wdjg-btn danger" data-act="delete" ${新建 ? 'disabled' : ''}>删除</button>
                <span class="wdjg-zd-bj-spacer"></span>
                <button type="button" class="wdjg-btn" data-act="close">取消</button>
                <button type="button" class="wdjg-btn primary" data-act="save"><i class="fa-solid fa-floppy-disk"></i> 保存${tiao.类别 === '物品' ? '（同步规则文件夹）' : ''}</button>
            </div>
        </div>`;
    document.body.appendChild(层);
    const root = 层;
    const $ = (r) => root.querySelector(`[data-role="${r}"]`);
    const 字段 = (k) => root.querySelector(`[data-f="${k}"]`);
    const 提示 = (t) => ctx.toast?.(t);

    function 刷新提示(msg) {
        const m = $('meta');
        const 线 = [];
        if (!新建) {
            线.push(`ID：${tiao.id}`);
            if (tiao.地址) 线.push(`规则文件夹：${tiao.地址}`);
            if (tiao.来源) 线.push(`来源：${tiao.来源}${tiao.来源世界 ? ' · ' + tiao.来源世界 : ''}`);
            if (tiao.更新时间) 线.push('更新：' + new Date(tiao.更新时间).toLocaleString());
        }
        if (msg) 线.push(msg);
        m.textContent = 线.join('　');
        const 侧 = root.querySelector('.wdjg-zd-bj-wp');
        if (侧) 侧.style.display = 字段('类别').value === '物品' ? '' : 'none';
        const 删除 = root.querySelector('[data-act="delete"]');
        if (删除 && !新建) 删除.style.display = '';
        const 存 = root.querySelector('[data-act="save"]');
        if (存) 存.innerHTML = `<i class="fa-solid fa-floppy-disk"></i> 保存${字段('类别').value === '物品' ? '（同步规则文件夹）' : ''}`;
    }

    function 渲染命中() {
        const she = huoQuZiDingZhuRuSheZhi(ctx.getSettings);
        const 开 = $('zd-on');
        if (开) 开.checked = !!she.启用;
        const h = $('hits');
        if (!h) return;
        const 列 = Array.isArray(she.上次命中) ? she.上次命中 : [];
        h.innerHTML = 列.length
            ? 列.map((x) => `<span class="wdjg-zd-bj-hit">${esc(x.类别)}·${esc(x.名称)}<em>${esc(x.命中词 || '')}</em></span>`).join('')
            : '<span class="wdjg-zd-bj-dim">（还没命中；聊天里提到条目名称 / 别称 / 专属字符串后自动出现）</span>';
    }

    function 收字段() {
        const 文 = (k) => String(字段(k)?.value ?? '');
        const 行们 = (k) => 文(k).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
        const 属性 = 行们('属性').map((x) => {
            const m = /^([^：:]+)[：:]\s*(.*)$/.exec(x);
            return m ? { 名: m[1].trim(), 值: m[2].trim() } : { 名: x.slice(0, 20), 值: '' };
        });
        const 材料构成 = 行们('材料构成').map((x) => {
            const m = /^([^：:]+)[：:]\s*(.*)$/.exec(x);
            return m ? { 名: m[1].trim(), 占比: m[2].trim() } : { 名: x.slice(0, 20), 占比: '' };
        });
        const 别称 = 文('别称').split(/[,，、；;\/]/).map((x) => x.trim()).filter(Boolean);
        return {
            ...tiao,
            类别: 文('类别') || tiao.类别 || '其他',
            名称: 文('名称').trim(),
            别称,
            标签: 文('标签').trim(),
            身份: 文('身份').trim(),
            简介: 文('简介').trim(),
            正文: 文('正文'),
            分类: 文('分类').trim(),
            重量: 文('重量').trim(),
            来源世界: 文('来源世界').trim(),
            评价: 文('评价').trim(),
            效果: 文('效果').trim(),
            专属字符串: 文('专属字符串').trim(),
            属性,
            材料构成,
        };
    }

    async function 保存() {
        if (保存中) return;
        const 新 = 收字段();
        if (!新.名称) return 提示('名称不能为空');
        保存中 = true;
        const 存 = root.querySelector('[data-act="save"]');
        if (存) 存.disabled = true;
        try {
            const r = await ziDingBaoCun(新);
            tiao = r.条目 || 新;
            提示(r.新建 ? '已新建条目' : '已保存' + (r.仓库?.地址 ? '（规则文件夹 ' + r.仓库.地址 + '）' : ''));
            if (r.冲突?.处理) 提示('冲突：' + r.冲突.处理);
            回调.onSaved?.(r);
            try {
                globalThis.dispatchEvent(new CustomEvent('wdjg-ziding-changed', { detail: r }));
            } catch {
                /* 忽略 */
            }
            if (r.新建) {
                // 新建后转为编辑态
                新建状态 = false;
            }
            const 头部 = root.querySelector('.wdjg-zd-bj-h b');
            if (头部) 头部.innerHTML = '<i class="fa-solid fa-book-bookmark"></i> 编辑自定义世界书条目';
            刷新提示();
            刷新删除按钮();
        } catch (err) {
            提示('保存失败：' + String(err?.message || err));
        } finally {
            保存中 = false;
            if (存) 存.disabled = false;
        }
    }
    let 新建状态 = 新建;
    function 刷新删除按钮() {
        const d = root.querySelector('[data-act="delete"]');
        if (d) d.disabled = 新建状态;
    }

    async function 删除() {
        if (!tiao.id) return;
        const 是物品 = tiao.类别 === '物品' && (tiao.仓库编号 || tiao.编号 || tiao.地址);
        const 问 = 是物品
            ? `删除自定义世界书条目「${tiao.名称}」？\n（物品：会连万界仓库里的规则文件夹一起删掉；删除前旧文件夹会备份到「自定义世界书/.冲突备份/」，误删可从那里找回）`
            : `删除自定义世界书条目「${tiao.名称}」？`;
        if (!globalThis.confirm?.(问)) return;
        try {
            const r = await ziDingShanChu(tiao.id);
            const 仓 = r?.删仓库;
            提示(仓?.删除了 ? '已删除条目（连规则文件夹，已备份）' : '已删除条目');
            回调.onDeleted?.(tiao);
            关闭();
        } catch (err) {
            提示('删除失败：' + String(err?.message || err));
        }
    }

    async function 同步() {
        try {
            const r = await ziDingTongBu();
            const 更 = r.更新 || [];
            const 冲 = r.冲突 || [];
            提示(`同步完成：更新 ${更.length} 条${冲.length ? `，冲突 ${冲.length} 条（文件夹为准，旧条目已备份）` : ''}`);
            刷新提示(更.length ? '同步：' + 更.map((x) => x.名称 + '（' + x.动作 + '）').join('、') : '');
            if (tiao.id) {
                const 新 = await duTiaoMu(tiao.id);
                if (新) {
                    tiao = 新;
                    for (const k of ['名称', '身份', '简介', '标签', '分类', '重量', '评价', '效果', '来源世界', '专属字符串', '正文']) {
                        const el = 字段(k);
                        if (el && typeof 新[k] === 'string') el.value = 新[k];
                    }
                    const 别 = 字段('别称');
                    if (别) 别.value = (新.别称 || []).join('、');
                    const 属 = 字段('属性');
                    if (属) 属.value = (新.属性 || []).map((x) => `${x.名}：${x.值}`).join('\n');
                    const 材 = 字段('材料构成');
                    if (材) 材.value = (新.材料构成 || []).map((x) => `${x.名}：${x.占比}`).join('\n');
                }
            }
            回调.onSynced?.(r);
            try {
                globalThis.dispatchEvent(new CustomEvent('wdjg-ziding-changed', { detail: r }));
            } catch {
                /* 忽略 */
            }
        } catch (err) {
            提示('同步失败：' + String(err?.message || err));
        }
    }

    function 关设置() {
        const she = huoQuZiDingZhuRuSheZhi(ctx.getSettings);
        保存中 = true;
        try {
            ctx.persist?.();
        } finally {
            保存中 = false;
        }
    }

    function onClick(e) {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const act = btn.dataset.act;
        if (act === 'close') return 关闭();
        if (act === 'save') return void 保存();
        if (act === 'delete') return void 删除();
        if (act === 'sync') return void 同步();
    }

    function onChange(e) {
        const t = e.target;
        if (t?.dataset?.f === '类别') 刷新提示();
        if (t?.dataset?.role === 'zd-on' || t?.dataset?.role === 'zd-num' || t?.dataset?.role === 'zd-cap') {
            const she = huoQuZiDingZhuRuSheZhi(ctx.getSettings);
            if (t.dataset.role === 'zd-on') she.启用 = !!t.checked;
            if (t.dataset.role === 'zd-num') she.最近条数 = Math.max(1, Math.min(12, Number(t.value) || 4));
            if (t.dataset.role === 'zd-cap') she.上限 = Math.max(500, Math.min(20000, Number(t.value) || 6000));
            关设置();
            // 让常驻的注入脚本马上按新设置重算
            import('../../../../公共/字符串规则/脚本/ZiDingZhuRu.js')
                .then((m) => m.shuaXinZiDingZhuRu(ctx.getContext, ctx.getSettings))
                .then(() => 渲染命中())
                .catch(() => {});
        }
    }

    function onKey(e) {
        if (e.key === 'Escape') 关闭();
    }
    function onMask(e) {
        if (e.target === 层) 关闭();
    }

    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('keydown', onKey);
    层.addEventListener('mousedown', onMask);

    function 关闭() {
        root.removeEventListener('click', onClick);
        root.removeEventListener('change', onChange);
        root.removeEventListener('keydown', onKey);
        层.removeEventListener('mousedown', onMask);
        层.remove();
        if (当前浮层?.el === 层) 当前浮层 = null;
    }

    当前浮层 = { el: 层, close: 关闭 };
    刷新提示();
    渲染命中();
    刷新删除按钮();
    setTimeout(() => 字段('名称')?.focus?.(), 30);
    return { close: 关闭 };
}

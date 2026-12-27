/**
 * ZhiNengTi-故事.js — 智能体面板 · 故事智能体签页（位置：插件本体/主面板/智能体/脚本/）
 *
 * 面向玩家：聊故事、整理长文本、答疑；需要插件动手时回复里附「任务列表」。
 * 流程：玩家说 → POST /agent2/story → 服务端存回复与任务列表；有任务就自动跑总控 → 总结回传 → 反馈。
 * 本签页只管渲染与交互，配置 / 会话 / 任务都在服务端 ZhiNengTi-Shuang.mjs 落盘。
 *
 * 导出：挂载故事签页(el, 共享) → { 刷新, 同步忙 }
 *   共享（由 ZhiNengTi.js 传）：{ 状态, 方案, 请求, 存档(), 存档名(), 忙着(), 开始忙(), 结束忙(),
 *                              保存配置(角色, 补丁), 拉状态(), 刷新界面(), qiao, toast }
 */
import { 配置表单, 读配置改动, esc, 时分, duanWen } from './ZhiNengTi-GongYong.js';

const TU_BIAO = new URL('../素材/图标-智能体.png', import.meta.url).href;
const TU_BIAO_YI_JIAN = new URL('../素材/图标-对话竹简.png', import.meta.url).href;

export function 挂载故事签页(el, 共享) {
    el.innerHTML = `
        <div class="wdjg-znt-bar">
            <button type="button" class="wdjg-btn" data-act="drawer"><i class="fa-solid fa-sliders"></i> 设置</button>
            <button type="button" class="wdjg-btn" data-act="sidiao" title="清空当前存档的故事智能体对话">清空对话</button>
            <button type="button" class="wdjg-btn" data-act="gotoOpinion"><img class="wdjg-znt-ico" src="${TU_BIAO_YI_JIAN}" alt="">意见本</button>
            <span class="wdjg-znt-spacer"></span>
            <span class="wdjg-znt-badge" data-role="moShi" title="点「设置」可切换语言方案 / 响应模式">模式：—</span>
            <button type="button" class="wdjg-btn wdjg-znt-stop" data-act="stop" hidden title="停止正在运行的智能体（中止模型调用与总控执行）"><i class="fa-solid fa-stop"></i> 停止</button>
            <button type="button" class="wdjg-btn" data-act="scan" title="先让世界图鉴把本局聊天、世界书归档一遍，智能体才有资料可读">扫描本局</button>
        </div>
        <div class="wdjg-znt-drawer" data-role="drawer" hidden></div>
        <div class="wdjg-znt-chat" data-role="chat"></div>
        <div class="wdjg-znt-status" data-role="status"></div>
        <div class="wdjg-znt-compose">
            <textarea class="wdjg-input" data-role="input" rows="2" maxlength="2000"
                placeholder="跟故事智能体说，例如：把今天聊天里出现的新物品整理进图鉴……（Enter 发送，Shift+Enter 换行）"></textarea>
            <div class="wdjg-znt-btns">
                <span class="wdjg-znt-tip" data-role="tip"></span>
                <button type="button" class="wdjg-btn primary" data-act="send"><i class="fa-solid fa-paper-plane"></i> 发送</button>
            </div>
        </div>`;

    const chatEl = el.querySelector('[data-role="chat"]');
    const statusEl = el.querySelector('[data-role="status"]');
    const inputEl = el.querySelector('[data-role="input"]');
    const drawerEl = el.querySelector('[data-role="drawer"]');
    const moShiEl = el.querySelector('[data-role="moShi"]');
    const sendBtn = el.querySelector('[data-act="send"]');
    const stopBtn = el.querySelector('[data-act="stop"]');
    const tipEl = el.querySelector('[data-role="tip"]');

    let 抽屉开 = false;
    let 草稿 = '';
    let 本地 = []; // 还没落进服务端会话的临时条目（发送中的用户气泡、提示 / 错误）
    let 轮询提示 = null;
    let 销毁了 = false;

    function 配置() {
        return 共享.状态?.故事配置 || {};
    }

    function 设提示(文) {
        statusEl.textContent = 文 || '';
        statusEl.style.display = 文 ? '' : 'none';
    }

    /* ---------------- 渲染 ---------------- */

    function 更新徽章() {
        const c = 配置();
        const 名 = c.响应模式 === 'tools' ? 'Tools 模式' : 'JSON 模式';
        moShiEl.textContent = `${名} · ${c.语言方案 || '默认方案'}`;
    }

    function 头像() {
        return `<div class="wdjg-znt-avatar"><img src="${TU_BIAO}" alt=""></div>`;
    }

    const 状态类 = (s) => ({ 待办: 'dai', 进行中: 'zai', 完成: 'wan', 失败: 'bai', 跳过: 'tiao' }[s] || 'dai');

    /** 故事回复下挂的只读任务小卡：当前任务展示每条状态（随轮询实时刷新），归档的只给一行摘要 */
    function 任务小卡(任务号) {
        if (!任务号) return '';
        const 当前 = 共享.状态?.任务;
        if (当前 && 当前.任务号 === 任务号) {
            const 位 = 共享.状态?.进度 || {};
            const 条们 = (当前.任务列表 || [])
                .map((t) => {
                    const 类 = 状态类(t.状态);
                    const 名 = [t.类型, t.动作, t.对象].filter(Boolean).map(esc).join(' · ');
                    return `<div class="wdjg-znt-mc-item">
                        <span class="wdjg-znt-tno">${esc(t.编号 || '')}</span>
                        <span class="wdjg-znt-mc-main">
                            <span class="wdjg-znt-mc-name">${名}</span>
                            ${t.说明 ? `<span class="wdjg-znt-mc-desc">${esc(t.说明)}</span>` : ''}
                            ${t.结果 ? `<span class="wdjg-znt-mc-res">→ ${esc(t.结果)}</span>` : ''}
                        </span>
                        <span class="wdjg-znt-zhuang wdjg-znt-zhuang-${类}">${esc(t.状态 || '待办')}</span>
                    </div>`;
                })
                .join('');
            const 状 = 当前.状态 || '进行中';
            const 总 = Number(位.总数 ?? (当前.任务列表 || []).length);
            return `<div class="wdjg-znt-mc" data-task="${esc(任务号)}">
                <div class="wdjg-znt-mc-head">
                    <span class="wdjg-znt-mc-k"><i class="fa-solid fa-list-check"></i> 任务小卡</span>
                    <span class="wdjg-znt-zhuang wdjg-znt-zhuang-${状态类(状)}">${esc(状)}</span>
                    <span class="wdjg-znt-mc-no">${esc(任务号)}</span>
                    <span class="wdjg-znt-mc-prog">完成 ${Number(位.完成 || 0)}/${总}${Number(位.失败 || 0) ? ` · 失败 ${Number(位.失败)}` : ''}</span>
                </div>
                <div class="wdjg-znt-mc-list">${条们 || '<div class="wdjg-znt-mc-empty">（任务列表是空的）</div>'}</div>
                <div class="wdjg-znt-mc-foot">只读 · 实时进度看「总控智能体」签页</div>
            </div>`;
        }
        const 历 = (共享.状态?.历史 || []).find((h) => h.任务号 === 任务号);
        if (历) {
            const 位 = 历.进度 || {};
            return `<div class="wdjg-znt-mc wdjg-znt-mc-lite" data-task="${esc(任务号)}">
                <div class="wdjg-znt-mc-head">
                    <span class="wdjg-znt-mc-k"><i class="fa-solid fa-list-check"></i> 任务小卡</span>
                    <span class="wdjg-znt-zhuang wdjg-znt-zhuang-${状态类(历.状态)}">${esc(历.状态 || '')}</span>
                    <span class="wdjg-znt-mc-no">${esc(任务号)}</span>
                    <span class="wdjg-znt-mc-prog">完成 ${Number(位.完成 || 0)}/${Number(位.总数 ?? 0)}</span>
                </div>
                ${历.摘要 || 历.总结 ? `<div class="wdjg-znt-mc-foot">${esc(duanWen(历.总结 || 历.摘要 || '', 120))}</div>` : ''}
            </div>`;
        }
        return '';
    }

    function 渲染一项(x) {
        if (x.角色 === '用户') {
            return `<div class="wdjg-znt-msg user"><div class="wdjg-znt-bubble">${esc(x.内容)}</div><div class="wdjg-znt-time">${esc(时分(x.时间) || '')}</div></div>`;
        }
        if (x.角色 === '助手') {
            const 卡 = 任务小卡(x.任务号);
            if (卡) {
                return `<div class="wdjg-znt-msg bot"><div class="wdjg-znt-msg-body"><div class="wdjg-znt-bubble">${esc(x.内容).replace(/\n/g, '<br>')}</div><div class="wdjg-znt-time">${esc(时分(x.时间) || '')}</div>${卡}</div></div>`;
            }
            return `<div class="wdjg-znt-msg bot">${头像()}<div><div class="wdjg-znt-bubble">${esc(x.内容).replace(/\n/g, '<br>')}</div><div class="wdjg-znt-time">${esc(时分(x.时间) || '')}</div></div></div>`;
        }
        if (x.角色 === '系统') {
            return `<div class="wdjg-znt-recall"><span class="wdjg-znt-recall-t">总控回传</span>${esc(x.内容 || '').replace(/^总控回传[：:]?/, '')}</div>`;
        }
        if (x.角色 === '提示') {
            return `<div class="wdjg-znt-note${x.级别 === '错' ? ' cuo' : ''}">${esc(x.内容)}</div>`;
        }
        return '';
    }

    function 渲染聊天() {
        const 会话 = Array.isArray(共享.状态?.故事会话) ? 共享.状态.故事会话 : [];
        const 全部 = [...会话, ...本地];
        if (!全部.length) {
            chatEl.innerHTML = `
                <div class="wdjg-znt-empty">
                    <img src="${TU_BIAO}" alt="">
                    <p class="wdjg-znt-empty-t">故事智能体</p>
                    <p class="wdjg-znt-empty-d">跟它聊故事、整理长文本、答疑；需要插件动手时，它会在回复里附一份「任务列表」，自动交给总控智能体去办，办完再回来告诉你。</p>
                    <div class="wdjg-znt-chips">
                        <button type="button" class="wdjg-znt-chip" data-chip="把今天聊天里新出现的物品、人物、技能整理进图鉴">整理剧情</button>
                        <button type="button" class="wdjg-znt-chip" data-chip="盘点一下图鉴里现在都有什么，分类统计一下">盘点图鉴</button>
                        <button type="button" class="wdjg-znt-chip" data-chip="用一句话总结当前存档的剧情">总结进度</button>
                    </div>
                </div>`;
            return;
        }
        chatEl.innerHTML = 全部.map(渲染一项).join('');
        chatEl.scrollTop = chatEl.scrollHeight;
    }

    function 渲染抽屉() {
        if (!抽屉开) {
            drawerEl.hidden = true;
            drawerEl.innerHTML = '';
            return;
        }
        drawerEl.hidden = false;
        drawerEl.innerHTML = `<div class="wdjg-znt-drawer-in">${配置表单('故事', 共享)}</div>`;
    }

    /* ---------------- 发送 ---------------- */

    async function 发送() {
        if (销毁了 || 共享.忙着()) return;
        const 文 = String(inputEl.value || '').trim();
        if (!文) return;
        inputEl.value = '';
        草稿 = '';
        if (!共享.开始忙()) return;
        本地 = [{ 角色: '用户', 内容: 文, 时间: '刚刚' }];
        渲染聊天();
        const 提示句 = ['故事智能体在想…（有任务时还要等总控干完活，可能要几十秒）', '故事智能体在整理任务列表…', '总控在后台干活，故事智能体等回传…'];
        let 提示序 = 0;
        设提示(提示句[0]);
        轮询提示 = setInterval(() => {
            提示序 = (提示序 + 1) % 提示句.length;
            设提示(提示句[提示序]);
        }, 4000);
        共享.qiao.开始();
        try {
            const r = await 共享.请求('/agent2/story', { 存档: 共享.存档(), 存档名: 共享.存档名(), 玩家说: 文 });
            本地 = [];
            await 共享.拉状态();
            if (r?.随后?.错误) {
                本地.push({ 角色: '提示', 级别: '错', 内容: '总控执行出错：' + r.随后.错误 });
            } else if (r?.随后?.已停止) {
                本地.push({ 角色: '提示', 内容: '已停止。总控没做完的任务还留着，之后到「总控智能体」签页点「继续」可以接着跑。' });
            } else if (r?.要激活总控 && r.随后?.运行?.状态 === '进行中') {
                const 进 = r.随后.运行.进度 || {};
                const 剩 = Number(进.待办 || 0) + Number(进.进行中 || 0);
                本地.push({ 角色: '提示', 内容: `总控还有 ${剩 || '几'} 条没做完（到步数上限），到「总控智能体」签页点「继续」续跑。` });
            } else if (!r?.要激活总控 && r?.解析失败) {
                本地.push({ 角色: '提示', 级别: '错', 内容: '回复里没解析出任务列表（格式不对），这次没有激活总控。' });
            }
            共享.刷新界面();
        } catch (err) {
            if (!销毁了) {
                const 文错 = String(err?.message || err);
                const 已停 = /已取消|已停止|停止/.test(文错);
                本地 = 已停
                    ? [{ 角色: '提示', 内容: '已停止。' }]
                    : [
                          { 角色: '用户', 内容: 文, 时间: '刚刚' },
                          { 角色: '提示', 级别: '错', 内容: '出错了：' + 文错 },
                      ];
                try {
                    await 共享.拉状态();
                } catch {
                    /* 忽略 */
                }
                共享.刷新界面();
                渲染聊天();
            }
        } finally {
            if (轮询提示) clearInterval(轮询提示);
            轮询提示 = null;
            共享.qiao.结束();
            共享.结束忙();
            设提示('');
        }
    }

    /* ---------------- 事件 ---------------- */

    async function 保存设置(el改) {
        const 补丁 = 读配置改动(el改, 配置());
        if (!补丁) return;
        try {
            await 共享.保存配置('故事', 补丁);
            更新徽章();
        } catch (err) {
            共享.toast('保存设置失败：' + (err?.message || err));
        }
    }

    async function onClick(e) {
        const 钮 = e.target.closest('[data-act], [data-chip]');
        if (!钮 || !el.contains(钮)) return;
        if (钮.dataset.chip) {
            inputEl.value = 钮.dataset.chip;
            inputEl.focus();
            return;
        }
        switch (钮.dataset.act) {
            case 'send':
                return 发送();
            case 'drawer':
                抽屉开 = !抽屉开;
                el.classList.toggle('drawer-open', 抽屉开);
                渲染抽屉();
                return;
            case 'drawer-close':
                抽屉开 = false;
                el.classList.remove('drawer-open');
                渲染抽屉();
                return;
            case 'sidiao': {
                if (共享.忙着()) return 共享.toast('正在执行，等它跑完再清空');
                if (!confirm('清空当前存档的故事智能体对话记录？（任务与总控记录不受影响）')) return;
                try {
                    await 共享.请求('/agent2/clear', { 存档: 共享.存档(), 目标: '故事' });
                    本地 = [];
                    await 共享.拉状态();
                    共享.刷新界面();
                } catch (err) {
                    共享.toast('清空失败：' + (err?.message || err));
                }
                return;
            }
            case 'gotoOpinion':
                共享.ctx.gotoOpinion?.();
                return;
            case 'stop':
                if (!共享.忙着()) return;
                设提示('正在停止…');
                stopBtn.disabled = true;
                await 共享.取消();
                return;
            case 'scan':
                共享.ctx.gotoTuJian?.();
                return;
            case 'resetRect':
                共享.ctx.resetRect?.();
                共享.toast('窗口大小已恢复');
                return;
            default:
                return;
        }
    }

    function onKey(e) {
        if (e.target === inputEl && e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            发送();
        }
    }

    function onInput(e) {
        if (e.target === inputEl) 草稿 = inputEl.value;
    }

    function onChange(e) {
        if (!e.target?.dataset?.set) return;
        保存设置(e.target);
    }

    el.addEventListener('click', onClick);
    el.addEventListener('keydown', onKey);
    el.addEventListener('input', onInput);
    el.addEventListener('change', onChange);

    /* 初始化：把旧草稿放回输入框（换面板再开时还在） */
    inputEl.value = 草稿;
    更新徽章();
    渲染聊天();

    return {
        刷新() {
            if (销毁了) return;
            更新徽章();
            渲染聊天();
            if (抽屉开 && !共享.忙着()) 渲染抽屉();
        },
        同步忙() {
            if (销毁了) return;
            const 忙 = 共享.忙着();
            sendBtn.disabled = 忙;
            stopBtn.hidden = !忙;
            stopBtn.disabled = false;
        },
        销毁() {
            销毁了 = true;
            if (轮询提示) clearInterval(轮询提示);
            轮询提示 = null;
            el.removeEventListener('click', onClick);
            el.removeEventListener('keydown', onKey);
            el.removeEventListener('input', onInput);
            el.removeEventListener('change', onChange);
        },
    };
}

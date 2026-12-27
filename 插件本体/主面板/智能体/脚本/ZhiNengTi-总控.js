/**
 * ZhiNengTi-总控.js — 智能体面板 · 总控智能体签页（位置：插件本体/主面板/智能体/脚本/）
 *
 * 干活的那一半：显示当前任务（每条的状态 / 结果）、进度、执行日志、总控对话；
 * 可以直接下指令（/agent2/chat）、没干完时「继续」续跑（/agent2/continue）、删任务、清空对话。
 * 故事智能体那边给了任务会自动激活总控；本签页在跑的时候也能实时看到进度（壳每 2.5 秒拉一次 state）。
 *
 * 导出：挂载总控签页(el, 共享) → { 刷新, 同步忙 }
 */
import { 配置表单, 读配置改动, esc, duanWen } from './ZhiNengTi-GongYong.js';

const TU_CHUI = new URL('../素材/图标-工具铜锤.png', import.meta.url).href;

const 状态类 = (s) => ({ 待办: 'dai', 进行中: 'zai', 完成: 'wan', 失败: 'bai', 跳过: 'tiao' }[s] || 'dai');

export function 挂载总控签页(el, 共享) {
    el.innerHTML = `
        <div class="wdjg-znt-bar">
            <button type="button" class="wdjg-btn" data-act="drawer"><i class="fa-solid fa-sliders"></i> 设置</button>
            <button type="button" class="wdjg-btn" data-act="jixu" title="当前任务没做完时接着跑（恢复断点上下文）">继续</button>
            <button type="button" class="wdjg-btn" data-act="shan" title="删掉当前未完成的任务（归档一份）">删除任务</button>
            <button type="button" class="wdjg-btn" data-act="sidiao" title="清空总控的对话上下文（任务记录不受影响）">清空对话</button>
            <span class="wdjg-znt-spacer"></span>
            <span class="wdjg-znt-badge" data-role="moShi" title="点「设置」可切换方案 / 模式 / 最大步数">模式：—</span>
            <button type="button" class="wdjg-btn wdjg-znt-stop" data-act="stop" hidden title="停止正在运行的总控（中止模型调用与工具执行）"><i class="fa-solid fa-stop"></i> 停止</button>
            <button type="button" class="wdjg-btn" data-act="shuaxin" title="重新读取任务进度与日志">刷新</button>
        </div>
        <div class="wdjg-znt-drawer" data-role="drawer" hidden></div>
        <div class="wdjg-znt-task" data-role="task"></div>
        <div class="wdjg-znt-logs" data-role="logs" hidden></div>
        <div class="wdjg-znt-chat" data-role="chat"></div>
        <div class="wdjg-znt-status" data-role="status"></div>
        <div class="wdjg-znt-compose">
            <textarea class="wdjg-input" data-role="input" rows="2" maxlength="2000"
                placeholder="直接给总控下指令，或补充一句让它接着干……（Enter 发送，Shift+Enter 换行）"></textarea>
            <div class="wdjg-znt-btns">
                <span class="wdjg-znt-tip" data-role="tip"></span>
                <button type="button" class="wdjg-btn primary" data-act="send"><i class="fa-solid fa-paper-plane"></i> 发送</button>
            </div>
        </div>`;

    const chatEl = el.querySelector('[data-role="chat"]');
    const taskEl = el.querySelector('[data-role="task"]');
    const logsEl = el.querySelector('[data-role="logs"]');
    const statusEl = el.querySelector('[data-role="status"]');
    const inputEl = el.querySelector('[data-role="input"]');
    const drawerEl = el.querySelector('[data-role="drawer"]');
    const moShiEl = el.querySelector('[data-role="moShi"]');
    const sendBtn = el.querySelector('[data-act="send"]');
    const stopBtn = el.querySelector('[data-act="stop"]');

    let 抽屉开 = false;
    let 草稿 = '';
    let 本地 = [];
    let 轮询提示 = null;
    let 销毁了 = false;

    function 配置() {
        return 共享.状态?.总控配置 || {};
    }

    function 设提示(文) {
        statusEl.textContent = 文 || '';
        statusEl.style.display = 文 ? '' : 'none';
    }

    /* ---------------- 渲染 ---------------- */

    function 更新徽章() {
        const c = 配置();
        const 名 = c.响应模式 === 'json' ? 'JSON 模式' : 'Tools 模式';
        moShiEl.textContent = `${名} · 最大 ${Number(c.最大步数 ?? 16)} 步`;
    }

    function 渲染任务() {
        const 任务 = 共享.状态?.任务;
        if (!任务) {
            taskEl.innerHTML = '<div class="wdjg-znt-tasknone">当前没有任务。在「故事智能体」那里提需求，或在下面直接给总控下指令。</div>';
            return;
        }
        const 位 = 共享.状态?.进度 || {};
        const 条们 = (任务.任务列表 || [])
            .map((t) => {
                const 类 = 状态类(t.状态);
                const 头 = esc(t.类型 || '任务');
                const 动作 = t.动作 ? ` · ${esc(t.动作)}` : '';
                const 对象 = t.对象 ? ` ${esc(t.对象)}` : '';
                const 细 = [
                    t.说明 ? `<div class="wdjg-znt-tdesc">${esc(t.说明)}</div>` : '',
                    t.提示词 ? `<div class="wdjg-znt-tres">提示词：${esc(duanWen(t.提示词, 80))}</div>` : '',
                    t.结果 ? `<div class="wdjg-znt-tres">→ ${esc(t.结果)}</div>` : '',
                ].join('');
                return `<div class="wdjg-znt-titem z-${类}">
                    <span class="wdjg-znt-tno">${esc(t.编号 || '')}</span>
                    <div class="wdjg-znt-tmain">
                        <div class="wdjg-znt-ttitle">${头}${动作}${对象}</div>
                        ${细}
                    </div>
                    <span class="wdjg-znt-zhuang wdjg-znt-zhuang-${类}">${esc(t.状态 || '待办')}</span>
                </div>`;
            })
            .join('');
        const 状 = 任务.状态 || '待办';
        taskEl.innerHTML = `
            <div class="wdjg-znt-taskhead">
                <span class="wdjg-znt-zhuang wdjg-znt-zhuang-${状态类(状)}">${esc(状)}</span>
                <b>${esc(任务.任务号 || '任务')}</b>
                <span class="wdjg-znt-tasksum" title="${esc(任务.需求 || '')}">${esc(duanWen(任务.摘要 || 任务.需求 || '', 46))}</span>
            </div>
            <div class="wdjg-znt-prog">
                <span>共 ${Number(位.总数 ?? (任务.任务列表 || []).length)}</span>
                <span class="ok">完成 ${Number(位.完成 ?? 0)}</span>
                <span class="zai">进行中 ${Number(位.进行中 ?? 0)}</span>
                <span class="bai">失败 ${Number(位.失败 ?? 0)}</span>
                <span>跳过 ${Number(位.跳过 ?? 0)}</span>
                <span>待办 ${Number(位.待办 ?? 0)}</span>
            </div>
            <div class="wdjg-znt-tlist">${条们 || '<div class="wdjg-znt-tasknone">（任务列表是空的）</div>'}</div>`;
    }

    function 渲染日志() {
        const 日志 = Array.isArray(共享.状态?.日志) ? 共享.状态.日志 : [];
        if (!日志.length) {
            logsEl.hidden = true;
            logsEl.innerHTML = '';
            return;
        }
        const 显示 = 日志.slice(-30);
        logsEl.hidden = false;
        logsEl.innerHTML =
            `<div class="wdjg-znt-logs-h">执行日志<span>最近 ${显示.length} 条</span></div>` +
            显示.map((x) => `<div class="wdjg-znt-logline">${esc(x)}</div>`).join('');
        logsEl.scrollTop = logsEl.scrollHeight;
    }

    function 渲染一项(x) {
        if (x.角色 === '提示') {
            return `<div class="wdjg-znt-note${x.级别 === '错' ? ' cuo' : ''}">${esc(x.内容)}</div>`;
        }
        return `<div class="wdjg-znt-msg user"><div class="wdjg-znt-bubble">${esc(x.内容)}</div></div>`;
    }

    function 渲染聊天() {
        const 会话 = Array.isArray(共享.状态?.总控会话) ? 共享.状态.总控会话 : [];
        const 结果表 = new Map();
        for (const m of 会话) if (m.role === 'tool') 结果表.set(m.tool_call_id, String(m.content ?? ''));
        const 块 = [];
        for (const m of 会话) {
            const 文 = String(m.content ?? '').trim();
            if (m.role === 'user') {
                if (/^【工具 /.test(文)) continue;
                if (/^【系统】/.test(文)) {
                    块.push(`<div class="wdjg-znt-note">${esc(duanWen(文.replace(/^【系统】/, ''), 160))}</div>`);
                    continue;
                }
                块.push(`<div class="wdjg-znt-msg user"><div class="wdjg-znt-bubble">${esc(文)}</div></div>`);
            } else if (m.role === 'assistant') {
                if (文 && 文 !== '（无文字）') {
                    块.push(
                        `<div class="wdjg-znt-msg bot"><div class="wdjg-znt-avatar"><img src="${TU_CHUI}" alt=""></div><div class="wdjg-znt-bubble">${esc(文).replace(/\n/g, '<br>')}</div></div>`
                    );
                }
                for (const c of m.tool_calls || []) {
                    const 名 = c.function?.name || c.名称 || '工具';
                    let 参 = c.function?.arguments ?? c.参数 ?? {};
                    if (typeof 参 === 'string') {
                        try {
                            参 = JSON.parse(参);
                        } catch {
                            参 = { 原始: duanWen(参, 80) };
                        }
                    }
                    const 回 = 结果表.get(c.id) || '';
                    块.push(`<div class="wdjg-znt-tool">
                        <div class="wdjg-znt-tool-head">
                            <i class="fa-solid fa-screwdriver-wrench"></i><b>${esc(名)}</b>
                            <span class="wdjg-znt-tool-arg">${esc(duanWen(JSON.stringify(参 || {}), 70))}</span>
                        </div>
                        ${回 ? `<div class="wdjg-znt-tool-out">${esc(duanWen(回, 500))}</div>` : ''}
                    </div>`);
                }
            }
        }
        块.push(...本地.map(渲染一项));
        if (!块.length) {
            chatEl.innerHTML = `
                <div class="wdjg-znt-empty">
                    <img src="${TU_CHUI}" alt="">
                    <p class="wdjg-znt-empty-t">总控智能体</p>
                    <p class="wdjg-znt-empty-d">按任务列表逐条干活，调工具（读/写图鉴、意见本、生图、找源码……）；每一步落盘，没做完可以「继续」续跑。故事智能体给了任务会自动激活它，也可以在下面直接下指令。</p>
                    <div class="wdjg-znt-chips">
                        <button type="button" class="wdjg-znt-chip" data-chip="盘点图鉴里的物品、角色、技能，把缺资料的地方列出来">盘点图鉴</button>
                        <button type="button" class="wdjg-znt-chip" data-chip="读一下意见本，把里面的意见整理成 3 条可执行的改进建议写回意见本">整理意见本</button>
                    </div>
                </div>`;
            return;
        }
        chatEl.innerHTML = 块.join('');
        chatEl.scrollTop = chatEl.scrollHeight;
    }

    function 渲染抽屉() {
        if (!抽屉开) {
            drawerEl.hidden = true;
            drawerEl.innerHTML = '';
            return;
        }
        drawerEl.hidden = false;
        drawerEl.innerHTML = `<div class="wdjg-znt-drawer-in">${配置表单('总控', 共享)}</div>`;
    }

    /* ---------------- 通用：跑一个会调工具的动作（开轮询、显示忙碌） ---------------- */

    async function 跑动作(简述, 干活) {
        if (销毁了 || 共享.忙着()) return;
        if (!共享.开始忙()) return;
        const 提示句 = [简述, '总控在调工具（浏览器这边在配合执行）…', '总控在等模型回下一步…'];
        let 序 = 0;
        设提示(提示句[0]);
        轮询提示 = setInterval(() => {
            序 = (序 + 1) % 提示句.length;
            设提示(提示句[序]);
        }, 4000);
        共享.qiao.开始();
        try {
            const r = await 干活();
            if (!销毁了) {
                本地 = [];
                await 共享.拉状态();
                共享.刷新界面();
                return r;
            }
        } catch (err) {
            if (!销毁了) {
                const 文错 = String(err?.message || err);
                共享.toast(/已取消|已停止|停止/.test(文错) ? '已停止' : '出错了：' + 文错);
            }
            return null;
        } finally {
            if (轮询提示) clearInterval(轮询提示);
            轮询提示 = null;
            共享.qiao.结束();
            共享.结束忙();
            设提示('');
        }
    }

    async function 发送() {
        if (销毁了 || 共享.忙着()) return;
        const 文 = String(inputEl.value || '').trim();
        if (!文) return;
        inputEl.value = '';
        草稿 = '';
        本地 = [{ 角色: '用户', 内容: 文, 时间: '刚刚' }];
        渲染聊天();
        const r = await 跑动作('总控智能体在干活…', () =>
            共享.请求('/agent2/chat', { 存档: 共享.存档(), 存档名: 共享.存档名(), 玩家说: 文 })
        );
        if (r && !销毁了 && r.已停止) {
            本地 = [{ 角色: '提示', 内容: '已停止。没做完的任务还留着，可以点「继续」续跑。' }];
            渲染聊天();
        } else if (r && !销毁了 && r.状态 === '进行中') {
            本地 = [{ 角色: '提示', 内容: '任务还没做完（到步数上限），可以点「继续」续跑。' }];
            渲染聊天();
        }
    }

    /* ---------------- 事件 ---------------- */

    async function 保存设置(el改) {
        const 补丁 = 读配置改动(el改, 配置());
        if (!补丁) return;
        try {
            await 共享.保存配置('总控', 补丁);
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
        const 取存 = () => 共享.存档();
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
            case 'run':
                return 跑动作('总控开始执行任务…', () => 共享.请求('/agent2/run', { 存档: 取存(), 存档名: 共享.存档名() }));
            case 'jixu': {
                if (共享.忙着()) return 共享.toast('正在执行，稍等');
                const 任务 = 共享.状态?.任务;
                if (!任务) return 共享.toast('当前没有任务可续跑');
                if (任务.状态 !== '进行中') return 共享.toast(`当前任务是「${任务.状态}」，不需要续跑`);
                const r = await 跑动作('总控在续跑…', () => 共享.请求('/agent2/continue', { 存档: 取存(), 存档名: 共享.存档名() }));
                if (r && !销毁了) {
                    if (r.已停止) 共享.toast('已停止（没做完的任务可再点「继续」）');
                    else 共享.toast(`续跑结束：${r.状态 === '完成' ? '任务完成' : r.状态 === '进行中' ? '还没做完，可再点「继续」' : String(r.状态 || '')}`);
                }
                return;
            }
            case 'shan': {
                if (共享.忙着()) return 共享.toast('正在执行，稍等');
                if (!共享.状态?.任务) return 共享.toast('当前没有任务');
                if (!confirm('删除当前未完成的任务？（会归档一份历史）')) return;
                try {
                    await 共享.请求('/agent2/task/delete', { 存档: 取存() });
                    本地 = [];
                    await 共享.拉状态();
                    共享.刷新界面();
                } catch (err) {
                    共享.toast('删除失败：' + (err?.message || err));
                }
                return;
            }
            case 'sidiao': {
                if (共享.忙着()) return 共享.toast('正在执行，稍等');
                if (!confirm('清空当前存档的总控对话上下文？（任务与历史不受影响）')) return;
                try {
                    await 共享.请求('/agent2/clear', { 存档: 取存(), 目标: '总控' });
                    本地 = [];
                    await 共享.拉状态();
                    共享.刷新界面();
                } catch (err) {
                    共享.toast('清空失败：' + (err?.message || err));
                }
                return;
            }
            case 'stop':
                if (!共享.忙着()) return;
                设提示('正在停止…');
                stopBtn.disabled = true;
                await 共享.取消();
                return;
            case 'shuaxin': {
                try {
                    await 共享.拉状态();
                    共享.刷新界面();
                    共享.toast('已刷新');
                } catch (err) {
                    共享.toast('刷新失败：' + (err?.message || err));
                }
                return;
            }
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

    inputEl.value = 草稿;
    更新徽章();
    渲染任务();
    渲染日志();
    渲染聊天();

    return {
        刷新() {
            if (销毁了) return;
            更新徽章();
            渲染任务();
            渲染日志();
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

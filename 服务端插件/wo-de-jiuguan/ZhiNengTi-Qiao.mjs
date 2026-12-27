/**
 * ZhiNengTi-Qiao.mjs — 双智能体的「工具执行桥」（位置：服务端插件/wo-de-jiuguan/）
 *
 * 服务端编排循环（ZhiNengTi-Shuang.mjs）要调工具时，工具其实都在浏览器端
 * （图鉴、意见本、方案库、生图都走扩展设置 / 浏览器），Node 这边碰不到。
 * 于是这里做一条内存队列当桥：
 *
 *   服务端  zhiXingDaiLi(名, 参数)            把活儿压进队列，等结果
 *   浏览器  GET  /agent2/tool/next            长轮询取活儿（最长 20 秒，没有就等到有或超时）
 *           → 执行 zhiXingGongJu(名, 参数, ctx)
 *           POST /agent2/tool/result {id, 内容}  交回结果
 *   服务端  等回表里的回调被调用 → 编排循环继续
 *
 * 状态挂在 globalThis.__wdjgToolQiao（同一 Node 进程里共享，模块热重载不丢）。
 * 浏览器面板关掉后没人取活：干活的那次等待 5 分钟超时，返回一句提示，不把总控循环卡死。
 * 工具说明书（给模型看的 tools 数组）由浏览器打开面板时 POST /agent2/tools 注册。
 */

/** 进程内共享的桥状态 */
export function 桥状态() {
    if (!globalThis.__wdjgToolQiao) {
        globalThis.__wdjgToolQiao = {
            工具: [], // 工具说明书（OpenAI tools 数组）
            待取: [], // 还没被浏览器取走的活儿 [{ id, 名, 参数 }]
            等活: [], // 正在长轮询的浏览器 [{ resolve, 计时 }]
            等回: new Map(), // id → 结果回调
            号: 0,
        };
    }
    return globalThis.__wdjgToolQiao;
}

/** 注册工具说明书（浏览器打开面板时调；空数组不清掉已有） */
export function zhuCeGongJu(工具) {
    const q = 桥状态();
    if (Array.isArray(工具) && 工具.length) q.工具 = 工具;
    return q.工具.length;
}

/** 取工具说明书（给 总控工具表 用） */
export function quGongJu() {
    return 桥状态().工具;
}

/**
 * 服务端调工具：压活儿 + 等浏览器交回结果。
 * 有浏览器正在长轮询就直接交给它，否则放进「待取」等下一次轮询。
 * 取消信号（玩家点「停止」→ /agent2/cancel）触发时：立刻结束等待、撤回「待取」里的活儿。
 * @param {string} 名
 * @param {object} 参
 * @param {number} 超时毫秒
 * @param {AbortSignal|null} 取消信号
 * @returns {Promise<string>} 工具结果文字（超时给一句提示；已取消给「（已取消）」）
 */
export function zhiXingDaiLi(名, 参 = {}, 超时毫秒 = 5 * 60 * 1000, 取消信号 = null) {
    const q = 桥状态();
    const id = `tool_${++q.号}_${Date.now().toString(36)}`;
    return new Promise((resolve) => {
        let 收尾 = false;
        let 计时 = null;
        const 清理 = () => {
            clearTimeout(计时);
            q.等回.delete(id);
            const i = q.待取.findIndex((x) => x.id === id);
            if (i >= 0) q.待取.splice(i, 1);
            取消信号?.removeEventListener?.('abort', 中止);
        };
        const 完成 = (结果) => {
            if (收尾) return;
            收尾 = true;
            清理();
            resolve(String(结果 ?? ''));
        };
        const 中止 = () => 完成('（已取消）');
        if (取消信号?.aborted) {
            完成('（已取消）');
            return;
        }
        计时 = setTimeout(() => {
            完成(`（工具 ${名} 执行超时：浏览器端的智能体面板没有响应。请确认酒馆页面开着，并打开过「智能体」面板）`);
        }, 超时毫秒);
        q.等回.set(id, (结果) => 完成(结果));
        取消信号?.addEventListener?.('abort', 中止, { once: true });
        const 活 = { id, 名, 参数: 参 || {} };
        const w = q.等活.shift();
        if (w) {
            clearTimeout(w.计时);
            w.resolve(活);
        } else {
            q.待取.push(活);
        }
    });
}

/**
 * 浏览器长轮询：有活儿立刻给，没有就等到有 / 超时（返回 null）。
 * 取消信号（请求断开时 abort）会立刻把这次等待从「等活」里摘掉——
 * 否则一个已断开的旧轮询可能抢走下一件活儿，结果交不回去，工具就丢了。
 * @param {number} 等待毫秒 1~30 秒
 * @param {AbortSignal|null} 取消信号
 */
export function dengDaiGongZuo(等待毫秒 = 20000, 取消信号 = null) {
    const q = 桥状态();
    if (取消信号?.aborted) return Promise.resolve(null);
    if (q.待取.length) return Promise.resolve(q.待取.shift());
    const 等 = Math.max(1000, Math.min(30000, Number(等待毫秒) || 20000));
    return new Promise((resolve) => {
        const 项 = { resolve: null, 计时: null };
        let 收尾 = false;
        const 完成 = (值) => {
            if (收尾) return;
            收尾 = true;
            clearTimeout(项.计时);
            取消信号?.removeEventListener?.('abort', 中止);
            const i = q.等活.indexOf(项);
            if (i >= 0) q.等活.splice(i, 1);
            resolve(值);
        };
        const 中止 = () => 完成(null);
        项.resolve = (活) => 完成(活);
        项.计时 = setTimeout(中止, 等);
        取消信号?.addEventListener?.('abort', 中止, { once: true });
        q.等活.push(项);
    });
}

/** 浏览器交回结果：{ 已收: true } 表示对上了等待中的活儿 */
export function jiaoHuiJieGuo(id, 内容) {
    const q = 桥状态();
    const cb = q.等回.get(String(id || ''));
    if (!cb) return { 已收: false };
    q.等回.delete(String(id || ''));
    cb(内容);
    return { 已收: true };
}

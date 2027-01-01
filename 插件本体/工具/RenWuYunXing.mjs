import assert from 'node:assert/strict';
import { anZhuangRenWu, duRenWu, mingZhongRenWu, renWuKaiQi, sheRenWuKaiQi, shuaXinRenWu } from '../公共/字符串规则/脚本/RenWu.js';

const prompts = new Map();
const handlers = new Map();
const events = [];
globalThis.window = { dispatchEvent(e) { events.push(e.type); }, addEventListener() {} };
const settings = {};
const ctx = {
    chatId: 'chat-a.jsonl', characterId: 0, characters: [{ avatar: 'a.png' }], name1: '我',
    chat: [
        { is_user: true, mes: '<人物>姓名：<姓名>示例<姓名><人物>' },
        { is_user: false, mes: '她推门进来。<人物>姓名：<姓名>林青<姓名>，性别：<性别>女<性别>，性格：<性格>安静60%、冷静40%<性格>，心情：<心情>愤怒100%<心情>，物品：<人物物品>旧伞<人物物品><人物>' },
    ],
    eventSource: { on(name, fn) { handlers.set(name, fn); } },
    setExtensionPrompt(key, text) { prompts.set(key, text); },
};
const fetchCalls = [];
globalThis.fetch = async (url, opt) => {
    fetchCalls.push(JSON.parse(opt.body));
    return new Response(JSON.stringify({ ok: true, 人物: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};

// 只有当前聊天的 AI 回复入档；玩家输入只是格式示例，不得变成人物。
anZhuangRenWu(() => ctx, () => settings, () => {});
await new Promise((r) => setTimeout(r, 10));
assert.equal(handlers.size >= 1, true);
assert.equal(duRenWu().length, 1);
assert.equal(duRenWu()[0].姓名, '林青');
assert.equal(duRenWu()[0].物品, '旧伞');
assert.match(prompts.get('wo-de-jiuguan-renwu-format'), /故事人物卡/);
assert.match(prompts.get('wo-de-jiuguan-renwu-data'), /林青/);
assert.equal(duRenWu()[0].性格条.reduce((s, x) => s + x.比重, 0), 100);
assert.equal(duRenWu()[0].临时影响, 30);
assert.equal(fetchCalls.length, 1);
assert.equal(fetchCalls[0].存档.includes('chat-a'), true);

// 切档后旧人物不串到新聊天，注入改读新档。
ctx.chatId = 'chat-b.jsonl';
ctx.chat = [{ is_user: false, mes: '只有白芷在场。<人物>姓名：<姓名>白芷<姓名>，性格：<性格>冷静100%<性格><人物>' }];
handlers.get('chat_id_changed')();
assert.deepEqual(duRenWu().map((x) => x.姓名), ['白芷']);
assert.match(prompts.get('wo-de-jiuguan-renwu-data'), /白芷/);
assert.doesNotMatch(prompts.get('wo-de-jiuguan-renwu-data'), /林青/);

// 关闭开关应清空两个注入键；再打开恢复。
sheRenWuKaiQi(false);
assert.equal(renWuKaiQi(), false);
assert.equal(prompts.get('wo-de-jiuguan-renwu-format'), '');
assert.equal(prompts.get('wo-de-jiuguan-renwu-data'), '');
sheRenWuKaiQi(true);
assert.match(prompts.get('wo-de-jiuguan-renwu-format'), /故事人物卡/);
assert.match(prompts.get('wo-de-jiuguan-renwu-data'), /白芷/);

// 未被提及的人不注入；别名冲突时不猜；当前性格受 30% 约束。
const all = duRenWu().map((x) => ({ ...x, 别名: '' }));
assert.equal(mingZhongRenWu(all, [{ mes: '只有路人经过。' }]).text, '');
assert.match(mingZhongRenWu(all, [{ mes: '白芷走进来。' }]).text, /白芷/);
assert.equal(mingZhongRenWu(all, [{ mes: '白芷走进来。' }], { 最近条数: 99 }).names.length, 1);
shuaXinRenWu(true);
await new Promise((r) => setTimeout(r, 10));
console.log('人物运行时自检通过');

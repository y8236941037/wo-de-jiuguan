/** 模拟酒馆事件并调用实际服务端处理器。只在临时目录构造或删除测试存档。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chuLiLianDong, yiShanChu } from '../../服务端插件/wo-de-jiuguan/CunDangLianDong.mjs';
import { chuLiZiDingShiJieShu } from '../../服务端插件/wo-de-jiuguan/ZiDingShiJieShu.mjs';
import { chuLiTuJian } from '../../服务端插件/wo-de-jiuguan/TuJian.mjs';
import { chuLiRenWu } from '../../服务端插件/wo-de-jiuguan/RenWu.mjs';
import { cangKuXiQu, cangKuLuJing } from '../../服务端插件/wo-de-jiuguan/WanJieCangKu.mjs';
import { cunDangLie } from '../../服务端插件/wo-de-jiuguan/CangKuCunDang.mjs';
import { anZhuangCunDang, huoQuDangQianCunDang } from '../公共/脚本/CunDang.js';
import { anZhuangCangKuTongBu, tongBuBaoCun } from '../主面板/万界背包/框架/脚本/CangKuTongBu.js';
import { 存注入资料, 读注入资料 } from '../../服务端插件/wo-de-jiuguan/ZhiNengTi-Shuang.mjs';
import { anZhuangTuJian } from '../../插件功能区/故事区/图鉴/框架/脚本/TuJianZiDong.js';
import { shuaXinZiDingZhuRu } from '../公共/字符串规则/脚本/ZiDingZhuRu.js';
import { init } from '../../服务端插件/wo-de-jiuguan/index.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wdjg-chat-'));
const handlers = new Map();
const ctx = {
    characters: [{ avatar: 'a.png' }, { avatar: 'b.png' }], characterId: 0, chatId: '同名开局',
    event_types: { CHAT_CHANGED: 'switch', CHAT_SAVED: 'save', CHAT_DELETED: 'remove' },
    eventSource: { on(k, fn) { if (!handlers.has(k)) handlers.set(k, []); handlers.get(k).push(fn); } },
};
const emit = async (k, arg) => { for (const fn of handlers.get(k) || []) await fn(arg); };
const key = () => huoQuDangQianCunDang(ctx).jian;
const settings = { jiaoSeShuXing: {}, youXiaLeiBie: {}, shiJieJianJie: {}, ziDing: { yuShe: {} } };
const errors = [];
globalThis.fetch = async (url, req) => {
    const action = url.split('/').pop();
    const shuJu = JSON.parse(req.body);
    if (url.includes('/ziDing/hits')) await new Promise(r => setTimeout(r, 50));
    const r = url.includes('/tujian/') ? chuLiTuJian({ kuoZhan: root, lu: '/' + action, fangFa: 'POST', shuJu })
        : url.includes('/ziDing/') ? chuLiZiDingShiJieShu({ kuoZhan: root, lu: '/' + action, fangFa: 'POST', shuJu })
        : chuLiLianDong(root, action, shuJu);
    if (r.zhuangTai !== 200) errors.push(r.ti.cuo);
    return new Response(JSON.stringify(r.ti), { status: r.zhuangTai, headers: { 'content-type': 'application/json' } });
};
const request = (fn, 存档, lu, arg = {}, fangFa = 'GET') => {
    const data = { 存档, 名称: '同名开局', ...arg };
    const r = fn({ kuoZhan: root, fangFa, lu, shuJu: data, canShu: data });
    assert.equal(r.zhuangTai, 200, JSON.stringify(r.ti));
    return r.ti;
};
const book = (k, ...args) => request(chuLiZiDingShiJieShu, k, ...args);
const atlas = (k, 种类) => request(chuLiTuJian, k, '/list', { 种类 }).条目;
const world = k => request(chuLiTuJian, k, '/world').当前世界;
const files = () => fs.readdirSync(root, { recursive: true }).map(x => x.replaceAll('\\','/'));
const ware = () => {
    const dir = cangKuLuJing(root);
    return fs.readdirSync(dir, { recursive: true }).sort().map(name => {
        const f = path.join(dir, name);
        return [name, fs.statSync(f).isFile() ? fs.readFileSync(f) : null];
    });
};
const put = (p, s) => {
    const f = path.join(root, p);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, s);
};
try {
    const routes = new Set();
    let guard;
    init({ get(){}, post(p){ routes.add(p); }, use(fn){guard = fn;} });
    for (const a of ['sync','checkpoint','remove']) assert(routes.has('/savedata/'+a));
    cangKuXiQu(root, { 名称: '万界印', 种类: '物品' });
    const original = ware();
    const a = key();
    settings.tuJian = { ziDongShiBie: true, kaiJuSaoMiao: false };
    anZhuangCunDang(() => ctx);
    anZhuangTuJian(() => ctx, () => settings);
    anZhuangCangKuTongBu(() => ctx, () => settings, () => {});
    settings.jiaoSeShuXing[a] = { 灵力: 20 };
    settings.youXiaLeiBie[a] = [{ 名称: '剑术' }];
    settings.shiJieJianJie[a] = { 文本: '江湖' };
    settings.ziDing.yuShe[a] = '雾起';
    await emit('save');
    assert(files().some(f => f.endsWith('角色属性/储存的属性/'+a+'.json')));
    assert(files().some(f => f.endsWith('人物/储存的类别/'+a+'.json')));
    assert(files().some(f => f.endsWith('当前世界/世界简介/'+a+'.json')));
    assert(files().some(f => f.endsWith('当前世界/预设指令/'+a+'.json')));
    book(a, '/apply', { 解析: { 玩家: { 名称: '旅人' }, 人物: [{ 名称: '青禾' }], 物品: [{ 名称: '玉佩', 数量: 2 }] } }, 'POST');
    book(a, '/save', { 条目: { 类别: '其他', 名称: '渡口', 正文: '飞雪' } }, 'POST');
    book(a, '/history', { 消息: [{ 角色: '助手', 内容: '走进渡口。' }] }, 'POST');
    assert.equal(chuLiRenWu(root, { 存档: a, 人物: [{ 姓名: '青禾' }] }, true).zhuangTai, 200);
    assert.equal(book(a, '/list').总数, 4);
    assert.equal(world(a).玩家背包[0].名称, '玉佩');
    assert.equal(atlas(a, '角色')[0].名称, '青禾');
    assert.equal(atlas(a, '物品')[0].名称, '玉佩');
    assert.deepEqual(ware(), original);
    await emit('message_deleted', 0);
    await new Promise(r => setTimeout(r, 550));
    assert.equal(book(a, '/history').消息.length, 1);
    settings.jiaoSeShuXing[a].灵力 = 30;
    ctx.chat = [{ mes: '渡口 <物品>折扇</物品>' }];
    const 注入 = [];
    ctx.setExtensionPrompt = (_, text) => 注入.push(text);
    存注入资料({ 世界书: [{ name:'甲局设定' }] }, a);
    const 延迟请求 = shuaXinZiDingZhuRu(() => ctx, () => settings);
    await emit('message_edited');
    ctx.chat = [];
    ctx.characterId = 1;
    await emit('switch');
    await emit('chat_created');
    const b = key();
    await emit('save');
    assert.notEqual(a, b);
    await 延迟请求;
    assert.deepEqual(注入, []);
    assert.equal(读注入资料(b).世界书.length, 0);
    assert.equal(读注入资料(a).世界书.length, 1);
    await tongBuBaoCun({ jian: a, ming: '同名开局' });
    assert(atlas(a, '物品').some(x => x.名称 === '折扇'));
    assert(!atlas(b, '物品').length);
    assert.equal(world(b).玩家背包.length, 0);
    assert.equal(world(b).NPC.length, 0);
    assert.equal(atlas(b, '角色').length, 0);
    assert.equal(book(b, '/list').总数, 0);
    assert.equal(book(b, '/history').消息.length, 0);
    assert.equal(book(b, '/hits', { 文本: '渡口 玉佩' }, 'POST').数量, 0);
    assert.equal(chuLiLianDong(root, 'remove', { 名称: '同名开局' }).zhuangTai, 409);
    assert.equal(cunDangLie(root).length, 2);
    assert.equal(chuLiLianDong(root, 'sync', { 存档: a, 名称: '同名开局' }).ti.设置.jiaoSeShuXing.灵力, 30);
    delete settings.jiaoSeShuXing[a];
    ctx.characterId = 0;
    await emit('switch');
    await tongBuBaoCun();
    assert.equal(settings.jiaoSeShuXing[a].灵力, 30);
    assert.equal(world(a).玩家背包[0].数量, 2);
    ctx.characterId = 1;
    await emit('switch');
    await emit('save');
    const aux = k => ['万界背包/意见本/'+k+'.json', '智能体/储存的会话/故事-'+k+'.json',
        '智能体/储存的会话/总控-'+k+'.json', '智能体/储存的任务/'+k+'/当前任务.json'];
    for (const k of [a,b]) for (const p of aux(k)) put('插件本体/主面板/'+p, '{}');
    await emit('remove', { chatId: ctx.chatId, avatar: 'a.png' });
    assert(yiShanChu(a));
    assert.equal(读注入资料(a).世界书.length, 0);
    assert(!files().some(f => f.includes(a)));
    assert(!files().some(f => f.endsWith('/人物.json')));
    for (const p of aux(b)) assert(files().some(f => f.endsWith(p)));
    assert.equal(cunDangLie(root).length, 1);
    assert.equal(cunDangLie(root)[0].存档, b);
    assert.equal(settings.ziDing.yuShe[a], undefined);
    assert.equal(settings.jiaoSeShuXing[a], undefined);
    assert.equal(chuLiLianDong(root, 'checkpoint', { 存档: a }).zhuangTai, 410);
    let blocked;
    guard({ path:'/tujian/save', body:{存档:a} }, {status(v){blocked=v;return this;},json(){}},()=>assert.fail('迟到的请求不应执行'));
    assert.equal(blocked, 410);
    ctx.groupId = 'g1'; ctx.chatId = '群聊 B';
    await emit('switch');
    await emit('group_chat_saved');
    const g = key();
    await emit('group_chat_deleted', '群聊 B.jsonl');
    assert(yiShanChu(g));
    assert.equal(chuLiLianDong(root, 'sync', { 存档: g, 名称: '群聊 B', 新建: true }).ti.新建, true);
    assert.equal(chuLiLianDong(root, 'remove', { 存档: g }).zhuangTai, 200);
    assert.equal(cunDangLie(root).length, 1);
    assert.equal(chuLiLianDong(root, 'remove', { 存档:'../万界仓库' }).zhuangTai, 400);
    assert.deepEqual(ware(), original);
    assert.deepEqual(errors, []);
    console.log('保存事件、切档补存、同名隔离、开局归档、群聊、联动删除及万界仓库逐文件对比通过');
} finally {
    fs.rmSync(root, { recursive:true, force:true });
}

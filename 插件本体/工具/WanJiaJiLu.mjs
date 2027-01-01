/** 三类资料回归测试。只读写临时扩展目录，不连接酒馆。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { shiBieWenBen } from '../../插件功能区/故事区/图鉴/框架/脚本/TuJianShiBie.js';
import { tuJianDaoCangKu } from '../主面板/万界背包/框架/脚本/CangKuJieXian.js';
import { chuLiTuJian } from '../../服务端插件/wo-de-jiuguan/TuJian.mjs';
import { cangKuXiQu, cangKuLie } from '../../服务端插件/wo-de-jiuguan/WanJieCangKu.mjs';
import { cunDangZhengLi, cunDangShanChu } from '../../服务端插件/wo-de-jiuguan/CangKuCunDang.mjs';

const kuoZhan = fs.mkdtempSync(path.join(os.tmpdir(), 'wdjg-records-'));
const a = '开局-aaaaaaaa', b = '开局-bbbbbbbb';
function api(存档, lu, data = {}, status = 200) {
    const fangFa = ['/world', '/list'].includes(lu) ? 'GET' : 'POST';
    const shuJu = { 存档, 名称: '开局', ...data };
    const r = chuLiTuJian({ kuoZhan, lu, fangFa, canShu: shuJu, shuJu });
    assert.equal(r.zhuangTai, status, JSON.stringify(r));
    return r.ti;
}
const list = (档, 种类, 玩家 = false) => api(档, '/list', { 种类, journal: 玩家 ? '1' : '' }).条目;
const world = 档 => api(档, '/world').当前世界;
try {
    const 条目 = shiBieWenBen([
        { 来源: '世界书：城镇', 文本: '<角色>店主</角色><物品>茶碗</物品><物品>玉符\n品质：稀有</物品>' },
        { 来源: '聊天 第1条', 文本: '<人物>姓名：<姓名>青禾<姓名>，职业：<职业>医师<职业>，人物介绍：<人物介绍>住在渡口的医师<人物介绍><人物><物品>旧地图</物品>' },
        { 来源: '聊天 第2条', 文本: '<人物>姓名：<姓名>青禾<姓名>，关系网：<关系网>玩家：已接触<关系网><人物><角色>城主</角色>' },
    ]);
    api(a, '/save', { 条目 });
    assert.equal(list(a, '角色').length, 3);
    assert.equal(list(a, '物品').length, 3);
    assert.deepEqual(list(a, '角色', true).map(x => x.名称), ['青禾']);
    assert.deepEqual(list(a, '物品', true).map(x => x.名称).sort(), ['旧地图','玉符'].sort());
    const npc = list(a, '角色', true)[0];
    assert.match(npc.描述, /医师/);
    const mark = 标记 => api(a, '/journal', { 种类: '角色', id: npc.id, 名称: npc.名称, 标记 });
    mark('忽略');
    api(a, '/save', { 条目 });
    assert.equal(list(a, '角色', true).length, 0);
    assert.equal(list(a, '角色').length, 3);
    mark('自动');
    assert.equal(list(a, '角色', true).length, 1);
    api(a, '/journal', { 种类: '角色', 名称: '错误姓名', id: npc.id, 标记: '已接触' }, 409);
    assert.equal(cangKuLie(kuoZhan).length, 0);
    const 取 = x => cangKuXiQu(kuoZhan, tuJianDaoCangKu(x, { 来源世界: '开局' })).条目;
    const 青禾 = 取(npc), 地图 = 取(list(a, '物品').find(x => x.名称 === '旧地图'));
    assert.doesNotMatch(青禾.简介, /玩家：已接触/);
    assert.equal(取(npc).编号, 青禾.编号);
    assert.equal(cangKuLie(kuoZhan).length, 2);
    const 投 = (档, x, status) => api(档, '/deploy', { 编号: x.编号, 条目名: x.名称, 种类: x.种类 }, status);
    const 同步 = 存档 => cunDangZhengLi(kuoZhan, { 存档, 名称: '开局', 文件夹: '开局数据信息' });
    同步(a);
    同步(b);
    assert.equal(list(b, '物品').length, 0);
    投(a, 地图, 409);
    assert.equal(投(b, 地图).结果, '投放成功');
    assert.equal(投(b, 地图).结果, '已投放');
    投(b, 青禾);
    投(b, 青禾);
    assert.equal(world(b).NPC.length, 1);
    assert.equal(world(b).玩家背包[0].数量, 1);
    assert.equal(list(b, '角色', true).length, 0);
    assert.equal(list(b, '物品', true).length, 0);
    assert.equal(list(b, '角色').length, 1);
    assert.equal(list(b, '物品').length, 1);
    assert.equal(world(a).玩家背包.length, 0);
    assert.equal(同步(a).当前世界.NPC.length, 0);
    assert.equal(同步(b).当前世界.NPC[0].名称, '青禾');
    assert.equal(cangKuLie(kuoZhan).length, 2);
    assert.throws(() => cunDangShanChu(kuoZhan, { 名称: '开局' }), /同名聊天/);
    const 有空格 = { 存档: '新_开局-cccccccc', 名称: '新 开局' };
    cunDangZhengLi(kuoZhan, { ...有空格, 文件夹: '新_开局数据信息' });
    api(有空格.存档, '/deploy', { ...有空格, 编号: 地图.编号, 条目名: 地图.名称, 种类: 地图.种类 });
    assert.equal(cunDangZhengLi(kuoZhan, 有空格).当前世界.玩家背包.length, 1);
    const 另一份 = 取({ 名称: '旧地图', 种类: '物品', 描述: '另一份' });
    投(b, 另一份, 409);
    assert.equal(world(b).玩家背包.length, 1);
    console.log('玩家记录、世界图鉴、跨本投放与同名存档隔离通过');
} finally {
    fs.rmSync(kuoZhan, { recursive: true, force: true });
}

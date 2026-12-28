import assert from 'node:assert/strict';
import { zhiXingGongJu as run } from '../主面板/智能体/脚本/ZhiNengTi-GongJu.js';

// 无聊天上下文：不访问真实世界数据。
for (const name of ['constructor', 'tool:toString', '__proto__', '未知']) {
    assert.match(await run(name, {}), /没有这个工具/);
}
for (const n of [0, -1, 1.5, '0', '', 'abc', Infinity, true, [], Number.MAX_SAFE_INTEGER + 1]) {
    assert.match(await run('tool:给物品', { 物品名: '测试', 个数: n }), /正整数/);
}
for (const n of [undefined, 1, ' 2 ']) {
    assert.match(await run('给物品', { 名称: '测试', 数量: n }), /请先打开一个聊天存档/);
}
console.log('工具自检通过');

/** node 插件本体/工具/RenWuGuiZe.mjs：离线检查，不读写用户数据。 */
import assert from 'node:assert/strict';
import {
    jieXiRenWu, suanXingGe, REN_WU_TI_SHI, REN_WU_ZI_DUAN, XIN_QING_KU, XING_GE_KU,
} from '../公共/字符串规则/脚本/RenWuGuiZe.js';

const [例] = jieXiRenWu(REN_WU_TI_SHI);
assert.deepEqual(Object.keys(例), REN_WU_ZI_DUAN);
assert.equal(例.物品, '药囊、银针');
assert.ok(!REN_WU_TI_SHI.includes('<物品>'));
const 甲 = '<人物>姓名：<姓名>林七<姓名>,性别：<性别>男<性别>,<人物>';
const 乙 = '<人物><姓名>柳一</姓名><经历>出生\n入学</经历><年龄>未知</年龄></人物>';
assert.deepEqual(jieXiRenWu(`正文${甲}${乙}`), [{ 姓名: '林七', 性别: '男' }, { 姓名: '柳一', 经历: '出生\n入学' }]);
assert.deepEqual(jieXiRenWu('<人物><姓名>柳一<姓名><心情>平静<心情><人物>'), [{ 姓名: '柳一', 心情: '平静' }]);
assert.deepEqual(jieXiRenWu(`<think>${甲}</think>${乙}`), jieXiRenWu(乙));
assert.deepEqual(jieXiRenWu(`<人物>没有姓名${甲}`), jieXiRenWu(甲));
for (const 文 of [null, '', '<人物><姓名>未完<姓名>', '<人物><姓名>残缺<人物>', '<人物><姓名>甲\n乙</姓名></人物>',
    '<人物><姓名>玩家<姓名><人物>', '<人物><姓名>甲</姓名><姓名>乙</姓名></人物>', `<人物><姓名>${'字'.repeat(101)}</姓名></人物>`]) {
    assert.deepEqual(jieXiRenWu(文), []);
}
for (const 联动 of Object.values(XIN_QING_KU)) {
    for (const 词 of Object.keys(联动)) assert.ok(XING_GE_KU[词]);
    if (Object.keys(联动).length) assert.equal(Object.values(联动).reduce((和, 数) => 和 + 数), 100);
}
const 图 = (条) => Object.fromEntries(条.map(({ 词, 比重 }) => [词, 比重]));
const 卡 = Object.freeze({ 性格: '安静60%、冷静40%', 心情: '愤怒100%' });
assert.deepEqual(图(suanXingGe(卡).性格条), { 安静: 42, 冷静: 28, 易怒: 18, 莽撞: 12 });
assert.equal(suanXingGe({ 心情: '愤怒50%' }).临时影响, 15);
assert.deepEqual(suanXingGe({ ...卡, 心情: '平静' }).性格条, suanXingGe(卡).基础条);
assert.deepEqual(图(suanXingGe({ 性格: '安静、冷静、暴躁' }).基础条), { 安静: 34, 冷静: 33, 暴躁: 33 });
assert.deepEqual(图(suanXingGe({ 性格: '沉着：40％、安静' }).基础条), { 沉着: 40, 安静: 60 });
assert.deepEqual(图(suanXingGe({ 性格: '安静10% 冷静30%' }).基础条), { 安静: 10, 冷静: 30 });
let 数 = 0;
for (const 性格 of ['安静、易怒、莽撞', '安静：90% 冷静：90%', '安静40%、冷静10%', '', '安静-100%、冷静NaN%', '敏感33.33%、开朗33.33%、谨慎33.34%']) {
    for (let i = 0; i <= 150; i++) {
        const { 临时影响, 性格条, 基础条 } = suanXingGe({ 性格, 心情: `愤怒${i}%，焦虑${i / 2}%，兴奋${i / 3}%` });
        assert.ok(临时影响 >= 0 && 临时影响 <= 30);
        for (const 条 of [基础条, 性格条]) {
            assert.ok(条.reduce((合, 项) => 合 + 项.比重, 0) <= 100);
            assert.equal(new Set(条.map((项) => 项.词)).size, 条.length);
            assert.ok(条.every((项) => 项.说明 && 项.比重 > 0));
        }
        数++;
    }
}
console.log(`人物卡解析、词库关联与 ${数} 组复合心情边界检查通过`);

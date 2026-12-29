import assert from 'node:assert/strict';

globalThis.window = { dispatchEvent() {} };
let 预设 = [
    { 名称: '世界简介', 元数据: { id: 'shiJieJianJie', 启用: true, 只第一次: true }, 条目: [{ 名称: '一', 内容: '文件版世界简介一' }, { 名称: '二', 内容: '文件版世界简介二' }] },
    { 名称: '人物卡', 元数据: { id: 'renWu', 启用: true }, 条目: [{ 名称: '人物格式', 内容: '文件版人物卡格式<人物><人物>' }] },
    { 名称: '额外规则', 元数据: { id: '', 启用: true }, 条目: [{ 名称: '规则', 内容: '额外预设正文' }] },
    { 名称: '甲预设', 元数据: { id: '', 启用: true, 触发词: '星火' }, 条目: [{ 名称: '规则', 内容: '甲正文，提到月影' }] },
    { 名称: '乙预设', 元数据: { id: '', 启用: true, 触发词: '月影' }, 条目: [{ 名称: '规则', 内容: '乙正文' }] },
];
globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, 预设 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
const ku = await import('../公共/字符串规则/脚本/TiShiYuSheKu.js');
await ku.shuaXinYuSheKu();
assert.equal(ku.yuSheKuYiJiaZai(), true);
assert.equal(ku.quShiJieYuSheWen(), '文件版世界简介一\n\n文件版世界简介二');
assert.equal(ku.quRenWuYuSheWen(), '文件版人物卡格式<人物><人物>');
assert.equal(ku.quQiTaYuSheWen().length, 3);
assert.deepEqual(ku.quQiTaYuSheWen('无关键词').map((x) => x.名称), ['额外规则']);
assert.deepEqual(ku.quQiTaYuSheWen('星火').map((x) => x.名称), ['额外规则', '甲预设', '乙预设']);

const { huoQuGuiZe, shengChengTiShi } = await import('../公共/字符串规则/脚本/ZiFuGuiZe.js');
const getSettings = () => ({ renWuKaiQi: true });
const 文字 = shengChengTiShi(huoQuGuiZe(getSettings), '', getSettings);
assert.match(文字, /文件版世界简介一/);
assert.match(文字, /文件版世界简介二/);
assert.match(文字, /额外预设正文/);
assert.doesNotMatch(文字, /角色：生成新登场/);

const { gouJianTiShi } = await import('../../插件功能区/故事区/图鉴/框架/脚本/TuJianTiQu.js');
const 提取提示 = gouJianTiShi(getSettings, '材料');
assert.match(提取提示.system, /文件版人物卡格式/);
assert.match(提取提示.system, /世界图鉴人物提取也使用/);
assert.doesNotMatch(提取提示.system, /只在新开存档的第一次回复生效/);
const { shiBieWenBen } = await import('../../插件功能区/故事区/图鉴/框架/脚本/TuJianShiBie.js');
const 图鉴 = shiBieWenBen([{ 来源: 'AI提取', 文本: '<人物>姓名：<姓名>林青<姓名>，职业：<职业>医师<职业>，性格：<性格>冷静60%<性格><人物>' }]);
assert.equal(图鉴.length, 1);
assert.equal(图鉴[0].种类, '角色');
assert.equal(图鉴[0].名称, '林青');
assert.equal(图鉴[0].分类, '医师');

// 删除文件后的列表：人物卡消失，故事/图鉴不再引用，且不会自动回退生成。
预设 = 预设.filter((x) => x.名称 !== '人物卡');
await ku.shuaXinYuSheKu();
assert.equal(ku.quRenWuYuSheWen(), null);
assert.doesNotMatch(gouJianTiShi(getSettings, '材料').system, /文件版人物卡格式/);

console.log('提示词预设文本运行时与图鉴共用测试通过');

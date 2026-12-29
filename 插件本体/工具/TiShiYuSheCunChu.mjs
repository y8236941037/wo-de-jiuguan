import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chuLiTiShiYuShe, jieXiYuSheWenBen, zuYuSheWenBen } from '../../服务端插件/wo-de-jiuguan/TiShiYuShe.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wdjg-ys-'));
try {
    const dir = path.join(root, '插件本体', '主面板', '设置面板', '提示词', '预设文本');
    fs.mkdirSync(dir, { recursive: true });
    const a = { 名称: '世界简介', 元数据: { id: 'shiJieJianJie', 启用: true, 只第一次: true, 顺序: 10, 说明: '首次' }, 条目: [{ 名称: '触发', 内容: '第一条' }, { 名称: '格式', 内容: '第二条' }] };
    const b = { 名称: '人物卡', 元数据: { id: 'renWu', 启用: true, 只第一次: false, 顺序: 20 }, 条目: [{ 名称: '字段', 内容: '<姓名>测试<姓名>' }] };
    assert.equal(chuLiTiShiYuShe(root, a, 'save').zhuangTai, 200);
    assert.equal(chuLiTiShiYuShe(root, b, 'save').zhuangTai, 200);
    assert.equal(fs.readFileSync(path.join(dir, '世界简介.md'), 'utf8').includes('## 格式'), true);
    let r = chuLiTiShiYuShe(root, {}, 'list').ti;
    assert.deepEqual(r.预设.map((x) => x.名称), ['世界简介', '人物卡']);
    assert.equal(r.预设[0].条目.length, 2);
    assert.equal(chuLiTiShiYuShe(root, { 名称: 'bad/name' }, 'save').zhuangTai, 400);
    // 外部改动立即反映；删除文件后列表也同步消失。
    fs.writeFileSync(path.join(dir, '世界简介.md'), zuYuSheWenBen({ 名称: '世界简介', 元数据: a.元数据, 条目: [{ 名称: '外改', 内容: '外部内容' }] }), 'utf8');
    r = chuLiTiShiYuShe(root, {}, 'list').ti;
    assert.equal(r.预设[0].条目[0].名称, '外改');
    fs.unlinkSync(path.join(dir, '世界简介.md'));
    r = chuLiTiShiYuShe(root, {}, 'list').ti;
    assert.deepEqual(r.预设.map((x) => x.名称), ['人物卡']);
    assert.equal(chuLiTiShiYuShe(root, { 名称: '人物卡' }, 'delete').ti.删除, true);
    assert.equal(fs.existsSync(path.join(dir, '人物卡.md')), false);
    assert.equal(jieXiYuSheWenBen('x', '普通文本').条目[0].名称, '正文');
    console.log('提示词预设文本存储与双向删除测试通过');
} finally {
    fs.rmSync(root, { recursive: true, force: true });
}

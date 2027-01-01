/** 在临时扩展目录跑真实路由，不触碰本机存档。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { init } from '../../服务端插件/wo-de-jiuguan/index.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wdjg-npc-'));
const 旧目录 = process.env.WDJG_KUO_ZHAN_MU_LU;
const routes = new Map();
const register = (key, fn) => routes.set(key, fn);
function 请求(存档, 人物, 预期 = 200) {
    let r;
    const fn = routes.get(人物 === undefined ? '/renwu/list' : '/renwu/sync');
    fn({ query: { 存档 }, body: { 存档, 人物 } }, {
        status(n) { assert.equal(n, 预期); return this; },
        json(data) { r = data; },
    });
    assert.equal(r.ok, 预期 === 200);
    return r.人物;
}
try {
    process.env.WDJG_KUO_ZHAN_MU_LU = root;
    fs.mkdirSync(path.join(root, '插件本体/主面板/设置面板/API设置面板'), { recursive: true });
    init({ get: register, post: register });
    const base = path.join(root, '插件本体/主面板/当前世界/自定义世界书/人物');
    const a = '../甲', b = '..\\甲';
    const 卡 = [{ 姓名: '林/秋', 性格: '冷静:80%', 经历: '初次相遇' }, { 姓名: '林\\秋' }, { 姓名: 'CON' }];
    assert.deepEqual(请求(a), []);
    assert.equal(fs.existsSync(base), false);
    assert.deepEqual(请求(a, 卡), 卡);
    assert.deepEqual(请求(a), 卡);
    const story = path.join(base, fs.readdirSync(base)[0]);
    const folders = fs.readdirSync(story).filter((x) => x.startsWith('_'));
    assert.equal(folders.length, 3);
    const dir = path.join(story, folders[0]);
    const image = path.join(dir, '图像', '预留.txt');
    fs.writeFileSync(image, '保留');
    const p = path.join(dir, '人物.json');
    const t = fs.statSync(p).mtimeMs;
    请求(a, 卡);
    assert.equal(fs.statSync(p).mtimeMs, t);
    请求(b, [{ 姓名: '林/秋', 年龄: '22' }]);
    assert.deepEqual(请求(a), 卡);
    assert.equal(请求(b)[0].年龄, '22');
    for (const bad of [null, {}, [{}], [{ 姓名: '  ' }], [卡[0], 卡[0]], [{ 姓名: '甲', 性格: {} }]]) 请求(a, bad, 400);
    请求('', [], 400);
    assert.deepEqual(请求(a), 卡);
    请求(a, []);
    assert.deepEqual(请求(a), []);
    assert.equal(fs.readFileSync(image, 'utf8'), '保留');
    请求(a, 卡);
    assert.deepEqual(请求(a), 卡);
    const target = path.join(root, '不可写入');
    fs.mkdirSync(target);
    fs.renameSync(dir, `${dir}-backup`);
    fs.symlinkSync(target, dir, 'junction');
    请求(a, 卡, 500);
    请求(a, undefined, 500);
    assert.deepEqual(fs.readdirSync(target), []);
    console.log('人物路由通过：独立目录、同名隔离、幂等、参数拒绝、撤回保图、链接保护');
} finally {
    if (旧目录 === undefined) delete process.env.WDJG_KUO_ZHAN_MU_LU;
    else process.env.WDJG_KUO_ZHAN_MU_LU = 旧目录;
    if (path.dirname(root) === os.tmpdir() && path.basename(root).startsWith('wdjg-npc-')) fs.rmSync(root, { recursive: true, force: true });
}

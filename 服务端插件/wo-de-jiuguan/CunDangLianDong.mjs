/** 聊天联动。各模块仍写自己的目录，只有存档键用于关联。删除目标仅由服务端构造。 */
import fs from 'node:fs';
import path from 'node:path';
import { CUN_DANG_LU, CunDangCuo, cunDangMuLu, cunDangLie, cunDangZhengLi, xieJson } from './CangKuCunDang.mjs';
import { jiaoYanCunDang, tuJianLuJing } from './TuJian.mjs';
import { ZI_DING_LU, ZI_DING_LEI_BIE } from './ZiDingShiJieShu.mjs';
import { 安全键 } from './RenWu.mjs';
import { YI_JIAN_LU } from './YiJianBen.mjs';
import { 智能体根, 清名, 取消运行, 正在运行, 清除注入资料 } from './ZhiNengTi-Shuang.mjs';

const 设置目录 = {
    jiaoSeShuXing: ['插件本体', '主面板', '角色属性', '储存的属性'],
    youXiaLeiBie: ['插件功能区', '故事区', '人物', '储存的类别'],
    shiJieJianJie: ['插件本体', '主面板', '当前世界', '世界简介'],
    yuShe: ['插件本体', '主面板', '当前世界', '预设指令'],
};
const 已删除 = new Set();
export function yiShanChu(key) { return 已删除.has(key); }

function 存档键(value) {
    const key = jiaoYanCunDang(value);
    if (!/^.+-[a-f0-9]{8}$/u.test(key)) throw new CunDangCuo(400, '需要完整的聊天存档标识');
    return key;
}

// 拒绝目录联接和越界路径，检查所有目标后才开始删。不得接收客户端提供的磁盘路径。
function 核对(root, target) {
    const rel = path.relative(root, target);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new CunDangCuo(400, '存档路径无效');
    let cur = root, stat;
    for (const part of rel.split(path.sep)) {
        cur = path.join(cur, part);
        stat = fs.lstatSync(cur, { throwIfNoEntry: false });
        if (!stat) return null;
        if (stat.isSymbolicLink()) throw new CunDangCuo(409, '存档目录含链接，已停止操作');
    }
    return stat;
}

function 设置文件(root, key) {
    return Object.entries(设置目录).map(([name, dirs]) => [name, path.join(root, ...dirs, key + '.json')]);
}

function 同步(root, data, 写入) {
    const key = 存档键(data.存档);
    if (已删除.has(key) && !写入 && data.新建 === true) 已删除.delete(key);
    if (已删除.has(key)) throw new CunDangCuo(410, '聊天已删除，已取消迟到的写入');
    const info = { 存档: key, 名称: String(data.名称 || '').trim() };
    const dir = cunDangMuLu(root, info);
    核对(root, dir.mu);
    for (const file of ['数据信息.json','当前世界.json','世界图鉴.json']) 核对(root, path.join(dir.mu, file));
    const meta = path.join(dir.mu, '数据信息.json');
    const 文件 = 设置文件(root, key);
    for (const [, f] of 文件) 核对(root, f);
    if (!写入) {
        const r = cunDangZhengLi(root, info);
        const 设置 = {};
        for (const [字段, f] of 文件) {
            if (!fs.existsSync(f)) continue;
            const v = JSON.parse(fs.readFileSync(f, 'utf8'));
            if (v.存档 === key) 设置[字段] = v.内容;
        }
        return { ...r, 设置 };
    }
    // 当前世界、人物与图鉴由各自的写接口即时保存。这里绝不用浏览器旧快照覆盖它们。
    if (!fs.existsSync(meta)) cunDangZhengLi(root, info);
    const 旧 = JSON.parse(fs.readFileSync(meta, 'utf8'));
    if (旧.存档 !== key) throw new CunDangCuo(409, '存档归属不匹配');
    const 设置 = data.设置 || {};
    for (const [字段, f] of 文件) {
        if (!Object.hasOwn(设置, 字段)) continue;
        if (设置[字段] === null) fs.rmSync(f, { force: true });
        else xieJson(f, { 存档: key, 内容: 设置[字段] });
    }
    const 同步时间 = Date.now();
    xieJson(meta, { ...旧, 同步时间 });
    return { 存档: key, 文件夹: dir.文件夹, 同步时间 };
}

function 清理(root, data) {
    const 名称 = String(data.名称 || '').trim().replace(/\.jsonl$/i, '');
    核对(root, path.join(root, ...CUN_DANG_LU));
    const 列表 = cunDangLie(root);
    let key = data.存档;
    if (!key) {
        if (!名称) throw new CunDangCuo(400, '缺少已删除聊天标识');
        const matches = 列表.filter(x => x.名称 === 名称);
        if (!matches.length) return { yiShan: false };
        if (matches.length !== 1) throw new CunDangCuo(409, '有多份同名聊天，未能确认归属，已保留数据');
        key = matches[0].存档;
    }
    key = 存档键(key);
    const owned = 列表.filter(x => x.存档 === key);
    if (owned.some(x => 名称 && x.名称 && x.名称 !== 名称)) throw new CunDangCuo(409, '存档名称不匹配');
    const tj = tuJianLuJing(root, key);
    const ag = 清名(key);
    const 目标 = [
        tj.cunMuLu, path.join(tj.jiuWuPinLu, '存档', key),
        path.join(root, ...ZI_DING_LU, '人物', 安全键(key)),
        ...Object.values(ZI_DING_LEI_BIE).map(lb => path.join(root, ...ZI_DING_LU, lb, '存档', key)),
        path.join(root, ...ZI_DING_LU, '索引', key),
        path.join(root, ...YI_JIAN_LU, key + '.json'),
        path.join(root, ...智能体根, '储存的任务', ag),
        ...['故事', '总控'].map(role => path.join(root, ...智能体根, '储存的会话', role + '-' + ag + '.json')),
        ...设置文件(root, key).map(([, f]) => f),
    ];
    for (const x of owned) {
        const mu = path.join(root, ...CUN_DANG_LU, x.文件夹);
        const meta = path.join(mu, '数据信息.json');
        if (!核对(root, meta)?.isFile() || JSON.parse(fs.readFileSync(meta, 'utf8')).存档 !== key) {
            throw new CunDangCuo(409, '存档缺少归属信息，未执行清理');
        }
        目标.push(mu); // 最后删元数据，失败时仍有重试依据。
    }
    const 存在 = 目标.filter(f => 核对(root, f));
    if (正在运行(key)) {
        取消运行(key);
        throw new CunDangCuo(409, '智能体正在停止，请稍后重试');
    }
    已删除.add(key);
    清除注入资料(key);
    for (const f of 存在) fs.rmSync(f, { recursive: true, force: true, maxRetries: 2 });
    return { yiShan: 存在.length > 0, 存档: key, 清理项: 存在.length };
}

export function chuLiLianDong(root, action, data = {}) {
    try {
        if (!root) throw new CunDangCuo(500, '找不到插件目录');
        const r = action === 'remove' ? 清理(root, data) : 同步(root, data, action === 'checkpoint');
        return { zhuangTai: 200, ti: { ok: true, ...r } };
    } catch (err) {
        return { zhuangTai: err.zhuangTai || 500, ti: { ok: false, cuo: err.zhuangTai ? err.message : '存档读写失败，请检查目录与写入权限' } };
    }
}

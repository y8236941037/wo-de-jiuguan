/** 故事人物：每份聊天独立，每个姓名一张卡。只保存故事快照，不读取酒馆角色卡。 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { ZI_DING_LU } from './ZiDingShiJieShu.mjs';

const 字段 = '性别 年龄 身高 体重 胸围 腰围 臀围 性格 心情 经历 人物介绍 职业 收入 物品 关系网 种族 别名'.split(' ');
const 失败 = (zhuangTai, cuo) => ({ zhuangTai, ti: { ok: false, cuo } });

export function 安全键(s) {
    // 前缀规避 Windows 设备名；摘要避免清洗、截断或大小写折叠后的碰撞。
    const 名 = s.replace(/[\\/:*?"<>|\x00-\x1f.]/g, '_').slice(0, 28).replace(/[\uD800-\uDBFF]$/, '_');
    return `_${名}-${createHash('sha256').update(s, 'utf16le').digest('hex').slice(0, 20)}`;
}

function 检查(p, 目录) {
    const st = fs.lstatSync(p, { throwIfNoEntry: false });
    if (!st) return false;
    if (st.isSymbolicLink() || !(目录 ? st.isDirectory() : st.isFile())) throw new Error('路径异常');
    return true;
}

function 目录下(root, segments, 创建) {
    let p = root;
    for (const segment of segments) {
        p = path.join(p, segment);
        if (检查(p, true)) continue;
        if (!创建) return null;
        fs.mkdirSync(p);
    }
    return p;
}

function 读(p) {
    return 检查(p, false) ? fs.readFileSync(p, 'utf8') : null;
}

function 原子写(p, 内容) {
    const tmp = `${p}.${randomUUID()}.tmp`;
    try {
        fs.writeFileSync(tmp, 内容, { flag: 'wx' });
        fs.renameSync(tmp, p);
    } finally {
        fs.rmSync(tmp, { force: true });
    }
}

function 校验(列表) {
    if (!Array.isArray(列表) || 列表.length > 1000 || Buffer.byteLength(JSON.stringify(列表)) > 8 * 1024 * 1024) return null;
    const 已见 = new Set();
    const 结果 = [];
    for (const 卡 of 列表) {
        const 姓名 = typeof 卡?.姓名 === 'string' ? 卡.姓名.trim() : '';
        if (!姓名 || 姓名.length > 100 || /[\x00-\x1f\x7f]/.test(姓名) || 已见.has(姓名)) return null;
        已见.add(姓名);
        const 新卡 = { 姓名 };
        for (const k of 字段) {
            if (!Object.hasOwn(卡, k)) continue;
            if (typeof 卡[k] !== 'string' || 卡[k].length > 8192) return null;
            新卡[k] = 卡[k];
        }
        结果.push(新卡);
    }
    return 结果;
}

function 快照(root, 列表) {
    // 活跃名单只记录顺序与姓名，不重复保存人物内容。撤回后不再返回该人，也不删图像。
    const 索引 = path.join(root, '.在场人物.json');
    const 原名单 = 读(索引);
    if (!列表) {
        const 名单 = 原名单 === null ? [] : JSON.parse(原名单);
        if (!Array.isArray(名单) || 名单.length > 1000) throw new Error('名单异常');
        const 结果 = 校验(名单.map((姓名) => {
            const dir = 目录下(root, [安全键(姓名)], false);
            const 卡 = JSON.parse(读(path.join(dir, '人物.json')));
            if (卡?.姓名 !== 姓名) throw new Error('姓名异常');
            return 卡;
        }));
        if (!结果) throw new Error('人物资料异常');
        return 结果;
    }
    const 待写 = [];
    for (const 卡 of 列表) {
        const dir = 目录下(root, [安全键(卡.姓名)], true);
        目录下(dir, ['图像'], true);
        const p = path.join(dir, '人物.json');
        const 旧 = 读(p);
        const 新 = JSON.stringify(卡, null, 2) + '\n';
        if (旧 !== 新) 待写.push({ p, 旧, 新 });
    }
    const 名单 = JSON.stringify(列表.map((x) => x.姓名));
    const 已写 = [];
    try {
        for (const item of 待写) {
            原子写(item.p, item.新);
            已写.push(item);
        }
        if (名单 !== 原名单) 原子写(索引, 名单);
    } catch (err) {
        for (const { p, 旧 } of 已写.reverse()) {
            if (旧 !== null) 原子写(p, 旧);
        }
        throw err;
    }
    return 列表;
}

export function chuLiRenWu(kuoZhan, 参数, 同步) {
    if (!kuoZhan) return 失败(503, '找不到扩展目录，请检查插件安装');
    const 存档 = typeof 参数?.存档 === 'string' ? 参数.存档.trim() : '';
    if (!存档 || 存档.length > 256) return 失败(400, '请先打开有效的聊天存档');
    const 列表 = 同步 ? 校验(参数.人物) : null;
    if (同步 && !列表) return 失败(400, '人物列表超限、姓名重复或字段格式错误，请检查人物卡');
    try {
        const root = 目录下(kuoZhan, [...ZI_DING_LU, '人物', 安全键(存档)], 同步 && 列表.length > 0);
        const 人物 = root ? 快照(root, 列表) : [];
        return { zhuangTai: 200, ti: { ok: true, 人物 } };
    } catch {
        return 失败(500, '人物资料读写失败，请检查自定义世界书的人物目录、文件格式与权限');
    }
}

/**
 * CangKuCunDang.mjs — 万界仓库：当前世界的存档文件夹（位置：服务端插件/wo-de-jiuguan/，由 index.mjs 注册路由）
 *
 * 「当前世界」是临时存盘：按酒馆聊天存档同名加「数据信息」标识建文件夹，存档时把「当前世界」和「世界图鉴」转移进去，
 * 重新加载该聊天时再同步回当前世界；删除聊天时同时删除这个存档；新游戏（新的聊天）当前世界革新（新存档文件夹），
 * 万界背包（万界仓库）不革新。
 *
 * 目录：
 *   插件本体/主面板/万界背包/数据信息/<存档名>数据信息/
 *     当前世界/数据信息.md    说明：哪份聊天、何时同步、来自哪里
 *     当前世界/当前世界.json  玩家背包、NPC 列表、玩家输入属性等（当前世界快照）
 *     当前世界/世界图鉴.json  世界图鉴快照（物品/角色/技能，含已消失标记）
 *     索引.md                目录清单
 * 已存在的目录按数据信息.json 中的存档键匹配，同名聊天冲突时用带哈希的目录。
 *
 *   GET  /savedata/state?存档=…                  → { ok, 文件夹, 有存档, 同步时间, 数量 }
 *   GET  /savedata/list                          → { ok, 存档:[{ 文件夹, 存档, 名称, 同步时间 }] }
 *   POST /savedata/sync { 存档, 名称?, 文件夹? }  → 重新整理：有存档 → 旧存档内容写回「当前世界.json」（返回 内容 给面板用）；没有 → 建空存档
 *   POST /savedata/save { 存档, 名称?, 文件夹?, 当前世界?, 世界图鉴? } → 存档转移：把当前世界 + 世界图鉴写进存档文件夹
 *   POST /savedata/remove { 存档, 文件夹? }       → 删除聊天时同时删除存档
 */
import fs from 'node:fs';
import path from 'node:path';

export const CUN_DANG_LU = ['插件本体', '主面板', '万界背包', '数据信息'];

const okTi = (ti) => ({ zhuangTai: 200, ti: { ok: true, ...ti } });
const cuoTi = (zhuangTai, cuo) => ({ zhuangTai, ti: { ok: false, cuo } });

export class CunDangCuo extends Error {
    constructor(zhuangTai, message) {
        super(message);
        this.zhuangTai = zhuangTai;
    }
}

/* ---------------- 小工具 ---------------- */

function duJson(file, moRen = null) {
    try {
        const j = JSON.parse(fs.readFileSync(file, 'utf8'));
        return j && typeof j === 'object' && !Array.isArray(j) ? j : moRen;
    } catch {
        return moRen;
    }
}

function xieFile(file, text) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const linShi = file + '.tmp-' + process.pid + '-' + Date.now() + '-' + Math.random().toString(16).slice(2);
    fs.writeFileSync(linShi, text, 'utf8');
    for (let i = 0; ; i++) {
        try {
            fs.renameSync(linShi, file);
            return;
        } catch {
            if (i >= 5) {
                try {
                    fs.writeFileSync(file, text, 'utf8');
                } finally {
                    try {
                        fs.unlinkSync(linShi);
                    } catch {
                        /* 忽略 */
                    }
                }
                return;
            }
        }
    }
}

export function xieJson(file, obj) {
    xieFile(file, JSON.stringify(obj, null, 2) + '\n');
}

function shiJianWenZi(ts) {
    const d = new Date(ts || Date.now());
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 名称 → 能当文件夹名的安全名（去非法字符、去结尾的点/空格、处理保留名） */
function anQuanMing(s, n = 80) {
    let t = String(s ?? '')
        .normalize('NFC')
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .replace(/[\\/:*?"<>|]/g, '_')
        .replace(/^\.+/, '')
        .replace(/[. ]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (t.length > n) t = t.slice(0, n).trim();
    if (!t) t = '未命名存档';
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(t)) t = '_' + t;
    return t;
}

/** 存档文件夹名：<聊天存档名>数据信息 */
export function shuJuXinXiMing(ming) {
    const base = anQuanMing(ming || '存档', 60).replace(/数据信息$/, '');
    return anQuanMing(base + '数据信息', 74);
}

/** 路径安全：相对 数据信息/ 的路径，禁止越界 */
function anQuanLu(kuoZhan, xiangDui) {
    const gen = path.join(kuoZhan, ...CUN_DANG_LU);
    const abs = path.resolve(gen, ...String(xiangDui || '').split('/').filter(Boolean));
    const rel = path.relative(gen, abs);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new CunDangCuo(400, '存档路径不合法');
    return abs;
}

/* ---------------- 存档目录 ---------------- */

/**
 * 存档文件夹名（唯一决定路径的字段）：<名称>数据信息
 * 名称 来源优先级：显式 文件夹（<名称>数据信息）/ 名称 / 存档
 */
export function cunDangWenJianJia({ 文件夹, 名称, 存档 } = {}) {
    const wen = String(文件夹 ?? '').trim() || shuJuXinXiMing(String(名称 ?? '').trim() || String(存档 ?? '').trim());
    if (!wen || wen.length > 80 || wen.startsWith('.')) throw new CunDangCuo(400, '存档文件夹名不合法');
    return anQuanMing(wen.endsWith('数据信息') ? wen : wen + '数据信息', 80);
}

/** 一份聊天存档的目录：<数据信息>/<存档文件夹>/ */
export function cunDangMuLu(kuoZhan, xinXi = {}) {
    let wen = cunDangWenJianJia(xinXi);
    // 同名聊天可能属于不同角色。优先复用匹配的旧目录，冲突时使用带身份哈希的目录。
    const key = String(xinXi?.存档 || '').trim();
    if (key && /-[0-9a-f]{8}$/i.test(key)) {
        const byKey = cunDangWenJianJia({ 存档: key });
        const owner = name => duJson(path.join(anQuanLu(kuoZhan, name), '数据信息.json'), {})?.存档;
        const short = cunDangWenJianJia({ 名称: key.slice(0, -9) });
        const named = xinXi.名称 ? cunDangWenJianJia({ 名称: String(xinXi.名称).replace(/\s/g, '_') }) : short;
        let match = [...new Set([byKey, named, short, wen])].find(name => owner(name) === key);
        // 键只保留前 40 字。旧目录可能用了完整长名，缺名称时按元数据找回。
        if (!match && key.length >= 49 && !xinXi.名称) {
            match = cunDangLie(kuoZhan).find(x => x.存档 === key)?.文件夹;
        }
        // 未署名的旧目录不能当作新聊天的数据。优先沿用同一键已经登记过的目录。
        if (match) wen = match;
        else {
            wen = fs.existsSync(anQuanLu(kuoZhan, named)) ? byKey : named;
            if (fs.existsSync(anQuanLu(kuoZhan, wen))) throw new CunDangCuo(409, '已有未确认归属的同名目录，请检查存档');
        }
    }
    const mu = anQuanLu(kuoZhan, wen);
    return { 根: path.join(kuoZhan, ...CUN_DANG_LU), 文件夹: wen, 存档: String(xinXi?.存档 ?? '').trim() || wen, mu };
}

/** 当前世界快照文件路径（TuJian.mjs 的 /world 也用它，保证两边指同一处） */
export function cunDangQianShiJieLu(kuoZhan, xinXi = {}) {
    return path.join(cunDangMuLu(kuoZhan, xinXi).mu, '当前世界.json');
}

/** 世界图鉴快照文件路径 */
export function cunDangTuJianLu(kuoZhan, xinXi = {}) {
    return path.join(cunDangMuLu(kuoZhan, xinXi).mu, '世界图鉴.json');
}

function duCunDang(cunMu) {
    const shuJu = path.join(cunMu.mu, '当前世界.json');
    const tuJian = path.join(cunMu.mu, '世界图鉴.json');
    const meta = path.join(cunMu.mu, '数据信息.json');
    if (!fs.existsSync(shuJu) && !fs.existsSync(tuJian) && !fs.existsSync(meta)) return null;
    return {
        存档: cunMu.存档,
        文件夹: cunMu.文件夹,
        名称: (duJson(meta) || {}).名称 || '',
        同步时间: Number((duJson(meta) || {}).同步时间) || 0,
        当前世界: duJson(shuJu, null),
        世界图鉴: duJson(tuJian, null),
    };
}

/* ---------------- 对外 ---------------- */

export function cunDangZhuangTai(kuoZhan, xinXi) {
    const cunMu = cunDangMuLu(kuoZhan, xinXi || {});
    const d = duCunDang(cunMu);
    const tujian = d?.世界图鉴 || null;
    return {
        文件夹: cunMu.文件夹,
        存档: cunMu.存档,
        有存档: !!d,
        同步时间: d?.同步时间 || 0,
        名称: d?.名称 || '',
        数量: {
            物品: Array.isArray(tujian?.物品) ? tujian.物品.length : 0,
            角色: Array.isArray(tujian?.角色) ? tujian.角色.length : 0,
            技能: Array.isArray(tujian?.技能) ? tujian.技能.length : 0,
            NPC: Array.isArray(d?.当前世界?.NPC) ? d.当前世界.NPC.length : 0,
        },
    };
}

export function cunDangLie(kuoZhan) {
    const gen = path.join(kuoZhan, ...CUN_DANG_LU);
    const out = [];
    if (!fs.existsSync(gen)) return out;
    for (const d of fs.readdirSync(gen, { withFileTypes: true })) {
        if (!d.isDirectory() || d.name.startsWith('.')) continue;
        const dirA = path.join(gen, d.name);
        const qianShi = path.join(dirA, '当前世界.json');
        const meta = duJson(path.join(dirA, '数据信息.json'), {});
        if (!fs.existsSync(qianShi) && !fs.existsSync(path.join(dirA, '数据信息.json'))) continue;
        out.push({ 文件夹: d.name, 存档: meta.存档 || d.name, 名称: meta.名称 || '', 同步时间: Number(meta.同步时间) || 0 });
    }
    out.sort((a, b) => b.同步时间 - a.同步时间);
    return out;
}

/** 重新整理：读存档文件夹 → 返回内容（给面板同步回「当前世界」）；没有存档 → 建一个空存档 */
export function cunDangZhengLi(kuoZhan, xinXi = {}) {
    const cunMu = cunDangMuLu(kuoZhan, xinXi);
    const d = duCunDang(cunMu);
    const now = Date.now();
    if (!d) {
        // 新游戏：当前世界革新（新存档文件夹，空的）；万界背包（万界仓库）不动
        const kong = { 存档: cunMu.存档, 文件夹: cunMu.文件夹, 名称: xinXi.名称 || '', 同步时间: now, 当前世界: { 玩家背包: [], NPC: [], 属性: {} }, 世界图鉴: { 物品: [], 角色: [], 技能: [] } };
        xieCunDang(cunMu, kong);
        return { 有存档: false, 新建: true, ...kong };
    }
    return { 有存档: true, 新建: false, ...d };
}

/** 存档转移：把当前世界 + 世界图鉴写进存档文件夹 */
export function cunDangBaoCun(kuoZhan, xinXi = {}) {
    const cunMu = cunDangMuLu(kuoZhan, xinXi);
    const payload = {
        存档: cunMu.存档,
        文件夹: cunMu.文件夹,
        名称: xinXi.名称 || '',
        同步时间: Date.now(),
        当前世界: xinXi.当前世界 && typeof xinXi.当前世界 === 'object' ? xinXi.当前世界 : { 玩家背包: [], NPC: [], 属性: {} },
        世界图鉴: xinXi.世界图鉴 && typeof xinXi.世界图鉴 === 'object' ? xinXi.世界图鉴 : { 物品: [], 角色: [], 技能: [] },
    };
    // 手动快照的浏览器读取可能比投放/修改早。已有的当前世界由实时写入接口管理。
    const world = path.join(cunMu.mu, '当前世界.json');
    if (fs.existsSync(world)) {
        const meta = path.join(cunMu.mu, '数据信息.json');
        const old = duJson(meta);
        if (!old || old.存档 !== cunMu.存档) throw new CunDangCuo(409, '存档归属不匹配');
        if (xinXi.世界图鉴 && typeof xinXi.世界图鉴 === 'object') {
            xieJson(path.join(cunMu.mu, '世界图鉴.json'), payload.世界图鉴);
        }
        xieJson(meta, { ...old, 同步时间: payload.同步时间 });
    } else xieCunDang(cunMu, payload);
    return { 文件夹: cunMu.文件夹, 存档: cunMu.存档, 同步时间: payload.同步时间 };
}

function xieCunDang(cunMu, d) {
    const now = d.同步时间 || Date.now();
    xieJson(path.join(cunMu.mu, '数据信息.json'), { 存档: cunMu.存档, 文件夹: cunMu.文件夹, 名称: d.名称 || '', 同步时间: now });
    xieJson(path.join(cunMu.mu, '当前世界.json'), d.当前世界 || { 玩家背包: [], NPC: [], 属性: {} });
    xieJson(path.join(cunMu.mu, '世界图鉴.json'), d.世界图鉴 || { 物品: [], 角色: [], 技能: [] });
    xieFile(
        path.join(cunMu.mu, '数据信息.md'),
        [
            `# 数据信息：${d.名称 || cunMu.存档}`,
            '',
            `- 聊天存档：${cunMu.存档}`,
            `- 存档文件夹：${cunMu.文件夹}`,
            `- 同步时间：${shiJianWenZi(now)}`,
            `- 内容：当前世界.json（玩家/NPC 背包）、世界图鉴.json（图鉴快照）`,
            '',
            '> 这是「万界背包」给当前聊天存档做的临时存盘；重新加载这份聊天时会同步回当前世界。',
            '> 删除聊天时这份存档会一并删除；新开聊天（新游戏）会新建一份，不会动「万界仓库」。',
            '',
        ].join('\n')
    );
    xieFile(
        path.join(cunMu.mu, '索引.md'),
        ['# 索引', '', '- [数据信息.md](数据信息.md)', '- [当前世界.json](当前世界.json)', '- [世界图鉴.json](世界图鉴.json)', '- [数据信息.json](数据信息.json)', ''].join('\n')
    );
}

/**
 * 定位「当前世界.json」：读写两边用的文件夹名要一致。
 * 候选顺序：文件夹（<名称>数据信息）> 名称 > 存档（存档标识 jian）；优先返回已存在的那一个。
 * （旧代码有的地方只传 存档，有的地方传 名称 → 这里统一兼容，不再各读各的文件夹）
 */
export function dingWeiDangQianShiJie(kuoZhan, xinXi = {}) {
    if (/-[0-9a-f]{8}$/i.test(String(xinXi.存档 || ''))) {
        const p = cunDangQianShiJieLu(kuoZhan, xinXi);
        return { 路径: p, 存在: fs.existsSync(p) };
    }
    const 候选 = [];
    if (xinXi?.文件夹) 候选.push({ 文件夹: xinXi.文件夹 });
    if (xinXi?.名称) 候选.push({ 名称: xinXi.名称 });
    // 存档标识 = <聊天名安全化>-<hash8> → 能推回真实的存档文件夹（<聊天名>数据信息）
    const 存 = String(xinXi?.存档 || '').trim();
    if (存) {
        const m = 存.match(/^(.*)-[0-9a-f]{8}$/i);
        if (m && m[1]) 候选.push({ 名称: m[1] });
        候选.push({ 存档: 存 });
    }
    if (!候选.length) return { 路径: '', 存在: false };
    let 首 = '';
    for (const x of 候选) {
        const p = cunDangQianShiJieLu(kuoZhan, { ...x, 存档: 存 });
        if (!首) 首 = p;
        if (fs.existsSync(p)) return { 路径: p, 存在: true };
    }
    return { 路径: 首, 存在: false };
}

function shiPuTongDuiXiang(v) {
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

function zhengLiWuPin(x) {
    if (typeof x === 'string') {
        const ming = x.trim();
        return ming ? { 名称: ming, 数量: 1, 分类: '', 简介: '' } : null;
    }
    if (!x || typeof x !== 'object') return null;
    const ming = String(x.名称 ?? x.名字 ?? '').trim();
    if (!ming) return null;
    let out;
    try {
        out = JSON.parse(JSON.stringify(x));
    } catch {
        out = {};
    }
    out.名称 = ming;
    out.数量 = Math.max(0, Math.floor(Number(x.数量 ?? 1) || 0));
    out.分类 = String(x.分类 ?? '');
    out.简介 = String(x.简介 ?? x.描述 ?? '');
    return out;
}

function zhengLiNPC(x) {
    if (!x || typeof x !== 'object') return null;
    let out;
    try {
        out = JSON.parse(JSON.stringify(x));
    } catch {
        out = {};
    }
    const ming = String(x.名称 ?? x.名字 ?? '').trim();
    if (!ming) return null;
    out.名称 = ming;
    out.物品 = (Array.isArray(x.物品) ? x.物品 : []).map(zhengLiWuPin).filter(Boolean);
    if (x.属性 !== undefined) out.属性 = shiPuTongDuiXiang(x.属性);
    return out;
}

/** 规范化「当前世界」：玩家背包 / NPC / 属性 / 标记 / 解锁（未知字段保留，脏数据清掉） */
export function zhengLiDangQianShiJie(原) {
    const j = 原 && typeof 原 === 'object' && !Array.isArray(原) ? 原 : {};
    let 净;
    try {
        净 = JSON.parse(JSON.stringify(j));
    } catch {
        净 = {};
    }
    净.玩家背包 = (Array.isArray(j.玩家背包) ? j.玩家背包 : []).map(zhengLiWuPin).filter(Boolean);
    净.NPC = (Array.isArray(j.NPC) ? j.NPC : []).map(zhengLiNPC).filter(Boolean);
    净.属性 = shiPuTongDuiXiang(j.属性);
    净.标记 = shiPuTongDuiXiang(j.标记);
    净.解锁 = [...new Set((Array.isArray(j.解锁) ? j.解锁 : []).map((x) => String(x ?? '').trim()).filter(Boolean))];
    return 净;
}

/** 写「当前世界.json」（工具 / 面板写回当前世界：玩家背包、NPC、属性、标记、解锁） */
export function xieCunDangQianShiJie(kuoZhan, xinXi = {}, 当前世界 = {}) {
    const { 路径, 存在 } = dingWeiDangQianShiJie(kuoZhan, xinXi);
    if (!路径) throw new CunDangCuo(400, '没有存档信息，无法写入当前世界');
    const 净 = zhengLiDangQianShiJie(当前世界);
    const cunMu = cunDangMuLu(kuoZhan, xinXi);
    xieJson(路径, 净);
    const mu = path.dirname(路径);
    const metaFile = path.join(mu, '数据信息.json');
    const 旧 = duJson(metaFile, {}) || {};
    xieJson(metaFile, {
        存档: 旧.存档 || cunMu.存档,
        文件夹: 旧.文件夹 || cunMu.文件夹,
        名称: 旧.名称 || xinXi.名称 || '',
        同步时间: Date.now(),
    });
    const md = path.join(mu, '数据信息.md');
    if (!fs.existsSync(md)) {
        xieFile(
            md,
            [
                `# 数据信息：${旧.名称 || xinXi.名称 || cunMu.存档}`,
                '',
                `- 聊天存档：${旧.存档 || cunMu.存档}`,
                `- 存档文件夹：${旧.文件夹 || cunMu.文件夹}`,
                `- 同步时间：${shiJianWenZi(Date.now())}`,
                '- 内容：当前世界.json（玩家/NPC 背包）、世界图鉴.json（图鉴快照）',
                '',
            ].join('\n')
        );
    }
    return { 文件夹: 旧.文件夹 || cunMu.文件夹, 存档: 旧.存档 || cunMu.存档, 当前世界: 净, 新建: !存在 };
}

export function cunDangShanChu(kuoZhan, xinXi = {}) {
    // CHAT_DELETED 只有显示名。同名聊天无法判断删除的是哪一份，保留两份。
    if (!xinXi.存档 && xinXi.名称 && cunDangLie(kuoZhan).filter(x => x.名称 === xinXi.名称).length > 1) {
        throw new CunDangCuo(409, '存在同名聊天，已保留存档');
    }
    const cunMu = cunDangMuLu(kuoZhan, xinXi);
    if (!fs.existsSync(cunMu.mu)) return { yiShan: false };
    fs.rmSync(cunMu.mu, { recursive: true, force: true });
    return { yiShan: true };
}
/* ---------------- 路由（/savedata/*） ---------------- */

export function chuLiCangKuCunDang({ fangFa = 'GET', lu = '/', canShu = {}, shuJu = {}, kuoZhan } = {}) {
    const fang = String(fangFa || 'GET').toUpperCase();
    const luJing = String(lu || '/');
    if (!kuoZhan) return cuoTi(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');
    try {
        if (luJing === '/state' && fang === 'GET') {
            return okTi(cunDangZhuangTai(kuoZhan, { 存档: canShu?.存档, 名称: canShu?.名称, 文件夹: canShu?.文件夹 }));
        }
        if (luJing === '/list' && fang === 'GET') return okTi({ 存档: cunDangLie(kuoZhan) });
        if (luJing === '/sync' && fang === 'POST') return okTi(cunDangZhengLi(kuoZhan, shuJu || {}));
        if (luJing === '/save' && fang === 'POST') return okTi(cunDangBaoCun(kuoZhan, shuJu || {}));
        if (luJing === '/remove' && fang === 'POST') return okTi(cunDangShanChu(kuoZhan, shuJu || {}));
        return cuoTi(404, '存档接口不存在：' + fang + ' ' + luJing);
    } catch (err) {
        if (err && typeof err.zhuangTai === 'number') return cuoTi(err.zhuangTai, err.message);
        return cuoTi(500, '存档读写失败：' + String(err?.message || err));
    }
}

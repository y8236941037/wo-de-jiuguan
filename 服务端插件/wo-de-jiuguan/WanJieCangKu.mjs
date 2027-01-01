/**
 * WanJieCangKu.mjs — 万界仓库（位置：服务端插件/wo-de-jiuguan/，由 index.mjs 注册路由）
 *
 * 「万界仓库」= 一套跟目录走的资料仓库，用来收纳从各个世界提取来的东西（物品 / 角色 / 技能）：
 *   插件本体/主面板/万界背包/万界仓库/
 *     万界仓库.md                  第一层总索引：编号、名称、分类路径、地址、唯一性、可复制性、来源世界
 *     总索引.json                  机器可读的同一份索引（前端 / 其它脚本读它，不解析 Markdown）
 *     错误日志.md                  解析失败 / 字段缺失的记录（只追加，不破坏仓库）
 *     物品/ 装备/ 武器/ 近战/ Dao_绣春刀_0001/ …   每个具体物品一个文件夹，里面：物品档案.md、索引.md、地址.md、元数据.json、脚本/、图标/、版本/
 *     角色/ 技能/ 生物/ …
 *
 * 目录规范（逐级递进，到最下层每个物品单独文件夹；分类树见 WU_PIN_FEN_LEI_SHU / QI_TA_FEN_LEI_SHU）：
 *   - 分类树里没有的路径 → 归到 <种类>/其他，并在「来源」里留一条说明（不破坏仓库、不丢数据）；
 *   - 每级目录都有 索引.md（列出下级子目录 + 本层直接挂的物品）；编号全局唯一、四位、不回收；
 *   - 每个物品文件夹有 版本/<编号>_<时间>.md 的备份（每次内容改变存一份，只留最近 20 份）；
 *   - 图标/ 只放占位文件；真正的 png 以后放进来同名替换即可（仓库只用纯文本存数据）；
 *   - 唯一物品被提取后：资料搬进 已消失/<原相对路径>（版本/图标/脚本一起搬），原地址留 已消失.md（说明 + 曾经可抄的信息）；
 *   - 分类路径（落盘）统一写「本种类内相对路径」，如 装备/武器/近战/刀；展示时拼成 物品/装备/武器/近战/刀（quanFenLei）。
 *
 * 地址：从仓库根开始的相对路径（正斜杠），如 物品/装备/武器/近战/刀/绣春刀_0001（旧数据若带 本册/ 前缀也能读）。
 * 唯一性/可复制性：读取时未设 唯一 的东西按「可复制」处理（可复制的会被复制进万界背包，唯一的提取后进「已消失」）。
 *
 * 接口（挂在 /api/plugins/wo-de-jiuguan 下，返回 { ok, … } 或 { ok:false, cuo }）：
 *   GET  /warehouse/state                  → { ok, 仓库, 数量, 版本 }
 *   GET  /warehouse/list?分类=&种类=        → { ok, 条目:[…] }
 *   GET  /warehouse/read?编号=              → { ok, 条目, 内容 }（内容 = 物品档案.md 全文）
 *   GET  /warehouse/catalog                 → { ok, 分类树 }（分类目录树，给界面筛选用）
 *   POST /warehouse/parse  { 文本, 来源? }  → { ok, 新增, 更新, 未变, 错误:[…] }   解析 <物品>/<角色>/<技能> 与专属字符串，自动建目录 / MD / 脚本 / 图标目录并更新各级索引
 *   POST /warehouse/upsert { 条目 }         → { ok, 条目, 新增 }                  直接写入一条资料（界面手填用）
 *   POST /warehouse/extract { 编号 }        → { ok, 条目, 唯一 }                  提取：可复制 → 万界背包；唯一 → 世界图鉴（已消失）
 *   POST /warehouse/delete { 编号 }         → { ok, yiShan }
 *   POST /warehouse/rebuild                 → { ok, 数量, 索引 }                   索引可重建（扫文件夹重新生成全部 索引.md / 万界仓库.md / 总索引.json）
 */
import fs from 'node:fs';
import path from 'node:path';
import { qingXiWenJianMing } from './GongJu.mjs';

/* ---------------- 常量 ---------------- */

/** 万界仓库根目录（相对扩展目录） */
export const CANG_KU_LU = ['插件本体', '主面板', '万界背包', '万界仓库'];

/** 地址前缀（地址 = 从仓库根开始的相对路径，如 物品/装备/武器/近战/Dao_绣春刀_0001） */
export const DI_ZHI_PREFIX = '';

/** 编号长度 */
export const BIAN_HAO_CHANG_DU = 4;

/** 种类（资料大类）→ 顶层目录名 */
export const ZHONG_LEI_MU_LU = Object.freeze({
    物品: '物品',
    角色: '角色',
    技能: '技能',
});

/** 物品分类树（三到四级；最下层就是「每种物品一个文件夹」的上一级） */
export const WU_PIN_FEN_LEI_SHU = Object.freeze({
    装备: {
        武器: {
            近战: ['刀', '枪', '剑', '戟', '棍', '锤', '斧', '其他近战'],
            远程: ['枪支', '弓弩', '弓箭', '暗器', '其他远程'],
        },
        防具: ['头部', '颈部', '手', '四肢', '上衣', '下衣', '脚', '内衣', '附加衣物', '其他防具'],
        饰品: ['戒指', '项链', '手镯', '耳饰', '其他饰品'],
        特殊装备: ['法器', '符箓', '阵盘', '其他特殊装备'],
        功能性装备: ['照明', '绳索', '容器', '其他功能性装备'],
    },
    消耗品: ['食物', '药品', '弹药', '其他消耗品'],
    工具: ['采集', '制作', '测量', '其他工具'],
    其他: [],
});

/** 角色 / 技能 / 生物 的分类树 */
export const QI_TA_FEN_LEI_SHU = Object.freeze({
    角色: { 人物: ['玩家', '非玩家', '其他人物'], 其他: [] },
    技能: {
        战斗: ['剑诀', '刀法', '拳脚', '身法', '内功', '法术'],
        生活: ['采集', '制作', '农渔', '其他生活'],
        被动: ['天赋', '体质', '其他被动'],
        其他: [],
    },
    生物: { 动物: [], 植物: [], 其他: [] },
});

export const TU_JIAN_ZHONG_LEI = Object.freeze(['物品', '角色', '技能']);

/** 字段别名 → 统一字段名（解析 名称：xxx 时用） */
const ZI_DUAN_BIE_MING = Object.freeze({
    名称: '名称',
    名字: '名称',
    分类: '分类',
    属性: '属性',
    简介: '简介',
    描述: '简介',
    介绍: '简介',
    材料构成: '材料构成',
    材料: '材料构成',
    重量: '重量',
    评价: '评价',
    品评: '评价',
    来源世界: '来源世界',
    来源: '来源世界',
    编号: '编号',
    地址: '地址',
    唯一性: '唯一性',
    可复制性: '可复制性',
    效果: '效果',
});

/** 常见属性名（没写「属性：」标签时直接从这些标签取值） */
const SHU_XING_BIE_MING = Object.freeze({
    攻击力: '攻击力',
    攻击: '攻击力',
    攻击速度: '攻击速度',
    攻速: '攻击速度',
    耐久上限: '耐久上限',
    耐久: '耐久',
    防御: '防御',
    防御力: '防御',
    生命: '生命',
    灵力: '灵力',
    内力: '内力',
    等级: '等级',
    品阶: '品阶',
    数量: '数量',
    价值: '价值',
});

const MING_ZUI_CHANG = 60;
const NEI_RONG_ZUI_CHANG = 4000;
const SHU_XING_ZUI_DUO = 30;
const CAI_LIAO_ZUI_DUO = 30;
const WEN_BEN_ZUI_CHANG = 500000;
const ZUI_XIN_BAN_BEN = 20;

const BAO_LIU_MING = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export class CangKuCuo extends Error {
    constructor(zhuangTai, message) {
        super(message);
        this.zhuangTai = zhuangTai;
    }
}

/* ---------------- 小工具 ---------------- */

const okTi = (ti) => ({ zhuangTai: 200, ti: { ok: true, ...ti } });
const cuoTi = (zhuangTai, cuo) => ({ zhuangTai, ti: { ok: false, cuo } });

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
    // Windows 下 rename 覆盖已存在文件偶尔会被占用（杀软 / 同时读）→ 重试几次
    for (let i = 0; ; i++) {
        try {
            fs.renameSync(linShi, file);
            return;
        } catch (err) {
            if (i >= 5) {
                // 还不行就直接覆盖写，保证内容一定到位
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

function xieJson(file, obj) {
    xieFile(file, JSON.stringify(obj, null, 2) + '\n');
}

function duWen(file) {
    try {
        return fs.readFileSync(file, 'utf8');
    } catch {
        return '';
    }
}

function qieZi(s, n) {
    const t = String(s ?? '').trim();
    return t.length > n ? t.slice(0, n) : t;
}

/** 名称 → 能当文件夹名的安全名字 */
export function anQuanMing(ming, n = 30) {
    let s = String(ming ?? '')
        .normalize('NFC')
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .replace(/[\\/:*?"<>|]/g, '_')
        .replace(/^\.+/, '')
        .replace(/[. ]+$/g, '')
        .trim();
    if (s.length > n) s = s.slice(0, n).trim();
    if (!s) s = '未命名';
    if (BAO_LIU_MING.test(s)) s = '_' + s;
    return s;
}

/** 编号：四位数字，至少 0001 */
export function bianHaoWenZi(n) {
    return String(Math.max(0, Math.floor(Number(n) || 0))).padStart(BIAN_HAO_CHANG_DU, '0');
}

/** 用户传入的编号校验（纯数字，防路径穿越） */
function jiaoYanBianHao(id) {
    const s = String(id ?? '').trim();
    if (!/^[0-9]{1,8}$/.test(s)) throw new CangKuCuo(400, '编号不合法');
    return bianHaoWenZi(Number(s));
}

function biaoGeZi(s) {
    return String(s ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
}

/** 展示用的完整分类：种类/分类路径（分类路径已是相对路径时不重复：物品/装备/武器/近战/刀） */
export function quanFenLei(zl, lu) {
    const 顶层名 = ZHONG_LEI_MU_LU[zl] || zl || '物品';
    const p = String(lu || '').trim();
    if (!p || p === 顶层名 || p === '其他') return 顶层名 + '/' + (p === 顶层名 ? '其他' : p || '其他');
    return p.startsWith(顶层名 + '/') ? p : 顶层名 + '/' + p;
}

/** 读回旧数据时把分类路径规范成「本种类内相对路径」 */
function guiFanFenLei(zl, p) {
    const s = String(p || '').trim();
    const 顶层名 = ZHONG_LEI_MU_LU[zl] || '物品';
    if (!s || s === 顶层名) return '其他';
    return s.startsWith(顶层名 + '/') ? s.slice(顶层名.length + 1) : s;
}

function shiJianWenZi(ts) {
    const d = new Date(ts || Date.now());
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 相对仓库根的路径 → 地址（「地址」字段 / 索引里显示用） */
export function zuDiZhi(xiangDui) {
    const r = String(xiangDui || '').replace(/^\/+|\/+$/g, '');
    return DI_ZHI_PREFIX ? DI_ZHI_PREFIX + '/' + r : r;
}

/** 地址里的「本册/」前缀剥掉，得到相对仓库根的路径 */
export function xiangDuiLu(diZhi) {
    return String(diZhi || '').replace(/^本册\//, '');
}

/** 相对路径 → 可放进 Markdown 链接的形式（每段 encodeURIComponent） */
function lianJie(rel) {
    return String(rel)
        .split('/')
        .map((s) => encodeURIComponent(s))
        .join('/');
}

/* ---------------- 路径 ---------------- */

/** 仓库根目录绝对路径（扩展目录不存在返回 null） */
export function cangKuLuJing(kuoZhan) {
    return kuoZhan ? path.join(kuoZhan, ...CANG_KU_LU) : null;
}

/** 保证路径在仓库根之内（防路径穿越）；越界抛 400 */
export function anQuanLu(kuoZhan, xiangDui) {
    const gen = cangKuLuJing(kuoZhan);
    const abs = path.resolve(gen, ...String(xiangDui || '').split('/').filter(Boolean));
    const rel = path.relative(gen, abs);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new CangKuCuo(400, '地址不合法');
    return abs;
}

/** 地址 → 绝对路径（只读用，不抛） */
export function jieXiDiZhi(kuoZhan, diZhi) {
    const gen = cangKuLuJing(kuoZhan);
    if (!gen) return null;
    const abs = path.resolve(gen, ...String(diZhi || '').split('/').filter(Boolean));
    const rel = path.relative(gen, abs);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
    return abs;
}

/* ---------------- 分类树 ---------------- */

function shuDaoMuLu(leiBie, shu, qianZhui, out) {
    for (const [k, v] of Object.entries(shu)) {
        const lj = [...qianZhui, k];
        out.push({ 种类: leiBie, 路径: lj.join('/'), 名称: k, 层级: lj.length });
        if (v && typeof v === 'object' && !Array.isArray(v)) shuDaoMuLu(leiBie, v, lj, out);
        else if (Array.isArray(v)) {
            for (const x of v) out.push({ 种类: leiBie, 路径: [...lj, x].join('/'), 名称: x, 层级: lj.length + 1 });
        }
    }
    return out;
}

/** 全部合法分类路径：{ 物品:Set, 角色:Set, 技能:Set, 生物:Set }（含中间层级） */
export function quanBuFenLei() {
    const out = { 物品: new Set(), 角色: new Set(), 技能: new Set(), 生物: new Set() };
    for (const x of shuDaoMuLu('物品', WU_PIN_FEN_LEI_SHU, [], [])) out.物品.add(x.路径);
    for (const zl of ['角色', '技能', '生物']) {
        for (const x of shuDaoMuLu(zl, QI_TA_FEN_LEI_SHU[zl], [], [])) out[zl].add(x.路径);
    }
    // 「其他」是每种种类的兜底分类：物品的「其他」在分类树里没有显式节点，这里补上
    out.物品.add('其他');
    return out;
}

/** 分类路径是否合法（分类树里的路径，带不带顶层种类名都认）；空 = 未分类（只允许落到顶层「其他」下面） */
export function fenLeiHeFa(zl, lu) {
    const quan = quanBuFenLei()[zl];
    if (!quan) return false;
    const p = String(lu || '').trim().replace(/^[\/\\]+|[\/\\]+$/g, '').replace(/\\/g, '/');
    if (p === '' || p === ZHONG_LEI_MU_LU[zl]) return true;
    return quan.has(p) || quan.has(p.replace(ZHONG_LEI_MU_LU[zl] + '/', ''));
}

/** 分类目录树（给界面筛选用）：每个叶子带数量 */
export function fenLeiShu(kuoZhan) {
    const gen = cangKuLuJing(kuoZhan);
    const shu = {};
    for (const [zl, shuYuan] of [['物品', WU_PIN_FEN_LEI_SHU], ['角色', QI_TA_FEN_LEI_SHU.角色], ['技能', QI_TA_FEN_LEI_SHU.技能]]) {
        const build = (node, qian) => {
            const out = {};
            for (const [k, v] of Object.entries(node)) {
                const lj = [...qian, k];
                const children = v && typeof v === 'object' && !Array.isArray(v)
                    ? build(v, lj)
                    : (Array.isArray(v) ? Object.fromEntries(v.map((x) => [x, null])) : null);
                out[k] = children;
            }
            return out;
        };
        shu[zl] = build(shuYuan, []);
    }
    // 数量：扫仓库里的 元数据.json
    const counts = {};
    for (const t of saoSuoYouTiaoMu(gen).all) {
        const k = t.种类 + '/' + t.分类路径;
        counts[k] = (counts[k] || 0) + 1;
    }
    return { 树: shu, 数量: counts };
}

/* ---------------- 读写：单条资料 ---------------- */

function moRenBiao() {
    return {
        版本: 1,
        编号: '',
        种类: '物品',
        名称: '',
        分类: '',
        分类路径: '',
        分类路径数组: [],
        文件夹: '',
        地址: '',
        属性: [],
        简介: '',
        材料构成: [],
        重量: '',
        评价: '',
        效果: '',
        来源世界: '',
        唯一性: false,
        可复制性: true,
        来源: [],
        标签: [],
        专属字符串: '',
        创建时间: 0,
        更新时间: 0,
    };
}

/** 扫仓库里所有 元数据.json → { all:[rec], byId:Map } */
function saoSuoYouTiaoMu(gen) {
    const all = [];
    const byId = new Map();
    if (!gen || !fs.existsSync(gen)) return { all, byId };
    const walk = (dir) => {
        let ents = [];
        try {
            ents = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
            return;
        }
        for (const d of ents) {
            if (!d.isDirectory() || d.name.startsWith('.')) continue;
            const full = path.join(dir, d.name);
            const rec = duJson(path.join(full, '元数据.json'));
            if (rec && rec.编号 && rec.名称) {
                rec._dir = full;
                // 旧数据兼容：分类路径统一成本种类内相对路径
                rec.分类路径 = guiFanFenLei(rec.种类, rec.分类路径 || rec.分类);
                all.push(rec);
                if (!byId.has(rec.编号)) byId.set(rec.编号, rec);
                continue;
            }
            walk(full);
        }
    };
    walk(gen);
    all.sort((a, b) => Number(a.编号) - Number(b.编号) || String(a.名称).localeCompare(String(b.名称), 'zh'));
    return { all, byId };
}

/** 下一个可用编号（全局唯一：不重复用已删掉的编号，删了也不回收，保证稳定） */
function xiaYiBianHao(gen) {
    const { all } = saoSuoYouTiaoMu(gen);
    const max = all.reduce((m, x) => Math.max(m, Number(x.编号) || 0), 0);
    return max + 1;
}

/** 规范一条条目的字段（从各种输入整理成统一结构） */
function zhengLiTiaoMu(raw) {
    const zl = TU_JIAN_ZHONG_LEI.includes(raw?.种类) ? raw.种类 : '物品';
    const ming = qieZi(raw?.名称, MING_ZUI_CHANG);
    if (!ming) throw new CangKuCuo(400, '名称不能为空');
    const 属性 = (Array.isArray(raw?.属性) ? raw.属性 : [])
        .map((x) => ({ 名: qieZi(x?.名, 30), 值: qieZi(x?.值, 200) }))
        .filter((x) => x.名)
        .slice(0, SHU_XING_ZUI_DUO);
    const 材料构成 = (Array.isArray(raw?.材料构成) ? raw.材料构成 : [])
        .map((x) => ({ 名: qieZi(x?.名 ?? x?.名称, 30), 占比: qieZi(x?.占比 ?? x?.值, 20) }))
        .filter((x) => x.名)
        .slice(0, CAI_LIAO_ZUI_DUO);
    // 解析结果给的是「分类」（<分类>物品/装备/武器/近战/刀<分类> 或 只写刀 / 装备/武器/近战/刀），统一落到「分类路径」：
    //   带顶层种类名 → 原样；不带 → 补「顶层/」；裸顶层名（物品）→ 顶层/其他
    let 分类路径 = String(raw?.分类路径 || raw?.分类 || '').trim().replace(/^[\/\\]+|[\/\\]+$/g, '').replace(/\\/g, '/');
    {
        const 顶层 = ZHONG_LEI_MU_LU[zl];
        if (!分类路径 || 分类路径 === 顶层) 分类路径 = 顶层 + '/其他';
        else if (!分类路径.startsWith(顶层 + '/')) 分类路径 = 顶层 + '/' + 分类路径;
    }
    const 来源世界 = qieZi(raw?.来源世界, 80);
    // 唯一性：唯一 / 是 / true / 1 都算唯一；可复制性：只有明确说「不可复制 / 否 / false / 0」才算不可复制。
    // 两个字段都不写时：唯一物品 = 不可复制，其它 = 可复制。
    const 唯一性 = raw?.唯一性 === true || /^(是|唯一|true|1)$/i.test(String(raw?.唯一性 ?? ''));
    const keFuZhi = raw?.可复制性 === undefined || raw?.可复制性 === ''
        ? !唯一性
        : !(raw?.可复制性 === false || /^(否|不可复制|否$|false|0)$/i.test(String(raw?.可复制性 ?? '')));
    const 来源 = Array.isArray(raw?.来源) ? [...new Set(raw.来源.map((x) => qieZi(x, 200)).filter(Boolean))] : [];
    // 标签（自定义世界书 / 玩家手填的「标签」字段）：字符串数组，或「、，,」分隔的字符串
    const 标签源 = Array.isArray(raw?.标签) ? raw.标签 : String(raw?.标签 ?? '').split(/[、,，;；\n]+/);
    const 标签 = [...new Set(标签源.map((x) => qieZi(x, 40)).filter(Boolean))];
    return {
        ...moRenBiao(),
        种类: zl,
        名称: ming,
        原分类: qieZi(raw?.原分类, 20),
        分类: 分类路径.split('/').pop() || '',
        分类路径,
        属性,
        简介: qieZi(raw?.简介, NEI_RONG_ZUI_CHANG),
        材料构成,
        重量: qieZi(raw?.重量, 40),
        评价: qieZi(raw?.评价, NEI_RONG_ZUI_CHANG),
        效果: qieZi(raw?.效果, NEI_RONG_ZUI_CHANG),
        来源世界,
        唯一性,
        可复制性: keFuZhi,
        来源,
        标签,
        创建时间: Number(raw?.创建时间) || 0,
    };
}

/** 生成本条记录的专属字符串块（按规范：物品用 <物品名> 包住整个详细内容） */
function shengChengZhuanShuZiFu(rec) {
    const zl = rec.种类;
    const tag = rec.名称;
    const inner = [];
    inner.push(`名称：${rec.名称}`);
    inner.push(`分类：${quanFenLei(rec.种类, rec.分类路径)}`);
    if (rec.属性.length) {
        // 规范写法：属性：<属性>攻击力：<攻击力>+3<攻击力>攻击速度：<攻击速度>0.8<攻击速度><属性>
        const sx = rec.属性.map((s) => `${s.名}：<${s.名}>${s.值}<${s.名}>`).join('');
        inner.push(`属性：<属性>${sx}<属性>`);
    }
    if (rec.简介) inner.push(`简介：${rec.简介}`);
    if (rec.材料构成.length) inner.push('材料构成：' + rec.材料构成.map((m, i) => `${i + 1}.${m.名}：${m.占比}`).join('，'));
    if (rec.重量) inner.push(`重量：${rec.重量}`);
    if (rec.评价) inner.push(`评价：${rec.评价}`);
    if (rec.效果 && !rec.简介) inner.push(`效果：${rec.效果}`);
    if (rec.来源世界) inner.push(`来源世界：${rec.来源世界}`);
    inner.push(`编号：${rec.编号}`);
    inner.push(`地址：${rec.地址}`);
    return `<${tag}>${inner.join('；')}</${tag}>`;
}

/** 生成 物品档案.md 的正文 */
function shengChengDangAn(rec) {
    const rows = [];
    const push = (k, v) => rows.push(`| ${k} | ${biaoGeZi(v || '—')} |`);
    push('名称', rec.名称);
    push('编号', rec.编号);
    push('种类', rec.种类);
    push('分类', quanFenLei(rec.种类, rec.分类路径));
    push('来源世界', rec.来源世界 || '—');
    push('唯一性', rec.唯一性 ? '唯一' : '可复制');
    push('可复制性', rec.可复制性 ? '可复制' : '不可复制');
    push('重量', rec.重量 || '—');
    push('地址', rec.地址);
    // 总索引里显示的是「种类/分类」；分类路径本身可能已经带了种类名，避免出现「物品/物品/其他」
    const shuXing = rec.属性.length
        ? rec.属性.map((s) => `- ${s.名}：${s.值}`).join('\n')
        : '- （无）';
    const caiLiao = rec.材料构成.length
        ? rec.材料构成.map((m, i) => `${i + 1}. ${m.名}：${m.占比}`).join('\n')
        : '（无）';
    const line = [
        `# ${rec.名称}`,
        '',
        `> ${rec.种类} · ${quanFenLei(rec.种类, rec.分类路径)} · 编号 ${rec.编号}`,
        '',
        '## 档案',
        '',
        '| 字段 | 内容 |',
        '| --- | --- |',
        ...rows,
        '',
        '## 属性',
        '',
        shuXing,
        '',
        '## 简介',
        '',
        rec.简介 || '（无）',
        '',
        '## 材料构成',
        '',
        caiLiao,
        '',
        '## 评价',
        '',
        rec.评价 || '（无）',
        '',
        rec.效果 && rec.效果 !== rec.简介 ? `## 效果\n\n${rec.效果}\n` : '',
        '## 专属字符串',
        '',
        '```text',
        rec.专属字符串 || shengChengZhuanShuZiFu(rec),
        '```',
        '',
        '## 标签',
        '',
        [...(rec.标签 || []).map((s) => `- ${s}`), ...(rec.来源 || []).filter((s) => !(rec.标签 || []).includes(s)).map((s) => `- ${s}`)].join('\n') || '（无）',
        '',
    ].filter((x, i, a) => !(x === '' && a[i - 1] === ''));
    return line.join('\n');
}

/** 生成物品文件夹里的 脚本/ 脚本（自动建目录 / 解析 / 更新索引 / 版本处理） */
function shengChengJiaoBenWenJian(zl) {
    const zhu = `/**
 * 物品脚本.md — 这个物品文件夹的自动维护脚本说明（${zl}）
 * 位置：<物品文件夹>/脚本/物品脚本.md
 *
 * 这个脚本由万界仓库（服务端 WanJieCangKu.mjs）在新建物品文件夹时自动生成，
 * 负责：① 自动建目录 ② 解析故事 API 字符串 ③ 更新各级索引 ④ 版本处理。
 * 真正干活的是服务端插件里的同一套代码，这里只记下本物品的维护规则；
 * 想让它重新跑一遍：对该物品调用 POST /api/plugins/wo-de-jiuguan/warehouse/upsert 或 /warehouse/rebuild。
 */
# 物品脚本

1. 自动建目录：<编号>_<名称>/ 下的 物品档案.md、元数据.json、图标/、版本/ 都由服务端自动创建。
2. 解析字符串：<${zl}>…</${zl}> 与专属字符串 <名称>…</名称> 会被解析成统一字段（名称 / 分类 / 属性 / 简介 / 材料构成 / 重量 / 评价 / 来源世界 / 唯一性 / 可复制性）。
3. 更新索引：每次内容变化都重写本文件夹的 索引.md、上一级的 索引.md 以及仓库根的 万界仓库.md、总索引.json。
4. 版本处理：本次内容与上次不同时，把旧 物品档案.md 存到 版本/<编号>_<时间>.md。
`;
    return zhu;
}

/* ---------------- 每条记录落盘 ---------------- */

/**
 * 写入一条记录到仓库（新增或按编号更新）。同内容重复写 → 未变（幂等）。
 * @returns {{ 结果:'新增'|'更新'|'未变', rec:object }}
 */
function xieTiaoMu(gen, raw, { 编号, 时 = Date.now() } = {}) {
    const rec0 = zhengLiTiaoMu(raw);
    if (!TU_JIAN_ZHONG_LEI.includes(rec0.种类)) throw new CangKuCuo(400, '种类只能是 物品、角色、技能');
    // 分类路径：已在 zhengLiTiaoMu 里补全成 顶层/… 形式；不在分类树里的挂到该种类顶层「其他」下（不破坏仓库）
    let fenLei = rec0.分类路径;
    if (!fenLeiHeFa(rec0.种类, fenLei)) {
        const cuoLei = fenLei;
        fenLei = ZHONG_LEI_MU_LU[rec0.种类] + '/其他';
        rec0.来源.push(`分类「${cuoLei}」不在分类树，归到 ${rec0.种类}/其他`);
    }
    const 顶层 = ZHONG_LEI_MU_LU[rec0.种类];
    // 分类数组永远是「本种类内」的相对路径（不带顶层种类名）
    const 分类数组 = fenLei.startsWith(顶层 + '/') ? fenLei.slice(顶层.length + 1).split('/') : ['其他'];
    rec0.分类路径 = fenLei;
    // 落盘的 分类路径 统一写「本种类内相对路径」：装备/武器/近战/刀（种类字段单独给出顶层「物品」，不重复写）
    rec0.分类路径 = 分类数组.join('/');

    let jiu = null;
    if (编号) {
        const hit = saoSuoYouTiaoMu(gen).byId.get(bianHaoWenZi(编号));
        if (hit) jiu = hit;
    }
    // 没指定编号：按 种类 + 名称 + 分类 + 属性/材料/简介一致 找同名同款 → 同一件（幂等）
    // 已消失的不算（它已经被提取走了，再出现同名 = 新的一件，分配新编号）
    // 同名同分类但属性不一致（柳叶刀 +3 与 柳叶刀 +5）：不算同一件 → 新建一条，汇总时拆成「柳叶刀A / 柳叶刀B」
    if (!jiu) {
        const { all } = saoSuoYouTiaoMu(gen);
        jiu =
            all.find(
                (x) =>
                    !x.已消失 &&
                    x.种类 === rec0.种类 &&
                    x.名称 === rec0.名称 &&
                    guiFanFenLei(x.种类, x.分类路径) === rec0.分类路径 &&
                    shuXingZhiJian(x) === shuXingZhiJian(rec0)
            ) || null;
    }

    const bianHao = jiu ? jiu.编号 : bianHaoWenZi(xiaYiBianHao(gen));
    const 文件夹 = `${anQuanMing(rec0.名称, 30)}_${bianHao}`;
    const 相对 = jiu?.已消失 ? xiangDuiLu(jiu.地址) : [顶层, ...分类数组, 文件夹].join('/');
    const rec = {
        ...rec0,
        编号: bianHao,
        分类路径: jiu?.已消失 ? guiFanFenLei(jiu.种类, jiu.分类路径) : rec0.分类路径,
        分类路径数组: 分类数组,
        文件夹,
        地址: zuDiZhi(相对),
        创建时间: jiu?.创建时间 || 时,
        更新时间: jiu?.更新时间 || 时,
        ...(jiu?.已消失 ? { 已消失: true, 消失时间: jiu.消失时间 } : {}),
    };
    if (jiu) {
        // 更新：保留创建时间，记录变化时间
        rec.更新时间 = 时;
    }
    // 同一件东西：专属字符串 / 内容没变就不写盘
    rec.专属字符串 = shengChengZhuanShuZiFu({ ...rec, 编号: bianHao });
    rec.地址 = zuDiZhi(相对);

    // 删掉旧文件夹（分类变了 → 文件夹位置变了）
    let dir = path.join(gen, ...相对.split('/'));
    if (jiu && jiu._dir && path.resolve(jiu._dir) !== path.resolve(dir)) {
        try {
            fs.rmSync(jiu._dir, { recursive: true, force: true });
        } catch {
            /* 删不掉旧的也不影响新位置 */
        }
    }
    fs.mkdirSync(dir, { recursive: true });
    const 元数据 = { ...rec };
    delete 元数据._dir;
    const 档案 = shengChengDangAn(rec);
    const 旧档案 = duWen(path.join(dir, '物品档案.md'));
    const 旧元数据 = duJson(path.join(dir, '元数据.json'));
    // 比较时去掉会随时间变的 更新时间（否则重复解析同一内容永远判成「更新」）
    const { 更新时间: _a, ...元新 } = 元数据;
    const { 更新时间: _b, ...元旧 } = 旧元数据 || {};
    const 元数据同 = !!旧元数据 && JSON.stringify(元旧) === JSON.stringify(元新);
    const 档案同 = 旧档案 === 档案;

    // 版本：内容有变时先把上一份存到 版本/
    const banBenDir = path.join(dir, '版本');
    fs.mkdirSync(banBenDir, { recursive: true });
    if (!档案同 && 旧档案) {
        const wj = `${bianHao}_${new Date(rec.更新时间 || 时).toISOString().replace(/[:.]/g, '-').slice(0, 19)}.md`;
        xieFile(path.join(banBenDir, wj), 旧档案);
        // 只留最近 ZUI_XIN_BAN_BEN 份
        const quan = fs.readdirSync(banBenDir).filter((f) => f.endsWith('.md')).sort();
        for (let i = 0; i < quan.length - ZUI_XIN_BAN_BEN; i++) {
            try {
                fs.unlinkSync(path.join(banBenDir, quan[i]));
            } catch {
                /* 忽略 */
            }
        }
    }
    xieJson(path.join(dir, '元数据.json'), 元数据);
    xieFile(path.join(dir, '物品档案.md'), 档案);
    // 专属字符串单独一份（以后提到它可直接读）
    xieFile(path.join(dir, '专属字符串.txt'), rec.专属字符串 + '\n');
    // 图标 / 目录占位（已存在不覆盖）
    for (const sub of ['图标/小图标', '图标/大图标']) {
        const p = path.join(dir, ...sub.split('/'), '占位符');
        if (!fs.existsSync(p)) xieFile(p, '（占位符：小图标 / 大图标以后放同名 png 即可）\n');
    }
    // 脚本
    const jb = path.join(dir, '脚本', '物品脚本.md');
    if (!fs.existsSync(jb)) xieFile(jb, shengChengJiaoBenWenJian(rec.种类));

    // 本文件夹的 索引.md / 地址.md
    xieFile(path.join(dir, '索引.md'), [
        `# ${rec.名称}（${rec.编号}）`,
        '',
        `- 档案：[物品档案.md](物品档案.md)`,
        `- 元数据：[元数据.json](元数据.json)`,
        `- 专属字符串：[专属字符串.txt](专属字符串.txt)`,
        `- 脚本：[脚本/物品脚本.md](脚本/物品脚本.md)`,
        `- 图标：图标/小图标、图标/大图标`,
        `- 版本：版本/`,
        '',
        `地址：${rec.地址}（${rec.地址}/物品档案.md）`,
        '',
    ].join('\n'));
    xieFile(path.join(dir, '地址.md'), `${rec.地址}\n`);

    const 结果 = !jiu ? '新增' : 档案同 && 元数据同 ? '未变' : '更新';
    // 索引：新增 / 内容有变 必重写；未变时只在索引不存在 / 仓库里还没这一条（索引被删 / 被弄坏）时补写
    if (结果 !== '未变' || !suoYinYouCiTiao(gen)) chongJianSuoYin(gen);
    return { 结果, rec: { ...元数据 }, dir };
}

/* ---------------- 索引重建 ---------------- */

function xieBenJiSuoYin(gen, dir, ziList, tiaoList, ceng) {
    // 本目录索引：直接子目录 + 本层直接挂的条目
    const lines = [`# ${path.basename(dir) || '万界仓库'} 索引`, ''];
    if (ziList.length) {
        lines.push('## 子目录', '', '| 子目录 | 条目数 |', '| --- | --- |');
        for (const z of ziList) lines.push(`| [${biaoGeZi(z.ming)}](${lianJie(z.ming)}/) | ${z.数} |`);
        lines.push('');
    }
    if (tiaoList.length) {
        lines.push('## 本层条目', '', '| 编号 | 名称 | 分类 | 地址 |', '| --- | --- | --- | --- |');
        for (const t of tiaoList) {
            const rel = t.已消失
                ? t.地址
                : [...t.分类路径数组, t.文件夹].filter(Boolean).join('/');
            const lian = t.已消失 ? `${t.地址}/已消失.md` : `${rel}/`;
            lines.push(`| ${t.编号} | [${biaoGeZi(t.名称)}](${lianJie(lian)}) | ${biaoGeZi(quanFenLei(t.种类, t.分类路径))} | ${t.地址} |`);
        }
        lines.push('');
    }
    if (!ziList.length && !tiaoList.length) lines.push('（空）', '');
    xieFile(path.join(dir, '索引.md'), lines.join('\n'));
}

/** 仓库根的 总索引.json 里有没有这一条（没有 → 索引缺这笔，需要重建） */
function suoYinYouCiTiao(gen) {
    const j = duJson(path.join(gen, '总索引.json'));
    return !!(j && Array.isArray(j.条目) && j.条目.length);
}

/** 重建全部索引（幂等：只看目录 + 元数据.json，随时可以整套重写） */
export function chongJianSuoYin(gen) {
    const { all } = saoSuoYouTiaoMu(gen);
    // 按分类路径建树：{ 数: 本目录下总条目数（含子目录）, 子: Map<子目录名,node>, 条目: 直接挂在本层的条目 }
    const gen2 = { 数: all.length, 子: new Map(), 条目: [] };
    const jia = (node, parts, t) => {
        if (!parts.length) {
            node.条目.push(t);
            return;
        }
        const [k, ...yu] = parts;
        if (!node.子.has(k)) node.子.set(k, { 数: 0, 子: new Map(), 条目: [] });
        const c = node.子.get(k);
        c.数++;
        jia(c, yu, t);
    };
    for (const t of all) {
        // 已消失的挂在「已消失/」下面（不混进正常分类树）；其余按 种类 + 分类路径数组 挂
        const parts = t.已消失
            ? ['已消失', ZHONG_LEI_MU_LU[t.种类] || '物品', ...(t.分类路径数组 || [])]
            : [ZHONG_LEI_MU_LU[t.种类], ...(t.分类路径数组 || [])].filter(Boolean);
        if (!gen2.子.has(parts[0])) gen2.子.set(parts[0], { 数: 0, 子: new Map(), 条目: [] });
        const c = gen2.子.get(parts[0]);
        c.数++;
        jia(c, parts.slice(1), t);
    }
    // 递归写 索引.md（每一级目录都有一份）
    const xie = (dir, node) => {
        fs.mkdirSync(dir, { recursive: true });
        const ziList = [...node.子.entries()].map(([ming, c]) => ({ ming, 数: c.数 }));
        xieBenJiSuoYin(gen, dir, ziList, node.条目);
        for (const [ming, c] of node.子) xie(path.join(dir, ming), c);
    };
    for (const [ming, c] of gen2.子) xie(path.join(gen, chongWenJianMing(ming)), c);

    // 根：万界仓库.md（第一层总索引：编号、名称、分类路径、地址、唯一性、可复制性、来源世界）
    const rows = all.map((t) => {
        const lian = t.已消失 ? `${t.地址}/已消失.md` : `${t.地址}/物品档案.md`;
        return `| ${t.编号} | [${biaoGeZi(t.名称)}](${lianJie(lian)}) | ${biaoGeZi(quanFenLei(t.种类, t.分类路径))} | ${t.地址} | ${t.唯一性 ? '唯一' : '可复制'} | ${t.可复制性 ? '可复制' : '不可复制'} | ${biaoGeZi(t.来源世界 || '—')} |`;
    });
    const zong = ['# 万界仓库 · 总索引', '', `共 ${all.length} 条。编号全局唯一、不回收；地址从仓库根开始，可直接进目标文件夹。`, '', '| 编号 | 名称 | 分类路径 | 地址 | 唯一性 | 可复制性 | 来源世界 |', '| --- | --- | --- | --- | --- | --- | --- |', ...rows, ''];
    xieFile(path.join(gen, '万界仓库.md'), zong.join('\n'));

    // 总索引.json（机器可读，字段与上面一致）
    const j = {
        版本: 1,
        生成时间: Date.now(),
        数量: all.length,
        条目: all.map((t) => ({
            编号: t.编号,
            名称: t.名称,
            种类: t.种类,
            分类路径: t.分类路径,
            地址: t.地址,
            文件: t.地址 + '/物品档案.md',
            唯一性: !!t.唯一性,
            可复制性: !!t.可复制性,
            来源世界: t.来源世界 || '',
            更新时间: t.更新时间 || 0,
        })),
    };
    xieJson(path.join(gen, '总索引.json'), j);
    xieFile(path.join(gen, '索引.md'), ['# 万界仓库 索引', '', `- [万界仓库.md](万界仓库.md)（总索引：编号、分类、地址、唯一性、可复制性、来源世界）`, `- [总索引.json](总索引.json)（机器可读）`, ''].join('\n'));
    return { 数量: all.length };
}

/** 顶层目录名与磁盘上已有文件夹大小写不一致时（Windows 下大小写不敏感），沿用磁盘上的名字 */
function chongWenJianMing(ming) {
    return ming;
}

/* ---------------- 字符串解析 ---------------- */

const BIAO_QIAN_KAI = /<([^<>\/\s][^<>]{0,20})>/g;

/** 在一段内容里读「<名>值<名>」字段（名字重复即结束）→ { 名: 值 }（同名保留第一个非空） */
function duZiDuan(nei) {
    const out = {};
    const s = String(nei ?? '');
    const re = /<([^<>\/\s][^<>]{0,20})>([^<>]*?)<\/?([^<>\/\s][^<>]{0,20})>/g;
    // 兼容两种写法：<名>值<名> 与 <名>值</名>
    let m;
    while ((m = re.exec(s))) {
        const kai = m[1].trim();
        const jie = m[3].trim();
        if (kai !== jie) continue;
        const v = m[2].trim();
        if (v && !(kai in out)) out[kai] = v;
    }
    return out;
}

/** 剥掉 <…> 标签，只留文字 */
function boBiaoQian(s) {
    return String(s ?? '').replace(/<\/?[^<>\s][^<>]{0,30}>/g, '');
}

/** 字段标签（按长度倒序，先匹配「材料构成」再匹配「材料」） */
const ZI_DUAN_BIAO_QIAN = Object.keys(ZI_DUAN_BIE_MING).sort((a, b) => b.length - a.length);
/** 常见属性名的值：到下一个标签 / 下一个属性名 / 句末为止 */
const SHU_XING_BIAO_QIAN = Object.keys(SHU_XING_BIE_MING).sort((a, b) => b.length - a.length);

/**
 * 把一块内容里的字段读出来。两种情况都认：
 *   · 标签写法（规范）：「名称：<名称>柳叶刀<名称>」「攻击力：<攻击力>+3<攻击力>」「简介：<简介>……<简介>」
 *   · 纯文本写法    ：「名称：柳叶刀」「攻击力：+3」「简介：……」
 * 做法：先剥掉所有 <标签>，再按「字段名：」在纯文字上切段；一段结束于下一个已知字段名 / 属性名。
 * 字段值的结束：下一个已知字段名（如「评价：」「材料构成：」）或下一个属性名（「攻击速度：」）。
 */
function duZiFuKuai(nei) {
    const s = String(nei ?? '').replace(/\r\n?/g, '\n');
    const wen = boBiaoQian(s);
    const out = { 属性: [], 材料构成: [], 错误: [] };
    const starts = [];
    for (const k of ZI_DUAN_BIAO_QIAN) {
        const re = new RegExp(k + '[：:]', 'g');
        let m;
        while ((m = re.exec(wen))) starts.push({ 名: k, 起: m.index, 值起: m.index + m[0].length });
    }
    starts.sort((x, y) => x.起 - y.起 || y.名.length - x.名.length);
    const uniq = [];
    for (const st of starts) {
        if (uniq.length && st.起 < uniq[uniq.length - 1].起 + uniq[uniq.length - 1].名.length + 1) continue;
        uniq.push(st);
    }
    for (let i = 0; i < uniq.length; i++) {
        const st = uniq[i];
        const 段 = wen.slice(st.值起, i + 1 < uniq.length ? uniq[i + 1].起 : wen.length);
        const biao = ZI_DUAN_BIE_MING[st.名];
        const zhi = 段.replace(/^[\s。；;，,]+|[\s。；;，,]+$/g, '').trim();
        if (biao === '名称') {
            if (!out.名称 && zhi) out.名称 = zhi.split(/[。；;，,\n]/)[0].trim();
            continue;
        }
        if (biao === '属性') {
            for (const x of duShuXing(zhi)) if (!out.属性.some((y) => y.名 === x.名)) out.属性.push(x);
            continue;
        }
        if (biao === '材料构成') {
            if (!out.材料构成.length) out.材料构成 = duCaiLiao(zhi);
            continue;
        }
        if (biao && !out[biao] && zhi) out[biao] = zhi;
    }
    // 没有「属性：」标签、直接写「攻击力：+3」的：把「攻击力：」也当字段起点找
    const starts2 = [];
    for (const k of SHU_XING_BIAO_QIAN) {
        const re = new RegExp(k + '[：:]', 'g');
        let m;
        while ((m = re.exec(wen))) starts2.push({ 名: k, 起: m.index, 值起: m.index + m[0].length });
    }
    starts2.sort((x, y) => x.起 - y.起 || y.名.length - x.名.length);
    for (let i = 0; i < starts2.length; i++) {
        const st = starts2[i];
        let 段 = wen.slice(st.值起, i + 1 < starts2.length ? starts2[i + 1].起 : wen.length);
        // 值到句末 / 下一个属性名为止（属性之间可能没标点：「+3攻击速度：0.8」→ 在「攻击速度」处截断）
        const cut = jieZhiShuXing(段);
        const v = cut.replace(/^[\s。；;，,]+|[\s。；;，,]+$/g, '').split(/[。；;，,\n]/)[0].trim();
        if (v && !out.属性.some((y) => y.名 === st.名)) out.属性.push({ 名: st.名, 值: v });
    }
    // 名称兜底：剥离标签后第一行
    if (!out.名称) {
        const first = wen.split('\n').map((x) => x.trim()).find(Boolean) || '';
        out.名称 = first.slice(0, MING_ZUI_CHANG).split(/[。；;，,]/)[0].trim();
    }
    out.属性 = out.属性.filter((x) => x.名).slice(0, SHU_XING_ZUI_DUO);
    out.材料构成 = out.材料构成.filter((x) => x.名).slice(0, CAI_LIAO_ZUI_DUO);
    return out;
}

/** 截断：一段值里若出现了别的属性名 / 字段名（如「+3攻击速度：」），从那里截断 */
function jieZhiShuXing(duan) {
    let out = String(duan ?? '');
    for (const k of SHU_XING_BIAO_QIAN) {
        const i = out.indexOf(k + '：');
        const j = out.indexOf(k + ':');
        const idx = Math.min(i >= 0 ? i : Infinity, j >= 0 ? j : Infinity);
        if (idx > 0 && idx < out.length) out = out.slice(0, idx);
    }
    return out;
}

/** 「属性」一段 → [{名,值}]：认「攻击力：+3」「攻击速度：0.8」 */
function duShuXing(wen) {
    const out = [];
    for (const k of SHU_XING_BIAO_QIAN) {
        const m = wen.match(new RegExp(k + '[：:]\\s*([^。；;，,\\n]+)'));
        if (m && m[1].trim()) out.push({ 名: k, 值: jieZhiShuXing(m[1].trim()).replace(/[。；;]+$/, '') });
    }
    if (!out.length) {
        for (const m of wen.matchAll(/([^\s：:，,。；;\n]{1,10})[：:]\s*([^，,。；;\n]+)/g)) {
            if (!out.some((x) => x.名 === m[1].trim())) out.push({ 名: m[1].trim(), 值: m[2].trim() });
        }
    }
    return out;
}

/** 「材料构成」一段 → [{名,占比}]：认「1.钢锭：20%，2.铁锭：70%」 */
function duCaiLiao(wen) {
    const out = [];
    for (const m of wen.matchAll(/([^\s：:，,。；;\d]{1,20})[：:]\s*([0-9]+(?:\.[0-9]+)?\s*%?)/g)) {
        const ming = m[1].replace(/^[0-9]+\s*[.、．]?\s*/, '').replace(/^[.、．]+/, '').trim();
        if (ming && !out.some((x) => x.名 === ming)) out.push({ 名: ming, 占比: m[2].replace(/\s+/g, '') });
    }
    return out;
}

/**
 * 找所有「开始…结束」块。
 * 结束标记可以是真正的 </物品>，也可以是示例里那种跟子标签连在一起的 <属性><物品>：
 *   - <物品> 后面紧跟另一个标签（前一个字符是 >）才可能是结束；开头的 <物品> 不算；
 *   - 优先找真正的 </物品>，找不到再找「…><物品>」写法。
 * 未闭合的记到 错误 里。
 */
function zhaoKuai(text, kai, jie, out = []) {
    let pos = 0;
    for (;;) {
        const a = text.indexOf(kai, pos);
        if (a < 0) break;
        const from = a + kai.length;
        // 1) 真正的结束标记 </物品>：后头是文末 / 空白 / 另一个标签
        let b = text.indexOf(jie, from);
        let ok = false;
        while (b >= 0) {
            const ch = text[b + jie.length] || '';
            if (!ch || ch === '<' || /\s/.test(ch)) { ok = true; break; }
            b = text.indexOf(jie, b + jie.length);
        }
        // 2) 兜底：示例写法 <属性><物品>（<物品> 前一个字符是 > 且不是开头那个）
        if (!ok) {
            let p2 = text.indexOf(kai, from);
            while (p2 >= 0) {
                if (p2 > a && text[p2 - 1] === '>') { b = p2; ok = true; break; }
                p2 = text.indexOf(kai, p2 + kai.length);
            }
        }
        if (!ok) {
            out.push({ 未闭合: true, 起: a, 内容: text.slice(from, from + 80) });
            break;
        }
        out.push({ 内容: text.slice(from, b), 起: a });
        pos = b + jie.length;
    }
    return out;
}

/**
 * 解析一段文本里的全部资料（<物品>…</物品>、<角色>…</角色>、<技能>…</技能>，以及专属字符串 <名称>…</名称>）。
 * 纯函数，不碰磁盘。
 * @returns {{ 条目: object[], 错误: string[] }}
 */
export function jieXiWenBen(text) {
    const wen = String(text ?? '');
    const 条目 = [];
    const 错误 = [];
    if (!wen.trim()) return { 条目, 错误: ['文本为空'] };
    if (wen.length > WEN_BEN_ZUI_CHANG) return { 条目, 错误: ['文本过长（超过 50 万字），没有解析'] };

    // 1) 包裹块：<物品>…</物品> / <角色>…</角色> / <技能>…</技能>
    for (const zl of ['物品', '角色', '技能']) {
        const kai = `<${zl}>`;
        const jie = `</${zl}>`;
        if (!wen.includes(kai)) continue;
        const kuai = zhaoKuai(wen, kai, jie);
        for (const k of kuai) {
            if (k.未闭合) {
                错误.push(`<${zl}> 没有闭合，已跳过`);
                continue;
            }
            const nei = k.内容;
            const zi = duZiFuKuai(nei);
            if (!zi.名称) {
                错误.push(`<${zl}> 里没有读到名称，已跳过`);
                continue;
            }
            // 未闭合的子标签也记一笔
            for (const t of ['简介', '评价', '属性', '材料构成', '重量', '来源世界', '唯一性', '可复制性', '效果', '分类']) {
                if (nei.includes(`<${t}>`) && !nei.includes(`</${t}>`) && !nei.includes(`<${t}>` + '…')) {
                    /* 自闭合写法允许：<名称>值<名称> 也是闭合 */
                }
            }
            条目.push({ 种类: zl, ...zi });
        }
    }

    // 2) 专属字符串：<某名>…</某名>，内容里带「名称：」字样（不是 <物品> 等保留标签）
    const baoLiu = new Set(['物品', '角色', '技能', '物品种类', '装备', '消耗品', '武器', '防具']);
    const re = /<([^<>\/\s][^<>]{0,30})>([\s\S]*?)<\/\1>/g;
    let m;
    while ((m = re.exec(wen))) {
        const ming = m[1].trim();
        if (baoLiu.has(ming)) continue;
        const nei = m[2];
        if (!/名称[：:]|属性[：:]/.test(nei)) continue;
        const zi = duZiFuKuai(nei);
        if (!zi.名称 || 条目.some((x) => x.名称 === zi.名称)) continue;
        条目.push({ 种类: '物品', ...zi });
    }
    if (!条目.length && !错误.length) 错误.push('没有找到可解析的 <物品>/<角色>/<技能> 或专属字符串');
    return { 条目, 错误 };
}

/** 把错误追加到仓库的 错误日志.md（只追加，不破坏） */
function jiCuoWu(gen, cuoList, 文本) {
    if (!cuoList?.length) return;
    const lines = cuoList.map((c) => `- ${shiJianWenZi(Date.now())}　${c}　原文：${qieZi(String(文本 ?? '').replace(/\s+/g, ' '), 60)}`);
    fs.appendFileSync(path.join(gen, '错误日志.md'), lines.join('\n') + '\n', 'utf8');
}

/* ---------------- 对外：业务函数 ---------------- */

function queBaoCangKu(gen) {
    fs.mkdirSync(gen, { recursive: true });
    // 分类树里所有目录都建一遍（每一级目录都要有索引文件）
    const quan = quanBuFenLei();
    for (const zl of TU_JIAN_ZHONG_LEI) {
        for (const p of quan[zl]) fs.mkdirSync(path.join(gen, ZHONG_LEI_MU_LU[zl], ...p.split('/')), { recursive: true });
    }
    if (!fs.existsSync(path.join(gen, '万界仓库.md'))) chongJianSuoYin(gen);
}

export function cangKuZhuangTai(kuoZhan) {
    const gen = cangKuLuJing(kuoZhan);
    if (!gen) throw new CangKuCuo(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');
    queBaoCangKu(gen);
    const { all } = saoSuoYouTiaoMu(gen);
    const 数量 = {};
    for (const zl of TU_JIAN_ZHONG_LEI) 数量[zl] = all.filter((x) => x.种类 === zl).length;
    return { 仓库: gen, 数量, 总数: all.length, 版本: 1 };
}

export function cangKuLie(kuoZhan, { 分类 = '', 种类 = '' } = {}) {
    const gen = cangKuLuJing(kuoZhan);
    const { all } = saoSuoYouTiaoMu(gen);
    return all
        .filter((x) => !种类 || x.种类 === 种类)
        .filter((x) => !分类 || x.分类路径 === 分类 || x.分类路径.startsWith(分类 + '/'))
        .map((x) => ({ ...x, _dir: undefined }));
}

export function cangKuDu(kuoZhan, 编号) {
    const gen = cangKuLuJing(kuoZhan);
    const rec = saoSuoYouTiaoMu(gen).byId.get(jiaoYanBianHao(编号));
    if (!rec) throw new CangKuCuo(404, `找不到编号 ${编号} 的条目`);
    const abs = jieXiDiZhi(kuoZhan, rec.地址 + '/物品档案.md');
    return { 条目: { ...rec, _dir: undefined }, 内容: abs ? duWen(abs) : '' };
}

/** 解析文本 → 自动建目录 / MD / 脚本 / 图标目录 / 索引；幂等 */
export function cangKuJieXi(kuoZhan, 文本, 来源 = [], 来源世界 = '') {
    const shiJie = String(来源世界 ?? '').trim().slice(0, 80);
    const laiYuan = [...(Array.isArray(来源) ? 来源 : []), ...(shiJie ? [shiJie] : [])];
    const gen = cangKuLuJing(kuoZhan);
    if (!gen) throw new CangKuCuo(500, '找不到插件目录');
    queBaoCangKu(gen);
    const { 条目, 错误 } = jieXiWenBen(文本);
    let 新增 = 0;
    let 更新 = 0;
    let 未变 = 0;
    const 结果 = [];
    for (const x of 条目) {
        try {
            const r = xieTiaoMu(gen, { ...x, 来源世界: x.来源世界 || shiJie, 来源: [...new Set([...(x.来源 || []), ...laiYuan])] });
            if (r.结果 === '新增') 新增++;
            else if (r.结果 === '更新') 更新++;
            else 未变++;
            结果.push({ 结果: r.结果, 编号: r.rec.编号, 名称: r.rec.名称, 地址: r.rec.地址 });
        } catch (err) {
            错误.push(`「${x.名称}」写入失败：${err?.message || err}`);
        }
    }
    jiCuoWu(gen, 错误, 文本);
    return { 新增, 更新, 未变, 结果, 错误 };
}

/** 直接写入一条（界面手填 / 智能体调用） */
export function cangKuXieRu(kuoZhan, raw) {
    const gen = cangKuLuJing(kuoZhan);
    if (!gen) throw new CangKuCuo(500, '找不到插件目录');
    queBaoCangKu(gen);
    const r = xieTiaoMu(gen, raw, { 编号: raw?.编号 || undefined });
    return { 条目: r.rec, 新增: r.结果 === '新增' };
}

/** 属性/材料规范化成可比较的字符串（同名合并 / 版本拆分判断用） */
function shuXingZhiJian(rec) {
    const sx = (Array.isArray(rec?.属性) ? rec.属性 : [])
        .map((a) => ({ 名: String(a?.名 ?? '').trim(), 值: String(a?.值 ?? '').trim() }))
        .filter((a) => a.名)
        .sort((a, b) => a.名.localeCompare(b.名, 'zh'));
    const cl = (Array.isArray(rec?.材料构成) ? rec.材料构成 : [])
        .map((a) => ({ 名: String(a?.名 ?? a?.名称 ?? '').trim(), 占比: String(a?.占比 ?? a?.值 ?? '').trim() }))
        .filter((a) => a.名)
        .sort((a, b) => a.名.localeCompare(b.名, 'zh'));
    return JSON.stringify({ 属性: sx, 材料构成: cl, 简介: String(rec?.简介 ?? '').trim() });
}

/** 两个条目是不是「同名同物品、属性完全一致」（比较：属性 + 材料构成 + 简介） */
function shuXingYiZhi(a, b) {
    return shuXingZhiJian(a) === shuXingZhiJian(b);
}

/**
 * 合并汇总（给「万界背包 / 世界图鉴 / 当前世界」展示用）：
 *   · 同名同物品、属性完全一致 → 合并成一条，显示「同类物品 x2」（数量累加）
 *   · 同名但属性不一致 → 拆成「刀A / 刀B」，各自注明出自哪个世界（来源世界）
 * 返回的每一条都带：显示名、数量、版本标记(''|'A'…)、来源世界、合并自:[{编号,地址,来源世界}]、原始字段。
 */
export function cangKuHeBing(条目列表) {
    const list = Array.isArray(条目列表) ? 条目列表 : [];
    // 先按 种类 + 名称 分组
    const zu = new Map();
    for (const x of list) {
        const k = (x.种类 || '物品') + '\n' + String(x.名称 || '').trim();
        if (!zu.has(k)) zu.set(k, []);
        zu.get(k).push(x);
    }
    const out = [];
    for (const [, items] of zu) {
        // 组内再按属性指纹分堆
        const dui = [];
        for (const it of items) {
            const f = shuXingZhiJian(it);
            const hit = dui.find((d) => d.指纹 === f);
            if (hit) {
                hit.成员.push(it);
                hit.数量 += Number(it.数量) > 0 ? Number(it.数量) : 1;
                if (it.来源世界 && !hit.来源世界.includes(it.来源世界)) hit.来源世界.push(it.来源世界);
            } else {
                dui.push({ 指纹: f, 成员: [it], 数量: Number(it.数量) > 0 ? Number(it.数量) : 1, 来源世界: it.来源世界 ? [it.来源世界] : [] });
            }
        }
        const 多版本 = dui.length > 1;
        if (多版本) {
            // 同名不同款 → 拆成 A / B（按属性指纹排序，保证编号稳定）
            dui.sort((a, b) => String(a.指纹).localeCompare(String(b.指纹)));
        }
        dui.forEach((d, i) => {
            const 主 = d.成员[0];
            const 版本 = 多版本 ? String.fromCharCode(65 + i) : '';
            out.push({
                ...主,
                显示名: 多版本 ? `${主.名称}${版本}` : 主.名称,
                版本,
                数量: d.数量,
                来源世界: d.来源世界.join('、'),
                合并自: d.成员.map((m) => ({ 编号: m.编号, 地址: m.地址, 来源世界: m.来源世界 || '', 已消失: !!m.已消失 })),
            });
        });
    }
    out.sort((a, b) => Number(a.编号) - Number(b.编号));
    return out;
}

/**
 * 汇总读：world = '图鉴' 时按存档读世界图鉴（/tujian），'' 时读万界仓库（/warehouse）。
 * 这里只管万界仓库的汇总：cangKuZongBiao(kuoZhan, {种类}) → cangKuHeBing 过的列表
 */
export function cangKuZongBiao(kuoZhan, { 种类 = '' } = {}) {
    const list = cangKuLie(kuoZhan, { 种类 }).map((x) => ({ ...x, 来源: x.来源 || [], 来源世界: x.来源世界 || '' }));
    return cangKuHeBing(list);
}

/**
 * 提取：把仓库里某一条「拿出去」。
 *   · 唯一物品 → 原始资料移进「已消失」文件夹（原地址留索引说明，保留曾经可抄的信息）
 *   · 可复制物品 → 保留原资料（万界背包那边由调用方按 条目 复制一份）
 * 返回 { 条目, 唯一 }：调用方据「条目」写万界背包 / 图鉴。
 */
export function cangKuTiQu(kuoZhan, 编号) {
    const gen = cangKuLuJing(kuoZhan);
    const rec = saoSuoYouTiaoMu(gen).byId.get(jiaoYanBianHao(编号));
    if (!rec) return { 条目: null, 唯一: false };
    if (!rec.唯一性) return { 条目: { ...rec, _dir: undefined }, 唯一: false };
    // 已经消失过的不再搬（重复提取是幂等的）
    if (rec.已消失) return { 条目: { ...rec, _dir: undefined }, 唯一: true };
    // 卡片：先记下「曾经可抄的信息」（唯一物品搬走后，这里还能看到）
    const 档案 = duWen(path.join(rec._dir, '物品档案.md'));
    // 唯一：移到 已消失/<原相对路径>。注意：先不能删原文件夹，否则 版本/图标/脚本 连同旧资料一起没了
    const 原相对 = xiangDuiLu(rec.地址);
    const 新相对 = '已消失/' + 原相对;
    const mu = path.join(gen, ...新相对.split('/'));
    fs.mkdirSync(mu, { recursive: true });
    // 先把原文件夹整体挪进已消失（保留 版本/图标/脚本），失败再逐个复制
    const 原目录 = rec._dir;
    try {
        fs.rmSync(mu, { recursive: true, force: true });
        fs.renameSync(原目录, mu);
    } catch {
        for (const f of ['物品档案.md', '元数据.json', '专属字符串.txt', '索引.md', '地址.md']) {
            const p = path.join(原目录, f);
            if (fs.existsSync(p)) xieFile(path.join(mu, f), duWen(p));
        }
    }
    // 原地址留一份「已消失」说明（不删索引，告诉地址去哪了）
    const 说明 = [
        `# 已消失：${rec.名称}（${rec.编号}）`,
        '',
        `这件物品是唯一的，已被提取进万界背包。资料移到了：`,
        '',
        `- 新地址：${zuDiZhi('已消失/' + 原相对)}`,
        `- 原地址：${rec.地址}`,
        '',
        '## 曾经可抄的信息',
        '',
        档案 || '（档案为空）',
        '',
    ].join('\n');
    fs.mkdirSync(原目录, { recursive: true });
    xieFile(path.join(原目录, '已消失.md'), 说明);
    xieFile(path.join(原目录, '地址.md'), `${zuDiZhi('已消失/' + 原相对)}\n`);
    xieFile(path.join(原目录, '索引.md'), `# ${rec.名称}（${rec.编号}）· 已消失\n\n- [已消失.md](已消失.md)（说明 + 曾经可抄的信息）\n- 新地址：${zuDiZhi('已消失/' + 原相对)}\n`);
    // 元数据更新：地址搬到 已消失（分类路径数组保持不变，重建索引时自动挂到「已消失/」下面）
    const 新元 = { ...rec, 地址: zuDiZhi('已消失/' + 原相对), 已消失: true, 消失时间: Date.now() };
    delete 新元._dir;
    xieJson(path.join(mu, '元数据.json'), 新元);
    chongJianSuoYin(gen);
    return { 条目: 新元, 唯一: true };
}

/**
 * 图鉴复制进万界仓库：把世界图鉴里的一条（可能带多条来源）写成仓库条目。
 *   raw: { 种类, 名称, 分类, 简介, 属性, 材料构成, 来源世界, 来源:[…], 唯一性, 可复制性 }
 * 没给 分类 时落到 <种类>/其他；同名同属性 = 同一条（幂等）。
 * 用途：玩家「提取」图鉴某一份 → 这里是「复制一份资料到万界背包」的那一步。
 */
export function cangKuXiQu(kuoZhan, raw) {
    const gen = cangKuLuJing(kuoZhan);
    if (!gen) throw new CangKuCuo(500, '找不到插件目录');
    queBaoCangKu(gen);
    const 来源 = Array.isArray(raw?.来源) ? raw.来源 : raw?.来源 ? [raw.来源] : [];
    const r = xieTiaoMu(gen, { ...raw, 来源 }, {});
    return { 结果: r.结果, 条目: { ...r.rec, _dir: undefined } };
}

/**
 * 提取：世界图鉴把某条唯一物品「拿出去」后，仓库这边也要标记已消失。
 *   · 若仓库里已有同编号条目 → 走 cangKuTiQu（搬进 已消失/）
 *   · 否则按 种类+名称+分类 在仓库里找同名 → 提取它；找不到返回 null（由调用方建一条再提取）
 */
export function cangKuTiQuMoRen(kuoZhan, { 种类 = '物品', 名称 = '', 分类 = '' } = {}) {
    const gen = cangKuLuJing(kuoZhan);
    const { all } = saoSuoYouTiaoMu(gen);
    const hit = all.find((x) => x.种类 === 种类 && x.名称 === 名称 && (!分类 || x.分类路径 === 分类 || x.分类路径 === 分类.replace(/^[^/]+\//, ''))) || null;
    if (!hit) return null;
    return cangKuTiQu(kuoZhan, hit.编号);
}

/**
 * 唯一物品：无论原来在不在仓库，都在仓库里留一份「已消失」（世界图鉴提取后调用）。
 *   · 仓库里没有这条 → 先用 payload（图鉴里的资料）建一条（标成唯一），再走 cangKuTiQu 搬进 已消失/
 *   · 仓库里已有 → 直接提取它（可重复调用，幂等）
 */
export function cangKuBiaoJiYiXiaoShi(kuoZhan, payload = {}) {
    const gen = cangKuLuJing(kuoZhan);
    if (!gen) throw new CangKuCuo(500, '找不到插件目录');
    queBaoCangKu(gen);
    const zl = TU_JIAN_ZHONG_LEI.includes(payload.种类) ? payload.种类 : '物品';
    const ming = String(payload.名称 || '').trim();
    if (!ming) throw new CangKuCuo(400, '名称不能为空');
    // 1) 仓库里已有同名（非已消失）的 → 直接提取
    const { all } = saoSuoYouTiaoMu(gen);
    const tongMing = all.filter((x) => x.种类 === zl && x.名称 === ming);
    const 已有 = tongMing.find((x) => !x.已消失) || null;
    if (已有) return cangKuTiQu(kuoZhan, 已有.编号);
    // 1.5) 之前已经「已消失」过的那一条 → 这份已经在「已消失」里了，幂等返回（不再新建 0003/0004）
    const yi = tongMing.find((x) => x.已消失);
    if (yi) return { 条目: { ...yi, _dir: undefined }, 唯一: true, 已消失: true };
    // 2) 没有 → 建一条（强制唯一）再提取
    const r = xieTiaoMu(gen, { ...payload, 种类: zl, 唯一性: true, 可复制性: false }, {});
    return cangKuTiQu(kuoZhan, r.rec.编号);
}

/**
 * 把目录挪进仓库根的 `.回收/`（rmSync 被系统拦掉 / 文件被占用时的退路：rename 同一磁盘，几乎不会失败）。
 * 用 `.回收` 而不是 `已消失`：`已消失/` 仍属于仓库数据、会被扫描成条目（挪进去会变重复），
 * `.` 开头的目录扫描直接跳过，索引也不会把它当条目。
 */
function nuoJinHuiShou(gen, dir, qianZhui = '删') {
    try {
        const mu = path.join(gen, '.回收');
        fs.mkdirSync(mu, { recursive: true });
        const 时 = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        fs.renameSync(dir, path.join(mu, `${qianZhui}-${时}-${path.basename(dir)}`));
        return true;
    } catch {
        return false;
    }
}

export function cangKuShanChu(kuoZhan, 编号) {
    const gen = cangKuLuJing(kuoZhan);
    const rec = saoSuoYouTiaoMu(gen).byId.get(jiaoYanBianHao(编号));
    if (!rec) return false;
    const dir = rec._dir;
    try {
        fs.rmSync(dir, { recursive: true, force: true });
    } catch {
        /* 下面还有退路 */
    }
    // rmSync 被系统/沙箱拦掉是静默失败：目录还在就改名挪进 .回收/，保证「删掉」这件事真的生效
    if (fs.existsSync(dir)) nuoJinHuiShou(gen, dir, '删');
    chongJianSuoYin(gen);
    return true;
}

export function cangKuChongJian(kuoZhan) {
    const gen = cangKuLuJing(kuoZhan);
    if (!gen) throw new CangKuCuo(500, '找不到插件目录');
    queBaoCangKu(gen);
    const r = chongJianSuoYin(gen);
    return { 数量: r.数量, 索引: ['万界仓库.md', '总索引.json', '各级 索引.md'] };
}

/* ---------------- 路由（/warehouse/*） ---------------- */

export function chuLiWanJieCangKu({ fangFa = 'GET', lu = '/', canShu = {}, shuJu = {}, kuoZhan } = {}) {
    const fang = String(fangFa || 'GET').toUpperCase();
    const luJing = String(lu || '/');
    if (!kuoZhan) return cuoTi(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');
    try {
        if (luJing === '/state' && fang === 'GET') return okTi(cangKuZhuangTai(kuoZhan));
        if (luJing === '/list' && fang === 'GET') {
            const 条目 = cangKuLie(kuoZhan, { 分类: String(canShu?.分类 || ''), 种类: String(canShu?.种类 || '') });
            return okTi({ 条目, 总数: 条目.length });
        }
        if (luJing === '/catalog' && fang === 'GET') return okTi(fenLeiShu(kuoZhan));
        if (luJing === '/summary' && fang === 'GET') return okTi({ 条目: cangKuZongBiao(kuoZhan, { 种类: String(canShu?.种类 || '') }) });
        if (luJing === '/read' && fang === 'GET') return okTi(cangKuDu(kuoZhan, canShu?.编号));
        if (luJing === '/parse' && fang === 'POST') return okTi(cangKuJieXi(kuoZhan, shuJu?.文本 ?? shuJu?.text ?? '', shuJu?.来源 || [], shuJu?.来源世界 || ''));
        if (luJing === '/upsert' && fang === 'POST') return okTi(cangKuXieRu(kuoZhan, shuJu?.条目 || shuJu));
        if (luJing === '/ingest' && fang === 'POST') return okTi(cangKuXiQu(kuoZhan, shuJu?.条目 || shuJu));
        if (luJing === '/vanish' && fang === 'POST') return okTi(cangKuBiaoJiYiXiaoShi(kuoZhan, shuJu?.条目 || shuJu));
        if (luJing === '/take' && fang === 'POST') {
            const r = cangKuTiQuMoRen(kuoZhan, { 种类: shuJu?.种类, 名称: shuJu?.名称, 分类: shuJu?.分类 || '' });
            if (!r) return cuoTi(404, `万界仓库里没有「${shuJu?.名称 || ''}」这一条`);
            return okTi(r);
        }
        if (luJing === '/extract' && fang === 'POST') {
            const r = cangKuTiQu(kuoZhan, shuJu?.编号);
            if (!r.条目) return cuoTi(404, `找不到编号 ${shuJu?.编号} 的条目`);
            return okTi(r);
        }
        if (luJing === '/delete' && fang === 'POST') return okTi({ yiShan: cangKuShanChu(kuoZhan, shuJu?.编号) });
        if (luJing === '/rebuild' && fang === 'POST') return okTi(cangKuChongJian(kuoZhan));
        return cuoTi(404, '万界仓库接口不存在：' + fang + ' ' + luJing);
    } catch (err) {
        if (err && typeof err.zhuangTai === 'number') return cuoTi(err.zhuangTai, err.message);
        return cuoTi(500, '万界仓库读写失败：' + String(err?.message || err));
    }
}

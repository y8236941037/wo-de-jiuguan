/**
 * TuJian.mjs — 世界图鉴的存储（位置：服务端插件/wo-de-jiuguan/，由 index.mjs 和 WuPin.mjs 使用）
 *
 * 图鉴和「物品」面板共用这一份数据，按「存档」分开，每个种类一个文件夹，每个条目一个文件夹：
 *   插件功能区/故事区/图鉴/框架/数据/存档/<存档目录>/
 *     物品/
 *       索引.md                          自动生成：编号、名称、分类，点名称直接进入文件夹
 *       签页分类.json                     物品的分类（签页）图标 / 排序，没有物品的空分类也保留在这里
 *       青苹果-001/
 *         资料.json                      编号、名称、分类、数量、属性、来源、时间
 *         物品外形描述.txt
 *         物品效果.txt
 *         物品图标/占位符
 *         物品动画/占位符
 *     角色/
 *       索引.md
 *       艾琳-001/   资料.json、角色外形描述.txt、角色简介.txt、角色图标/占位符、角色动画/占位符
 *     技能/
 *       索引.md
 *       火球术-001/ 资料.json、技能外形描述.txt、技能效果.txt、技能图标/占位符、技能动画/占位符
 *
 * 编号：每个种类从 001 开始按添加顺序编号，文件夹名 = 名称-编号。同一种类里同名只会有一条（同名就更新）。
 * 「存档」= 酒馆里正在打开的聊天记录；<存档目录> 由前端（CunDang.js）算出，随每个请求传来。
 *
 * 旧版「物品」面板的数据（插件功能区/故事区/物品/框架面板/面板数据样式/存档/…/内容/<签页>/*.json）
 * 第一次打开这份存档时会自动迁移到这里，只迁一次（迁移标记：存档/<存档目录>/物品迁移完成.txt）。旧文件不删除。
 *
 * 接口（index.mjs 注册，挂在 /api/plugins/wo-de-jiuguan 下）：
 *   GET  /tujian/state?存档=…                  → { ok, 数量:{物品,角色,技能}, 路径 }
 *   GET  /tujian/list?存档=…&种类=物品          → { ok, 种类, 条目:[…], 总数 }
 *   POST /tujian/save   { 存档, 条目:[…] }     → { ok, 新增, 更新, 未变 }     一次最多 200 条
 *   POST /tujian/delete { 存档, 种类, id }     → { ok, yiShan }
 *   GET  /tujian/world?存档=…&名称?=…          → { ok, 当前世界:{ 玩家背包, NPC, 属性, 标记, 解锁 } }
 *   POST /tujian/world/save { 存档, 名称?, 当前世界 } → { ok, 已存, 当前世界 }（工具写回当前世界）
 *   「物品」面板的接口在 WuPin.mjs（/items/*），同样读写这份数据。
 */
import { cangKuDu } from './WanJieCangKu.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { qingXiWenJianMing } from './GongJu.mjs';
import { cunDangQianShiJieLu, dingWeiDangQianShiJie, xieCunDangQianShiJie } from './CangKuCunDang.mjs';

/** 图鉴数据目录（相对扩展目录） */
export const TU_JIAN_LU = ['插件功能区', '故事区', '图鉴', '框架', '数据'];
/** 旧版物品面板的数据目录（只用来迁移） */
const JIU_WU_PIN_LU = ['插件功能区', '故事区', '物品', '框架面板', '面板数据样式'];

export const TU_JIAN_ZHONG_LEI = Object.freeze(['物品', '角色', '技能']);

/** 每个种类的文件名 */
const WEN_JIAN = {
    物品: { 描述: '物品外形描述.txt', 效果: '物品效果.txt', 效果名: '效果', 图标: '物品图标', 动画: '物品动画' },
    角色: { 描述: '角色外形描述.txt', 效果: '角色简介.txt', 效果名: '简介', 图标: '角色图标', 动画: '角色动画' },
    技能: { 描述: '技能外形描述.txt', 效果: '技能效果.txt', 效果名: '效果', 图标: '技能图标', 动画: '技能动画' },
};

const MING_ZUI_CHANG = 60;
const FEN_LEI_ZUI_CHANG = 20;
const NEI_RONG_ZUI_CHANG = 2000;
const LAI_YUAN_ZUI_DUO = 20;
const LAI_YUAN_ZI_ZUI_CHANG = 80;
const LIST_ZUI_DUO = 1000;
const SAVE_PI_LIANG = 200;
const WEI_FEN_LEI = '未分类';

const CUN_DANG_TISHI = '请先打开一个聊天存档：在酒馆里选中角色或群聊，打开它的聊天记录，再使用图鉴。';
const BAO_LIU_MING = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export class TuJianCuo extends Error {
    constructor(zhuangTai, message) {
        super(message);
        this.zhuangTai = zhuangTai;
    }
}

/* ---------------- 校验 ---------------- */

/** 存档目录名校验：能当文件夹名、不超长、不以点开头（防路径穿越）；不合格抛 400 */
export function jiaoYanCunDang(ming) {
    const s = String(ming ?? '').trim();
    if (!s) throw new TuJianCuo(400, CUN_DANG_TISHI);
    if (s.length > 160 || s.startsWith('.') || qingXiWenJianMing(s) !== s) {
        throw new TuJianCuo(400, '存档标识不合法，请关掉聊天重新打开');
    }
    return s;
}

export function jiaoYanZhongLei(zl) {
    const s = String(zl ?? '').trim();
    if (!TU_JIAN_ZHONG_LEI.includes(s)) throw new TuJianCuo(400, '图鉴种类只能是 物品、角色、技能');
    return s;
}

/** 分类（物品的签页）名：能当文件夹名、不超长 */
export function jiaoYanFenLei(ming) {
    const s = String(ming ?? '').trim();
    if (!s) throw new TuJianCuo(400, '分类不能为空');
    if (s.length > FEN_LEI_ZUI_CHANG) throw new TuJianCuo(400, `分类名最多 ${FEN_LEI_ZUI_CHANG} 个字`);
    if (qingXiWenJianMing(s) !== s) {
        throw new TuJianCuo(400, '分类名里有不能当文件夹名的字符（\\ / : * ? " < > |），换一个名字吧');
    }
    return s;
}

/** 编号校验：纯数字，防路径穿越 */
function jiaoYanBianHao(id) {
    const s = String(id ?? '').trim();
    if (!/^[0-9]{1,6}$/.test(s)) throw new TuJianCuo(400, '记录编号不合法');
    return s.padStart(3, '0');
}

/* ---------------- 路径 ---------------- */

/** 扩展目录 + 存档目录 → 图鉴路径（扩展目录不存在返回 null） */
export function tuJianLuJing(kuoZhan, cunDang = '') {
    if (!kuoZhan) return null;
    const shuJu = path.join(kuoZhan, ...TU_JIAN_LU);
    const cunMuLu = cunDang ? path.join(shuJu, '存档', cunDang) : null;
    return {
        shuJu,
        cunDang: cunDang || '',
        cunMuLu,
        zhongLei: (zl) => (cunMuLu ? path.join(cunMuLu, zl) : null),
        jiuWuPinLu: path.join(kuoZhan, ...JIU_WU_PIN_LU),
    };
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
    const linShi = file + '.tmp-' + process.pid + '-' + Date.now();
    fs.writeFileSync(linShi, text, 'utf8');
    fs.renameSync(linShi, file);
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

function qingLiLaiYuan(list) {
    const out = [];
    for (const x of Array.isArray(list) ? list : []) {
        const s = qieZi(x, LAI_YUAN_ZI_ZUI_CHANG);
        if (s && !out.includes(s)) out.push(s);
        if (out.length >= LAI_YUAN_ZUI_DUO) break;
    }
    return out;
}

function bianHaoWenZi(n) {
    return String(n).padStart(3, '0');
}

function wenJianMing(ming, bianHao) {
    const safe = (qingXiWenJianMing(ming).slice(0, 30).trim() || '未命名').replace(/[. ]+$/g, '') || '未命名';
    return `${safe}-${bianHao}`;
}

/** 文件里的表格单元格：去掉会破坏表格的字符 */
function biaoGeZi(s) {
    return String(s ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
}

/* ---------------- 条目读写 ---------------- */

/** 扫描一个种类文件夹 → [{ dir, rec }]（只认带 资料.json 的子文件夹） */
function saoZhongLei(dir) {
    if (!dir || !fs.existsSync(dir)) return [];
    const out = [];
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!d.isDirectory() || d.name.startsWith('.')) continue;
        const full = path.join(dir, d.name);
        const rec = duJson(path.join(full, '资料.json'));
        if (!rec || typeof rec.名称 !== 'string') continue;
        out.push({ dir: full, rec });
    }
    out.sort((a, b) => Number(a.rec.编号 || 0) - Number(b.rec.编号 || 0));
    return out;
}

// 玩家记录是本档图鉴的筛选结果。人工决定优先，重扫不会覆盖；记录不代表拥有。
function ziDongJiLu(zl, rec, 描述) {
    const 剧情 = (rec.来源 || []).some(x => /^(聊天 第\d+条|聊天提取（)/.test(x));
    if (zl === '角色') {
        if (剧情 && /(?:^|\n)(?:已接触[：:]\s*(?:是|已接触)|关系网[：:].*?(?:玩家|\{\{user\}\})[：:]\s*已接触)/.test(描述)) return '已接触';
        return '';
    }
    if (zl !== '物品') return '';
    if (/^(?:稀有|珍稀|史诗|传说|神器|神话)/.test(rec.分类) ||
        /(?:^|\n)(?:稀有度|品质)[：:]\s*(?:稀有|珍稀|史诗|传说|神话)/.test(描述)) return '稀有物品';
    if (剧情 || /^(?:剧情|任务|关键道具)/.test(rec.分类)) return '剧情物品';
    return '';
}

function xiaoXi(zl, dir, rec) {
    const wj = WEN_JIAN[zl];
    const 描述 = duWen(path.join(dir, wj.描述));
    const 自动 = rec.自动记录 ?? ziDongJiLu(zl, rec, 描述);
    return {
        玩家记录: rec.玩家标记 === '忽略' ? '' : rec.玩家标记 || 自动,
        玩家标记: rec.玩家标记 || '',
        投放编号: rec.投放编号 || '',
        id: String(rec.id || bianHaoWenZi(rec.编号 || 0)),
        种类: zl,
        编号: Number(rec.编号) || 0,
        名称: String(rec.名称 || ''),
        分类: String(rec.分类 || ''),
        描述,
        效果: duWen(path.join(dir, wj.效果)),
        效果名: wj.效果名,
        数量: rec.数量 === undefined ? undefined : Number(rec.数量) || 0,
        属性: Array.isArray(rec.属性) ? rec.属性 : undefined,
        来源: Array.isArray(rec.来源) ? rec.来源 : [],
        首次: Number(rec.首次) || Number(rec.创建时间) || 0,
        更新: Number(rec.更新) || Number(rec.更新时间) || 0,
        文件夹: path.basename(dir),
        已消失: !!rec.已消失,
    };
}

/** 写入一个条目的全部文件（资料 + 描述 + 效果 + 图标 / 动画占位符） */
function xieTiaoMu(dir, zl, rec, 描述, 效果) {
    const wj = WEN_JIAN[zl];
    fs.mkdirSync(dir, { recursive: true });
    xieJson(path.join(dir, '资料.json'), rec);
    xieFile(path.join(dir, wj.描述), 描述 ?? '');
    xieFile(path.join(dir, wj.效果), 效果 ?? '');
    for (const sub of [wj.图标, wj.动画]) {
        const p = path.join(dir, sub, '占位符');
        if (!fs.existsSync(p)) xieFile(p, '（占位符：酒馆还没有游戏化，之后再放入' + sub + '）\n');
    }
}

/** 重写某个种类的 索引.md */
function xieSuoYin(lj, zl) {
    const dir = lj.zhongLei(zl);
    if (!dir) return;
    const list = saoZhongLei(dir);
    const lines = [
        `# ${zl}索引`,
        '',
        `共 ${list.length} 条。点击名称进入对应文件夹，里面有外形描述、${WEN_JIAN[zl].效果名}、图标和动画。`,
        '',
        `| 编号 | 名称 | 分类 | 更新 |`,
        `| --- | --- | --- | --- |`,
    ];
    for (const { dir: d, rec } of list) {
        const ming = biaoGeZi(rec.名称);
        const link = encodeURI(path.basename(d)) + '/';
        const shiJian = rec.更新 ? new Date(rec.更新).toISOString().slice(0, 16).replace('T', ' ') : '';
        lines.push(`| ${bianHaoWenZi(rec.编号 || 0)} | [${ming}](${link}) | ${biaoGeZi(rec.分类) || '—'}${rec.已消失 ? ' · 已消失' : ''} | ${shiJian} |`);
    }
    lines.push('');
    xieFile(path.join(dir, '索引.md'), lines.join('\n'));
}

/** 按名称找条目（同一种类里名称相同即同一条） */
function zhaoMing(lj, zl, ming) {
    return saoZhongLei(lj.zhongLei(zl)).find((x) => x.rec.名称 === ming) || null;
}

function zhaoBianHao(lj, zl, bianHao) {
    return saoZhongLei(lj.zhongLei(zl)).find((x) => bianHaoWenZi(x.rec.编号 || 0) === bianHao) || null;
}

function xiaYiBianHao(lj, zl) {
    const list = saoZhongLei(lj.zhongLei(zl));
    const max = list.reduce((m, x) => Math.max(m, Number(x.rec.编号) || 0), 0);
    return max + 1;
}

/**
 * 新增或合并一条（按 种类 + 名称）。内容没变返回 未变。
 * @returns {{ 结果: '新增'|'更新'|'未变', rec: object, dir: string }}
 */
export function baoCunTiaoMu(lj, zl, shuJu) {
    const ming = qieZi(shuJu.名称, MING_ZUI_CHANG);
    if (!ming) throw new TuJianCuo(400, '名称不能为空');
    const now = Date.now();
    const 描述 = qieZi(shuJu.描述, NEI_RONG_ZUI_CHANG);
    const 效果 = qieZi(shuJu.效果, NEI_RONG_ZUI_CHANG);
    const 分类新 = shuJu.分类 === undefined ? '' : qieZi(shuJu.分类, FEN_LEI_ZUI_CHANG);
    const 来源新 = qingLiLaiYuan(shuJu.来源);

    const 自动 = zl === '角色' && typeof shuJu.已接触 === 'boolean'
        ? (shuJu.已接触 && 来源新.some(x => x.startsWith('聊天')) ? '已接触' : '')
        : ziDongJiLu(zl, { 分类: 分类新, 来源: 来源新 }, 描述);
    const jiu = zhaoMing(lj, zl, ming);
    if (!jiu) {
        const bh = bianHaoWenZi(xiaYiBianHao(lj, zl));
        const dir = path.join(lj.zhongLei(zl), wenJianMing(ming, bh));
        const rec = {
            id: bh,
            编号: Number(bh),
            种类: zl,
            名称: ming,
            分类: 分类新 || WEI_FEN_LEI,
            来源: 来源新,
            首次: now,
            更新: now,
        };
        if (zl === '物品') {
            rec.数量 = shuJu.数量 === undefined ? 1 : Math.max(0, Math.floor(Number(shuJu.数量) || 0));
            rec.属性 = Array.isArray(shuJu.属性) ? shuJu.属性 : [];
        }
        rec.自动记录 = 自动;
        if (shuJu.投放编号) rec.投放编号 = shuJu.投放编号;
        xieTiaoMu(dir, zl, rec, 描述, 效果);
        return { 结果: '新增', rec, dir };
    }

    const oldWen = duWen(path.join(jiu.dir, WEN_JIAN[zl].描述));
    const oldXiao = duWen(path.join(jiu.dir, WEN_JIAN[zl].效果));
    const laiYuan = qingLiLaiYuan([...(jiu.rec.来源 || []), ...来源新]);
    const next = {
        ...jiu.rec,
        名称: ming,
        分类: 分类新 || jiu.rec.分类 || WEI_FEN_LEI,
        来源: laiYuan,
        首次: jiu.rec.首次 || now,
    };
    if (zl === '物品') {
        if (shuJu.数量 !== undefined) next.数量 = Math.max(0, Math.floor(Number(shuJu.数量) || 0));
        if (Array.isArray(shuJu.属性)) next.属性 = shuJu.属性;
    }
    const newWen = 描述 || oldWen;
    const newXiao = 效果 || oldXiao;
    const 旧自动 = jiu.rec.自动记录 ?? ziDongJiLu(zl, jiu.rec, oldWen);
    next.自动记录 = 旧自动 === '稀有物品' ? 旧自动 : 自动 || 旧自动;
    const same =
        next.自动记录 === (jiu.rec.自动记录 || '') &&
        next.分类 === jiu.rec.分类 &&
        JSON.stringify(next.来源) === JSON.stringify(jiu.rec.来源 || []) &&
        JSON.stringify(next.属性 ?? null) === JSON.stringify(jiu.rec.属性 ?? null) &&
        next.数量 === jiu.rec.数量 &&
        newWen === oldWen &&
        newXiao === oldXiao;
    if (same) return { 结果: '未变', rec: jiu.rec, dir: jiu.dir };
    next.更新 = now;
    xieTiaoMu(jiu.dir, zl, next, newWen, newXiao);
    return { 结果: '更新', rec: next, dir: jiu.dir };
}

/* ---------------- 旧物品数据迁移 ---------------- */

/** 把旧版「物品」面板的数据迁移进图鉴（每份存档只迁一次） */
export function qianYiJiuWuPin(lj, kuoZhan) {
    const biaoJi = path.join(lj.cunMuLu, '物品迁移完成.txt');
    if (fs.existsSync(biaoJi)) return 0;
    const jiuCun = path.join(lj.jiuWuPinLu, '存档', lj.cunDang);
    const jiuNei = path.join(jiuCun, '内容');
    let shu = 0;
    if (fs.existsSync(jiuNei)) {
        const fenLei = duJson(path.join(jiuCun, '签页分类.json'), {}).签页 || {};
        for (const siYe of fs.readdirSync(jiuNei, { withFileTypes: true })) {
            if (!siYe.isDirectory()) continue;
            for (const f of fs.readdirSync(path.join(jiuNei, siYe.name))) {
                if (!f.endsWith('.json')) continue;
                const raw = duJson(path.join(jiuNei, siYe.name, f));
                if (!raw || typeof raw.名称 !== 'string' || !raw.名称.trim()) continue;
                const shuXing = Array.isArray(raw.属性) ? raw.属性 : [];
                try {
                    baoCunTiaoMu(lj, '物品', {
                        名称: raw.名称,
                        分类: siYe.name,
                        描述: raw.描述 || '',
                        数量: raw.数量,
                        属性: shuXing,
                        来源: ['旧版物品面板'],
                    });
                    shu++;
                } catch {
                    /* 单条迁移失败不影响其它 */
                }
            }
        }
        // 分类的图标 / 排序（包括没有物品的空分类）一并带过来
        const p = path.join(lj.zhongLei('物品'), '签页分类.json');
        const cur = duJson(p, { 签页: {} });
        cur.签页 = cur.签页 && typeof cur.签页 === 'object' ? cur.签页 : {};
        for (const [ming, cfg] of Object.entries(fenLei)) {
            if (!cfg || typeof cfg !== 'object') continue;
            cur.签页[ming] = { ...cfg, ...(cur.签页[ming] || {}) };
        }
        xieJson(p, cur);
    }
    xieFile(biaoJi, `从旧版物品面板迁移了 ${shu} 条。旧文件保留在 插件功能区/故事区/物品/框架面板/面板数据样式/存档/ 下，确认无误后可以手动删除。\n`);
    return shu;
}

/* ---------------- 存档初始化 ---------------- */

/** 建好三个种类文件夹、索引、迁移旧数据（幂等，每次请求前调用一次） */
export function queBaoCunDang(lj, kuoZhan) {
    if (!lj.cunMuLu) throw new TuJianCuo(400, CUN_DANG_TISHI);
    for (const zl of TU_JIAN_ZHONG_LEI) {
        fs.mkdirSync(lj.zhongLei(zl), { recursive: true });
    }
    const qianYi = kuoZhan ? qianYiJiuWuPin(lj, kuoZhan) : 0;
    for (const zl of TU_JIAN_ZHONG_LEI) {
        if (qianYi > 0 || !fs.existsSync(path.join(lj.zhongLei(zl), '索引.md'))) xieSuoYin(lj, zl);
    }
}

/* ---------------- 对外：通用图鉴（/tujian/*） ---------------- */

export function tuJianShuLiang(lj) {
    const 数量 = {};
    for (const zl of TU_JIAN_ZHONG_LEI) 数量[zl] = saoZhongLei(lj.zhongLei(zl)).length;
    return 数量;
}

export function tuJianLie(lj, zl, journal = false) {
    return saoZhongLei(lj.zhongLei(zl))
        .map(({ dir, rec }) => xiaoXi(zl, dir, rec))
        .filter(x => !journal || x.玩家记录)
        .sort((a, b) => (b.更新 || 0) - (a.更新 || 0) || a.名称.localeCompare(b.名称, 'zh'))
        .slice(0, LIST_ZUI_DUO);
}

export function tuJianBaoCun(lj, list) {
    if (list.length > SAVE_PI_LIANG) throw new TuJianCuo(400, `一次最多保存 ${SAVE_PI_LIANG} 条`);
    let xinZeng = 0;
    let gengXin = 0;
    let weiBian = 0;
    const touched = new Set();
    for (const raw of list) {
        const zl = jiaoYanZhongLei(raw?.种类);
        const r = baoCunTiaoMu(lj, zl, {
            名称: raw?.名称,
            分类: raw?.分类,
            描述: raw?.内容 ?? raw?.描述,
            效果: raw?.效果,
            来源: raw?.来源,
            已接触: raw?.已接触,
            数量: raw?.数量,
            属性: raw?.属性,
        });
        if (r.结果 === '新增') xinZeng++;
        else if (r.结果 === '更新') gengXin++;
        else weiBian++;
        if (r.结果 !== '未变') touched.add(zl);
    }
    for (const zl of touched) xieSuoYin(lj, zl);
    return { 新增: xinZeng, 更新: gengXin, 未变: weiBian };
}

function biaoJiWanJia(lj, data) {
    const zl = jiaoYanZhongLei(data.种类);
    const 可选 = zl === '角色' ? ['已接触'] : ['稀有物品', '剧情物品'];
    if (zl === '技能' || ![...可选, '忽略', '自动'].includes(data.标记)) throw new TuJianCuo(400, '玩家记录类型不正确');
    const hit = zhaoBianHao(lj, zl, jiaoYanBianHao(data.id));
    if (!hit || hit.rec.名称 !== data.名称) throw new TuJianCuo(409, '条目已变化，请刷新图鉴');
    if (data.标记 === '自动') delete hit.rec.玩家标记;
    else hit.rec.玩家标记 = data.标记;
    xieJson(path.join(hit.dir, '资料.json'), hit.rec);
    return { 条目: xiaoXi(zl, hit.dir, hit.rec) };
}

// 只接受仓库编号，从服务端读取原件。重复投放不加数量，跨版本同名不覆盖。
function touFang(kuoZhan, lj, data) {
    const { 条目: x } = cangKuDu(kuoZhan, data.编号);
    if (x.已消失 || x.唯一性 || x.可复制性 === false) throw new TuJianCuo(409, '该条目已消失或不可复制，无法跨世界投放');
    const zl = jiaoYanZhongLei(x.种类);
    const 名称 = qieZi(x.名称, MING_ZUI_CHANG);
    if (名称 !== x.名称 || data.条目名 !== 名称 || data.种类 !== zl) throw new TuJianCuo(409, '请刷新背包并确认名称不超过 60 字');
    const 旧 = zhaoMing(lj, zl, 名称);
    const 编号 = String(x.编号);
    if (旧 && 旧.rec.投放编号 !== 编号) throw new TuJianCuo(409, '本局图鉴已有同名条目，已保留原资料');
    const 目标 = { 存档: lj.cunDang, 名称: data.名称 };
    const 位置 = dingWeiDangQianShiJie(kuoZhan, 目标);
    const 世界 = 位置.存在 ? duJson(位置.路径) : {};
    const 字段 = zl === '角色' ? 'NPC' : zl === '物品' ? '玩家背包' : '';
    if (!世界 || (字段 && 世界[字段] !== undefined && !Array.isArray(世界[字段]))) {
        throw new TuJianCuo(409, '本局存档格式异常，已停止投放');
    }
    const 已有 = 字段 && (世界[字段] || []).find(t => (typeof t === 'string' ? t : t?.名称 || t?.名字) === 名称);
    if (已有 && 已有.投放编号 !== 编号) throw new TuJianCuo(409, '本局已有同名人物或物品，已保留原记录');
    if (旧 && (旧.rec.已投放 || 已有 || !字段)) return { 结果: '已投放', 种类: zl };
    const 来源 = ['万界背包 #' + 编号 + (x.来源世界 ? ' · ' + x.来源世界 : '')];
    const 资料 = { 名称, 分类: x.原分类 || x.分类, 描述: x.简介, 效果: x.效果, 属性: x.属性, 来源, 投放编号: 编号 };
    const hit = 旧 || baoCunTiaoMu(lj, zl, 资料);
    xieSuoYin(lj, zl);
    if (字段 && !已有) {
        const 新 = { 名称, 分类: 资料.分类, 简介: x.简介, 效果: x.效果, 投放编号: 编号, 来源世界: x.来源世界 };
        if (zl === '角色') 新.物品 = [];
        else Object.assign(新, { 数量: 1, 属性: x.属性 });
        世界[字段] = [...(世界[字段] || []), 新];
        xieCunDangQianShiJie(kuoZhan, 目标, 世界);
    }
    hit.rec.已投放 = true;
    xieJson(path.join(hit.dir, '资料.json'), hit.rec);
    return { 结果: '投放成功', 种类: zl };
}

export function tuJianShanChu(lj, zl, id) {
    const jiaoYan = jiaoYanBianHao(id);
    const hit = zhaoBianHao(lj, zl, jiaoYan);
    if (!hit) return false;
    fs.rmSync(hit.dir, { recursive: true, force: true });
    xieSuoYin(lj, zl);
    return true;
}

/* ---------------- 唯一物品：已消失 ---------------- */

/**
 * 唯一物品被提取后：图鉴里不留原资料，只留一条「已消失」记录（保留 名称/分类/属性/来源世界，便于以后追溯）。
 * 调用方（/tujian/vanish）同时通知万界仓库把资料搬进 已消失/。
 * @returns {{ 结果:'已消失'|'不存在', rec?:object }}
 */
export function tuJianBiaoJiYiXiaoShi(lj, zl, ming) {
    const name = qieZi(ming, MING_ZUI_CHANG);
    if (!name) throw new TuJianCuo(400, '名称不能为空');
    const hit = zhaoMing(lj, zl, name);
    if (!hit) return { 结果: '不存在' };
    const now = Date.now();
    const next = {
        ...hit.rec,
        已消失: true,
        消失时间: now,
        更新: now,
        来源: qingLiLaiYuan([...(hit.rec.来源 || []), '已被提取（已消失）']),
    };
    // 原文搬到 已消失/ 下面留档（曾经可抄的信息），原文件夹删除、索引保留（索引里会标 已消失）
    const jiuDir = hit.dir;
    const xiaoDir = path.join(lj.zhongLei(zl), '已消失', path.basename(jiuDir));
    fs.mkdirSync(xiaoDir, { recursive: true });
    try {
        for (const f of fs.readdirSync(jiuDir)) {
            const p = path.join(jiuDir, f);
            const q = path.join(xiaoDir, f);
            try { fs.renameSync(p, q); } catch { /* 跨设备 / 被占用时忽略，下面会重写 资料.json */ }
        }
        fs.rmSync(jiuDir, { recursive: true, force: true });
    } catch { /* 忽略 */ }
    xieJson(path.join(xiaoDir, '资料.json'), next);
    xieSuoYin(lj, zl);
    return { 结果: '已消失', rec: next, 文件夹: path.join('已消失', path.basename(jiuDir)) };
}

/* ---------------- 对外：物品（给 WuPin.mjs 用） ---------------- */

/** 物品面板的「签页」= 物品的分类；分类列表 = 有物品的分类 + 签页分类.json 里记下的空分类 */
export function wuPinSiYe(lj) {
    const dir = lj.zhongLei('物品');
    const cfgFile = path.join(dir, '签页分类.json');
    const cfg = duJson(cfgFile, { 签页: {} }).签页 || {};
    const count = new Map();
    for (const { rec } of saoZhongLei(dir)) {
        const fl = rec.分类 || WEI_FEN_LEI;
        count.set(fl, (count.get(fl) || 0) + 1);
    }
    const names = new Set([...count.keys(), ...Object.keys(cfg)]);
    const tabs = [...names].map((ming) => {
        const c = cfg[ming] && typeof cfg[ming] === 'object' ? cfg[ming] : {};
        const px = Number(c.排序);
        return {
            名称: ming,
            图标: typeof c.图标 === 'string' && c.图标 ? c.图标 : 'fa-solid fa-box-open',
            排序: Number.isFinite(px) ? px : 999,
            数量: count.get(ming) || 0,
        };
    });
    tabs.sort((a, b) => a.排序 - b.排序 || a.名称.localeCompare(b.名称, 'zh'));
    return tabs;
}

function wuPinXingShi(x) {
    return {
        id: x.id,
        名称: x.名称,
        签页: x.分类,
        描述: x.描述,
        数量: x.数量 === undefined ? 1 : x.数量,
        属性: x.属性 || [],
        创建时间: x.首次,
        更新时间: x.更新,
    };
}

export function wuPinLie(lj, siYe) {
    return tuJianLie(lj, '物品')
        .filter((x) => (x.分类 || WEI_FEN_LEI) === siYe)
        .sort((a, b) => a.首次 - b.首次 || a.名称.localeCompare(b.名称, 'zh'))
        .map(wuPinXingShi);
}

/** 新建或修改一个物品。id 为空 = 新建；改名时文件夹跟着改名 */
export function wuPinBaoCun(lj, siYeRaw, raw) {
    const siYe = jiaoYanFenLei(siYeRaw);
    const ming = qieZi(raw.名称, MING_ZUI_CHANG);
    if (!ming) throw new TuJianCuo(400, '物品名称不能为空');
    if (String(raw.名称 ?? '').trim().length > MING_ZUI_CHANG) throw new TuJianCuo(400, `物品名称最多 ${MING_ZUI_CHANG} 个字`);
    const now = Date.now();
    const shu = raw.数量 === undefined || raw.数量 === '' ? 1 : Math.max(0, Math.floor(Number(raw.数量) || 0));
    const shuXing = (Array.isArray(raw.属性) ? raw.属性 : [])
        .map((x) => ({ 名: qieZi(x?.名, 20), 值: qieZi(x?.值, 200) }))
        .filter((x) => x.名);

    if (raw.id) {
        const bh = jiaoYanBianHao(raw.id);
        const hit = zhaoBianHao(lj, '物品', bh);
        if (!hit) throw new TuJianCuo(404, '这个物品已经不存在了，请刷新');
        const rec = {
            ...hit.rec,
            名称: ming,
            分类: siYe,
            数量: shu,
            属性: shuXing,
            更新: now,
        };
        const wen = qieZi(raw.描述, NEI_RONG_ZUI_CHANG);
        const xiao = duWen(path.join(hit.dir, WEN_JIAN.物品.效果));
        let dir = hit.dir;
        const want = path.join(lj.zhongLei('物品'), wenJianMing(ming, bh));
        if (path.resolve(want) !== path.resolve(hit.dir)) {
            if (fs.existsSync(want)) throw new TuJianCuo(400, `已经有「${ming}」这个物品了`);
            fs.renameSync(hit.dir, want);
            dir = want;
        }
        xieTiaoMu(dir, '物品', rec, wen, xiao);
        xieSuoYin(lj, '物品');
        return { wuPin: wuPinXingShi(xiaoXi('物品', dir, rec)), xinJian: false };
    }

    const r = baoCunTiaoMu(lj, '物品', { 名称: ming, 分类: siYe, 描述: raw.描述, 数量: shu, 属性: shuXing, 来源: ['手动添加'] });
    xieSuoYin(lj, '物品');
    return { wuPin: wuPinXingShi(xiaoXi('物品', r.dir, r.rec)), xinJian: r.结果 === '新增' };
}

export function wuPinShanChu(lj, id) {
    return tuJianShanChu(lj, '物品', id);
}

/** 新建分类（签页）：记在 签页分类.json 里，没有物品也会保留 */
export function wuPinChuangJianSiYe(lj, { ming, tuBiao, paiXu } = {}) {
    const siYe = jiaoYanFenLei(ming);
    const dir = lj.zhongLei('物品');
    const cfgFile = path.join(dir, '签页分类.json');
    const cur = duJson(cfgFile, { 签页: {} });
    cur.签页 = cur.签页 && typeof cur.签页 === 'object' ? cur.签页 : {};
    if (cur.签页[siYe] || wuPinSiYe(lj).some((t) => t.名称 === siYe)) {
        throw new TuJianCuo(400, `已经有「${siYe}」这个签页了`);
    }
    const cfg = {};
    if (typeof tuBiao === 'string' && /^fa-[a-z0-9-]+( fa-[a-z0-9-]+)?$/.test(tuBiao.trim())) cfg.图标 = tuBiao.trim();
    const px = Number(paiXu);
    if (Number.isFinite(px)) cfg.排序 = px;
    cur.签页[siYe] = cfg;
    xieJson(cfgFile, cur);
    return siYe;
}

/** 删除分类：只能删空分类（里面有物品要先删掉或改分类） */
export function wuPinShanSiYe(lj, ming) {
    const siYe = jiaoYanFenLei(ming);
    const n = saoZhongLei(lj.zhongLei('物品')).filter((x) => (x.rec.分类 || WEI_FEN_LEI) === siYe).length;
    if (n) throw new TuJianCuo(400, `签页「${siYe}」里还有 ${n} 个物品，先把它们删掉或移到别的签页`);
    const cfgFile = path.join(lj.zhongLei('物品'), '签页分类.json');
    const cur = duJson(cfgFile, { 签页: {} });
    if (cur.签页 && siYe in cur.签页) {
        delete cur.签页[siYe];
        xieJson(cfgFile, cur);
        return true;
    }
    return false;
}

/* ---------------- 路由（/tujian/*） ---------------- */

const okTi = (ti) => ({ zhuangTai: 200, ti: { ok: true, ...ti } });
const cuoTi = (zhuangTai, cuo) => ({ zhuangTai, ti: { ok: false, cuo } });

/**
 * 处理一次图鉴请求（纯逻辑：不碰 express，方便单测）
 * @param {object} opts
 * @param {string} opts.fangFa   'GET' | 'POST'
 * @param {string} opts.lu       '/state' | '/list' | '/save' | '/delete'
 * @param {object} [opts.canShu] 查询参数（GET）
 * @param {object} [opts.shuJu]  POST 的 JSON 体
 * @param {string} [opts.kuoZhan] 扩展目录
 */
export function chuLiTuJian({ fangFa = 'GET', lu = '/', canShu = {}, shuJu = {}, kuoZhan } = {}) {
    const fang = String(fangFa || 'GET').toUpperCase();
    const luJing = String(lu || '/');
    if (!kuoZhan) return cuoTi(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');

    try {
        const cunRaw = fang === 'GET' ? canShu?.存档 : shuJu?.存档;
        const cunDang = jiaoYanCunDang(cunRaw);
        const lj = tuJianLuJing(kuoZhan, cunDang);
        queBaoCunDang(lj, kuoZhan);

        if (luJing === '/state' && fang === 'GET') {
            return okTi({ 存档: cunDang, 数量: tuJianShuLiang(lj), 路径: lj.cunMuLu });
        }
        if (luJing === '/list' && fang === 'GET') {
            const zl = jiaoYanZhongLei(canShu?.种类);
            const 条目 = tuJianLie(lj, zl, canShu.journal === '1');
            return okTi({ 种类: zl, 条目, 总数: 条目.length });
        }
        if (luJing === '/journal' && fang === 'POST') return okTi(biaoJiWanJia(lj, shuJu));
        if (luJing === '/deploy' && fang === 'POST') return okTi(touFang(kuoZhan, lj, shuJu));
        if (luJing === '/save' && fang === 'POST') {
            return okTi(tuJianBaoCun(lj, Array.isArray(shuJu?.条目) ? shuJu.条目 : []));
        }
        if (luJing === '/world' && fang === 'GET') {
            // 当前世界 panel 读存档快照（/savedata/sync 写进来的 当前世界.json）
            // 文件夹名统一走 CangKuCunDang：按 文件夹 > 名称 > 存档 找已存在的那份（兼容旧调用只传 存档）
            void cunDangQianShiJieLu;
            const 定位 = dingWeiDangQianShiJie(kuoZhan, {
                文件夹: canShu?.文件夹,
                名称: canShu?.名称,
                存档: cunDang,
            });
            const 当前 = duJson(定位.路径, null);
            return okTi({
                存档: cunDang,
                文件夹: path.basename(path.dirname(定位.路径)),
                有存档: 定位.存在,
                当前世界: 当前 || { 玩家背包: [], NPC: [], 属性: {}, 标记: {}, 解锁: [] },
            });
        }
        if (luJing === '/world/save' && fang === 'POST') {
            // 写回当前世界（智能体「执行玩法」工具：给物品 / 改属性 / 解锁 / 设标记）
            const 结果 = xieCunDangQianShiJie(
                kuoZhan,
                { 文件夹: shuJu?.文件夹, 名称: shuJu?.名称, 存档: cunDang },
                shuJu?.当前世界
            );
            return okTi({ 已存: true, ...结果 });
        }
        if (luJing === '/vanish' && fang === 'POST') {
            const zl = jiaoYanZhongLei(shuJu?.种类);
            return okTi(tuJianBiaoJiYiXiaoShi(lj, zl, shuJu?.名称));
        }
        if (luJing === '/delete' && fang === 'POST') {
            const zl = jiaoYanZhongLei(shuJu?.种类);
            return okTi({ yiShan: tuJianShanChu(lj, zl, shuJu?.id) });
        }
        return cuoTi(404, '图鉴接口不存在：' + fang + ' ' + luJing);
    } catch (err) {
        if (err && typeof err.zhuangTai === 'number') return cuoTi(err.zhuangTai, err.message);
        return cuoTi(500, '图鉴读写失败：' + String(err?.message || err));
    }
}

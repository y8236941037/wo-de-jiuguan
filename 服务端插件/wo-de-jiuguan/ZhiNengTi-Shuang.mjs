/**
 * ZhiNengTi-Shuang.mjs — 双智能体协同的服务端（位置：服务端插件/wo-de-jiuguan/）
 *
 * 参考 F:/游戏创作/修仙游戏2/…/本体/青溪镇/智能体/协同/ 的 Python 实现，
 * 搬到酒馆插件里做「插件内置智能体」的大脑：
 *
 *   · 故事智能体（玩家向）：整理长文本 / 故事 / 回答玩家，回复里附一份「任务列表」（固定 JSON 结构）
 *       → 有任务时激活总控智能体（后台静默执行）
 *   · 总控智能体（干活）：按任务列表逐条执行工具（读/写/删图鉴、读/写意见、列方案、生图、找源码、完成），
 *       连续执行直到待办全部结束；每一步落盘（任务状态 + 对话），支持断点续跑
 *   · 总控结束后生成「总结信息」，自动回传给故事智能体 → 故事智能体据此向玩家反馈（闭环）
 *
 * 两个智能体各自独立的配置、会话、响应模式：
 *   配置  插件本体/主面板/智能体/储存的配置/故事智能体.json、总控智能体.json
 *     { 响应模式: 'json' | 'tools', 语言方案: '<方案库里的语言方案名>', 绘图方案: '<绘图方案名>',
 *       温度, 思考: '关'|'少'|'中'|'多', 最大步数, 人设?, 提示词注入: { 酒馆预设合集数, 酒馆预设角色名, 世界书: [名], 角色卡: '' } }
 *     · 语言方案留空 = 用方案库第一个可用的；API 密钥不在这里存，一律走方案库（不返回密钥给前端）
 *   会话  插件本体/主面板/智能体/储存的会话/故事-<存档>.json、总控-<存档>.json
 *   任务  插件本体/主面板/智能体/储存的任务/<存档>/当前任务.json、历史/<任务号>.json
 *   日志  插件本体/主面板/智能体/储存的任务/<存档>/日志/<任务号>.log
 *   提示词 插件本体/主面板/智能体/提示词/故事智能体/核心.md、总控智能体/核心.md
 *          + 酒馆接入点（本版占位）：提示词/酒馆预设/*.md、提示词/世界书/*.md、提示词/角色卡/*.md
 *
 * 任务列表固定格式（故事智能体输出 → 总控解析；详见 协议说明）：
 *   { "任务号": "T…", "来源": "故事智能体", "存档": "<存档 jian>", "摘要": "<一句话>", "语气": "<关键词>",
 *     "需求": "<玩家原话或整理后的需求>",
 *     "任务列表": [ { "编号": "t1", "类型": "改数据|执行玩法|改文件|生图|查询|说明", "对象": "", "文件": "", "提示词": "",
 *                    "字段": "", "动作": "给物品|改属性|解锁|设标记|生图", "值": "", "说明": "", "依赖": [] } ] }
 *   故事输出文字里用 ```任务列表 … ``` 代码块包裹（JSON 模式里是 { 回复, 任务块 }）；
 *   总控只认：任务号 / 摘要 / 需求 / 任务列表（编号 / 类型 / 动作 / 对象 / 说明 / 提示词 / 依赖 …），
 *   每条任务的状态 ∈ 待办 / 进行中 / 完成 / 失败 / 跳过；
 *   总控在回复/工具参数里写「t1 完成：…；t2 跳过：…」，服务端按正则落状态。
 *
 * 接口（挂在 /api/plugins/wo-de-jiuguan 下，返回 { ok, … } 或 { ok:false, cuo }）：
 *   GET  /agent2/state?存档=…              → { ok, 故事配置, 总控配置(公开视图), 任务, 进度, 历史:[…], 提示词:{…} }
 *   POST /agent2/config   { 角色:'故事'|'总控', 配置:{…} }
 *   POST /agent2/story    { 存档, 存档名?, 玩家说, 自动跑总控? }
 *        → { ok, 全文, 回复, 任务列表, 要激活总控, 条数, 模式, 用法, 时间, 随后:{ 运行?, 总结?, 反馈?, 错误? } }
 *   POST /agent2/chat     { 存档, 存档名?, 玩家说 }        （直接和总控对话：有任务就推进，没有就当作新任务）
 *   POST /agent2/run      { 存档, 存档名?, 任务号?, 最大步数? } → { ok, 状态:'完成'|'进行中'|'没任务', 总结, 步数, 进度, 日志, 随后? }
 *   POST /agent2/continue { 存档, 存档名?, 最大步数? }     （断点续跑）
 *   POST /agent2/clear    { 存档, 目标:'故事'|'总控' }
 *   POST /agent2/task/delete { 存档 }                      （删掉未完成的当前任务）
 *
 * 所有「模型调用 / 工具调用」都从 opts.duiHua / opts.zhiXing 注入（index.mjs 里接到 duiHua / 前端工具分发器），
 * 方便单测和前端分发器复用；工具由前端执行（图鉴、意见本、方案库都在浏览器端的编辑存储里）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { tuJianLuJing, tuJianLie } from './TuJian.mjs';
import { dingWeiDangQianShiJie } from './CangKuCunDang.mjs';

export const 智能体根 = ['插件本体', '主面板', '智能体'];

/** 节点内各子目录（相对 智能体/） */
const 子目录 = {
    配置: ['储存的配置'],
    会话: ['储存的会话'],
    任务: ['储存的任务'],
    提示词: ['提示词'],
};

const 角色表 = { 故事: '故事智能体', 总控: '总控智能体' };

const 可改字段 = ['响应模式', '语言方案', '绘图方案', '温度', '思考', '最大步数', '人设', '提示词注入', '反馈用模板'];

const 默认人设 = {
    故事:
        '你是「我的酒馆」插件的故事智能体，面向玩家：帮玩家整理故事与长文本、答疑、聊角色与设定，语气亲切简洁。\n' +
        '当玩家需要插件动手做事（改图鉴、写意见、生图等）时，在回复末尾附一份「任务列表」（```任务列表 … ``` 代码块，JSON 格式），供总控智能体执行；普通闲聊不要附任务。',
    总控:
        '你是「我的酒馆」插件的总控智能体：按任务列表逐条干活，能调工具（读/写/删图鉴、读/写意见、列方案、生图、找源码）。\n' +
        '每次动手后简短汇报「t1 完成：…」或「t1 失败：…」，全部做完调「完成」工具并给一句总结；不确定的事先读数据再下结论，不要编造。',
};

const 空注入配置 = () => ({ 酒馆预设合集数: 0, 酒馆预设角色名: '', 世界书: [], NPC: '' });

const 默认配置 = {
    故事: { 响应模式: 'json', 语言方案: '', 绘图方案: '', 温度: 0.4, 思考: '关', 最大步数: 1, 人设: '', 反馈用模板: false, 提示词注入: 空注入配置() },
    总控: { 响应模式: 'tools', 语言方案: '', 绘图方案: '', 温度: 0.2, 思考: '少', 最大步数: 16, 人设: '', 反馈用模板: false, 提示词注入: 空注入配置() },
};

const 最多历史条 = 12;
const 会话上限 = 60;
const 故事会话上限 = 30;
const 状态集 = new Set(['待办', '进行中', '完成', '失败', '跳过']);
const 任务类型表 = ['改数据', '执行玩法', '改文件', '生图', '查询', '说明'];
const 动作表 = ['给物品', '改属性', '解锁', '设标记', '生图'];

/* ---------------- 小工具 ---------------- */

const okTi = (ti) => ({ zhuangTai: 200, ti: { ok: true, ...ti } });
const cuoTi = (zhuangTai, cuo) => ({ zhuangTai, ti: { ok: false, cuo } });

function 现在() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** 文件名清洗：去掉 Windows 不允许的字符，留中文、字母、数字、- _ */
export function 清名(s, 兜底 = '存档') {
    const t = String(s ?? '')
        .normalize('NFC')
        .replace(/[\\/:*?"<>|\x00-\x1f\s]+/g, '_')
        .replace(/^\.+/, '')
        .slice(0, 60);
    return t || 兜底;
}

function 根(kuoZhan) {
    return path.join(kuoZhan, ...智能体根);
}
function 目录(kuoZhan, key) {
    return path.join(根(kuoZhan), ...子目录[key]);
}
function 读JSON(文件, 兜底 = null) {
    try {
        return JSON.parse(fs.readFileSync(文件, 'utf8'));
    } catch {
        return 兜底;
    }
}
function 写JSON(文件, 数据) {
    fs.mkdirSync(path.dirname(文件), { recursive: true });
    const lin = 文件 + '.tmp';
    fs.writeFileSync(lin, JSON.stringify(数据, null, 2), 'utf8');
    fs.renameSync(lin, 文件);
}
function 存档键(存档) {
    return 清名(存档 || '__公共__', '__公共__');
}

/* ---------------- 配置 ---------------- */

function 配置文件(kuoZhan, 角色) {
    return path.join(目录(kuoZhan, '配置'), 角色表[角色] + '.json');
}

/** 读一份配置（缺的字段补默认；人设空 = 用内置默认） */
export function 载入配置(kuoZhan, 角色) {
    const 原 = 读JSON(配置文件(kuoZhan, 角色), {}) || {};
    const 默 = 默认配置[角色] || 默认配置.故事;
    const c = { 响应模式: 原.响应模式 === 'tools' ? 'tools' : (原.响应模式 === 'json' ? 'json' : 默.响应模式) };
    for (const k of ['语言方案', '绘图方案', '人设']) c[k] = typeof 原[k] === 'string' ? 原[k] : '';
    c.温度 = 原.温度 === undefined || 原.温度 === null ? 默.温度 : Math.max(0, Math.min(1, Number(原.温度) || 0));
    c.思考 = ['关', '少', '中', '多'].includes(原.思考) ? 原.思考 : 默.思考;
    c.最大步数 = Math.max(1, Math.min(60, Math.floor(Number(原.最大步数) || 默.最大步数)));
    c.反馈用模板 = 原.反馈用模板 === true;
    const zr = 原.提示词注入 && typeof 原.提示词注入 === 'object' ? 原.提示词注入 : {};
    c.提示词注入 = {
        酒馆预设合集数: Math.max(0, Math.min(10, Math.floor(Number(zr.酒馆预设合集数) || 0))),
        酒馆预设角色名: String(zr.酒馆预设角色名 || ''),
        世界书: Array.isArray(zr.世界书) ? zr.世界书.map((x) => String(x)).filter(Boolean).slice(0, 20) : [],
        // 「角色卡」是酒馆的功能（故事集）；我们注入的是故事里设计的 NPC（v0.19.0 起字段改名 NPC）
        NPC: String(zr.NPC || zr.npc || ''),
    };
    return c;
}

/** 保存一份配置：只收白名单字段；「响应模式」只能是 json / tools */
export function 保存配置(kuoZhan, 角色, 新 = {}) {
    if (!角色表[角色]) throw new Error('角色只能是 故事 / 总控');
    const 旧 = 载入配置(kuoZhan, 角色);
    const c = { ...旧 };
    for (const k of 可改字段) {
        if (新 && 新[k] !== undefined) c[k] = 新[k];
    }
    // 再走一遍载入，统一校验
    const 文件 = 配置文件(kuoZhan, 角色);
    fs.mkdirSync(path.dirname(文件), { recursive: true });
    const 干净 = 正规配置(c, 角色);
    fs.writeFileSync(文件, JSON.stringify(干净, null, 2), 'utf8');
    return 干净;
}

function 正规配置(c, 角色) {
    const 默 = 默认配置[角色];
    const out = {
        响应模式: c.响应模式 === 'tools' ? 'tools' : 'json',
        语言方案: String(c.语言方案 || '').trim(),
        绘图方案: String(c.绘图方案 || '').trim(),
        温度: Math.max(0, Math.min(1, Number(c.温度 ?? 默.温度) || 0)),
        思考: ['关', '少', '中', '多'].includes(c.思考) ? c.思考 : 默.思考,
        最大步数: Math.max(1, Math.min(60, Math.floor(Number(c.最大步数) || 默.最大步数))),
        人设: String(c.人设 || ''),
        反馈用模板: c.反馈用模板 === true,
        提示词注入: {
            酒馆预设合集数: Math.max(0, Math.min(10, Math.floor(Number(c.提示词注入?.酒馆预设合集数) || 0))),
            酒馆预设角色名: String(c.提示词注入?.酒馆预设角色名 || ''),
            世界书: Array.isArray(c.提示词注入?.世界书) ? c.提示词注入.世界书.map(String).filter(Boolean).slice(0, 20) : [],
            NPC: String(c.提示词注入?.NPC || ''),
        },
    };
    return out;
}

/** 给前端看的配置（人设空时补上内置默认，便于显示；不含任何密钥） */
export function 公开配置(kuoZhan, 角色) {
    const c = 载入配置(kuoZhan, 角色);
    return { ...c, 人设: c.人设 || 默认人设[角色] };
}

/* ---------------- 会话 ---------------- */

function 会话文件(kuoZhan, 角色, 存档) {
    return path.join(目录(kuoZhan, '会话'), `${角色 === '故事' ? '故事' : '总控'}-${存档键(存档)}.json`);
}

export function 读会话(kuoZhan, 角色, 存档) {
    const j = 读JSON(会话文件(kuoZhan, 角色, 存档), null);
    if (!j || !Array.isArray(j.消息)) return { 消息: [], 任务号: '' };
    return { 消息: j.消息, 任务号: String(j.任务号 || '') };
}

export function 存会话(kuoZhan, 角色, 存档, 消息, 任务号 = '', 上限 = 会话上限) {
    let list = Array.isArray(消息) ? 消息.slice() : [];
    while (list.length > 上限) list.shift();
    while (list.length > 4 && JSON.stringify(list).length > 120000) list.shift();
    写JSON(会话文件(kuoZhan, 角色, 存档), { 任务号, 消息: list, 更新: 现在() });
}

export function 清会话(kuoZhan, 角色, 存档) {
    const f = 会话文件(kuoZhan, 角色, 存档);
    try {
        fs.unlinkSync(f);
    } catch {
        /* 没有就算了 */
    }
}

/* ---------------- 任务库 ---------------- */

function 任务目录(kuoZhan, 存档) {
    return path.join(目录(kuoZhan, '任务'), 存档键(存档));
}
function 当前任务文件(kuoZhan, 存档) {
    return path.join(任务目录(kuoZhan, 存档), '当前任务.json');
}
function 历史目录(kuoZhan, 存档) {
    return path.join(任务目录(kuoZhan, 存档), '历史');
}
function 日志文件(kuoZhan, 存档, 任务号) {
    return path.join(任务目录(kuoZhan, 存档), '日志', 清名(任务号, '任务') + '.log');
}

export function 读当前任务(kuoZhan, 存档) {
    const j = 读JSON(当前任务文件(kuoZhan, 存档), null);
    return j && typeof j === 'object' && Array.isArray(j.任务列表) ? j : null;
}

function 新任务号() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const r = Math.floor(Math.random() * 46656).toString(36).padStart(3, '0').toUpperCase();
    return `T${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${r}`;
}

/** 归档一个任务（写进 历史/<任务号>.json） */
export function 归档任务(kuoZhan, 存档, 任务, 后缀 = '') {
    if (!任务 || !任务.任务号) return;
    const d = 历史目录(kuoZhan, 存档);
    fs.mkdirSync(d, { recursive: true });
    const 名 = 清名(任务.任务号 + (后缀 ? '-' + 后缀 : ''), '任务');
    const 副本 = { ...任务, 归档时间: 现在() };
    写JSON(path.join(d, 名 + '.json'), 副本);
}

/** 新建当前任务（校验 + 归档未完成的旧任务 + 写盘） */
export function 新建任务(kuoZhan, 存档, 原始, 存档名 = '') {
    const 规 = 规范任务(原始, 存档);
    const 旧 = 读当前任务(kuoZhan, 存档);
    if (旧 && !全部完成(旧)) {
        旧.状态 = '已取代';
        归档任务(kuoZhan, 存档, 旧, '取代');
    }
    try {
        fs.unlinkSync(当前任务文件(kuoZhan, 存档));
    } catch {
        /* 没有旧文件 */
    }
    const 任务 = {
        任务号: 规.任务号 || 新任务号(),
        来源: String(规.来源 || '故事智能体'),
        存档,
        存档名: String(存档名 || ''),
        摘要: 规.摘要,
        需求: 规.需求,
        语气: 规.语气,
        创建时间: 现在(),
        更新时间: 现在(),
        状态: '进行中',
        任务列表: 规.任务列表.map((x) => ({ ...x, 状态: '待办', 结果: '', 尝试: 0, 时间: '' })),
    };
    写任务(kuoZhan, 存档, 任务);
    记日志(kuoZhan, 存档, 任务.任务号, `新任务（${任务.来源}）：${任务.摘要 || '（无摘要）'}，共 ${任务.任务列表.length} 条`);
    return 任务;
}

export function 写任务(kuoZhan, 存档, 任务) {
    任务.更新时间 = 现在();
    写JSON(当前任务文件(kuoZhan, 存档), 任务);
}

export function 更新一条(kuoZhan, 存档, 编号, 改 = {}) {
    const 任务 = 读当前任务(kuoZhan, 存档);
    if (!任务) return null;
    const t = 任务.任务列表.find((x) => x.编号 === 编号);
    if (!t) return null;
    for (const [k, v] of Object.entries(改)) {
        if (['状态', '结果', '尝试', '时间'].includes(k)) t[k] = v;
    }
    if (t.状态 !== '待办') 任务.状态 = '进行中';
    写任务(kuoZhan, 存档, 任务);
    return 任务;
}

export function 待办条们(任务) {
    return (任务?.任务列表 || []).filter((x) => x.状态 === '待办' || x.状态 === '进行中');
}

export function 全部完成(任务) {
    const list = 任务?.任务列表;
    if (!Array.isArray(list) || !list.length) return false; // 没任务 / 空任务都不算完成（别让 every 对空数组为真）
    return list.every((x) => x.状态 === '完成' || x.状态 === '失败' || x.状态 === '跳过');
}

/** 收尾：全部结束时状态记为「完成」，归档一份（没干完的由调用方决定：到上限留「进行中」） */
export function 收尾(kuoZhan, 存档, 任务, 说明 = '') {
    const 没完 = (任务.任务列表 || []).filter((x) => x.状态 === '待办' || x.状态 === '进行中');
    if (没完.length) {
        任务.状态 = '进行中';
        任务.未完成 = 没完.map((x) => x.编号);
        写任务(kuoZhan, 存档, 任务);
        return 任务;
    }
    delete 任务.未完成;
    任务.状态 = '完成';
    delete 任务.未完成;
    写任务(kuoZhan, 存档, 任务);
    归档任务(kuoZhan, 存档, 任务);
    return 任务;
}

/** 进度：{ 总数, 完成, 失败, 跳过, 待办, 第几条 } */
export function 进度(任务) {
    const list = 任务?.任务列表 || [];
    const 数 = (s) => list.filter((x) => x.状态 === s).length;
    const 下一 = list.find((x) => x.状态 === '待办' || x.状态 === '进行中');
    return {
        总数: list.length,
        完成: 数('完成'),
        失败: 数('失败'),
        跳过: 数('跳过'),
        待办: 数('待办'),
        进行中: 数('进行中'),
        当前: 下一 ? 下一.编号 : '',
    };
}

export function 历史列表(kuoZhan, 存档, 上限 = 10) {
    const d = 历史目录(kuoZhan, 存档);
    let dirents = [];
    try {
        dirents = fs.readdirSync(d, { withFileTypes: true });
    } catch {
        return [];
    }
    const out = [];
    for (const x of dirents) {
        if (!x.isFile() || !/\.json$/i.test(x.name)) continue;
        const j = 读JSON(path.join(d, x.name), null);
        if (!j || !j.任务号) continue;
        out.push({ 任务号: j.任务号, 摘要: j.摘要 || '', 状态: j.状态 || '', 创建时间: j.创建时间 || '', 归档时间: j.归档时间 || '', 进度: 进度(j), 总结: j.总结 || '' });
    }
    out.sort((a, b) => String(b.归档时间 || b.创建时间).localeCompare(String(a.归档时间 || a.创建时间)));
    return out.slice(0, 上限);
}

export function 读日志(kuoZhan, 存档, 任务号, 上限 = 120) {
    if (!任务号) return [];
    try {
        const txt = fs.readFileSync(日志文件(kuoZhan, 存档, 任务号), 'utf8');
        return txt.split('\n').filter(Boolean).slice(-上限);
    } catch {
        return [];
    }
}

export function 记日志(kuoZhan, 存档, 任务号, 内容) {
    if (!任务号) return;
    const f = 日志文件(kuoZhan, 存档, 任务号);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.appendFileSync(f, `[${现在()}] ${内容}\n`, 'utf8');
}

/* ---------------- 任务协议（解析 / 校验 / 拼装） ---------------- */

/** 按优先级找平衡的花括号块，容忍代码围栏与前后废话 */
export function 抠JSON(文本) {
    const s = String(文本 || '');
    // 1) ```json … ``` 或 ```任务列表 … ```
    for (const m of s.matchAll(/```(?:json|任务列表|任务)?\s*\n?([\s\S]*?)```/gi)) {
        const j = 试解析(m[1]);
        if (j && typeof j === 'object') return j;
    }
    // 2) 直接整段
    const 整 = 试解析(s);
    if (整 && typeof 整 === 'object') return 整;
    // 3) 从每个 { 起找配对的 }
    for (let i = 0; i < s.length; i++) {
        if (s[i] !== '{') continue;
        let 深 = 0;
        let 串 = false;
        let 转 = false;
        for (let k = i; k < s.length; k++) {
            const ch = s[k];
            if (串) {
                if (转) 转 = false;
                else if (ch === '\\') 转 = true;
                else if (ch === '"') 串 = false;
                continue;
            }
            if (ch === '"') 串 = true;
            else if (ch === '{') 深++;
            else if (ch === '}') {
                深--;
                if (深 === 0) {
                    const j = 试解析(s.slice(i, k + 1));
                    if (j && typeof j === 'object') return j;
                    break;
                }
            }
        }
    }
    return null;
}

function 试解析(t) {
    try {
        const v = JSON.parse(String(t).trim());
        return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
    } catch {
        return null;
    }
}

/** 规范化一条任务条目（缺的字段补空，未知类型归「说明」，未知动作清空） */
export function 规范任务条目(x, i) {
    const o = x && typeof x === 'object' ? x : { 说明: String(x || '') };
    const 类型 = 任务类型表.includes(o.类型) ? o.类型 : '说明';
    return {
        编号: String(o.编号 || `t${i + 1}`).trim() || `t${i + 1}`,
        类型,
        对象: String(o.对象 ?? ''),
        文件: String(o.文件 ?? ''),
        提示词: String(o.提示词 ?? ''),
        字段: String(o.字段 ?? ''),
        动作: 动作表.includes(o.动作) ? o.动作 : String(o.动作 ?? ''),
        值: o.值 === undefined || o.值 === null ? '' : (typeof o.值 === 'string' ? o.值 : JSON.stringify(o.值)),
        说明: String(o.说明 ?? ''),
        依赖: Array.isArray(o.依赖) ? o.依赖.map((d) => String(d).trim()).filter(Boolean) : (o.依赖 ? [String(o.依赖).trim()] : []),
    };
}

/** 规范化整个任务（接受裸的任务列表数组，或带 任务列表 的对象） */
export function 规范任务(原, 存档 = '') {
    let o = 原;
    if (Array.isArray(o)) o = { 任务列表: o };
    if (typeof o === 'string') o = 抠JSON(o) || {};
    if (!o || typeof o !== 'object') o = {};
    const list = Array.isArray(o.任务列表) ? o.任务列表 : [];
    const 表 = list.map((x, i) => 规范任务条目(x, i));
    // 编号去重
    const 见 = new Set();
    for (const t of 表) {
        let 编 = t.编号;
        let n = 1;
        while (见.has(编)) 编 = t.编号 + '_' + ++n;
        t.编号 = 编;
        见.add(编);
    }
    return {
        任务号: String(o.任务号 || ''),
        来源: String(o.来源 || '故事智能体'),
        存档: String(o.存档 || 存档 || ''),
        摘要: String(o.摘要 || ''),
        需求: String(o.需求 || ''),
        语气: String(o.语气 || ''),
        任务列表: 表,
    };
}

/** 校验任务列表：返回 { 通过, 拒绝:[原因…], 任务 } */
export function 校验任务列表(原, 存档 = '') {
    const 任务 = 规范任务(原, 存档);
    const 拒绝 = [];
    if (!任务.任务列表.length) 拒绝.push('任务列表是空的');
    任务.任务列表.forEach((t, i) => {
        const 号 = t.编号 || `第${i + 1}条`;
        if (!任务类型表.includes(t.类型)) 拒绝.push(`${号}：类型「${t.类型}」不在 ${任务类型表.join('/')} 里`);
        if (['改数据', '改文件', '生图'].includes(t.类型) && !t.说明 && !t.对象 && !t.提示词) 拒绝.push(`${号}：没写 说明/对象/提示词，不知道要做什么`);
    });
    return { 通过: !拒绝.length, 拒绝, 任务 };
}

/** 拼回「```任务列表」代码块（故事智能体回复里附的） */
export function 拼任务块(任务列表, 回复 = '') {
    return `${回复 ? 回复.trim() + '\n\n' : ''}\`\`\`任务列表\n${JSON.stringify({ 任务列表 }, null, 2)}\n\`\`\`\n`;
}

/**
 * 拆回答：故事智能体的全文 → { 回复, 任务列表, 语气, 解析失败 }
 * · 认 ```任务列表 … ``` 代码块（块里是 { 任务列表:[…] } 或直接数组）
 * · 没有围栏但整段是 JSON { 回复, 任务列表 } 也认
 * · 解析失败时 回复 = 原文，任务列表 = []
 */
export function 拆回答(全文) {
    const 原 = String(全文 || '');
    let 块 = null;
    let 范围 = null;
    const re = /```(?:任务列表|json)?\s*\n?([\s\S]*?)```/gi;
    for (const m of 原.matchAll(re)) {
        const j = 试解析(m[1]);
        if (!j) continue;
        const 候选 = Array.isArray(j) ? j : (Array.isArray(j.任务列表) ? j.任务列表 : null);
        if (候选) {
            块 = 候选;
            范围 = [m.index, m.index + m[0].length];
            break;
        }
    }
    if (块) {
        const 回复 = (原.slice(0, 范围[0]) + 原.slice(范围[1])).replace(/\n{3,}/g, '\n\n').trim();
        const 规 = 规范任务({ 任务列表: 块 });
        return { 回复, 任务列表: 规.任务列表, 语气: 规.语气, 解析失败: false };
    }
    // 整段 JSON：{ 回复, 任务列表 }
    const 整 = 试解析(原.trim());
    if (整 && (Array.isArray(整.任务列表) || typeof 整.回复 === 'string')) {
        const 规 = 规范任务({ 任务列表: Array.isArray(整.任务列表) ? 整.任务列表 : [] });
        return { 回复: String(整.回复 || '').trim(), 任务列表: 规.任务列表, 语气: String(整.语气 || ''), 解析失败: false };
    }
    return { 回复: 原.trim(), 任务列表: [], 语气: '', 解析失败: 原.includes('任务列表') };
}

/* ---------------- 提示词：提前注入（真正接酒馆预设 / 世界书 / 故事 NPC） ---------------- */

/** 读一个提示词文件（不存在返回 ''） */
function 读提示词(kuoZhan, ...zi) {
    try {
        return fs.readFileSync(path.join(目录(kuoZhan, '提示词'), ...zi), 'utf8').trim();
    } catch {
        return '';
    }
}

/** 列出某文件夹下的 .md 名称（给前端的占位下拉用） */
function 列提示词(kuoZhan, ...zi) {
    try {
        return fs
            .readdirSync(path.join(目录(kuoZhan, '提示词'), ...zi), { withFileTypes: true })
            .filter((x) => x.isFile() && /\.md$/i.test(x.name) && !/^说明\.md$/i.test(x.name))
            .map((x) => x.name.replace(/\.md$/i, ''));
    } catch {
        return [];
    }
}

/* ---- 运行时注入资料缓存：浏览器端扫描酒馆预设 / 当前世界书后随请求上传（请求体 注入资料 或 /agent2/inject） ---- */

// 运行时注入也要按聊天隔离。只保留最近使用的少量缓存。
const 分档注入 = new Map();
function 注入缓存(存档) {
    const key = 存档键(存档);
    if (!分档注入.has(key)) {
        if (分档注入.size >= 8) 分档注入.delete(分档注入.keys().next().value);
        分档注入.set(key, { 酒馆预设: [], 世界书: [], 时间: 0 });
    }
    return 分档注入.get(key);
}
export function 清除注入资料(存档) { 分档注入.delete(存档键(存档)); }

/** 存浏览器扫描上来的酒馆预设 / 当前在用世界书 */
export function 存注入资料(资料, 存档) {
    const c = 注入缓存(存档);
    const 预设 = Array.isArray(资料?.酒馆预设) ? 资料.酒馆预设 : [];
    const 书 = Array.isArray(资料?.世界书) ? 资料.世界书 : [];
    c.酒馆预设 = 预设
        .filter((p) => p && typeof p.name === 'string')
        .map((p) => ({ name: String(p.name), content: String(p.content || '') }))
        .slice(0, 200);
    c.世界书 = 书
        .filter((b) => b && typeof b.name === 'string')
        .map((b) => ({
            name: String(b.name),
            desc: String(b.desc || ''),
            entries: (Array.isArray(b.entries) ? b.entries : []).slice(0, 500).map((e) => ({
                key: String(e?.key || ''),
                content: String(e?.content || ''),
                enabled: e?.enabled !== false,
            })),
        }))
        .slice(0, 50);
    c.时间 = Date.now();
    return { 酒馆预设: c.酒馆预设.length, 世界书: c.世界书.length, 时间: c.时间 };
}

export function 读注入资料(存档) {
    const c = 注入缓存(存档);
    return { 酒馆预设: c.酒馆预设 || [], 世界书: c.世界书 || [], 时间: c.时间 || 0 };
}

/** 当前世界（读存档快照；名称 / 存档 哪个能定位到用哪个） */
function 读当前世界(kuoZhan, 存档, 存档名 = '') {
    const 定位 = dingWeiDangQianShiJie(kuoZhan, { 名称: 存档名 || undefined, 存档: 存档 || undefined });
    try {
        const j = JSON.parse(fs.readFileSync(定位.路径, 'utf8'));
        return j && typeof j === 'object' ? j : {};
    } catch {
        return {};
    }
}

/** 当前存档的图鉴条目（读不到返回 []） */
function 读图鉴条目(kuoZhan, 存档, 种类) {
    try {
        const lj = tuJianLuJing(kuoZhan, 存档);
        return lj ? tuJianLie(lj, 种类) : [];
    } catch {
        return [];
    }
}

/** 酒馆预设：优先用浏览器上传的真实酒馆预设，没有才退回 提示词/酒馆预设/<名>.md */
export function load_酒馆预设(kuoZhan, 名, 环境 = null) {
    if (!名) return '';
    const 实 = 环境 || 读注入资料();
    const hit = (实.酒馆预设 || []).find((p) => p.name === 名);
    if (hit) return String(hit.content || '').trim();
    return 读提示词(kuoZhan, '酒馆预设', 名 + '.md');
}

/** 世界书：优先用浏览器上传的当前在用世界书（只取启用条目），没有才退回 提示词/世界书/<名>.md */
export function load_世界书(kuoZhan, 名, 环境 = null) {
    if (!名) return '';
    const 实 = 环境 || 读注入资料();
    const 本 = (实.世界书 || []).find((b) => b.name === 名);
    if (本) {
        return (本.entries || [])
            .filter((e) => e.enabled !== false && String(e.content || '').trim())
            .map((e) => `【${e.key || '条目'}】\n${String(e.content).trim()}`)
            .join('\n\n');
    }
    return 读提示词(kuoZhan, '世界书', 名 + '.md');
}

/**
 * 故事里设计的 NPC（不是酒馆角色卡）：读当前世界.NPC + 世界图鉴「角色」里的同名资料，
 * 也保留 提示词/NPC/<名>.md 作手写补充。
 */
export function load_NPC(kuoZhan, 存档, 名, 存档名 = '') {
    if (!名) return '';
    const 段 = [];
    const 手写 = 读提示词(kuoZhan, 'NPC', 名 + '.md');
    if (手写) 段.push(手写);
    const 世 = 读当前世界(kuoZhan, 存档, 存档名);
    const npc = (Array.isArray(世.NPC) ? 世.NPC : []).find((n) => n && n.名称 === 名);
    if (npc) {
        const 件 = (Array.isArray(npc.物品) ? npc.物品 : [])
            .map((x) => `${x.名称}${x.数量 !== undefined ? `×${x.数量}` : ''}`)
            .join('、');
        const 行 = [`当前世界 NPC：${npc.名称}`];
        if (件) 行.push(`随身物品：${件}`);
        if (npc.属性 && typeof npc.属性 === 'object' && Object.keys(npc.属性).length) 行.push(`属性：${JSON.stringify(npc.属性)}`);
        for (const [k, v] of Object.entries(npc)) {
            if (['名称', '物品', '属性'].includes(k)) continue;
            if (v === '' || v === null || v === undefined) continue;
            行.push(`${k}：${typeof v === 'string' ? v : JSON.stringify(v)}`);
        }
        段.push(行.join('\n'));
    }
    const tj = 读图鉴条目(kuoZhan, 存档, '角色').find((x) => x.名称 === 名 && !x.已消失);
    if (tj) {
        const 行 = [`世界图鉴 · 角色：${tj.名称}${tj.分类 ? `（${tj.分类}）` : ''}`];
        if (String(tj.描述 || '').trim()) 行.push(`简介：${String(tj.描述).trim()}`);
        if (String(tj.效果 || '').trim()) 行.push(`补充：${String(tj.效果).trim()}`);
        段.push(行.join('\n'));
    }
    return 段.join('\n\n');
}
/** 兼容旧导出名（v0.18.0 及以前叫「角色卡」，其实是故事 NPC，不是酒馆角色卡） */
export const load_角色卡 = load_NPC;

/** 当前存档里可选的 NPC 名单（当前世界.NPC + 图鉴角色 + 提示词/NPC/*.md） */
function 列NPC(kuoZhan, 存档) {
    const 名 = new Set();
    try {
        const 世 = 读当前世界(kuoZhan, 存档, '');
        for (const n of Array.isArray(世.NPC) ? 世.NPC : []) if (n?.名称) 名.add(String(n.名称));
    } catch {
        /* 忽略 */
    }
    for (const x of 读图鉴条目(kuoZhan, 存档, '角色')) if (x.名称 && !x.已消失) 名.add(x.名称);
    for (const f of 列提示词(kuoZhan, 'NPC')) 名.add(f);
    return [...名].slice(0, 100);
}

/**
 * 拼某角色的系统提示词：核心 → 人设 → 提前注入（酒馆预设 / 当前世界书 / 故事 NPC）
 *  选项.安静 = 总控回传后的「反馈」调用：不附任何任务格式说明，输出纯文本
 *  选项.注入 = 运行时注入资料（浏览器扫描的酒馆预设 / 世界书）；不传用服务端缓存
 *  选项.存档 / 选项.存档名 = 读当前世界 / 图鉴 NPC 用
 */
export function 拼系统提示(kuoZhan, 角色, 存档名 = '', 选项 = {}) {
    const c = 载入配置(kuoZhan, 角色);
    const 段 = [];
    const 核心 = 读提示词(kuoZhan, 角色表[角色], '核心.md') || 读提示词(kuoZhan, '核心.md');
    段.push(核心 || 默认人设[角色]);
    if (c.人设 && c.人设.trim() && c.人设.trim() !== (核心 || 默认人设[角色])) 段.push('【补充人设】\n' + c.人设.trim());
    const 缓存 = 读注入资料(选项.存档);
    const 实 = {
        酒馆预设: Array.isArray(选项.注入?.酒馆预设) && 选项.注入.酒馆预设.length ? 选项.注入.酒馆预设 : 缓存.酒馆预设,
        世界书: Array.isArray(选项.注入?.世界书) && 选项.注入.世界书.length ? 选项.注入.世界书 : 缓存.世界书,
    };
    const 注入段 = [];
    const z = c.提示词注入;
    if (z.酒馆预设角色名) {
        const t = load_酒馆预设(kuoZhan, z.酒馆预设角色名, 实);
        注入段.push(`【酒馆预设：${z.酒馆预设角色名}】\n${t || '（酒馆当前预设里没有这一条，请打开智能体面板刷新）'}`);
    }
    for (const 名 of z.世界书) {
        const t = load_世界书(kuoZhan, 名, 实);
        注入段.push(`【世界书：${名}】\n${t || '（酒馆当前没有这本世界书，或条目都是关闭的）'}`);
    }
    if (z.NPC) {
        const t = load_NPC(kuoZhan, 选项.存档 || '', z.NPC, 选项.存档名 || 存档名 || '');
        注入段.push(`【故事 NPC：${z.NPC}】\n${t || '（当前存档里没有这位 NPC 的资料）'}`);
    }
    if (注入段.length) 段.push('【提前注入】\n' + 注入段.join('\n\n'));
    if (选项.安静) {
        return 段.join('\n\n') + '\n\n【反馈】总控刚回传了执行结果，用一两句话转告玩家；这次不要附任务列表，也不要调用工具。';
    }
    if (角色 === '故事') {
        if (选项.tools模式) {
            段.push('【提交方式】用 submit_reply 工具提交：回复 = 给玩家的话；任务列表 = 要总控执行的任务（普通闲聊传空数组）。不要在正文里再写任务块。');
        } else {
            段.push(
            '【任务列表格式】需要插件动手时，回复正文之外另起一段，写 ```任务列表 代码块，里面是 JSON：\n' +
                '{ "语气": "关键词", "任务列表": [ { "编号": "t1", "类型": "改数据|执行玩法|改文件|生图|查询|说明", ' +
                '"对象": "目标", "文件": "", "提示词": "生图提示词", "字段": "", "动作": "给物品|改属性|解锁|设标记|生图", "值": "", "说明": "做什么", "依赖": [] } ] }\n' +
                '普通闲聊不要附任务块；同时要改多件事就拆成多条（t1、t2…）。'
            );
        }
    } else {
        段.push(
            '【汇报格式】每完成一条写一句「tN 完成：结果」，失败写「tN 失败：原因」，跳过写「tN 跳过：原因」；多条用「；」隔开。\n' +
                '【当前任务】\n' + (存档名 ? `存档：${存档名}\n` : '') + '（见下方任务内容）'
        );
    }
    return 段.join('\n\n');
}

/** 给前端的提示词状态（核心是否存在、可选 NPC / 酒馆预设 / 世界书名单） */
export function 提示词状态(kuoZhan, 存档 = '') {
    const 注入 = 注入缓存(存档);
    return {
        故事核心: !!读提示词(kuoZhan, '故事智能体', '核心.md'),
        总控核心: !!读提示词(kuoZhan, '总控智能体', '核心.md'),
        酒馆预设: 列提示词(kuoZhan, '酒馆预设'),
        世界书: 列提示词(kuoZhan, '世界书'),
        NPC: 列NPC(kuoZhan, 存档),
        酒馆预设在线: (注入.酒馆预设 || []).map((p) => p.name).slice(0, 100),
        世界书在线: (注入.世界书 || []).map((b) => b.name).slice(0, 100),
        注入时间: 注入.时间 || 0,
        说明: {
            位置: '插件本体/主面板/智能体/提示词/',
            结构: '故事智能体/核心.md、总控智能体/核心.md（系统提示的主体）→ 你的「人设」补充 → 提前注入（酒馆预设 / 当前世界书 / 故事 NPC）',
            写法: '用 Markdown 写；用「你是…」「每次…」「不要…」直接说要求；故事核心末尾自带任务列表格式说明，总控核心末尾自带「tN 完成：」汇报格式说明，改提示词时保留这两段。',
            接入点: '提前注入已真正接酒馆：打开智能体面板时由浏览器扫描酒馆当前预设（duQuJiuGuanYuSe）和在用世界书（saoMiaoJiuGuanShiJieShu）传给服务端；NPC 读当前世界 + 世界图鉴「角色」。',
        },
    };
}

/* ---------------- 插件预设世界书（按物品规则激活条款） ---------------- */

/** 预设世界书目录：一个物品一个文件夹，里面放 条款.md（或任意 .md/.txt，说明.md 除外） */
export const 预设世界书目录 = ['插件本体', '主面板', '智能体', '预设世界书'];

/** 读全部预设世界书 → [{ 物品, 内容 }]（物品 = 文件夹名） */
export function 读预设世界书(kuoZhan) {
    const 根 = path.join(kuoZhan, ...预设世界书目录);
    const out = [];
    let dirs = [];
    try {
        dirs = fs.readdirSync(根, { withFileTypes: true });
    } catch {
        return out;
    }
    for (const d of dirs) {
        if (!d.isDirectory() || d.name.startsWith('.')) continue;
        const 夹 = path.join(根, d.name);
        let files = [];
        try {
            files = fs.readdirSync(夹, { withFileTypes: true });
        } catch {
            continue;
        }
        const 内容 = files
            .filter((f) => f.isFile() && /\.(md|txt)$/i.test(f.name) && !/^说明\./i.test(f.name))
            .map((f) => {
                try {
                    return fs.readFileSync(path.join(夹, f.name), 'utf8').trim();
                } catch {
                    return '';
                }
            })
            .filter(Boolean)
            .join('\n\n');
        if (内容) out.push({ 物品: d.name, 内容 });
    }
    return out;
}

/** 已读到的物品（激活规则）：显式传入的已读 + 当前世界背包（玩家 / NPC）+ 图鉴物品 */
function 已读物品们(kuoZhan, 存档, 存档名 = '', 已读 = []) {
    const 名 = new Set((Array.isArray(已读) ? 已读 : []).map((x) => String(x || '').trim()).filter(Boolean));
    const 世 = 读当前世界(kuoZhan, 存档, 存档名);
    for (const x of Array.isArray(世.玩家背包) ? 世.玩家背包 : []) if (x?.名称) 名.add(String(x.名称));
    for (const n of Array.isArray(世.NPC) ? 世.NPC : []) {
        for (const x of Array.isArray(n?.物品) ? n.物品 : []) if (x?.名称) 名.add(String(x.名称));
    }
    for (const x of 读图鉴条目(kuoZhan, 存档, '物品')) if (x.名称 && !x.已消失) 名.add(String(x.名称));
    return 名;
}

/** 插件预设世界书：按物品规则算激活 → { 条目:[{ 物品, 内容, 已激活 }], 激活:[物品] } */
export function 扫描预设世界书(kuoZhan, { 存档 = '', 存档名 = '', 已读 = [] } = {}) {
    const 全部 = 读预设世界书(kuoZhan);
    const 有 = 已读物品们(kuoZhan, 存档, 存档名, 已读);
    const 条目 = 全部.map((x) => ({ ...x, 已激活: 有.has(x.物品) }));
    return { 条目, 激活: 条目.filter((x) => x.已激活).map((x) => x.物品) };
}

/* ---------------- 模型调用（走注入的 duiHua）+ JSON 兜底 ---------------- */

async function 调模型(opts, 角色, 消息, tools) {
    const c = 载入配置(opts.kuoZhan, 角色);
    const 参数 = {
        kuoZhan: opts.kuoZhan,
        库: 'yuyan',
        方案: c.语言方案 || undefined,
        messages: 消息,
        tools,
        温度: c.温度,
        思考: c.思考,
        ...(opts.signal ? { signal: opts.signal } : {}),
    };
    try {
        return await opts.duiHua(参数);
    } catch (err) {
        const msg = String(err?.message || err);
        // 中转不认 tools → 去掉 tools 再试
        if (tools && tools.length && /返回 (400|422)|tools|tool_choice/i.test(msg)) {
            return await opts.duiHua({ ...参数, tools: undefined });
        }
        throw err;
    }
}

/** 调模型并要求返回 JSON 对象（强制 response_format；中转不认就退回普通并靠 抠JSON 解析） */
async function 调模型JSON(opts, 角色, 消息) {
    const c = 载入配置(opts.kuoZhan, 角色);
    const 参数 = {
        kuoZhan: opts.kuoZhan,
        库: 'yuyan',
        方案: c.语言方案 || undefined,
        messages: 消息,
        温度: c.温度,
        思考: c.思考,
        强制JSON: true,
        ...(opts.signal ? { signal: opts.signal } : {}),
    };
    let r;
    try {
        r = await opts.duiHua(参数);
    } catch (err) {
        const msg = String(err?.message || err);
        if (/返回 (400|422)|response_format/i.test(msg)) r = await opts.duiHua({ ...参数, 强制JSON: false });
        else throw err;
    }
    return r;
}

/* ---------------- 故事智能体 ---------------- */

const 提交工具 = {
    type: 'function',
    function: {
        name: 'submit_reply',
        description: '提交给玩家的回复，并附上可选的「任务列表」（需要插件动手时才有；普通闲聊传空数组）',
        parameters: {
            type: 'object',
            properties: {
                回复: { type: 'string', description: '给玩家看的中文回复' },
                语气: { type: 'string', description: '回复语气关键词，可空' },
                任务列表: {
                    type: 'array',
                    description: '要总控执行的任务；闲聊时传空数组',
                    items: {
                        type: 'object',
                        properties: {
                            编号: { type: 'string' },
                            类型: { type: 'string', enum: 任务类型表 },
                            对象: { type: 'string' },
                            文件: { type: 'string' },
                            提示词: { type: 'string' },
                            字段: { type: 'string' },
                            动作: { type: 'string', enum: 动作表 },
                            值: { type: 'string' },
                            说明: { type: 'string' },
                            依赖: { type: 'array', items: { type: 'string' } },
                        },
                        required: ['类型', '说明'],
                    },
                },
            },
            required: ['回复'],
        },
    },
};

function 故事消息(kuoZhan, 存档, 存档名, 会话, 玩家说, 选项 = {}) {
    const sys = 拼系统提示(kuoZhan, '故事', 存档名, { ...选项, 存档, 存档名 });
    const out = [{ role: 'system', content: sys }];
    for (const m of 会话.消息.slice(-最多历史条)) {
        if (m.角色 === '用户') out.push({ role: 'user', content: String(m.内容 || '') });
        else if (m.角色 === '助手') out.push({ role: 'assistant', content: String(m.内容 || '') });
        else if (m.角色 === '系统') out.push({ role: 'user', content: `【系统】${m.内容 || ''}` });
    }
    out.push({ role: 'user', content: String(玩家说 || '') });
    return out;
}

function 存故事会话(kuoZhan, 存档, 会话, 用户说, 助手说) {
    会话.消息.push({ 角色: '用户', 内容: 用户说, 时间: 现在() });
    会话.消息.push({ 角色: '助手', 内容: 助手说, 时间: 现在() });
    存会话(kuoZhan, '故事', 存档, 会话.消息, '', 故事会话上限);
}

/** 故事智能体：玩家说一句话 → { 回复, 任务列表, 要激活总控, 条数, 模式, 全文, 用法, 时间 } */
export async function 故事回复(opts, { 存档, 存档名 = '', 玩家说, 内部 = false }) {
    const kuoZhan = opts.kuoZhan;
    const c = 载入配置(kuoZhan, '故事');
    const 会话 = 读会话(kuoZhan, '故事', 存档);
    const 模式 = c.响应模式;
    const messages = 故事消息(kuoZhan, 存档, 存档名, 会话, 玩家说, { tools模式: 模式 === 'tools', 注入: opts.注入 });
    let 全文 = '';
    let 用法 = null;
    let 解析失败 = false;

    if (模式 === 'tools') {
        const r = await 调模型(opts, '故事', messages, [提交工具]);
        用法 = r.用法 || r.usage || null;
        const call = (Array.isArray(r.工具调用) ? r.工具调用 : []).find((x) => x.名称 === 'submit_reply' || x.name === 'submit_reply');
        if (call) {
            const a = call.参数 || {};
            全文 = JSON.stringify({ 回复: a.回复 || '', 语气: a.语气 || '', 任务列表: Array.isArray(a.任务列表) ? a.任务列表.filter((x) => x && (x.说明 || x.类型)) : [] });
        } else {
            // 模型没用工具：把文字当回答，再看看有没有任务块
            全文 = String(r.内容 || '');
        }
    } else {
        const r = await 调模型JSON(opts, '故事', messages);
        用法 = r.用法 || r.usage || null;
        const txt = String(r.内容 || '');
        const j = 试解析(txt);
        全文 = j && (Array.isArray(j.任务列表) || typeof j.回复 === 'string') ? txt : txt;
    }

    // 统一拆：{ 回复, 任务列表 }
    let 拆 = 拆回答(全文);
    if (模式 === 'json') {
        const j = 试解析(全文.trim()) || 抠JSON(全文);
        if (j && (Array.isArray(j.任务列表) || typeof j.回复 === 'string')) {
            拆 = { 回复: String(j.回复 || '').trim(), 任务列表: 规范任务({ 任务列表: Array.isArray(j.任务列表) ? j.任务列表 : [] }).任务列表, 语气: String(j.语气 || ''), 解析失败: false };
        }
        解析失败 = 拆.解析失败;
    }
    const 任务 = 拆.任务列表.filter((t) => t.说明 || t.对象 || t.提示词 || t.类型);
    const 回复 = 拆.回复 || (任务.length ? '好的，这就安排。' : '（模型没有返回内容）');
    const 条数 = 任务.length;

    if (!内部) 存故事会话(kuoZhan, 存档, 会话, 玩家说, 回复);
    return {
        全文: 全文 || 回复,
        回复,
        任务列表: 任务,
        要激活总控: 条数 > 0,
        条数,
        模式,
        语气: 拆.语气 || '',
        用法,
        时间: 现在(),
        解析失败,
    };
}

/** 总控结束后把总结回传给故事智能体，让它给玩家一句反馈（写入故事会话） */
export async function 故事反馈(opts, { 存档, 存档名 = '', 总结, 任务号 = '', 进度: 进 = null }) {
    const kuoZhan = opts.kuoZhan;
    const 会话 = 读会话(kuoZhan, '故事', 存档);
    const 提要 = 进 ? `共 ${进.总数} 条：完成 ${进.完成}，失败 ${进.失败}，跳过 ${进.跳过}` : '';
    const 系统句 = `总控智能体已执行完你的任务列表${任务号 ? `（${任务号}）` : ''}${提要 ? `，${提要}` : ''}。总结：${总结 || '（无）'}。请用一两句话向玩家反馈结果（不要附任务列表）。`;
    const c = 载入配置(kuoZhan, '故事');
    // 场景 1：用故事智能体（带人设/上下文）写反馈；「反馈用模板」开着就跳过这次模型调用（省 token）
    if (!c.反馈用模板) {
        try {
            const messages = 故事消息(kuoZhan, 存档, 存档名, 会话, 系统句, { 安静: true, 注入: opts.注入 });
            // 这次不给工具、也不要 JSON：只要一两句话的纯文本
            const r = await 调模型(opts, '故事', messages, undefined);
            let text = String(r.内容 || '').trim();
            // 模型仍按 JSON 回（{"回复":"…","任务列表":[]}）也认；或又附了任务块只留正文
            if (text.includes('```任务列表')) text = 拆回答(text).回复;
            else {
                const j = 试解析(text) || 抠JSON(text);
                if (j && typeof j.回复 === 'string' && j.回复.trim()) text = j.回复.trim();
            }
            text = text.trim();
            if (text) {
                会话.消息.push({ 角色: '系统', 内容: `总控回传：${提要 ? 提要 + '。' : ''}${String(总结 || '').slice(0, 1500)}`, 时间: 现在() });
                会话.消息.push({ 角色: '助手', 内容: text, 时间: 现在() });
                存会话(kuoZhan, '故事', 存档, 会话.消息, '', 故事会话上限);
                return { 反馈: text, 来源: '故事智能体' };
            }
        } catch (err) {
            if (opts.signal?.aborted || String(err?.message || err).includes('已取消')) {
                return { 反馈: '', 来源: '已停止' };
            }
            /* 故事智能体写不出来：退回到模板 */
        }
    }
    // 场景 2：模板兜底
    const 模板 = `总控已执行完${提要 ? `（${提要}）` : ''}：${String(总结 || '').trim() || '已结束'}`;
    会话.消息.push({ 角色: '系统', 内容: `总控回传：${提要 ? 提要 + '。' : ''}${String(总结 || '').slice(0, 1500)}`, 时间: 现在() });
    会话.消息.push({ 角色: '助手', 内容: 模板, 时间: 现在() });
    存会话(kuoZhan, '故事', 存档, 会话.消息, '', 故事会话上限);
    return { 反馈: 模板, 来源: '模板' };
}

/* ---------------- 总控智能体 ---------------- */

const 完成工具 = {
    type: 'function',
    function: {
        name: '完成',
        description: '任务列表全部处理完（或确认做不下去）时调用，附一句给故事智能体的总结',
        parameters: { type: 'object', properties: { 总结: { type: 'string', description: '一两句话总结做了什么、结果如何' } }, required: ['总结'] },
    },
};

/** 总控可用的工具说明书（OpenAI tools 数组）：由注入的 工具表 生成 + 完成 */
function 总控工具表(opts) {
    return Array.isArray(opts.工具) ? opts.工具 : [];
}

function 任务文本(任务) {
    if (!任务) return '（当前没有任务）';
    const 行 = [];
    行.push(`任务号：${任务.任务号}`);
    行.push(`摘要：${任务.摘要 || ''}`);
    行.push(`需求：${任务.需求 || ''}`);
    行.push('任务列表：');
    for (const t of 任务.任务列表) {
        行.push(
            `- ${t.编号} [${t.状态}] 类型=${t.类型}${t.动作 ? ' 动作=' + t.动作 : ''}${t.对象 ? ' 对象=' + t.对象 : ''}${t.说明 ? ' 说明=' + t.说明 : ''}` +
                `${t.提示词 ? ' 提示词=' + t.提示词 : ''}${t.依赖.length ? ' 依赖=' + t.依赖.join(',') : ''}${t.结果 ? ' 结果=' + t.结果 : ''}`
        );
    }
    return 行.join('\n');
}

function 系统消息(kuoZhan, 任务, 存档名, 选项 = {}) {
    return 拼系统提示(kuoZhan, '总控', 存档名, { 注入: 选项.注入, 存档: 选项.存档, 存档名 }) + '\n\n' + 任务文本(任务);
}

/** 按总控的日志/汇报文字落任务状态：t1 完成：……；t2 失败：…… */
export function 按日志落状态(kuoZhan, 存档, 文字, 内存任务 = null) {
    const 任务 = 内存任务 || 读当前任务(kuoZhan, 存档);
    if (!任务) return null;
    let 改 = 0;
    const re = /(t\d+)\s*(完成|失败|跳过)\s*[：:]\s*([^；;\n]*)/g;
    for (const m of String(文字 || '').matchAll(re)) {
        const t = 任务.任务列表.find((x) => x.编号 === m[1]);
        if (!t || t.状态 === '完成') continue;
        t.状态 = m[2];
        t.结果 = (m[3] || '').trim().replace(/[。\s]+$/, '').slice(0, 500);
        t.时间 = 现在();
        改++;
    }
    if (改) {
        任务.状态 = 全部完成(任务) ? '完成' : '进行中';
        写任务(kuoZhan, 存档, 任务);
    }
    return 任务;
}

/** 「完成」工具带来的总结果（不是 tN 开头的状态串时，落到最后一条进行中的上） */
function 落总结果(任务, 总结) {
    if (!任务) return;
    const 未 = 任务.任务列表.filter((x) => x.状态 === '待办' || x.状态 === '进行中');
    // 注意：前面 if 里的 filter 不改变原数组；这里直接查原数组（之前对副本赋值的 bug 已修）
    const 原未 = 任务.任务列表.filter((x) => x.状态 === '待办' || x.状态 === '进行中');
    if (原未.length === 1 && 总结 && !原未[0].结果) {
        原未[0].状态 = '完成';
        未[0].结果 = String(总结).slice(0, 300);
        未[0].时间 = 现在();
    }
}

/** 把工具调用 → 前端执行（opts.zhiXing(name, args) → 文字结果） */
async function 执行工具(opts, 名, 参数) {
    if (!['完成', ...总控工具表(opts).map((t) => t.function?.name)] .includes(名)) return `（没有这个工具：${名}）`;
    try {
        return String(await opts.zhiXing(名, 参数 || {}, { signal: opts.signal }));
    } catch (err) {
        return '（工具执行出错：' + (err?.message || err) + '）';
    }
}

/** 会话里的消息（[{role, content, tool_calls?}] 原样保存）+ 当前系统提示在最前 */
function 总控消息(kuoZhan, 会话, 任务, 存档名, 追加 = [], 选项 = {}) {
    const msgs = [{ role: 'system', content: 系统消息(kuoZhan, 任务, 存档名, 选项) }];
    for (const m of 会话.消息.slice(-会话上限)) {
        if (m.role === 'user' && typeof m.content === 'string' && m.content.startsWith('【系统】')) {
            msgs.push({ role: 'user', content: m.content });
        } else if (m.role === 'assistant') {
            const x = { role: 'assistant', content: m.content || '' };
            if (Array.isArray(m.tool_calls) && m.tool_calls.length) x.tool_calls = m.tool_calls;
            msgs.push(x);
        } else if (m.role === 'tool') {
            msgs.push({ role: 'tool', tool_call_id: m.tool_call_id, content: String(m.content ?? '') });
        } else {
            msgs.push({ role: 'user', content: String(m.content ?? '') });
        }
    }
    return msgs.concat(追加);
}

/**
 * 跑总控：直到待办全部结束 或 到最大步数（到上限时状态留「进行中」，可 /continue 续跑）。
 * 返回 { 状态:'完成'|'进行中'|'没任务', 总结, 步数, 任务号, 进度, 日志 }
 */
export async function 跑总控(opts, { 存档, 存档名 = '', 最大步数 } = {}) {
    const kuoZhan = opts.kuoZhan;
    const c = 载入配置(kuoZhan, '总控');
    const 上限 = Math.max(1, Math.min(60, Math.floor(Number(最大步数) || c.最大步数 || 16)));
    const 任务 = 读当前任务(kuoZhan, 存档);
    if (!任务) return { 状态: '没任务', 总结: '', 步数: 0, 任务号: '', 进度: { 总数: 0, 完成: 0, 失败: 0, 跳过: 0, 待办: 0, 进行中: 0, 当前: '' }, 日志: [] };
    const 任务号 = 任务.任务号;
    const 步骤日志 = [];
    const 记 = (t) => {
        步骤日志.push(t);
        记日志(kuoZhan, 存档, 任务号, t);
    };
    任务.状态 = '进行中';
    写任务(kuoZhan, 存档, 任务);

    let 会话 = 读会话(kuoZhan, '总控', 存档);
    if (会话.任务号 !== 任务号) {
        // 新任务：清掉上一轮的总控上下文，新起一段
        会话 = { 消息: [], 任务号 };
    }
    if (!会话.消息.length) 记(`开始执行：${任务.摘要 || 任务号}`);

    let 步 = 0;
    let 总结 = '';
    const 模式 = c.响应模式;
    const 工具 = 总控工具表(opts);
    const 工具名集 = new Set(['完成', ...工具.map((t) => t.function?.name)]);

    // 收尾函数：把任务收束并给总结
    const 结束 = (原因) => {
        if (原因 !== undefined) 记(原因);
        收尾(kuoZhan, 存档, 任务, 原因 || '');
        存会话(kuoZhan, '总控', 存档, 会话.消息, 任务号);
        const 位 = 进度(任务);
        const 总 = 总结 || 摘要总结(任务, 位);
        if (任务.状态 === '完成') {
            任务.总结 = 总;
            写JSON(当前任务文件(kuoZhan, 存档), 任务);
            归档任务(kuoZhan, 存档, 任务);
        } else {
            写任务(kuoZhan, 存档, 任务);
        }
        return {
            状态: 任务.状态 === '完成' ? '完成' : '进行中',
            已停止: 原因 === '已停止' || !!opts.signal?.aborted,
            总结: 总,
            步数: 步,
            任务号,
            进度: 位,
            日志: 步骤日志,
        };
    };

    while (步 < 上限) {
        if (opts.signal?.aborted) return 结束('已停止');
        // 进入循环时若已全部完成就结束
        if (全部完成(任务)) return 结束();
        步++;
        if (模式 === 'json') {
            // ---------- JSON 模式：模型输出 {动作:'调工具', 工具, 参数} 或 {动作:'完成', 总结} ----------
            if (opts.signal?.aborted) return 结束('已停止');
            const messages = 总控消息(kuoZhan, 会话, 任务, 存档名, [
                { role: 'user', content: '【系统】接着干。只输出 JSON：{"动作":"调工具","工具":"工具名","参数":{…}} 或 {"动作":"完成","总结":"…"}；汇报格式 tN 完成：…' },
            ], { 注入: opts.注入, 存档 });
            let r;
            r = await 调模型(opts, '总控', messages, [...工具, 完成工具]);
            if (opts.signal?.aborted) return 结束('已停止');
            const 文 = String(r.内容 || '').trim();
            let j = 试解析(文) || 抠JSON(文) || {};
            // 模型把 JSON 写进了工具调用参数里也认（有的中转只会在 tools 里回）
            if (!j.动作 && Array.isArray(r.工具调用) && r.工具调用.length) {
                const x = r.工具调用[0];
                const 名0 = String(x.名称 || x.name || '');
                const 参0 = x.参数 || {};
                j = 名0 === '完成' ? { 动作: '完成', 总结: 参0.总结 || '' } : { 动作: '调工具', 工具: 名0, 参数: 参0 };
            }
            const 动作 = String(j.动作 || '');
            if (动作 === '完成') {
                总结 = String(j.总结 || '');
                落总结果(任务, 总结);
                按日志落状态(kuoZhan, 存档, 文, 任务);
                会话.消息.push({ role: 'assistant', content: 文 });
                存会话(kuoZhan, '总控', 存档, 会话.消息, 任务号);
                记(`完成：${总结}`);
                // 还有待办的话继续（模型说完成但没干完）
                if (全部完成(任务)) return 结束();
                会话.消息.push({ role: 'user', content: '【系统】还有待办没做完，继续。' });
                continue;
            }
            const 名 = String(j.工具 || '');
            const 参 = j.参数 && typeof j.参数 === 'object' ? j.参数 : {};
            if (!名) {
                会话.消息.push({ role: 'assistant', content: 文 });
                会话.消息.push({ role: 'user', content: '【系统】没看懂：请按 JSON 格式说 调工具 还是 完成。' });
                continue;
            }
            if (opts.signal?.aborted) return 结束('已停止');
            记(`调工具 ${名} ${JSON.stringify(参).slice(0, 200)}`);
            const out = await 执行工具(opts, 名, 参);
            if (opts.signal?.aborted) return 结束('已停止');
            记(`结果：${String(out).replace(/\s+/g, ' ').slice(0, 300)}`);
            if (名 === '完成') 总结 = String(参.总结 || 总结 || '');
            else 落总结果(任务, 总结);
            // 模型可能在 参数 里写「t1 完成：」；也可能是工具返回里带
            按日志落状态(kuoZhan, 存档, JSON.stringify(参), 任务);
            按日志落状态(kuoZhan, 存档, out, 任务);
            // 完成工具返回的是状态串：把 参数里的 总结 也记录成总结
            会话.消息.push({ role: 'assistant', content: 文 });
            会话.消息.push({ role: 'user', content: `【工具 ${名} 的返回】\n${out}` });
            落总结果(任务, 总结);
            if (名 === '完成' && 全部完成(任务)) return 结束();
            continue;
        }

        // ---------- tools 模式：真工具调用 ----------
        const messages = 总控消息(kuoZhan, 会话, 任务, 存档名, [
            { role: 'user', content: '【系统】接着干：能做的就调工具，每步汇报 tN 完成：…（多条用；隔开），全部做完调「完成」。' },
        ], { 注入: opts.注入, 存档 });
        const r = await 调模型(opts, '总控', messages, [...工具, 完成工具]);
        if (opts.signal?.aborted) return 结束('已停止');
        const 文字 = String(r.内容 || '').trim();
        const calls = Array.isArray(r.工具调用) ? r.工具调用 : [];
        // 每条工具调用先定好 id（要写进 assistant.tool_calls，后面的 tool 消息按同一个 id 对上）
        const 调用们 = calls.map((x, i) => ({ ...x, id: x.id || `call_${步}_${i}` }));
        // 这一轮没调工具、只在文字里报「tN 完成」：不能直接记完成（模型可能偷懒/编造），打回让它真正调工具
        const 只报完成 = !调用们.length && /(?:^|[^a-zA-Z0-9])t\d+\s*完成\s*[：:]/.test(文字);
        const 现待办 = 任务.任务列表.filter((x) => x.状态 === '待办' || x.状态 === '进行中');
        const 只需记账 = 现待办.length > 0 && 现待办.every((x) => x.类型 === '说明');
        if (文字) {
            会话.消息.push({ role: 'assistant', content: 文字, ...(调用们.length ? { tool_calls: 调用们.map((x) => ({ id: x.id, type: 'function', function: { name: x.名称 || x.name || '', arguments: JSON.stringify(x.参数 || {}) } })) } : {}) });
            记(`汇报：${文字.replace(/\s+/g, ' ').slice(0, 300)}`);
            if (只报完成 && !只需记账) {
                记('（这一轮没有调用任何工具却报了 tN 完成：已打回，要求真正调工具）');
                会话.消息.push({ role: 'user', content: `【系统】这一轮你没有调用任何工具，不能直接记「tN 完成」。请真正调用工具把任务做掉（可用工具只有这些，名字照抄：${[...工具名集].join('、')}）；确实做不了就调「完成」工具，并在总结里说明原因。` });
                continue;
            }
            按日志落状态(kuoZhan, 存档, 文字, 任务);
            if (/总结\s*[：:]/.test(文字)) 总结 = 文字.split(/总结\s*[：:]/).pop().trim();
        } else if (!调用们.length) {
            会话.消息.push({ role: 'assistant', content: '（无文字）' });
        }
        // 到了上限前的最后一步不再调模型（省一次调用）：不往下走，直接收尾
        if (步 >= 上限 && 全部完成(任务)) return 结束();
        if (!calls.length) {
            if (全部完成(任务)) return 结束();
            会话.消息.push({ role: 'user', content: '【系统】还有待办没做完，接着干（不要只汇报，直接调工具）。' });
            continue;
        }
        for (let i = 0; i < 调用们.length; i++) {
            if (opts.signal?.aborted) return 结束('已停止');
            const x = 调用们[i];
            const 名 = String(x.名称 || x.name || '');
            const 参 = x.参数 || {};
            const id = x.id;
            let out;
            if (!工具名集.has(名)) {
                out = `（没有这个工具：${名}。可用工具只有这些，名字照抄：${[...工具名集].join('、')}）`;
            } else {
                if (opts.signal?.aborted) return 结束('已停止');
                记(`调工具 ${名} ${JSON.stringify(参).slice(0, 200)}`);
                out = 名 === '完成' ? '已收到总结' : await 执行工具(opts, 名, 参);
                if (opts.signal?.aborted) return 结束('已停止');
                记(`结果：${String(out).replace(/\s+/g, ' ').slice(0, 300)}`);
            }
            会话.消息.push({ role: 'tool', tool_call_id: id, content: out });
            按日志落状态(kuoZhan, 存档, JSON.stringify(参), 任务);
            if (名 === '完成') {
                总结 = String(参.总结 || 总结 || '');
                落总结果(任务, 总结);
                存会话(kuoZhan, '总控', 存档, 会话.消息, 任务号);
                if (全部完成(任务)) return 结束();
            } else {
                落总结果(任务, 总结);
                按日志落状态(kuoZhan, 存档, out, 任务);
            }
        }
    }
    // 到上限还没完：状态留「进行中」，下次 continue 接着跑
    记(`到步数上限（${上限} 步），任务还没做完；可点「继续」续跑`);
    return 结束();
}

/** 没有显式总结时，按每条任务的结果拼一句 */
function 摘要总结(任务, 位) {
    if (!任务) return '';
    const 完 = 任务.任务列表.filter((x) => x.状态 === '完成').map((x) => `${x.编号} ${x.结果 || x.说明}`.trim());
    const 败 = 任务.任务列表.filter((x) => x.状态 === '失败').length;
    const 行 = [];
    if (完.length) 行.push(完.join('；'));
    if (败) 行.push(`失败 ${败} 条`);
    if (!全部完成(任务)) 行.push(`还有 ${位.待办 + 位.进行中} 条待办`);
    return 行.join('。') || '无结果';
}

/** 直接和总控说话：有未完成任务就把它当补充指令推进；没有就当作一条「说明/改数据」新任务 */
export async function 总控对话(opts, { 存档, 存档名 = '', 玩家说 } = {}) {
    const kuoZhan = opts.kuoZhan;
    const 说 = String(玩家说 || '').trim();
    if (!说) throw new Error('请先说点什么');
    let 任务 = 读当前任务(kuoZhan, 存档);
    if (任务 && (任务.状态 !== '进行中' || 全部完成(任务))) 任务 = null;
    if (!任务) {
        任务 = 新建任务(kuoZhan, 存档, {
            任务号: '',
            来源: '总控直接对话',
            摘要: 说.slice(0, 60),
            需求: 说,
            任务列表: [{ 编号: 't1', 类型: '说明', 动作: '', 对象: '', 说明: 说 }],
        }, 存档名);
    } else {
        const 会话 = 读会话(kuoZhan, '总控', 存档);
        会话.消息.push({ role: 'user', content: `【系统】玩家补充：${说}` });
        存会话(kuoZhan, '总控', 存档, 会话.消息, 任务.任务号);
        记日志(kuoZhan, 存档, 任务.任务号, `玩家补充：${说.slice(0, 200)}`);
    }
    return 跑总控(opts, { 存档, 存档名 });
}

/**
 * 断点续跑：接着当前任务（状态「进行中」）继续跑总控。
 * 会话里带 任务号，同一任务号恢复上一轮上下文（断点上下文）。
 */
export async function 续跑总控(opts, { 存档, 存档名 = '', 最大步数 } = {}) {
    const 任务 = 读当前任务(opts.kuoZhan, 存档);
    if (!任务) return { 状态: '没任务', 总结: '', 步数: 0, 任务号: '', 进度: 进度(null), 日志: [] };
    if (全部完成(任务) && 任务.状态 === '完成') return { 状态: '完成', 总结: 任务.总结 || 摘要总结(任务, 进度(任务)), 步数: 0, 任务号: 任务.任务号, 进度: 进度(任务), 日志: [] };
    任务.状态 = '进行中';
    写任务(opts.kuoZhan, 存档, 任务);
    return 跑总控(opts, { 存档, 存档名, 最大步数 });
}

/* ---------------- 路由 ---------------- */

/**
 * 处理一次双智能体请求（纯逻辑：不碰 express，方便单测）。
 * @param {object} opts { fangFa, lu, canShu, shuJu, kuoZhan, duiHua, zhiXing, 工具, signal }
 *   duiHua(参数)   → 同 ZhiNengTi.mjs 的 duiHua（同步 / 异步）
 *   zhiXing(名,参) → 执行一个工具返回文字（前端分发器传进来）
 *   工具           → 总控可用工具说明书（OpenAI tools 数组，不含 完成）
 */
/** 运行中的智能体请求（按存档键）：{ 控: AbortController, 开始, 路由 } */
function 运行表() {
    if (!globalThis.__wdjgZhiNengTiYunXing) globalThis.__wdjgZhiNengTiYunXing = new Map();
    return globalThis.__wdjgZhiNengTiYunXing;
}

/** 这份存档现在有没有智能体在跑（/state 给前端显示「停止」按钮） */
export function 正在运行(存档) {
    return 运行表().has(存档键(存档));
}

/** 取消某存档正在运行的智能体（/agent2/cancel）→ true = 确实在跑并已请求停止 */
export function 取消运行(存档) {
    const k = 存档键(存档);
    const 项 = 运行表().get(k);
    if (!项) return false;
    try {
        项.控.abort();
    } catch {
        /* 已结束 */
    }
    return true;
}

/** 故事回复落盘后，把新任务的 任务号 记到最后一条助手消息上（故事签页在回复下挂只读任务小卡用） */
function 标记故事任务号(kuoZhan, 存档, 任务号) {
    if (!任务号) return;
    const 会话 = 读会话(kuoZhan, '故事', 存档);
    if (!Array.isArray(会话.消息) || !会话.消息.length) return;
    for (let i = 会话.消息.length - 1; i >= 0; i--) {
        if (会话.消息[i]?.角色 === '助手') {
            会话.消息[i].任务号 = 任务号;
            break;
        }
    }
    存会话(kuoZhan, '故事', 存档, 会话.消息, '', 故事会话上限);
}

/**
 * 处理一次双智能体请求（纯逻辑：不碰 express，方便单测）。
 * @param {object} opts { fangFa, lu, canShu, shuJu, kuoZhan, duiHua, zhiXing, 工具, signal, 注入 }
 *   duiHua(参数)   → 同 ZhiNengTi.mjs 的 duiHua（同步 / 异步）
 *   zhiXing(名,参,选项) → 执行一个工具返回文字（浏览器工具桥传；选项.signal 可中止等待）
 *   工具           → 总控可用工具说明书（OpenAI tools 数组，不含 完成）
 *   注入           → 浏览器上传的酒馆预设 / 当前世界书（不传用服务端缓存）
 */
export async function chuLiShuangZhiNengTi(opts = {}) {
    const { fangFa = 'GET', lu = '/', canShu = {}, shuJu = {}, kuoZhan } = opts;
    const fang = String(fangFa || 'GET').toUpperCase();
    const luJing = String(lu || '/');
    if (!kuoZhan) return cuoTi(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');

    try {
        const 存档 = String(shuJu?.存档 ?? canShu?.存档 ?? '__公共__') || '__公共__';
        const 存档名 = String(shuJu?.存档名 ?? canShu?.名称 ?? '');

        // 玩家点「停止」：中止正在跑的那次请求（模型调用 / 工具等待 / 总控循环都会收到 signal）
        if (luJing === '/cancel' && fang === 'POST') {
            const 已取消 = 取消运行(存档);
            return okTi({ 已取消, 消息: 已取消 ? '已请求停止智能体' : '当前没有在运行的任务' });
        }
        // 浏览器扫描的酒馆预设 / 当前在用世界书 → 存服务端缓存（也可随请求体 注入资料 带上来）
        if (luJing === '/inject' && fang === 'POST') {
            return okTi({ 已存: 存注入资料(shuJu?.注入资料 || shuJu || {}, 存档) });
        }
        // 插件预设世界书（世界书面板「自定义世界书」签页 & 聊天上下文注入用）
        if (luJing === '/preset-books' && fang === 'GET') {
            const 已读 = String(canShu?.已读 ?? '')
                .split(/[,，、\n]/)
                .map((x) => x.trim())
                .filter(Boolean);
            const r = 扫描预设世界书(kuoZhan, { 存档, 存档名, 已读 });
            return okTi({ 存档, ...r });
        }

        if (luJing === '/state' && fang === 'GET') {
            const 任务 = 读当前任务(kuoZhan, 存档);
            return okTi({
                故事配置: 公开配置(kuoZhan, '故事'),
                总控配置: 公开配置(kuoZhan, '总控'),
                任务,
                进度: 进度(任务),
                历史: 历史列表(kuoZhan, 存档),
                日志: 任务 ? 读日志(kuoZhan, 存档, 任务.任务号, 60) : [],
                故事会话: 读会话(kuoZhan, '故事', 存档).消息.slice(-最多历史条 * 2),
                提示词: 提示词状态(kuoZhan, 存档),
                运行中: 正在运行(存档),
            });
        }
        if (luJing === '/config' && fang === 'POST') {
            const 角色 = shuJu?.角色;
            const c = 保存配置(kuoZhan, 角色, shuJu?.配置 || {});
            return okTi({ 角色, 配置: { ...c, 人设: c.人设 || 默认人设[角色] } });
        }

        // 会调模型 / 会跑总控的请求：同一存档同时只跑一个；带 AbortController，可被 /cancel 中止
        const 是运行路由 = ['/story', '/chat', '/run', '/continue'].includes(luJing) && fang === 'POST';
        let 子opts = opts;
        let 控 = null;
        if (是运行路由) {
            if (opts.signal?.aborted) return cuoTi(400, '已取消');
            if (正在运行(存档)) return cuoTi(409, '智能体正在运行中，请先点「停止」或等它结束');
            if (shuJu?.注入资料) 存注入资料(shuJu.注入资料, 存档);
            控 = new AbortController();
            if (opts.signal) opts.signal.addEventListener('abort', () => 控.abort(), { once: true });
            运行表().set(存档键(存档), { 控, 开始: 现在(), 路由: luJing });
            子opts = { ...opts, signal: 控.signal, 注入: 读注入资料(存档) };
        }

        try {
            if (luJing === '/story' && fang === 'POST') {
                const r = await 故事回复(子opts, { 存档, 存档名, 玩家说: shuJu?.玩家说 });
                const 随后 = {};
                // 有任务 → 自动激活总控（后台静默执行）→ 总结回传故事 → 反馈玩家
                if (r.要激活总控 && shuJu?.自动跑总控 !== false) {
                    if (子opts.signal?.aborted) {
                        随后.已停止 = true;
                    } else {
                        try {
                            const 任务 = 新建任务(
                                kuoZhan,
                                存档,
                                { 来源: '故事智能体', 摘要: r.回复.slice(0, 60), 需求: String(shuJu?.玩家说 || ''), 任务列表: r.任务列表 },
                                存档名
                            );
                            标记故事任务号(kuoZhan, 存档, 任务.任务号);
                            随后.任务号 = 任务.任务号;
                            const 跑 = await 跑总控(子opts, { 存档, 存档名 });
                            随后.运行 = 跑;
                            随后.总结 = 跑.总结;
                            if (跑.已停止 || 子opts.signal?.aborted) {
                                随后.已停止 = true;
                            } else {
                                const 反 = await 故事反馈(子opts, { 存档, 存档名, 总结: 跑.总结, 任务号: 任务.任务号, 进度: 跑.进度 });
                                随后.反馈 = 反.反馈;
                                随后.反馈来源 = 反.来源;
                            }
                        } catch (err) {
                            随后.错误 = String(err?.message || err);
                        }
                    }
                }
                return okTi({ ...r, 随后 });
            }
            if (luJing === '/chat' && fang === 'POST') {
                const r = await 总控对话(子opts, { 存档, 存档名, 玩家说: shuJu?.玩家说 });
                return okTi(r);
            }
            if (luJing === '/run' && fang === 'POST') {
                const r = await 跑总控(子opts, { 存档, 存档名, 最大步数: shuJu?.最大步数 });
                return okTi(r);
            }
            if (luJing === '/continue' && fang === 'POST') {
                const r = await 续跑总控(子opts, { 存档, 存档名, 最大步数: shuJu?.最大步数 });
                return okTi(r);
            }
            if (luJing === '/clear' && fang === 'POST') {
                const 目标 = shuJu?.目标 === '总控' ? '总控' : '故事';
                清会话(kuoZhan, 目标, 存档);
                return okTi({ 已清: 目标 });
            }
            if (luJing === '/task/delete' && fang === 'POST') {
                const 任务 = 读当前任务(kuoZhan, 存档);
                if (任务) {
                    归档任务(kuoZhan, 存档, 任务, '删除');
                    try {
                        fs.unlinkSync(当前任务文件(kuoZhan, 存档));
                    } catch {
                        /* 已不存在 */
                    }
                }
                return okTi({ 已删: !!任务 });
            }
            return cuoTi(404, `智能体接口不存在：${fang} ${luJing}`);
        } finally {
            if (控 && 运行表().get(存档键(存档))?.控 === 控) 运行表().delete(存档键(存档));
        }
    } catch (err) {
        return cuoTi(400, String(err?.message || err));
    }
}

export const 协议说明 = {
    任务类型表,
    动作表,
    状态: [...状态集],
    默认人设,
    默认配置,
};

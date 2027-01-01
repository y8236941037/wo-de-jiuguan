/**
 * ZiDingShiJieShu.mjs — 自定义世界书 + 开局状态（位置：服务端插件/wo-de-jiuguan/，由 index.mjs 注册路由）
 *
 * 「自定义世界书」= 插件随时读取的内容，按种类分开，每条目一个 JSON（一个 .md 文本）：
 *   插件本体/主面板/当前世界/自定义世界书/<种类>/<编号>_<名称>.json
 *     物品/  每个物品详细介绍（简介 / 描述 / 效果 / 属性 / 标签 / 专属字符串 / 规则文件夹地址）
 *     人物/  每个 NPC（或玩家）资料（名称 / 身份 / 简介 / 标签 / 出处）
 *     其他/  其余自定义条目
 *   插件本体/主面板/当前世界/自定义世界书/索引.md
 *
 * 开局状态（提示词页签 → 开局初始化）：
 *   <扩展>/插件本体/主面板/万界背包/数据信息/<存档名>数据信息/
 *     开局状态/玩家.json（worldbook 条目里 类别='玩家' 的那条）+ 开局状态/会话.json（提示词对话记录）
 *   AI 返回的 <开局状态>…</开局状态> 三块：<玩家> / <物品> / <人物>，「谁：玩家 / 给：XXX」决定归属。
 *
 * 双向同步（物品条目 ⇄ 万界仓库规则文件夹）：
 *   · 界面改条目（/ziDing/save 带 同步仓库:true）→ 写条目 同 时 调 WanJieCangKu.cangKuXieRu 把字段写进「物品档案.md / 元数据.json」；
 *   · 外部改文件夹（物品档案.md 或 元数据.json 的指纹变化）→ /ziDing/sync 比对指纹把文件夹内容写回条目，幂等；
 *   · 冲突：两边都改了 → 以文件夹为准，条目旧内容存进 .冲突备份/ 并返回冲突列表（界面提示）。
 *
 * 动态提示词（聊天提到才注入）：
 *   /ziDing/hits { 文本, 存档? } → 按名称 / 别名 / 专属字符串 匹配条目，返回命中条目的注入文字（已合并玩家 + 人物 + 物品，去重）。
 *
 * 接口（挂在 /api/plugins/wo-de-jiuguan 下）：
 *   GET  /ziDing/list?种类=            → { ok, 条目:[…], 总数, 目录 }
 *   GET  /ziDing/get?id=               → { ok, 条目 }
 *   POST /ziDing/save  { 条目, 同步仓库? } → { ok, 条目, 新建, 仓库? }
 *   POST /ziDing/delete { id, 同步仓库? } → { ok, yiShan, 删仓库? }（物品条目默认连规则文件夹一起删，先备份到 .冲突备份/；同步仓库:false 只解除关联）
 *   POST /ziDing/sync                  → { ok, 更新:[…], 冲突:[…], 新建:[…], 检查 }
 *   GET  /ziDing/hits?文本=…            → { ok, 命中:[…], 文字 }
 *   POST /ziDing/hits { 文本, 上限 }   → 同上（聊天文本长，前端走 POST）
 *   GET  /ziDing/history?存档=…         → { ok, 消息:[…] }
 *   POST /ziDing/history               { 存档, 消息 } → { ok, 数量 }
 *   GET  /ziDing/init?存档=…            → { ok, 玩家, 会话, 已初始化 }
 *   POST /ziDing/apply { 存档, 解析 }   → { ok, 已写:[…], 玩家, 物品数, 人物数, 仓库 }
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
    cangKuXieRu,
    cangKuLie,
    cangKuLuJing,
    cangKuShanChu,
    jieXiWenBen,
} from './WanJieCangKu.mjs';
import { CUN_DANG_LU, cunDangWenJianJia, dingWeiDangQianShiJie } from './CangKuCunDang.mjs';

/* ---------------- 常量 ---------------- */

/** 自定义世界书根目录（相对扩展目录） */
export const ZI_DING_LU = ['插件本体', '主面板', '当前世界', '自定义世界书'];

/** 种类 → 目录名 */
export const ZI_DING_LEI_BIE = Object.freeze({
    物品: '物品',
    人物: '人物',
    其他: '其他',
});
const LEI_BIE_LIE = Object.keys(ZI_DING_LEI_BIE);

const okTi = (ti) => ({ zhuangTai: 200, ti: { ok: true, ...ti } });
const cuoTi = (zhuangTai, cuo) => ({ zhuangTai, ti: { ok: false, cuo } });

export class ZiDingCuo extends Error {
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

function xieJson(file, obj) {
    xieFile(file, JSON.stringify(obj, null, 2) + '\n');
}

function qieZi(s, n) {
    const t = String(s ?? '').trim();
    return t.length > n ? t.slice(0, n) : t;
}

function shiJianWenZi(ts) {
    const d = new Date(ts || Date.now());
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fenZhiWen(s) {
    return crypto.createHash('sha1').update(String(s ?? ''), 'utf8').digest('hex').slice(0, 16);
}

/** 名称 → 能当文件夹名的安全名 */
function anQuanMing(ming, n = 30) {
    let s = String(ming ?? '')
        .normalize('NFC')
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .replace(/[\\/:*?"<>|·・]/g, '_')
        .replace(/^\.+/, '')
        .replace(/[. ]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (s.length > n) s = s.slice(0, n).trim();
    if (!s) s = '未命名';
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(s)) s = '_' + s;
    return s;
}

/* ---------------- 路径 ---------------- */

function ziDingGen(kuoZhan) {
    if (!kuoZhan) throw new ZiDingCuo(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');
    return path.join(kuoZhan, ...ZI_DING_LU);
}

function leiBieMuLu(kuoZhan, leiBie) {
    const mu = ZI_DING_LEI_BIE[leiBie] || ZI_DING_LEI_BIE.其他;
    return path.join(ziDingGen(kuoZhan), mu);
}

function anQuanLu(gen, xiangDui) {
    const abs = path.resolve(gen, ...String(xiangDui || '').split('/').filter(Boolean));
    const rel = path.relative(gen, abs);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new ZiDingCuo(400, '条目路径不合法');
    return abs;
}

function wenJianMing(leiBie, id) {
    return `${ZI_DING_LEI_BIE[leiBie] || '其他'}/${anQuanMing(id, 100)}.json`;
}

/* ---------------- 条目规范化 ---------------- */

/** 一个条目可注入的文字（给聊天提示词 / 搜索 / 摘要用） */
export function tiaoMuZhaiYao(tiao) {
    if (!tiao) return '';
    const zu = [];
    const 名 = String(tiao.名称 || '').trim();
    if (名) zu.push(`【${tiao.类别 || '条目'}】${名}`);
    if (tiao.身份) zu.push(`身份：${tiao.身份}`);
    if (tiao.简介) zu.push(`简介：${tiao.简介}`);
    if (tiao.描述) zu.push(`描述：${tiao.描述}`);
    if (Array.isArray(tiao.属性) && tiao.属性.length) {
        const sx = tiao.属性
            .map((x) => `${x.名 || x.名称 || ''}：${x.值 ?? ''}`)
            .filter((x) => x.trim() && !x.startsWith('：'))
            .join('；');
        if (sx) zu.push(`属性：${sx}`);
    }
    if (tiao.效果) zu.push(`效果：${tiao.效果}`);
    if (Array.isArray(tiao.材料构成) && tiao.材料构成.length) {
        zu.push('材料：' + tiao.材料构成.map((m, i) => `${i + 1}.${m.名 || m.名称}：${m.占比 ?? ''}`).join('，'));
    }
    if (tiao.重量) zu.push(`重量：${tiao.重量}`);
    if (tiao.评价) zu.push(`评价：${tiao.评价}`);
    if (tiao.标签 && String(tiao.标签).trim()) zu.push(`标签：${tiao.标签}`);
    if (tiao.来源) zu.push(`来源：${tiao.来源}`);
    if (Array.isArray(tiao.别称) && tiao.别称.length) zu.push(`别称：${tiao.别称.join('、')}`);
    if (tiao.正文 && String(tiao.正文).trim()) zu.push(String(tiao.正文).trim());
    return zu.join('\n');
}

/** 规范化一条保存的记录（保留未知字段，清脏数据） */
export function zhengLiZiDing(raw = {}, jiu = null) {
    const leiBie = ZI_DING_LEI_BIE[raw.类别] ? raw.类别 : jiu?.类别 || '其他';
    const ming = qieZi(raw.名称 ?? jiu?.名称 ?? '', 60);
    if (!ming) throw new ZiDingCuo(400, '名称不能为空');
    const 属性 = (Array.isArray(raw.属性) ? raw.属性 : [])
        .map((x) => ({ 名: qieZi(x?.名 ?? x?.名称, 30), 值: qieZi(x?.值, 200) }))
        .filter((x) => x.名)
        .slice(0, 30);
    const 材料构成 = (Array.isArray(raw.材料构成) ? raw.材料构成 : [])
        .map((x) => ({ 名: qieZi(x?.名 ?? x?.名称, 30), 占比: qieZi(x?.占比 ?? x?.值, 20) }))
        .filter((x) => x.名)
        .slice(0, 30);
    const 别称 = [
        ...new Set(
            (Array.isArray(raw.别称) ? raw.别称 : String(raw.别称 || '').split(/[,，、/]/))
                .map((x) => qieZi(x, 30))
                .filter(Boolean)
        ),
    ].slice(0, 20);
    const 分类 = String(raw.分类 ?? jiu?.分类 ?? '').trim();
    const out = {
        ...(jiu || {}),
        id: String(raw.id ?? jiu?.id ?? '').trim() || `${ZI_DING_LEI_BIE[leiBie]}_${anQuanMing(ming, 30)}_${Date.now().toString(36)}`,
        类别: leiBie,
        名称: ming,
        别称,
        简介: qieZi(raw.简介 ?? raw.描述 ?? raw.内容 ?? jiu?.简介 ?? '', 4000),
        标签: String(raw.标签 ?? jiu?.标签 ?? '').trim().slice(0, 300),
        身份: qieZi(raw.身份 ?? jiu?.身份 ?? '', 80),
        正文: String(raw.正文 ?? jiu?.正文 ?? '').trim(),
        分类,
        属性,
        材料构成,
        重量: qieZi(raw.重量 ?? jiu?.重量 ?? '', 40),
        评价: qieZi(raw.评价 ?? jiu?.评价 ?? '', 4000),
        效果: qieZi(raw.效果 ?? jiu?.效果 ?? '', 4000),
        来源: qieZi(raw.来源 ?? jiu?.来源 ?? '', 80),
        来源世界: qieZi(raw.来源世界 ?? jiu?.来源世界 ?? '', 80),
        地址: String(raw.地址 ?? jiu?.地址 ?? '').trim(),
        编号: String(raw.编号 ?? jiu?.编号 ?? '').trim(),
        专属字符串: String(raw.专属字符串 ?? jiu?.专属字符串 ?? '').trim(),
        仓库编号: String(raw.仓库编号 ?? jiu?.仓库编号 ?? '').trim(),
        锁定: raw.锁定 === undefined ? !!jiu?.锁定 : !!raw.锁定,
        创建时间: Number(jiu?.创建时间) || Number(raw.创建时间) || Date.now(),
        更新时间: Date.now(),
    };
    // 名字 / id 变了：旧文件删掉（由调用方处理）
    return out;
}

/** 找出某条记录所在的文件路径（按 id，找不到返回空） */
function zhaoWenJian(kuoZhan, id) {
    const gen = ziDingGen(kuoZhan);
    const 净 = String(id || '').trim();
    if (!净) return '';
    for (const lb of LEI_BIE_LIE) {
        const mu = leiBieMuLu(kuoZhan, lb);
        let ents = [];
        try {
            ents = fs.readdirSync(mu, { withFileTypes: true });
        } catch {
            continue;
        }
        for (const d of ents) {
            if (!d.isFile() || !/\.json$/i.test(d.name) || d.name.startsWith('.')) continue;
            const f = path.join(mu, d.name);
            const j = duJson(f, null);
            if (j && String(j.id || '') === 净) return f;
        }
    }
    return '';
}

/** 扫全部条目 */
export function saoZiDing(kuoZhan) {
    const out = [];
    for (const lb of LEI_BIE_LIE) {
        const mu = leiBieMuLu(kuoZhan, lb);
        let ents = [];
        try {
            ents = fs.readdirSync(mu, { withFileTypes: true });
        } catch {
            continue;
        }
        for (const d of ents) {
            if (!d.isFile() || !/\.json$/i.test(d.name) || d.name.startsWith('.')) continue;
            const j = duJson(path.join(mu, d.name), null);
            if (j && j.id && j.名称) out.push({ ...j, 类别: ZI_DING_LEI_BIE[j.类别] ? j.类别 : lb, _wenJian: d.name });
        }
    }
    out.sort((a, b) => (b.更新时间 || 0) - (a.更新时间 || 0) || String(a.名称).localeCompare(String(b.名称), 'zh'));
    return out;
}

function xieSuoYin(kuoZhan) {
    const list = saoZiDing(kuoZhan);
    const lines = ['# 自定义世界书 · 索引', '', `更新：${shiJianWenZi(Date.now())}　共 ${list.length} 条`, ''];
    for (const lb of LEI_BIE_LIE) {
        const zu = list.filter((x) => x.类别 === lb);
        if (!zu.length) continue;
        lines.push(`## ${ZI_DING_LEI_BIE[lb]}（${zu.length}）`, '');
        for (const x of zu) lines.push(`- ${x.名称}「${x.类别}」${x.简介 ? '　' + x.简介.slice(0, 40).replace(/\s+/g, ' ') : ''}`);
        lines.push('');
    }
    xieFile(path.join(ziDingGen(kuoZhan), '索引.md'), lines.join('\n'));
}

/* ---------------- 物品档案.md 解析（与 WanJieCangKu.shengChengDangAn 的版式对应） ---------------- */

function jieXiDangAnMd(md) {
    const wen = String(md ?? '').replace(/\r\n?/g, '\n');
    const out = { 属性: [], 材料构成: [] };
    const biao = {};
    const re = /^\|\s*([^|\n]+?)\s*\|\s*([^|\n]*?)\s*\|\s*$/gm;
    let m;
    while ((m = re.exec(wen))) {
        const k = m[1].trim();
        const v = m[2].trim();
        if (k === '字段' || /^-+$/.test(k)) continue;
        biao[k] = v === '—' ? '' : v;
    }
    if (biao.名称) out.名称 = biao.名称;
    if (biao.分类) out.分类 = biao.分类;
    if (biao.编号) out.编号 = biao.编号;
    if (biao.重量) out.重量 = biao.重量;
    if (biao.来源世界) out.来源世界 = biao.来源世界;
    if (biao.地址) out.地址 = biao.地址;
    const duan = (biaoTi) => {
        // 注意：m 模式下 `$` 会匹配行尾 —— 必须用 `(?=^## |$(?![^]))`（或 (?!\n)）才不会把第一行就截断
        const re2 = new RegExp(`^##\\s*${biaoTi}\\s*\\n([\\s\\S]*?)(?=^##\\s|\\n\\n##|$(?![\\s\\S]))`, 'm');
        const mm = re2.exec(wen);
        return mm ? mm[1].trim() : '';
    };
    const 属性文 = duan('属性');
    for (const line of 属性文.split('\n')) {
        const mm = /^\s*-\s*([^：:\n]+)[：:]\s*(.*)$/.exec(line);
        if (mm && mm[1].trim() !== '（无）') out.属性.push({ 名: mm[1].trim(), 值: mm[2].trim() });
    }
    const 材料文 = duan('材料构成');
    for (const line of 材料文.split('\n')) {
        const mm = /^\s*\d+\.\s*([^：:\n]+)[：:]\s*(.*)$/.exec(line);
        if (mm) out.材料构成.push({ 名: mm[1].trim(), 占比: mm[2].trim() });
    }
    const 简介 = duan('简介');
    if (简介 && 简介 !== '（无）') out.简介 = 简介;
    const 评价 = duan('评价');
    if (评价 && 评价 !== '（无）') out.评价 = 评价;
    const 效果 = duan('效果');
    if (效果 && 效果 !== '（无）') out.效果 = 效果;
    const 标签 = duan('标签');
    if (标签 && 标签 !== '（无）') out.标签 = 标签
        .split('\n')
        .map((x) => x.replace(/^\s*-\s*/, '').trim())
        .filter((x) => x && x !== '自定义世界书')
        .join('、');
    const 专 = duan('专属字符串');
    if (专) {
        const mm = /^```(?:text)?[ \t]*\n([\s\S]*?)\n```[ \t]*$/m.exec(专);
        let z = mm ? mm[1].trim() : 专.split('\n').map((x) => x.replace(/^`+|`+$/g, '').trim()).join('\n').trim();
        // 仓库里写的是 <名称>…</名称> 闭合写法；条目里只存开头标签 <名称>…（不收尾）
        if (out.名称) {
            const wei = `</${out.名称}>`;
            if (z.endsWith(wei)) z = z.slice(0, -wei.length).trimEnd();
        }
        out.专属字符串 = z;
    }
    if (!out.专属字符串) out.专属字符串 = '';
    return out;
}

/** 读万界仓库某条记录的规则文件夹内容 → 条目字段（供同步用） */
function duCangKuWenJian(kuoZhan, 地址) {
    const gen = cangKuLuJing(kuoZhan);
    if (!gen || !地址) return null;
    const mu = anQuanLu(gen, 地址);
    const md = path.join(mu, '物品档案.md');
    const yj = path.join(mu, '元数据.json');
    if (!fs.existsSync(md) && !fs.existsSync(yj)) return null;
    const rawMd = fs.existsSync(md) ? fs.readFileSync(md, 'utf8') : '';
    const rawYj = fs.existsSync(yj) ? fs.readFileSync(yj, 'utf8') : '';
    const mdJie = jieXiDangAnMd(rawMd);
    const yjJie = duJson(yj, {}) || {};
    return { 目录: mu, md, yj, md指纹: fenZhiWen(rawMd), yj指纹: fenZhiWen(rawYj), mdJie, yjJie, 地址 };
}

/** 从仓库文件夹内容拼出条目字段（物品档案.md 为准，元数据.json 补全） */
function wenJianDaoTiao(wenJian) {
    const a = wenJian.mdJie || {};
    const y = wenJian.yjJie || {};
    const 名称 = a.名称 || y.名称 || '';
    if (!名称) return null;
    const 分类 = y.分类路径 || y.分类 || a.分类 || '';
    const 分类对象 = y.分类 || 分类;
    return {
        类别: '物品',
        名称,
        分类: 分类对象 || 分类,
        地址: y.地址 || a.地址 || wenJian.地址,
        编号: a.编号 || y.编号 || '',
        仓库编号: y.编号 || a.编号 || '',
        属性: Array.isArray(y.属性) && y.属性.length ? y.属性 : a.属性 || [],
        材料构成: Array.isArray(y.材料构成) && y.材料构成.length ? y.材料构成 : a.材料构成 || [],
        重量: a.重量 || y.重量 || '',
        评价: a.评价 || y.评价 || '',
        效果: a.效果 || y.效果 || '',
        简介: a.简介 || y.简介 || '',
        标签: a.标签 || '',
        来源世界: a.来源世界 || y.来源世界 || '',
        专属字符串: a.专属字符串 || y.专属字符串 || '',
    };
}

/* ---------------- 物品条目 → 万界仓库规则文件夹 ---------------- */

/** 把物品条目字段整理成 WanJieCangKu.cangKuXieRu 接受的 raw（按 名称/分类/属性 找同一件 → 幂等更新） */
function tiaoMuDaoCangKuRaw(tiao, { 进仓库 = false } = {}) {
    const 属性 = (Array.isArray(tiao.属性) ? tiao.属性 : []).map((x) => ({ 名: x.名 || x.名称 || '', 值: String(x.值 ?? '') }));
    const 材料构成 = (Array.isArray(tiao.材料构成) ? tiao.材料构成 : []).map((x) => ({ 名: x.名 || x.名称 || '', 占比: String(x.占比 ?? x.值 ?? '') }));
    return {
        ...(进仓库 && tiao.仓库编号 ? { 编号: tiao.仓库编号 } : {}),
        种类: '物品',
        名称: tiao.名称,
        分类: tiao.分类 || '其他',
        属性,
        简介: tiao.简介 || '',
        材料构成,
        重量: tiao.重量 || '',
        评价: tiao.评价 || '',
        效果: tiao.效果 || '',
        来源世界: tiao.来源世界 || '',
        来源: [`自定义世界书`],
        标签: Array.isArray(tiao.标签) ? tiao.标签.join('、') : String(tiao.标签 || ''),
        唯一性: /唯一/.test(String(tiao.标签 || '')) ? true : false,
        可复制性: /唯一/.test(String(tiao.标签 || '')) ? false : true,
    };
}

/** 写进万界仓库（返回 { 编号, 地址, 结果, 新增 }） */
export function xieRuCangKu(kuoZhan, tiao, opts = {}) {
    const raw = tiaoMuDaoCangKuRaw(tiao, opts);
    const r = cangKuXieRu(kuoZhan, raw);
    const 条目 = r.条目 || {};
    return { 编号: 条目.编号 || '', 地址: 条目.地址 || '', 结果: r.新增 ? '新增' : '更新', 新增: !!r.新增, 文件夹: 条目.文件夹 || '' };
}

/** 整份拷目录（逐级 mkdir + copyFile）。不用 fs.cpSync：本机 Node v22 在中文长路径 / 符号链接上会段错误 */
function fuZhiMuLu(from, to) {
    fs.mkdirSync(to, { recursive: true });
    for (const d of fs.readdirSync(from, { withFileTypes: true })) {
        const a = path.join(from, d.name);
        const b = path.join(to, d.name);
        if (d.isDirectory()) fuZhiMuLu(a, b);
        else if (d.isFile()) fs.copyFileSync(a, b);
    }
}

/** 删规则文件夹（物品的万界仓库 <名称>_<编号>/）：先整份拷到 .冲突备份/删-<时间>-<编号>/ 再删，索引由 cangKuShanChu 重建 */
export function shanGuiZeWenJianJia(kuoZhan, tiao) {
    const 编号 = String(tiao?.仓库编号 || tiao?.编号 || '').trim();
    const 地址 = String(tiao?.地址 || '').trim();
    const gen = cangKuLuJing(kuoZhan);
    let muLu = '';
    if (地址) {
        const abs = path.resolve(gen, 地址);
        if (abs.startsWith(path.resolve(gen) + path.sep) && fs.existsSync(abs)) muLu = abs;
    }
    if (!muLu && 编号) {
        const 列表 = cangKuLie(kuoZhan, { 种类: '物品' });
        const hit = 列表.find((x) => String(x.编号) === 编号);
        if (hit?.地址) {
            const abs = path.resolve(gen, hit.地址);
            if (abs.startsWith(path.resolve(gen) + path.sep) && fs.existsSync(abs)) muLu = abs;
        }
    }
    if (!muLu) return { ok: false, cuo: '规则文件夹不存在（可能已删）', 删除了: false };
    const 备份根 = path.join(ziDingGen(kuoZhan), '.冲突备份');
    const 时 = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const beiFen = path.join(备份根, `删-${时}-${path.basename(muLu)}`);
    let 备份 = '';
    try {
        fs.mkdirSync(备份根, { recursive: true });
        fuZhiMuLu(muLu, beiFen);
        备份 = path.relative(kuoZhan, beiFen).replace(/\\/g, '/');
    } catch { /* 备份失败不拦删除 */ }
    let 删除了 = false;
    try {
        if (编号) 删除了 = cangKuShanChu(kuoZhan, 编号);
        if (fs.existsSync(muLu)) {
            try {
                fs.rmSync(muLu, { recursive: true, force: true });
            } catch { /* 下面还有退路 */ }
        }
        // rmSync 被系统拦掉是静默失败 → 改名挪进仓库根的 .回收/（`.` 开头，扫描跳过），保证真的删掉了
        if (fs.existsSync(muLu)) {
            try {
                const 回收 = path.join(gen, '.回收');
                fs.mkdirSync(回收, { recursive: true });
                const 时2 = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
                fs.renameSync(muLu, path.join(回收, `删-${时2}-${path.basename(muLu)}`));
            } catch { /* 挪不动就认失败 */ }
        }
        删除了 = !fs.existsSync(muLu);
    } catch (e) {
        return { ok: false, cuo: String(e?.message || e), 删除了, 备份 };
    }
    return { ok: true, 删除了, 地址: 地址 || path.relative(gen, muLu).replace(/\\/g, '/'), 备份 };
}

/**
 * 删旧规则文件夹（分类变了导致旧文件夹残留时用）。
 * 只按「旧地址」删：仓库里的记录已经被按编号搬到新位置，绝不能按编号查（会拿到新地址把新文件夹删了）。
 */
function shanCangKuTiaoMu(kuoZhan, 编号, 旧地址 = '') {
    try {
        const gen = cangKuLuJing(kuoZhan);
        let 相对 = String(旧地址 || '').trim();
        if (!相对 && 编号) {
            // 没给旧地址（旧调用方）：只有在该编号指向的文件夹不在「新分类」下时才删，避免误删刚写的
            const 列表 = cangKuLie(kuoZhan, { 种类: '物品' });
            const hit = 列表.find((x) => String(x.编号) === String(编号) || String(x.编号) === String(编号).padStart(4, '0'));
            if (hit) 相对 = String(hit.地址 || '').replace(/\/[^/]*$/, '');
        }
        if (!相对) return false;
        const abs = anQuanLu(gen, 相对.split('/').filter(Boolean).join('/'));
        if (!fs.existsSync(abs)) return false;
        try {
            fs.rmSync(abs, { recursive: true, force: true });
        } catch { /* 下面还有退路 */ }
        // rmSync 被系统/沙箱拦掉是静默失败：还在就改名挪进仓库根的 .回收/（`.` 开头，扫描跳过、不进分类树，数据也没丢）
        if (fs.existsSync(abs)) {
            try {
                const 回收 = path.join(gen, '.回收');
                fs.mkdirSync(回收, { recursive: true });
                const 时 = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
                fs.renameSync(abs, path.join(回收, `旧位置-${时}-${path.basename(abs)}`));
            } catch {
                return false;
            }
        }
        return true;
    } catch {
        return false;
    }
}

/**
 * 保存一条自定义世界书条目 + 同步仓库文件夹
 * @returns {{ 条目, 新建, 仓库?, 冲突? }}
 */
export function baoCunZiDing(kuoZhan, raw, { 同步仓库 = true } = {}) {
    const gen = ziDingGen(kuoZhan);
    const jiuId = String(raw?.id || '').trim();
    let jiu = null;
    let jiuFile = '';
    if (jiuId) {
        jiuFile = zhaoWenJian(kuoZhan, jiuId);
        if (jiuFile) jiu = duJson(jiuFile, null);
    }
    const tiao = zhengLiZiDing(raw, jiu);
    const 新文件 = path.resolve(gen, ...wenJianMing(tiao.类别, tiao.id).split('/'));
    if (!新文件.startsWith(gen + path.sep)) throw new ZiDingCuo(400, '条目路径不合法');
    const 仓库前 = tiao.仓库编号 || '';
    let 仓库 = null;
    let 冲突 = null;
    if (同步仓库 && tiao.类别 === '物品' && tiao.名称) {
        if (仓库前) {
            const 旧目录 = duCangKuWenJian(kuoZhan, tiao.地址);
            if (旧目录) {
                const 现指纹 = `${旧目录.md指纹}|${旧目录.yj指纹}`;
                const 记指纹 = `${jiu?.仓库指纹md || ''}|${jiu?.仓库指纹yj || ''}`;
                // 目录被外部改过、且条目也被改过 → 以文件夹为准，备份界面里的版本
                if (jiu && 记指纹 && 现指纹 !== 记指纹 && String(raw.名称 ?? '') !== String(jiu.名称 ?? '')) {
                    const 备份 = path.join(gen, '.冲突备份');
                    xieJson(path.join(备份, `${anQuanMing(tiao.名称, 30)}_${tiao.id}_${Date.now()}.json`), { ...jiu, 来源: '界面保存覆盖前' });
                    冲突 = { 类型: '两条都改了', 处理: '以规则文件夹为准，界面版本存进 .冲突备份' };
                    const 文件夹内容 = wenJianDaoTiao(旧目录);
                    if (文件夹内容) Object.assign(tiao, { ...文件夹内容, id: tiao.id, 类别: tiao.类别, 创建时间: tiao.创建时间 });
                }
            }
        }
        if (!冲突) {
            try {
                仓库 = xieRuCangKu(kuoZhan, tiao, { 进仓库: !!仓库前 });
                // 注意：要比「地址」不是「编号」（仓库前 是仓库编号 0001，不是地址）→ 分类变了文件夹搬家后把旧文件夹清掉
                if (仓库.地址 && 仓库.地址 !== tiao.地址 && tiao.地址) shanCangKuTiaoMu(kuoZhan, '', tiao.地址);
                const 新目录 = duCangKuWenJian(kuoZhan, 仓库.地址);
                if (新目录) {
                    tiao.仓库编号 = 仓库.编号 || 仓库前;
                    tiao.地址 = 仓库.地址;
                    tiao.编号 = 新目录.yjJie?.编号 || 仓库.编号 || tiao.编号;
                    tiao.仓库指纹md = 新目录.md指纹;
                    tiao.仓库指纹yj = 新目录.yj指纹;
                    // 保存完立刻记下同步时间：否则紧跟一次 /sync 会因「更新时间 > 仓库同步时间」把这次界面保存误判成两条都改了
                    tiao.仓库同步时间 = Date.now();
                    tiao.专属字符串 = 新目录.mdJie?.专属字符串 || tiao.专属字符串;
                }
            } catch (err) {
                仓库 = { 错误: String(err?.message || err) };
            }
        }
    }
    xieJson(新文件, tiao);
    if (jiuFile && path.resolve(jiuFile) !== 新文件) {
        try {
            fs.unlinkSync(jiuFile);
        } catch {
            /* 忽略 */
        }
    }
    xieSuoYin(kuoZhan);
    return { 条目: tiao, 新建: !jiu, 仓库, 冲突 };
}

/* ---------------- 同步：外部改了规则文件夹 → 写回条目 ---------------- */

/** 仓库文件夹的指纹（物品档案.md + 元数据.json） */
function cangKuFingerprint(kuoZhan, 地址) {
    const w = duCangKuWenJian(kuoZhan, 地址);
    if (!w) return '';
    return `${w.md指纹}|${w.yj指纹}`;
}

function xieChongTuBeiFen(kuoZhan, tiao, 原因) {
    const 备份 = path.join(ziDingGen(kuoZhan), '.冲突备份');
    xieJson(path.join(备份, `${anQuanMing(tiao.名称, 30)}_${tiao.id}_${Date.now()}.json`), { ...tiao, 来源: 原因 || '同步冲突前' });
}

/**
 * 双向同步（扫全部物品条目）：
 *   · 条目有 地址 且文件夹还存在 → 看文件夹指纹是否变了；变了且与条目字段不同 → 写回条目（冲突时条目旧值进 .冲突备份）
 *   · 条目没有 地址 但有 名称 → 在仓库里按名称找一条同名物品；找到就关联并写回
 *   · 文件夹被删了 → 清除条目的 地址 / 仓库编号（条目保留）
 * @returns {{ 更新, 冲突, 新建, 检查 }}
 */
export function tongBuZiDing(kuoZhan) {
    const 更新 = [];
    const 冲突 = [];
    const 新建 = [];
    let 检查 = 0;
    const list = saoZiDing(kuoZhan).filter((x) => x.类别 === '物品');
    const 仓库表 = cangKuLie(kuoZhan, { 种类: '物品' });
    const 已用地址 = new Set(list.map((x) => x.地址).filter(Boolean));
    for (const tiao of list) {
        检查++;
        const 文件 = zhaoWenJian(kuoZhan, tiao.id);
        if (!文件) continue;
        let 地址 = tiao.地址 || '';
        if (!地址) {
            const hit = 仓库表.find((x) => x.名称 === tiao.名称 && !已用地址.has(x.地址));
            if (hit) {
                地址 = hit.地址;
                更新.push({ 名称: tiao.名称, 动作: '关联到已有文件夹', 地址 });
            }
        }
        if (!地址) continue;
        const 文件内容 = duCangKuWenJian(kuoZhan, 地址);
        if (!文件内容) {
            if (tiao.地址 || tiao.仓库编号) {
                const 新 = { ...tiao, 地址: '', 仓库编号: '', 仓库指纹md: '', 仓库指纹yj: '', 更新时间: Date.now() };
                delete 新._wenJian;
                xieJson(文件, 新);
                更新.push({ 名称: tiao.名称, 动作: '规则文件夹已删除，关联已清除' });
            }
            continue;
        }
        const 现指纹 = `${文件内容.md指纹}|${文件内容.yj指纹}`;
        const 记指纹 = `${tiao.仓库指纹md || ''}|${tiao.仓库指纹yj || ''}`;
        const 变了 = 记指纹 !== 现指纹;
        const 内容 = wenJianDaoTiao(文件内容);
        if (!内容) continue;
        if (变了) {
            // 条目本身也被改过（更新时间晚于记录的同步时间 且 字段与文件夹不一致）→ 冲突：文件夹为准，条目版本备份
            const 一致 = 可比相同(tiao, 内容);
            if (!一致 && (tiao.更新时间 || 0) > (tiao.仓库同步时间 || 0) && tiao.仓库同步时间) {
                xieChongTuBeiFen(kuoZhan, tiao, '文件夹与条目两条都改了，以文件夹为准');
                冲突.push({ id: tiao.id, 名称: tiao.名称, 处理: '两条都改了：以规则文件夹为准，原条目已备份' });
            }
            const 新 = {
                ...tiao,
                ...内容,
                id: tiao.id,
                类别: '物品',
                创建时间: tiao.创建时间,
                更新时间: Date.now(),
                仓库编号: 内容.仓库编号 || tiao.仓库编号,
                地址,
                仓库指纹md: 文件内容.md指纹,
                仓库指纹yj: 文件内容.yj指纹,
                仓库同步时间: Date.now(),
            };
            delete 新._wenJian;
            xieJson(文件, 新);
            更新.push({ id: tiao.id, 名称: tiao.名称, 动作: '规则文件夹 → 条目' });
        } else if (!tiao.仓库指纹md || !tiao.仓库编号) {
            const 新 = {
                ...tiao,
                仓库编号: tiao.仓库编号 || 文件内容.yjJie?.编号 || '',
                地址,
                仓库指纹md: 文件内容.md指纹,
                仓库指纹yj: 文件内容.yj指纹,
            };
            delete 新._wenJian;
            xieJson(文件, 新);
        }
    }
    if (更新.length) xieSuoYin(kuoZhan);
    // 文件夹还在、但条目已被删（例如「只删条目、保留文件夹」同步仓库:false）→ 按文件夹新建一条
    for (const x of 仓库表) {
        if (!x?.地址 || 已用地址.has(x.地址)) continue;
        if (更新.some((u) => u.地址 === x.地址)) continue;
        const 内容 = {
            类别: '物品',
            名称: x.名称 || '',
            分类: x.分类 || '',
            地址: x.地址,
            编号: String(x.编号 || ''),
            仓库编号: String(x.编号 || ''),
            属性: Array.isArray(x.属性) ? x.属性 : [],
            材料构成: Array.isArray(x.材料构成) ? x.材料构成 : [],
            重量: x.重量 || '',
            评价: x.评价 || '',
            效果: x.效果 || '',
            简介: x.简介 || '',
            标签: Array.isArray(x.标签) ? x.标签.join('、') : '',
            来源世界: x.来源世界 || '',
            专属字符串: x.专属字符串 || '',
            _jiu: { 备注: '由 /ziDing/sync 按规则文件夹新建' },
        };
        if (!内容.名称) continue;
        try {
            const r = baoCunZiDing(kuoZhan, 内容, { 同步仓库: false });
            if (r?.条目?.id) 新建.push({ id: r.条目.id, 名称: r.条目.名称, 动作: '按规则文件夹新建条目', 地址: x.地址 });
        } catch { /* 单条失败不影响其它 */ }
    }
    if (新建.length) xieSuoYin(kuoZhan);
    return { 更新, 冲突, 新建, 检查 };
}

/** 条目字段 ↔ 仓库文件夹字段 的可比形态（只比有意义的字段；用于判断「两边都改」冲突） */
function 可比字段(t) {
    return {
        名称: String(t.名称 || ''),
        分类: String(t.分类 || ''),
        属性: JSON.stringify((t.属性 || []).map((x) => [x.名 || x.名称 || '', String(x.值 ?? '')])),
        材料构成: JSON.stringify((t.材料构成 || []).map((x) => [x.名 || x.名称 || '', String(x.占比 ?? x.值 ?? '')])),
        简介: String(t.简介 || ''),
        评价: String(t.评价 || ''),
        效果: String(t.效果 || ''),
        重量: String(t.重量 || ''),
        标签: String(t.标签 || ''),
    };
}

/** 条目字段 ↔ 仓库文件夹字段是否一致（用来判断「两边都改」冲突） */
const 可比相同 = (x, y) => JSON.stringify(可比字段(x)) === JSON.stringify(可比字段(y));

/* ---------------- 动态提示词：命中 ---------------- */

/** 条目匹配用的称呼：名称 / 别称（没有就去掉括号里的说明） */
function tiaoMuCheng呼(tiao) {
    const out = new Set();
    String(tiao.名称 || '').trim() && out.add(String(tiao.名称).trim());
    for (const a of Array.isArray(tiao.别称) ? tiao.别称 : []) if (String(a).trim()) out.add(String(a).trim());
    const 短 = String(tiao.名称 || '').replace(/[（(][^）)]*[）)]/g, '').trim();
    if (短 && 短.length >= 2) out.add(短);
    return [...out];
}

/** 在文本里找命中的条目（名称 / 别称 / <名称> 专属字符串），返回 [{ 条目, 命中词 }]（按出现先后） */
export function zhaoMingZhong(kuoZhan, 文本) {
    const wen = String(文本 ?? '');
    const list = saoZiDing(kuoZhan);
    const out = [];
    if (!wen.trim()) return out;
    for (const tiao of list) {
        // 故事人物由当前聊天的 <人物> 卡派生并按出场命中，不让旧版世界树人物重复注入。
        if (tiao.类别 === '人物') continue;
        const 词们 = tiaoMuCheng呼(tiao);
        let 命中 = '';
        let 最前 = Infinity;
        for (const w of 词们) {
            if (!w || w.length < 2) continue;
            const i = wen.indexOf(w);
            if (i >= 0 && i < 最前) {
                最前 = i;
                命中 = w;
            }
        }
        if (!命中 && tiao.专属字符串) {
            const m = /^<([^<>\/\s][^<>]{0,30})>/.exec(tiao.专属字符串);
            if (m && m[1] && wen.includes(m[1])) {
                命中 = m[1];
                最前 = wen.indexOf(m[1]);
            }
        }
        if (命中) out.push({ 条目: tiao, 命中词: 命中, 位置: 最前 });
    }
    out.sort((a, b) => a.位置 - b.位置);
    return out.map(({ 条目, 命中词 }) => ({ 条目, 命中词 }));
}

/** 命中 → 注入文字（去重，超过上限截断并在末尾注明） */
export function zuZhuRuWenZi(hits, { 上限 = 6000, 标题 = '【自定义世界书 · 本局提到的内容】' } = {}) {
    const 段 = [];
    let len = 0;
    let 截断 = false;
    for (const h of hits || []) {
        const 文 = tiaoMuZhaiYao(h.条目);
        if (!文) continue;
        if (段.includes(文)) continue;
        if (len + 文.length > 上限) {
            截断 = true;
            break;
        }
        段.push(文);
        len += 文.length + 2;
    }
    if (!段.length) return { 文字: '', 数量: 0, 截断 };
    return { 文字: [标题, ...段].join('\n\n'), 数量: 段.length, 截断 };
}

/* ---------------- 开局状态：存档文件夹 + 会话 ---------------- */

function cunDangMuLu(kuoZhan, { 存档 = '', 名称 = '', 文件夹 = '' } = {}) {
    const 文 = cunDangWenJianJia({ 存档, 名称, 文件夹 });
    const 根 = path.join(kuoZhan, ...CUN_DANG_LU);
    // 优先用已存在的 当前世界.json 所在目录；没有就用新建的目录名
    const 定位 = dingWeiDangQianShiJie(kuoZhan, { 存档, 名称, 文件夹 });
    let mu = path.join(根, 文);
    if (定位?.路径 && 定位.存在) mu = path.dirname(定位.路径);
    return { 根, 文件夹: path.basename(mu), mu };
}

function qiDongLuJing(kuoZhan, xinXi) {
    const cm = cunDangMuLu(kuoZhan, xinXi);
    const 夹 = path.join(cm.mu, '开局状态');
    return { ...cm, 夹, 玩家: path.join(夹, '玩家.json'), 会话: path.join(夹, '会话.json') };
}

function queBaoCunDangMuLu(kuoZhan, xinXi) {
    const p = qiDongLuJing(kuoZhan, xinXi);
    fs.mkdirSync(p.夹, { recursive: true });
    return p;
}

/** 读开局状态（玩家条目 + 会话） */
export function duKaiJu(kuoZhan, xinXi = {}) {
    const p = qiDongLuJing(kuoZhan, xinXi);
    const 玩家 = duJson(p.玩家, null);
    const 会话 = duJson(p.会话, { 消息: [] });
    return {
        文件夹: p.文件夹,
        玩家,
        会话: Array.isArray(会话?.消息) ? 会话.消息 : [],
        已初始化: !!(玩家 && 玩家.初始化时间),
    };
}

/** 存会话（提示词页签的对话记录，按存档存） */
export function cunKaiJuHuiHua(kuoZhan, xinXi = {}, 消息 = []) {
    const p = queBaoCunDangMuLu(kuoZhan, xinXi);
    const 净 = (Array.isArray(消息) ? 消息 : [])
        .filter((m) => m && (m.开场白 || m.内容))
        .map((m) => ({
            角色: m.角色 === '助手' ? '助手' : '我',
            内容: qieZi(m.内容, 20000),
            时间: Number(m.时间) || Date.now(),
            ...(m.开场白 ? { 开场白: true } : {}),
            ...(m.生成 ? { 生成: true } : {}),
        }))
        .slice(-60);
    xieJson(p.会话, { 存档: String(xinXi.存档 || ''), 名称: String(xinXi.名称 || ''), 消息: 净 });
    return { 数量: 净.length };
}

/* ---------------- 开局状态：解析 AI 返回 + 写入 ---------------- */

/** 从文本里抠出 <开局状态>…</开局状态> 块（没有就整段当内容） */
export function chouKaiJuKuai(text) {
    const 文 = String(text ?? '');
    const m = /<开局状态>([\s\S]*?)<\/开局状态>/.exec(文);
    return m ? m[1] : 文;
}

/** 开局状态块里的字段标签（按长度倒序，先匹配长标签） */
const KAI_JU_BIAO_QIAN = Object.freeze(
    Object.keys({
        名称: 1, 名字: 1, 姓名: 1,
        身份: 1, 职业: 1, 角色: 1,
        简介: 1, 描述: 1, 介绍: 1,
        属性: 1,
        标签: 1, 别称: 1, 标签词: 1,
        分类: 1, 种类: 1,
        材料构成: 1, 材料: 1,
        重量: 1, 评价: 1, 品评: 1, 效果: 1,
        来源世界: 1, 来源: 1,
        专属字符串: 1,
        数量: 1, 谁: 1, 所属: 1, 归属: 1, 持有者: 1,
        性别: 1, 年龄: 1, 身份说明: 1,
    }).sort((a, b) => b.length - a.length)
);
const KAI_JU_BIE_MING = Object.freeze({
    名字: '名称', 姓名: '名称',
    职业: '身份',
    描述: '简介', 介绍: '简介',
    标签词: '标签',
    种类: '分类',
    材料: '材料构成',
    品评: '评价',
    来源: '来源世界',
    所属: '谁', 归属: '谁', 持有者: '谁',
});

/** 开局状态块 → 字段对象。两种写法都认：<名称>柳叶刀<名称> / 名称：柳叶刀；每个字段到下一个字段标签为止。 */
function duKaiJuZiDuan(nei) {
    const 原文 = String(nei ?? '').replace(/\r\n?/g, '\n');
    // 1) 标签写法 <名>值<名> 或 <名>值</名>
    const 标 = {};
    const re = /<([^<>\/\s][^<>]{0,20})>([^<>]*?)<\/?([^<>\/\s][^<>]{0,20})>/g;
    let m;
    while ((m = re.exec(原文))) {
        if (m[1].trim() !== m[3].trim()) continue;
        const k = m[1].trim();
        const v = m[2].trim();
        if (v && !(k in 标)) 标[k] = v;
    }
    // 2) 纯文本写法 字段名：值（先剥掉所有 <标签>）
    const 纯 = 原文.replace(/<\/?[^<>\s][^<>]{0,30}>/g, '');
    const 起 = [];
    for (const k of KAI_JU_BIAO_QIAN) {
        const r = new RegExp(k + '[：:]', 'g');
        let x;
        while ((x = r.exec(纯))) {
            const p = x.index;
            if (起.some((s) => p >= s.起 && p < s.值起)) continue; // 已被更长的字段名覆盖
            起.push({ 名: k, 起: p, 值起: p + x[0].length });
        }
    }
    起.sort((a, b) => a.起 - b.起);
    const 字 = {};
    for (let i = 0; i < 起.length; i++) {
        const st = 起[i];
        const 段 = 纯.slice(st.值起, i + 1 < 起.length ? 起[i + 1].起 : 纯.length);
        const 值 = 段
            .replace(/^[\s。；;，,]+|[\s。；;，,\n]+$/g, '')
            .trim();
        const 名 = KAI_JU_BIE_MING[st.名] || st.名;
        if (!值) continue;
        if (!(名 in 字)) 字[名] = 值;
        else if (名 === '标签' || 名 === '别称') 字[名] += '、' + 值;
    }
    // 标签写法优先
    for (const k of Object.keys(标)) {
        const 名 = KAI_JU_BIE_MING[k] || k;
        if (!(名 in 字) || !String(字[名] || '').trim()) 字[名] = 标[k];
        else if (名 === '标签' || 名 === '别称') 字[名] += '、' + 标[k];
    }
    const 去 = (v) => String(v ?? '').trim();
    const 名称 = 去(字.名称 || 字.名字 || '').split(/[。；;，,\n]/)[0].trim();
    const 属 = [];
    if (字.属性) {
        for (const m2 of String(字.属性).matchAll(/([^\s：:，,。；;\n]{1,10})[：:]\s*([^，,。；;\n]+)/g)) {
            const n = m2[1].trim();
            const v = m2[2].trim();
            if (n && v && !属.some((x) => x.名 === n)) 属.push({ 名: n, 值: v });
        }
    }
    const 料 = [];
    if (字.材料构成) {
        for (const m2 of String(字.材料构成).matchAll(/([^\s：:，,。；;\d]{1,20})[：:]\s*([0-9]+(?:\.[0-9]+)?\s*%?)/g)) {
            const n = m2[1].replace(/^[0-9]+\s*[.、．]?\s*/, '').replace(/^[.、．]+/, '').trim();
            if (n && !料.some((x) => x.名 === n)) 料.push({ 名: n, 占比: m2[2].replace(/\s+/g, '') });
        }
    }
    return {
        名称,
        身份: 去(字.身份),
        简介: 去(字.简介),
        属性: 属,
        标签: 去(字.标签),
        别称: 去(字.别称),
        分类: 去(字.分类),
        材料构成: 料,
        重量: 去(字.重量),
        评价: 去(字.评价),
        效果: 去(字.效果),
        来源世界: 去(字.来源世界),
        专属字符串: 去(字.专属字符串),
        数量: 去(字.数量),
        谁: 去(字.谁),
        性别: 去(字.性别),
        年龄: 去(字.年龄),
    };
}

/** 解析 <玩家> / <物品> / <人物> 三个块 → { 玩家:{…}|null, 物品:[…], 人物:[…], 原始 }
 *  物品块里可写「谁：玩家」或「谁：李逍遥」；不写按 玩家。
 */
export function jieXiKaiJu(text) {
    const 块 = chouKaiJuKuai(text);
    const out = { 玩家: null, 物品: [], 人物: [], 错误: [] };
    const blk = (tag) => {
        const re = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'g');
        const arr = [];
        let m;
        while ((m = re.exec(块))) arr.push(m[1].trim());
        return arr;
    };
    for (const w of blk('玩家')) {
        const zi = duKaiJuZiDuan(w);
        const 名 = zi.名称 || '玩家';
        out.玩家 = {
            名称: 名,
            身份: zi.身份 || '',
            简介: zi.简介 || '',
            属性: zi.属性 || [],
            标签: zi.标签 || '',
            性别: zi.性别 || '',
            年龄: zi.年龄 || '',
            来源: '开局初始化',
        };
    }
    for (const w of blk('人物')) {
        const zi = duKaiJuZiDuan(w);
        if (!zi.名称) {
            out.错误.push('人物块里没读到名称，已跳过');
            continue;
        }
        if (out.人物.some((x) => x.名称 === zi.名称)) continue;
        out.人物.push({
            名称: zi.名称,
            身份: zi.身份 || '',
            简介: zi.简介 || '',
            标签: zi.标签 || '',
            别称: zi.别称 || '',
            性别: zi.性别 || '',
            年龄: zi.年龄 || '',
            谁: zi.谁 || '',
            来源: '开局初始化',
        });
    }
    // 物品：<物品>…</物品> 或专属字符串 <名>…</名>
    const 物品块们 = blk('物品');
    for (const w of 物品块们) {
        const zi = duKaiJuZiDuan(w);
        if (!zi.名称) {
            out.错误.push('物品块里没读到名称，已跳过');
            continue;
        }
        if (out.物品.some((x) => x.名称 === zi.名称)) continue;
        out.物品.push({
            名称: zi.名称,
            分类: zi.分类 || '其他',
            简介: zi.简介 || '',
            属性: zi.属性 || [],
            材料构成: zi.材料构成 || [],
            重量: zi.重量 || '',
            评价: zi.评价 || '',
            效果: zi.效果 || '',
            标签: zi.标签 || '',
            专属字符串: zi.专属字符串 || '',
            数量: zi.数量 || '',
            谁: zi.谁 || '玩家',
            来源: '开局初始化',
        });
    }
    if (!物品块们.length) {
        const 剩余 = 块.replace(/<(玩家|人物|物品)>[\s\S]*?<\/\1>/g, '');
        for (const zi of jieXiWenBen(剩余).条目) {
            if (zi.种类 === '物品' && zi.名称) out.物品.push({ ...zi, 谁: '玩家', 来源: '开局初始化' });
            else if ((zi.种类 === '角色' || zi.种类 === '技能') && zi.名称) {
                if (!out.人物.some((x) => x.名称 === zi.名称) && zi.名称 !== out.玩家?.名称) {
                    out.人物.push({ 名称: zi.名称, 身份: zi.身份 || '', 简介: zi.简介 || '', 标签: zi.标签 || '', 谁: '', 来源: '开局初始化' });
                }
            }
        }
    }
    return out;
}

/** 当前世界.json 读写（把 玩家 / NPC 物品 写进 当前世界 快照） */
function duDangQianShiJie(kuoZhan, xinXi) {
    const 定 = dingWeiDangQianShiJie(kuoZhan, xinXi);
    if (定?.路径 && 定.存在) return duJson(定.路径, null) || { 玩家背包: [], NPC: [], 属性: {} };
    return { 玩家背包: [], NPC: [], 属性: {} };
}

function xieDangQianShiJieWenJian(kuoZhan, xinXi, 世) {
    // 写到存档目录（已存在 当前世界.json 优先，否则用存档文件夹名建）
    const p = qiDongLuJing(kuoZhan, xinXi);
    const 目标 = path.join(p.mu, '当前世界.json');
    xieJson(目标, 世);
    return 目标;
}

function wuPinZhengLi(x) {
    if (typeof x === 'string') return x.trim() ? { 名称: x.trim(), 数量: 1, 分类: '', 简介: '' } : null;
    if (!x || typeof x !== 'object') return null;
    const ming = String(x.名称 ?? x.名字 ?? '').trim();
    if (!ming) return null;
    return {
        名称: ming,
        数量: Math.max(0, Math.floor(Number(x.数量 ?? 1) || 0)) || 1,
        分类: String(x.分类 ?? ''),
        简介: String(x.简介 ?? x.描述 ?? ''),
    };
}

/**
 * 把解析好的开局状态写进：① 自定义世界书（玩家 / 人物 / 物品）② 万界仓库（物品规则文件夹）③ 存档 当前世界.json（玩家背包 / NPC）
 * @param {object} opts { 存档, 名称, 文件夹, 解析, 来源世界?, 写当前世界? }
 */
export function yingYongKaiJu(kuoZhan, opts = {}) {
    const xinXi = { 存档: opts.存档 || '', 名称: opts.名称 || '', 文件夹: opts.文件夹 || '' };
    const p = opts.解析 && typeof opts.解析 === 'object' ? opts.解析 : jieXiKaiJu(opts.文本 || '');
    const 已写 = [];
    const 仓库 = [];
    const 玩家 = p.玩家 || null;
    const 人物们 = Array.isArray(p.人物) ? p.人物 : [];
    const 物品们 = Array.isArray(p.物品) ? p.物品 : [];
    const 来源世界 = String(opts.来源世界 || xinXi.名称 || '').trim();

    // ① 已存在的条目：按 类别 + 名称 找（同名更新，不重复建）
    const 现有 = saoZiDing(kuoZhan);
    const 找同名 = (lb, ming) => 现有.find((x) => x.类别 === lb && x.名称 === ming);

    // 玩家 → 自定义世界书「人物」里 身份='玩家' 的特例条目（用 名称 找）
    if (玩家 && 玩家.名称) {
        const jiu = 现有.find((x) => x.类别 === '人物' && x.名称 === 玩家.名称);
        const r = baoCunZiDing(kuoZhan, {
            ...(jiu || {}),
            类别: '人物',
            名称: 玩家.名称,
            身份: 玩家.身份 || jiu?.身份 || '玩家',
            简介: 玩家.简介 || jiu?.简介 || '',
            属性: 玩家.属性?.length ? 玩家.属性 : jiu?.属性 || [],
            标签: [玩家.标签, jiu?.标签, '玩家'].filter(Boolean).join('、'),
            来源: '开局初始化',
            来源世界,
            谁: '玩家',
            玩家: true,
        });
        if (r.条目?.id) 已写.push({ 类别: '人物', 名称: r.条目.名称, id: r.条目.id, 动作: r.新建 ? '新建' : '更新' });
    }
    // 人物 → 自定义世界书「人物」
    for (const ren of 人物们) {
        if (!ren?.名称) continue;
        const jiu = 找同名('人物', ren.名称);
        const r = baoCunZiDing(kuoZhan, {
            ...(jiu || {}),
            类别: '人物',
            名称: ren.名称,
            身份: ren.身份 || jiu?.身份 || '',
            简介: ren.简介 || jiu?.简介 || '',
            标签: ren.标签 || jiu?.标签 || '',
            来源: '开局初始化',
            来源世界,
            谁: ren.谁 || jiu?.谁 || '',
            玩家: false,
        });
        if (r.条目?.id) 已写.push({ 类别: '人物', 名称: r.条目.名称, id: r.条目.id, 动作: r.新建 ? '新建' : '更新' });
    }
    // 数量（开局初始化写进物品条目；物品只有一份时不算）
    const 数量们 = new Map();
    // 物品 → 自定义世界书「物品」+ 万界仓库规则文件夹
    for (const w of 物品们) {
        if (!w?.名称) continue;
        const jiu = 找同名('物品', w.名称);
        const zlPath = w.分类 || '其他';
        const 数 = Math.max(1, Math.floor(Number(w.数量) || 0));
        if (w.数量) 数量们.set(w.名称, 数);
        const r = baoCunZiDing(kuoZhan, {
            ...(jiu || {}),
            类别: '物品',
            名称: w.名称,
            分类: zlPath,
            属性: w.属性 || jiu?.属性 || [],
            材料构成: w.材料构成 || jiu?.材料构成 || [],
            简介: w.简介 || jiu?.简介 || '',
            评价: w.评价 || jiu?.评价 || '',
            效果: w.效果 || jiu?.效果 || '',
            重量: w.重量 || jiu?.重量 || '',
            标签: w.标签 || jiu?.标签 || '',
            来源: '开局初始化',
            来源世界,
            谁: w.谁 || '玩家',
        }, { 同步仓库: true });
        if (r.条目?.id) 已写.push({ 类别: '物品', 名称: r.条目.名称, id: r.条目.id, 动作: r.新建 ? '新建' : '更新', 仓库地址: r.条目?.地址 || '' });
        if (r.仓库 && !r.仓库.错误) 仓库.push(r.仓库);
        else if (r.仓库?.错误) 仓库.push({ 名称: w.名称, 错误: r.仓库.错误 });
    }

    // ② 存档：开局状态/玩家.json + 当前世界.json（玩家背包 / NPC + 物品）
    let 当前世界 = null;
    if (opts.写当前世界 !== false) {
        const q = queBaoCunDangMuLu(kuoZhan, xinXi);
        当前世界 = duDangQianShiJie(kuoZhan, xinXi);
        if (!Array.isArray(当前世界.玩家背包)) 当前世界.玩家背包 = [];
        if (!Array.isArray(当前世界.NPC)) 当前世界.NPC = [];
        if (!当前世界.属性 || typeof 当前世界.属性 !== 'object') 当前世界.属性 = {};
        // 先清掉上一次开局初始化写入的东西（来源 = 开局初始化），再写入新的（幂等、可重跑）
        if (玩家) {
            if (Array.isArray(当前世界.NPC)) {
                for (const n of 当前世界.NPC) {
                    if (Array.isArray(n.物品)) n.物品 = n.物品.filter((x) => x?.来源 !== '开局初始化');
                }
            }
            当前世界.属性 = { ...(当前世界.属性 || {}) };
            if (玩家.属性?.length) {
                for (const s of 玩家.属性) {
                    if (s?.名) 当前世界.玩家属性 = { ...(当前世界.玩家属性 || {}), [s.名]: s.值 ?? '' };
                }
            }
            if (玩家.简介) 当前世界.玩家简介 = 玩家.简介;
        }
        const 归玩家 = (w) => !w.谁 || w.谁 === '玩家';
        const 备 = (w) => {
            const o = { ...wuPinZhengLi(w), 来源: '开局初始化' };
            if (w.数量) o.数量 = 数量们.get(w.名称) || Number(w.数量) || 1;
            return o;
        };
        const 玩家物品 = 物品们.filter(归玩家).map(备).filter(Boolean);
        // 玩家背包：去掉旧的开局初始化物品后追加新的（同名替换数量）
        const 旧玩家 = (当前世界.玩家背包 || []).filter((x) => x?.来源 !== '开局初始化');
        const 合并背包 = [...旧玩家];
        for (const w of 玩家物品) {
            const idx = 合并背包.findIndex((x) => x.名称 === w.名称);
            if (idx >= 0) 合并背包[idx] = { ...合并背包[idx], 数量: (Number(合并背包[idx].数量) || 0) + (Number(w.数量) || 1) };
            else 合并背包.push(w);
        }
        当前世界.玩家背包 = 合并背包;
        // 按归属分给 NPC（同名 NPC 不在就新建一个）
        for (const w of 物品们.filter((x) => !归玩家(x))) {
            let npc = 当前世界.NPC.find((x) => x?.名称 === w.谁);
            if (!npc) {
                npc = { 名称: w.谁, 物品: [], 来源: '开局初始化' };
                当前世界.NPC.push(npc);
            }
            if (!Array.isArray(npc.物品)) npc.物品 = [];
            const 物 = 备(w);
            if (物 && !npc.物品.some((x) => x?.名称 === 物.名称)) npc.物品.push(物);
        }
        // 人物里有但当前世界 NPC 里没有的 → 补一条 NPC（只有名字 / 身份 / 简介，物品空）
        for (const ren of 人物们) {
            if (!ren?.名称 || ren.名称 === 玩家?.名称) continue;
            if (!当前世界.NPC.some((x) => x?.名称 === ren.名称)) {
                当前世界.NPC.push({ 名称: ren.名称, 身份: ren.身份 || '', 简介: ren.简介 || '', 物品: [], 来源: '开局初始化' });
            }
        }
        当前世界.开局初始化 = { 时间: Date.now(), 来源世界, 玩家: 玩家 ? 玩家.名称 : '' };
        xieDangQianShiJieWenJian(kuoZhan, xinXi, 当前世界);
        if (玩家) {
            xieJson(q.玩家, {
                ...玩家,
                存档: xinXi.存档,
                文件夹: q.文件夹,
                初始化时间: Date.now(),
                开局状态: {
                    玩家背包: 当前世界.玩家背包,
                    NPC: 当前世界.NPC,
                    物品数: 物品们.length,
                    人物数: 人物们.length,
                },
            });
        }
        // 数据信息.json / 数据信息.md / 索引.md 同步时间
        const metaFile = path.join(q.mu, '数据信息.json');
        const meta = duJson(metaFile, {}) || {};
        xieJson(metaFile, { ...meta, 存档: meta.存档 || xinXi.存档, 文件夹: meta.文件夹 || q.文件夹, 名称: meta.名称 || xinXi.名称, 同步时间: Date.now() });
    }
    return { 已写, 仓库, 玩家, 物品数: 物品们.length, 人物数: 人物们.length, 当前世界 };
}

/* ---------------- 路由（/ziDing/*） ---------------- */

function zheZhaoLuJing(kuoZhan) {
    return path.join(...ZI_DING_LU).replace(/\\/g, '/');
}

export function chuLiZiDingShiJieShu({ fangFa = 'GET', lu = '/', canShu = {}, shuJu = {}, kuoZhan } = {}) {
    const fang = String(fangFa || 'GET').toUpperCase();
    const luJing = String(lu || '/');
    if (!kuoZhan) return cuoTi(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');
    try {
        if (luJing === '/list' && fang === 'GET') {
            const 种类 = String(canShu?.种类 || '').trim();
            const 全部 = saoZiDing(kuoZhan).map(({ _wenJian, ...x }) => x);
            const 条目 = 种类 ? 全部.filter((x) => x.类别 === 种类) : 全部;
            return okTi({ 条目, 总数: 条目.length, 目录: zheZhaoLuJing(kuoZhan) });
        }
        if (luJing === '/get' && fang === 'GET') {
            const f = zhaoWenJian(kuoZhan, canShu?.id);
            if (!f) return cuoTi(404, '找不到这条自定义世界书条目');
            const j = duJson(f, null);
            return okTi({ 条目: j });
        }
        if (luJing === '/save' && fang === 'POST') {
            const r = baoCunZiDing(kuoZhan, shuJu?.条目 || shuJu || {}, { 同步仓库: shuJu?.同步仓库 !== false });
            return okTi(r);
        }
        if (luJing === '/delete' && fang === 'POST') {
            const f = zhaoWenJian(kuoZhan, shuJu?.id);
            if (!f) return okTi({ yiShan: false });
            const j = duJson(f, null) || {};
            fs.unlinkSync(f);
            // unlink 被系统拦掉时是静默失败（文件还在）→ 改名成 .已删 后缀，保证列表里真的读不到它
            if (fs.existsSync(f)) {
                try {
                    fs.renameSync(f, f + '.已删');
                } catch { /* 真的删不掉也不影响下面的文件夹处理 */ }
            }
            // 删条目：物品且关联了规则文件夹 → 默认连文件夹一起删（先整份拷进 .冲突备份/ 可找回）。
            // 想保留文件夹只解除关联：传 同步仓库:false
            let 仓库 = null;
            if (j.类别 === '物品' && (j.仓库编号 || j.编号) && shuJu?.同步仓库 !== false) {
                try { 仓库 = shanGuiZeWenJianJia(kuoZhan, j); } catch (e) { 仓库 = { ok: false, cuo: String(e?.message || e) }; }
            } else if (shuJu?.同步仓库 && j.仓库编号) {
                shanCangKuTiaoMu(kuoZhan, j.仓库编号);
            }
            xieSuoYin(kuoZhan);
            return okTi({ yiShan: true, 删仓库: 仓库 });
        }
        if (luJing === '/sync' && fang === 'POST') return okTi(tongBuZiDing(kuoZhan));
        if (luJing === '/hits' && (fang === 'GET' || fang === 'POST')) {
            // GET：查询串（短文本调试用）；POST：JSON 请求体（聊天文本很长，走 URL 会 431）
            const 文本 = String((fang === 'POST' ? shuJu?.文本 : canShu?.文本) || '');
            const 上限 = Math.max(500, Math.min(20000, Number((fang === 'POST' ? shuJu?.上限 : canShu?.上限)) || 6000));
            const hits = zhaoMingZhong(kuoZhan, 文本);
            const r = zuZhuRuWenZi(hits, { 上限 });
            return okTi({
                命中: hits.map((h) => ({ id: h.条目.id, 类别: h.条目.类别, 名称: h.条目.名称, 命中词: h.命中词 })),
                文字: r.文字,
                数量: r.数量,
                截断: r.截断,
            });
        }
        if (luJing === '/history' && fang === 'GET') {
            const xinXi = { 存档: canShu?.存档, 名称: canShu?.名称, 文件夹: canShu?.文件夹 };
            const k = duKaiJu(kuoZhan, xinXi);
            return okTi({ 消息: k.会话, 玩家: k.玩家, 已初始化: k.已初始化, 文件夹: k.文件夹 });
        }
        if (luJing === '/history' && fang === 'POST') {
            const xinXi = { 存档: shuJu?.存档, 名称: shuJu?.名称, 文件夹: shuJu?.文件夹 };
            const r = cunKaiJuHuiHua(kuoZhan, xinXi, shuJu?.消息 || []);
            return okTi(r);
        }
        if (luJing === '/init' && fang === 'GET') {
            const xinXi = { 存档: canShu?.存档, 名称: canShu?.名称, 文件夹: canShu?.文件夹 };
            const k = duKaiJu(kuoZhan, xinXi);
            return okTi(k);
        }
        if (luJing === '/apply' && fang === 'POST') {
            const xinXi = { 存档: shuJu?.存档, 名称: shuJu?.名称, 文件夹: shuJu?.文件夹 };
            const 解析 = shuJu?.解析 && typeof shuJu.解析 === 'object' ? shuJu.解析 : jieXiKaiJu(shuJu?.文本 || '');
            const r = yingYongKaiJu(kuoZhan, { ...xinXi, 解析, 来源世界: shuJu?.来源世界, 写当前世界: shuJu?.写当前世界 !== false });
            return okTi(r);
        }
        return cuoTi(404, '自定义世界书接口不存在：' + fang + ' ' + luJing);
    } catch (err) {
        if (err && typeof err.zhuangTai === 'number') return cuoTi(err.zhuangTai, err.message);
        return cuoTi(500, '自定义世界书读写失败：' + String(err?.message || err));
    }
}

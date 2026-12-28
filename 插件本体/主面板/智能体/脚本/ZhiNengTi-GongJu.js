/**
 * ZhiNengTi-GongJu.js — 智能体的工具定义与分发（位置：插件本体/主面板/智能体/脚本/）
 *
 * 参考 F:/游戏创作/修仙游戏2/…/智能体/tools.py：每个工具 = 给模型看的一份说明书（OpenAI function schema）+ 真正干活的函数。
 * 工具都在插件自己的数据范围里转（图鉴、意见本、生图、读源码），不发外部请求、不碰密钥。
 *
 * 导出：
 *   GONG_JU_MIAO_SHU    给模型看的 tools 数组（OpenAI 格式；13 个工具：图鉴/意见本/方案/生图/源码 + 执行玩法 5 个）
 *   zhangBenMiaoShu     每个工具的中文名与图标（面板上显示「调用了 xx」用）
 *   zhiXingGongJu(名称, 参数, ctx)  执行一个工具，异常转成文字喂回模型（别让智能体崩）
 *
 * 注意：智能体看不到真正的聊天内容（不走酒馆 getContext），它看的是「图鉴里已归档的资料」；
 *       要让它先知道故事里有什么，用「扫描本局」让图鉴归档一遍。
 */
import { qingQiuChaJian } from '../../../公共/脚本/JiuGuanShuJu.js';
import { huoQuDangQianCunDang, CUN_DANG_TISHI } from '../../../公共/脚本/CunDang.js';
import { saoTiaoMu, KU_YU_YAN, KU_HUI_TU } from '../../设置面板/API设置面板/方案库/脚本/APIDangAn.js';

/** 工具 → 中文名 + 图标（面板显示） */
export const zhangBenMiaoShu = {
    读图鉴: { 名: '读图鉴', 图标: 'fa-solid fa-book-atlas', 说明: '读图鉴里已归档的条目' },
    写图鉴: { 名: '写图鉴', 图标: 'fa-solid fa-pen-nib', 说明: '往图鉴里新增或更新一条' },
    删图鉴: { 名: '删图鉴', 图标: 'fa-solid fa-trash-can', 说明: '从图鉴里删掉一条' },
    读意见本: { 名: '读意见本', 图标: 'fa-solid fa-book', 说明: '读用户的意见本' },
    写意见: { 名: '写意见', 图标: 'fa-solid fa-comment-dots', 说明: '往意见本里写一条（呈报给开发者）' },
    列方案: { 名: '列方案', 图标: 'fa-solid fa-key', 说明: '列出方案库里的 API 方案（不显示密钥）' },
    生图: { 名: '生图', 图标: 'fa-solid fa-image', 说明: '用绘图 API 方案生成图片' },
    找源码: { 名: '找源码', 图标: 'fa-solid fa-magnifying-glass', 说明: '在插件源码里搜关键词' },
    读当前世界: { 名: '读当前世界', 图标: 'fa-solid fa-earth-asia', 说明: '读当前存档的玩家背包、NPC、属性、标记、解锁' },
    给物品: { 名: '给物品', 图标: 'fa-solid fa-gift', 说明: '给玩家或 NPC 一件物品（写入当前世界；图鉴里没有就建一个物品文件夹）' },
    改属性: { 名: '改属性', 图标: 'fa-solid fa-sliders', 说明: '改玩家或 NPC 的一项属性' },
    解锁: { 名: '解锁', 图标: 'fa-solid fa-unlock', 说明: '在当前世界记一条已解锁内容' },
    设标记: { 名: '设标记', 图标: 'fa-solid fa-flag', 说明: '在当前世界设一个剧情标记' },
};

const ZONG_LEI_KE = ['物品', '角色', '技能'];

const DANG_QIAN_CUN = (ctx) => huoQuDangQianCunDang(ctx.getContext);

function cuoWen(t) {
    return '（' + String(t || '出错了') + '）';
}

/* ---------------- 工具实现 ---------------- */

async function duTuJian({ 种类 = '', 关键词 = '', 数量 = 20 } = {}, ctx) {
    const cun = DANG_QIAN_CUN(ctx);
    if (!cun) return cuoWen(CUN_DANG_TISHI);
    const zls = 种类 && ZONG_LEI_KE.includes(种类) ? [种类] : ZONG_LEI_KE;
    const lim = Math.max(1, Math.min(30, Number(数量) || 20));
    const kw = String(关键词 || '').trim().toLowerCase();
    const lines = [];
    for (const zl of zls) {
        let r;
        try {
            r = await qingQiuChaJian(`/tujian/list?存档=${encodeURIComponent(cun.jian)}&种类=${encodeURIComponent(zl)}`, undefined, 'GET');
        } catch (e) {
            lines.push(`【${zl}】读取失败：${e?.message || e}`);
            continue;
        }
        let list = Array.isArray(r.条目) ? r.条目 : [];
        if (kw) list = list.filter((x) => ((x.名称 || '') + ' ' + (x.分类 || '') + ' ' + (x.描述 || '') + ' ' + (x.效果 || '')).toLowerCase().includes(kw));
        lines.push(`【${zl}】共 ${list.length} 条${list.length > lim ? `，显示前 ${lim} 条` : ''}：`);
        for (const x of list.slice(0, lim)) {
            const attrs = Array.isArray(x.属性) && x.属性.length ? `；属性 ${x.属性.map((a) => `${a.名}:${a.值}`).join('、')}` : '';
            lines.push(`- ${x.名称}${x.分类 ? `（${x.分类}）` : ''}${x.数量 !== undefined ? ` ×${x.数量}` : ''}：${String(x.描述 || x.效果 || '').replace(/\s+/g, ' ').slice(0, 120)}${attrs}`);
        }
    }
    return lines.join('\n') || '（图鉴是空的）';
}

async function xieTuJian({ 种类, 名称, 分类 = '', 描述 = '', 效果 = '', 数量, 属性 } = {}, ctx) {
    const cun = DANG_QIAN_CUN(ctx);
    if (!cun) return cuoWen(CUN_DANG_TISHI);
    if (!ZONG_LEI_KE.includes(种类)) return cuoWen(`种类只能是 ${ZONG_LEI_KE.join(' / ')}`);
    if (!String(名称 || '').trim()) return cuoWen('名称不能为空');
    const tiao = { 种类, 名称: String(名称).trim(), 分类: String(分类).trim(), 内容: String(描述 || ''), 效果: String(效果 || ''), 来源: ['智能体'] };
    if (数量 !== undefined && 数量 !== null && 数量 !== '') tiao.数量 = Math.max(0, Math.floor(Number(数量) || 0));
    if (Array.isArray(属性) && 属性.length) tiao.属性 = 属性.filter((a) => a && a.名).map((a) => ({ 名: String(a.名), 值: String(a.值 ?? '') }));
    const r = await qingQiuChaJian('/tujian/save', { 存档: cun.jian, 条目: [tiao] }, 'POST');
    return `已保存「${tiao.名称}」（${tiao.种类}）：新增 ${r.新增}，更新 ${r.更新}，未变 ${r.未变}`;
}

async function shanTuJian({ 种类, 名称 } = {}, ctx) {
    const cun = DANG_QIAN_CUN(ctx);
    if (!cun) return cuoWen(CUN_DANG_TISHI);
    if (!ZONG_LEI_KE.includes(种类)) return cuoWen(`种类只能是 ${ZONG_LEI_KE.join(' / ')}`);
    const r = await qingQiuChaJian(`/tujian/list?存档=${encodeURIComponent(cun.jian)}&种类=${encodeURIComponent(种类)}`, undefined, 'GET');
    const hit = (Array.isArray(r.条目) ? r.条目 : []).find((x) => x.名称 === String(名称 || '').trim());
    if (!hit) return `图鉴里没有「${名称}」（${种类}）`;
    const d = await qingQiuChaJian('/tujian/delete', { 存档: cun.jian, 种类, id: hit.id }, 'POST');
    return d.yiShan ? `已删除「${名称}」（${种类}）` : `删除失败：图鉴里没有这条`;
}

async function duYiJian(ctx) {
    const r = await qingQiuChaJian('/opinion/list', undefined, 'GET');
    const list = Array.isArray(r.条目) ? r.条目 : [];
    if (!list.length) return '意见本还是空的。';
    return list.map((o, i) => `${i + 1}. [${o.状态 || '待看'}] ${o.标题 || ''}：${String(o.内容 || '').replace(/\s+/g, ' ').slice(0, 200)}`).join('\n');
}

async function xieYiJian({ 标题 = '', 内容 = '', 类型 = '建议' } = {}, ctx) {
    const wen = String(内容 || '').trim();
    if (!wen) return cuoWen('内容不能为空');
    const cun = DANG_QIAN_CUN(ctx);
    const r = await qingQiuChaJian('/opinion/add', { 存档: cun?.jian || '', 标题, 内容: wen, 类型 }, 'POST');
    return r.追加 ? '已追加到你今天的意见里' : '已写入意见本，开发者会看到';
}

async function lieFangAn(_a, ctx) {
    let yuZhi = [];
    let tuZhi = [];
    try {
        yuZhi = await saoTiaoMu(KU_YU_YAN);
    } catch (e) {
        /* 方案库读不到不影响别的 */
    }
    try {
        tuZhi = await saoTiaoMu(KU_HUI_TU);
    } catch (e) {
        /* 同上 */
    }
    const hint = ctx?.agentCtx?.planHint || {};
    const g = (list, pick) => (list.length ? list.map((x) => `${x.mingCheng}${x.moXing ? `（${x.moXing}）` : ''}`).join('、') : '（空）');
    return `语言方案：${g(yuZhi)}${hint.yuyan ? `（当前用 ${hint.yuyan}）` : ''}\n绘图方案：${g(tuZhi)}${hint.huitu ? `（当前用 ${hint.huitu}）` : ''}`;
}

async function shengTu({ 提示词, 数量 = 1, 尺寸 = '1024x1024', 前缀 = '智能体' } = {}, ctx) {
    const wen = String(提示词 || '').trim();
    if (!wen) return cuoWen('提示词不能为空');
    const r = await qingQiuChaJian('/agent/image', { 提示词: wen, 数量, 尺寸, 前缀 }, 'POST');
    const list = Array.isArray(r.图片) ? r.图片 : [];
    return `已生成 ${list.length} 张图（${r.方案 || ''} ${r.模型 || ''}）：\n` + list.map((x) => `- ${x.文件}（${x.网址}）`).join('\n');
}

async function zhaoYuanMa({ 关键词 = '', 路径 = '' } = {}, ctx) {
    const kw = String(关键词 || '').trim().toLowerCase();
    if (!kw) return cuoWen('关键词不能为空');
    const files = Array.isArray(ctx?.agentCtx?.sourceFiles) ? ctx.agentCtx.sourceFiles : [];
    const qian = String(路径 || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
    const hits = [];
    for (const f of files) {
        const p = String(f.路径 || '').toLowerCase();
        if (qian && !p.startsWith(qian)) continue;
        const text = String(f.内容 || '');
        if (!text.toLowerCase().includes(kw)) continue;
        const lines = text.split('\n');
        lines.forEach((ln, i) => {
            if (hits.length < 20 && ln.toLowerCase().includes(kw)) hits.push(`${f.路径}:${i + 1}: ${ln.trim().slice(0, 100)}`);
        });
        if (hits.length >= 20) break;
    }
    return hits.length ? hits.join('\n') : `（没有找到「${关键词}」）`;
}

/* ---------------- 执行玩法：写当前世界（玩家背包 / 属性 / 解锁 / 标记） ---------------- */

function 规范世界(w) {
    const j = w && typeof w === 'object' ? w : {};
    const 对象 = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    return {
        玩家背包: Array.isArray(j.玩家背包) ? j.玩家背包.map((x) => ({ ...x })) : [],
        NPC: Array.isArray(j.NPC) ? j.NPC.map((n) => ({ ...n, 物品: Array.isArray(n?.物品) ? n.物品.map((x) => ({ ...x })) : [] })) : [],
        属性: { ...对象(j.属性) },
        标记: { ...对象(j.标记) },
        解锁: Array.isArray(j.解锁) ? [...j.解锁] : [],
    };
}

/** 读当前世界（带当前存档） */
async function duShiJie(ctx) {
    const cun = DANG_QIAN_CUN(ctx);
    if (!cun) throw new Error(CUN_DANG_TISHI);
    const q = `存档=${encodeURIComponent(cun.jian)}&名称=${encodeURIComponent(cun.ming)}`;
    const r = await qingQiuChaJian(`/tujian/world?${q}`, undefined, 'GET');
    return { cun, 世界: 规范世界(r?.当前世界) };
}

/** 写回当前世界（服务端会校验并落盘 当前世界.json） */
async function cunShiJie(cun, 世界) {
    return qingQiuChaJian('/tujian/world/save', { 存档: cun.jian, 名称: cun.ming, 当前世界: 世界 }, 'POST');
}

async function duDangQianShiJie(_a, ctx) {
    const { 世界 } = await duShiJie(ctx);
    const 行 = [];
    const 物 = (x) => `${x.名称}${x.数量 !== undefined ? `×${x.数量}` : ''}${x.分类 ? `（${x.分类}）` : ''}${x.简介 ? `：${String(x.简介).replace(/\s+/g, ' ').slice(0, 60)}` : ''}`;
    行.push(`玩家背包（${世界.玩家背包.length} 件）：${世界.玩家背包.length ? '' : '空'}`);
    for (const x of 世界.玩家背包) 行.push(`- ${物(x)}`);
    行.push(`NPC（${世界.NPC.length} 位）：${世界.NPC.length ? '' : '空'}`);
    for (const n of 世界.NPC) 行.push(`- ${n.名称}${n.物品?.length ? `：${n.物品.map(物).join('、')}` : '（没有物品）'}`);
    行.push(`属性：${JSON.stringify(世界.属性 || {})}`);
    行.push(`标记：${JSON.stringify(世界.标记 || {})}`);
    行.push(`解锁：${世界.解锁?.length ? 世界.解锁.join('、') : '（无）'}`);
    return 行.join('\n');
}

async function geiWuPin(参 = {}, ctx) {
    const a = 参 && typeof 参 === 'object' ? 参 : {};
    // 参数名容错：模型有时会写 物品名 / 物品 / 名 / 对象，或把数量写进「值」
    const 目标 = String(a.目标 ?? a.给谁 ?? '玩家').trim() || '玩家';
    const ming = String(a.名称 ?? a.物品名 ?? a.物品 ?? a.名 ?? a.对象 ?? '').trim();
    if (!ming) return cuoWen('名称不能为空');
    const 数量参 = a.数量 ?? a.个数 ?? a.值;
    const 数 = 数量参 === undefined ? 1 : typeof 数量参 === 'string' && /^\d+$/.test(数量参.trim()) ? Number(数量参) : 数量参;
    if (!Number.isSafeInteger(数) || 数 < 1) return cuoWen('物品数量必须是正整数，请检查后重试');
    const 分类 = String(a.分类 ?? a.类别 ?? '');
    const 简介 = String(a.简介 ?? a.描述 ?? '');
    const { cun, 世界 } = await duShiJie(ctx);
    const 新物品 = { 名称: ming, 数量: 数, 分类: String(分类 || ''), 简介: String(简介 || '') };
    const 合入 = (列表) => {
        const hit = 列表.find((x) => x && x.名称 === ming);
        if (hit) {
            const 旧 = Number(hit.数量 ?? 0);
            if (!Number.isSafeInteger(旧) || 旧 < 0 || !Number.isSafeInteger(旧 + 数)) {
                throw new Error('原有数量异常或合计超出安全范围，未写入背包');
            }
            hit.数量 = 旧 + 数;
            if (新物品.分类 && !hit.分类) hit.分类 = 新物品.分类;
            if (新物品.简介 && !hit.简介) hit.简介 = 新物品.简介;
            return `原有 ${旧} → ${hit.数量}`;
        }
        列表.push(新物品);
        return '新增';
    };
    let 情况 = '';
    const 目标名 = String(目标 || '玩家').trim() || '玩家';
    if (目标名 === '玩家') {
        情况 = `玩家背包 ${合入(世界.玩家背包)}`;
    } else {
        const npc = 世界.NPC.find((n) => n.名称 === 目标名);
        if (!npc) return cuoWen(`当前世界没有 NPC「${目标名}」（现有：${世界.NPC.map((n) => n.名称).join('、') || '无'}）`);
        if (!Array.isArray(npc.物品)) npc.物品 = [];
        情况 = `${npc.名称} 的物品 ${合入(npc.物品)}`;
    }
    await cunShiJie(cun, 世界);
    // 「给工具物品建立对应的文件夹」：图鉴里还没有这件物品 → 写一条，图鉴会为物品建独立文件夹
    let 图鉴说明 = '';
    try {
        const 列 = await qingQiuChaJian(`/tujian/list?存档=${encodeURIComponent(cun.jian)}&种类=物品`, undefined, 'GET');
        const 已有 = (列?.条目 || []).some((x) => x.名称 === ming);
        if (!已有) {
            await qingQiuChaJian(
                '/tujian/save',
                { 存档: cun.jian, 条目: [{ 种类: '物品', 名称: ming, 分类: 新物品.分类, 内容: 新物品.简介, 来源: ['智能体'], 数量: 数 }] },
                'POST'
            );
            图鉴说明 = `；图鉴新建了「${ming}」物品文件夹`;
        }
    } catch {
        /* 图鉴写不进去不影响背包 */
    }
    return `已给 ${目标名} 物品「${ming}」×${数}（${情况}）${图鉴说明}。`;
}

async function gaiShuXing(参 = {}, ctx) {
    const a = 参 && typeof 参 === 'object' ? 参 : {};
    const 目标 = String(a.目标 ?? a.对象 ?? a.给谁 ?? '玩家').trim() || '玩家';
    const 键 = String(a.名 ?? a.属性名 ?? a.属性 ?? a.名称 ?? '').trim();
    if (!键) return cuoWen('属性名不能为空');
    const 值 = a.值 ?? a.数值 ?? a.新值 ?? '';
    const 值文 = 值 === undefined || 值 === null ? '' : String(值);
    const { cun, 世界 } = await duShiJie(ctx);
    const 目标名 = String(目标 || '玩家').trim() || '玩家';
    if (目标名 === '玩家') {
        世界.属性 = { ...世界.属性, [键]: 值文 };
    } else {
        const npc = 世界.NPC.find((n) => n.名称 === 目标名);
        if (!npc) return cuoWen(`当前世界没有 NPC「${目标名}」（现有：${世界.NPC.map((n) => n.名称).join('、') || '无'}）`);
        npc.属性 = { ...(npc.属性 && typeof npc.属性 === 'object' ? npc.属性 : {}), [键]: 值文 };
    }
    await cunShiJie(cun, 世界);
    return `已把 ${目标名} 的属性「${键}」设为「${值文}」。`;
}

async function jieSuo({ 名称 = '', 对象 = '', 内容 = '' } = {}, ctx) {
    const 项 = String(名称 || 对象 || 内容 || '').trim();
    if (!项) return cuoWen('要解锁的内容不能为空');
    const { cun, 世界 } = await duShiJie(ctx);
    if (世界.解锁.includes(项)) return `「${项}」之前已经解锁过了。`;
    世界.解锁.push(项);
    await cunShiJie(cun, 世界);
    return `已解锁「${项}」。`;
}

async function sheBiaoJi(参 = {}, ctx) {
    const a = 参 && typeof 参 === 'object' ? 参 : {};
    const 键 = String(a.名 ?? a.标记名 ?? a.标记 ?? a.名称 ?? '').trim();
    if (!键) return cuoWen('标记名不能为空');
    let 值 = a.值 ?? a.标记值 ?? true;
    let 净值 = 值;
    if (typeof 值 === 'string') {
        const t = 值.trim();
        if (t === 'true') 净值 = true;
        else if (t === 'false') 净值 = false;
        else if (/^-?\d+(\.\d+)?$/.test(t)) 净值 = Number(t);
        else 净值 = t;
    }
    const { cun, 世界 } = await duShiJie(ctx);
    世界.标记 = { ...世界.标记, [键]: 净值 };
    await cunShiJie(cun, 世界);
    return `已设标记「${键}」= ${JSON.stringify(净值)}。`;
}

const XING = {
    读图鉴: duTuJian,
    写图鉴: xieTuJian,
    删图鉴: shanTuJian,
    读意见本: duYiJian,
    写意见: xieYiJian,
    列方案: lieFangAn,
    生图: shengTu,
    找源码: zhaoYuanMa,
    读当前世界: duDangQianShiJie,
    给物品: geiWuPin,
    改属性: gaiShuXing,
    解锁: jieSuo,
    设标记: sheBiaoJi,
};

/** 给模型看的工具说明书（OpenAI function 格式） */
export const GONG_JU_MIAO_SHU = [
    {
        type: 'function',
        function: {
            name: '读图鉴',
            description: '读取当前存档世界图鉴里已归档的条目（物品 / 角色 / 技能），可按种类和关键词筛选',
            parameters: {
                type: 'object',
                properties: {
                    种类: { type: 'string', description: '物品 / 角色 / 技能；不传则三类都读' },
                    关键词: { type: 'string', description: '按名称、分类、内容过滤；不传则全部' },
                    数量: { type: 'integer', description: '每类最多返回几条，默认 20，最大 30' },
                },
            },
        },
    },
    {
        type: 'function',
        function: {
            name: '写图鉴',
            description: '往当前存档的世界图鉴里新增或更新一条（同种类同名会更新那一条）',
            parameters: {
                type: 'object',
                properties: {
                    种类: { type: 'string', enum: ['物品', '角色', '技能'], description: '种类' },
                    名称: { type: 'string', description: '名称，如 回春丹' },
                    分类: { type: 'string', description: '分类，如 丹药 / 剑修 / 筑基' },
                    描述: { type: 'string', description: '外形描述' },
                    效果: { type: 'string', description: '效果（角色写简介）' },
                    数量: { type: 'integer', description: '数量，可空' },
                    属性: { type: 'array', items: { type: 'object', properties: { 名: { type: 'string' }, 值: { type: 'string' } } }, description: '属性列表' },
                },
                required: ['种类', '名称'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: '删图鉴',
            description: '从当前存档的世界图鉴里删除一条（按种类+名称找）',
            parameters: { type: 'object', properties: { 种类: { type: 'string', enum: ['物品', '角色', '技能'] }, 名称: { type: 'string' } }, required: ['种类', '名称'] },
        },
    },
    {
        type: 'function',
        function: {
            name: '读意见本',
            description: '读取用户在意见本里提交过的意见与建议（最新在前）',
            parameters: { type: 'object', properties: {} },
        },
    },
    {
        type: 'function',
        function: {
            name: '写意见',
            description: '往意见本里写一条内容（呈报给开发者；同一天会追加到上次的意见里）',
            parameters: {
                type: 'object',
                properties: { 标题: { type: 'string' }, 内容: { type: 'string' }, 类型: { type: 'string', description: '建议 / 问题 / 想法' } },
                required: ['内容'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: '列方案',
            description: '列出方案库里的语言 API 与绘图 API 方案名称与模型名（不显示密钥）；生图前用它确认当前用哪个方案',
            parameters: { type: 'object', properties: {} },
        },
    },
    {
        type: 'function',
        function: {
            name: '生图',
            description: '用插件里现成的绘图 API 方案生成图片，保存在 插件本体/公共/素材/智能体/；一张两分钱，批量先问用户。做九宫格图标表时提示词写清「3×3 九宫格、纯白底、每格一个、不要文字」',
            parameters: {
                type: 'object',
                properties: {
                    提示词: { type: 'string', description: '完整的生图提示词' },
                    数量: { type: 'integer', description: '1~4，默认 1' },
                    尺寸: { type: 'string', description: '如 1024x1024，默认 1024x1024' },
                    前缀: { type: 'string', description: '文件名前缀，默认 智能体' },
                },
                required: ['提示词'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: '找源码',
            description: '在插件源码里按关键词搜索，返回命中的文件和行（只搜已登记的少量核心文件）',
            parameters: { type: 'object', properties: { 关键词: { type: 'string' }, 路径: { type: 'string', description: '限定前缀，可空' } }, required: ['关键词'] },
        },
    },
    {
        type: 'function',
        function: {
            name: '读当前世界',
            description: '读取当前存档的「当前世界」：玩家背包、NPC 与他们的随身物品、玩家属性、剧情标记、已解锁内容。「执行玩法」类任务动手前先用它确认现状',
            parameters: { type: 'object', properties: {} },
        },
    },
    {
        type: 'function',
        function: {
            name: '给物品',
            description: '执行玩法：给玩家（目标=玩家）或某个 NPC（目标=NPC 名称）一件物品，写入当前世界背包；图鉴里还没有这件物品时会顺便在图鉴新建物品文件夹',
            parameters: {
                type: 'object',
                properties: {
                    目标: { type: 'string', description: '玩家 或 NPC 的名称，默认 玩家' },
                    名称: { type: 'string', description: '物品名称' },
                    数量: { type: 'integer', description: '数量，默认 1' },
                    分类: { type: 'string', description: '分类，可空' },
                    简介: { type: 'string', description: '物品简介，可空' },
                },
                required: ['名称'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: '改属性',
            description: '执行玩法：改玩家（目标=玩家）或某个 NPC 的一项属性（属性名 → 值）',
            parameters: {
                type: 'object',
                properties: {
                    目标: { type: 'string', description: '玩家 或 NPC 的名称，默认 玩家' },
                    名: { type: 'string', description: '属性名，如 修为 / 生命 / 好感' },
                    值: { type: 'string', description: '新值（写成文字/数字）' },
                },
                required: ['名', '值'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: '解锁',
            description: '执行玩法：在当前世界记一条已解锁内容（如 某地图 / 某技能 / 某剧情线）',
            parameters: {
                type: 'object',
                properties: { 名称: { type: 'string', description: '解锁内容名称' } },
                required: ['名称'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: '设标记',
            description: '执行玩法：在当前世界设一个剧情标记（标记名 → true/false/文字/数字）',
            parameters: {
                type: 'object',
                properties: {
                    名: { type: 'string', description: '标记名' },
                    值: { type: 'string', description: '标记值，如 true / false / 已完成；默认 true' },
                },
                required: ['名'],
            },
        },
    },
];

/** 执行工具；异常转文字喂回模型 */
export async function zhiXingGongJu(名称, 参数, ctx) {
    const 原名 = String(名称 ?? '').trim();
    // 有的模型会给工具名加前缀（如 tool:read_feedback）或乱编英文名：先去掉前缀再找，找不到就把可用工具名告诉它
    const 净名 = 原名.replace(/^tool[:._\-]+/i, '').trim();
    const fn = Object.hasOwn(XING, 原名) ? XING[原名] : Object.hasOwn(XING, 净名) ? XING[净名] : null;
    if (!fn) {
        return `（没有这个工具：${原名}。只能调用这些工具，名字必须照抄：${Object.keys(XING).join('、')}）`;
    }
    try {
        return String(await fn(参数 || {}, ctx || {}));
    } catch (err) {
        return cuoWen(err?.message || err);
    }
}

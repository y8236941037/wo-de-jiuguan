/**
 * CangKuJieXian.js — 万界仓库：图鉴 ⇄ 万界背包 ⇄ 当前世界 的接线（位置：插件本体/主面板/万界背包/框架/脚本/）
 *
 * 数据边界（用户定的三条线）：
 *   ① 世界图鉴 = 扫描当前聊天世界里已存在的东西（聊天 + 世界书 + 预设），最先建立资料 → /tujian/*
 *   ② 万界背包 = 通用存储区，不主动扫描；只有玩家「提取」才把图鉴某一份复制进来 → /warehouse/*（万界仓库）
 *   ③ 当前世界 = 玩家 / NPC 的个人背包（只展示拥有的），NPC 独立文件夹 → /savedata/*
 *
 * 本文件只做「流程接线」，不碰 DOM：
 *   tuJianToCangKu(条目, { 来源世界 })   图鉴 → 万界仓库复制一份（/warehouse/ingest）
 *   tiQuTuJian(条目)                     提取：可复制 → 复制进万界背包；唯一 → 图鉴 /warehouse 两边都标已消失
 *   baoCunDangQian(getContext)           存档转移：当前世界 + 世界图鉴 → 存档文件夹（/savedata/save）
 *   zongBiao(kind)                       列表（已做同名合并 x2 / 版本拆分 A、B）
 */
import { qingQiuChaJian } from '../../../../公共/脚本/JiuGuanShuJu.js';
import { huoQuDangQianCunDang } from '../../../../公共/脚本/CunDang.js';
import { baoCunDangQian as baoCunCunDang } from './CangKuTongBu.js';

/** 图鉴条目（/tujian/list 的 xiaoXi）→ 万界仓库的条目形状 */
export function tuJianDaoCangKu(条目, { 来源世界 = '' } = {}) {
    const t = 条目 || {};
    return {
        种类: t.种类 || '物品',
        名称: t.名称 || '',
        分类: t.分类 || '',
        简介: t.描述 || t.内容 || '',
        效果: t.效果 || '',
        属性: Array.isArray(t.属性) ? t.属性 : [],
        来源世界: 来源世界 || t.来源世界 || '',
        来源: Array.isArray(t.来源) ? t.来源 : [],
        唯一性: !!t.唯一性,
        可复制性: t.唯一性 ? false : true,
    };
}

/** 图鉴 → 万界仓库复制一份（幂等：同名同属性 = 更新，不会重复建目录） */
export async function tuJianToCangKu(条目, opts = {}) {
    const 条目数据 = tuJianDaoCangKu(条目, opts);
    return qingQiuChaJian('/warehouse/ingest', { 条目: 条目数据 }, 'POST');
}

/**
 * 提取（把图鉴里的一份拿出去）：
 *   · 唯一物品 → 图鉴标已消失（/tujian/vanish）+ 万界仓库搬进「已消失」（/warehouse/vanish）
 *   · 可复制物品 → 复制一份资料进万界背包（/warehouse/ingest），原资料保留
 * @returns {{ 唯一:boolean, 结果:string }}
 */
export async function tiQuTuJian(条目, { 存档, 来源世界 = '' } = {}) {
    const t = 条目 || {};
    if (!t.名称) throw new Error('这条数据没有名称，无法提取');
    if (t.唯一性) {
        const r1 = await qingQiuChaJian('/tujian/vanish', { 存档, 种类: t.种类 || '物品', 名称: t.名称 }, 'POST');
        let r2 = null;
        try {
            r2 = await qingQiuChaJian('/warehouse/vanish', { 条目: tuJianDaoCangKu(t, { 来源世界 }) }, 'POST');
        } catch {
            /* 万界仓库这边没这条也不影响图鉴标记（下次提取同一份会补上） */
        }
        return { 唯一: true, 结果: r2?.唯一 ? '已消失' : '已消失（仓库未找到同名条目）', 图鉴: r1 };
    }
    const r = await tuJianToCangKu(t, { 来源世界 });
    return { 唯一: false, 结果: r?.结果 === '新增' ? '已复制进万界背包' : '已更新万界背包里的这一份', 仓库: r };
}

/** 存档转移：当前世界 + 世界图鉴 → 存档文件夹（<聊天存档名>数据信息/） */
export async function baoCunDangQian(getContext) {
    const cun = huoQuDangQianCunDang(getContext);
    if (!cun) throw new Error('请先打开一个聊天存档');
    const 世界图鉴 = { 物品: [], 角色: [], 技能: [] };
    let 当前世界 = { 玩家背包: [], NPC: [], 属性: {} };
    // 图鉴快照：图鉴每种一份 /tujian/list（/tujian/state 只给数量，不给条目）
    try {
        const ge = await Promise.all(
            ['物品', '角色', '技能'].map((zl) =>
                qingQiuChaJian(`/tujian/list?存档=${encodeURIComponent(cun.jian)}&种类=${encodeURIComponent(zl)}`, undefined, 'GET')
                    .then((r) => [zl, Array.isArray(r?.条目) ? r.条目 : []])
                    .catch(() => [zl, []])
            )
        );
        for (const [zl, tiao] of ge) 世界图鉴[zl] = tiao;
    } catch {
        /* 图鉴没数据时按空存档写 */
    }
    // 当前世界快照：/tujian/world 读的就是 当前世界.json（/savedata/sync 写进来的那份）
    try {
        const w = await qingQiuChaJian(`/tujian/world?存档=${encodeURIComponent(cun.jian)}&名称=${encodeURIComponent(cun.ming)}`, undefined, 'GET');
        if (w?.当前世界) 当前世界 = w.当前世界;
    } catch {
        /* 没有就按空 */
    }
    return baoCunCunDang(getContext, { 当前世界, 世界图鉴 });
}

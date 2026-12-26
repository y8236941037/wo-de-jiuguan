/**
 * CangKuTongBu.js — 万界仓库：当前世界存档同步（位置：插件本体/主面板/万界背包/框架/脚本/）
 *
 * 数据边界（用户定的三条线）：
 *   ① 世界图鉴 = 扫描当前聊天世界里已经存在的东西（聊天里确定存在 + 世界书明确记录 + 预设），最先建立资料；
 *   ② 万界背包 = 通用存储区，不主动扫描，只在玩家「提取」时把图鉴里某一份复制进去；只有玩家丢弃才销毁；
 *      新游戏时「当前世界」革新，万界背包不革新；
 *   ③ 当前世界 = 玩家 / NPC 的个人背包（只展示背包里拥有的），NPC 独立文件夹（头像、数据、脚本、技能、物品、经历）；
 *      是临时存盘，存档文件夹按酒馆聊天存档同名加「数据信息」标识：
 *        插件本体/主面板/万界背包/数据信息/<聊天存档名>数据信息/
 *          数据信息.md / 当前世界.json / 世界图鉴.json / 数据信息.json / 索引.md
 *     重新加载该聊天时同步回当前世界；删除聊天时同时删除存档；新游戏（新聊天）当前世界革新。
 *
 * 命名方案（已实现）：<聊天存档名>数据信息/<聊天存档名>-<hash8>/ ，例如
 *   海雾镇之夜数据信息/海雾镇之夜-1a2b3c4d/当前世界.json
 * 目录里同时放一个 数据信息.md 写清：这是哪份聊天、什么时候同步的、从哪来的。
 *
 * 导出：
 *   shuJuXinXiMing(cun)                聊天存档 → 存档文件夹名（<聊天存档名>数据信息）
 *   anZhuangCangKuTongBu(getContext)   挂「切换聊天 / 删除聊天」事件（只挂一次，启动时调用；不在这里发请求）
 *   chongXinZhengLi(getContext)        重新整理：把这份聊天的存档「同步回当前世界」（服务端 /savedata/sync）
 *   baoCunDangQian(getContext, payload) 存档转移：把当前世界 / 世界图鉴写进存档文件夹
 *   shanChuCunDang(ming)               删除聊天 → 同时删除这份存档文件夹（/savedata/remove）
 *   dangQianZhuangTai()                最近一次同步结果（给面板 / 调试看）
 */
import { huoQuDangQianCunDang, dingYueCunDang, CUN_DANG_TISHI } from '../../../../公共/脚本/CunDang.js';
import { qingQiuChaJian } from '../../../../公共/脚本/JiuGuanShuJu.js';

const SHU_JU_XIN_XI = '数据信息';

let getCtxFn = null;
let yiZhuCeDingYue = false;
let zhuangTai = { cun: '', ming: '', xinXi: '', tongBu: false, shiJian: 0, cuo: '' };
/** 自己最后一次「存档转移」带走（删）的聊天名，避免删聊天事件 + 切换聊天事件把新存档误删 */
let ziJiShanDe = new Set();

/** 聊天存档 → 存档文件夹名：<聊天存档名>数据信息（特殊字符换成下划线；服务端还会再校验一次） */
export function shuJuXinXiMing(cun) {
    if (!cun) return '';
    const ming = String(cun.ming || '').replace(/[\\/:*?"<>|\x00-\x1f\s]/g, '_').slice(0, 60) || '存档';
    return `${ming}${SHU_JU_XIN_XI}`;
}

export function dangQianZhuangTai() {
    return { ...zhuangTai };
}

/** 重新整理：读这份聊天的存档文件夹 → 同步回「当前世界」；没有存档文件夹就建一个空的（= 新游戏，当前世界革新） */
export async function chongXinZhengLi(getContext) {
    const cun = huoQuDangQianCunDang(getContext || getCtxFn);
    if (!cun) return { ok: false, cuo: CUN_DANG_TISHI };
    const xinXi = shuJuXinXiMing(cun);
    try {
        const r = await qingQiuChaJian('/savedata/sync', { 存档: cun.jian, 名称: cun.ming, 文件夹: xinXi }, 'POST');
        zhuangTai = { cun: cun.jian, ming: cun.ming, xinXi, tongBu: true, shiJian: Date.now(), cuo: '' };
        // 新游戏（这份聊天先前没有存档）→ 同步回面板的「当前世界」：重建为空的当前世界快照；
        // 万界仓库（通用存储区）不动。下次 /tujian/world 读到的就是这份新存档的空快照。
        if (r?.新建) {
            try {
                await qingQiuChaJian('/savedata/save', {
                    存档: cun.jian,
                    名称: cun.ming,
                    文件夹: xinXi,
                    当前世界: r.当前世界 || { 玩家背包: [], NPC: [], 属性: {} },
                    世界图鉴: r.世界图鉴 || { 物品: [], 角色: [], 技能: [] },
                }, 'POST');
            } catch {
                /* 写空快照失败不影响 */
            }
        }
        return { ok: true, ...r };
    } catch (err) {
        zhuangTai = { cun: cun.jian, ming: cun.ming, xinXi, tongBu: false, shiJian: Date.now(), cuo: String(err?.message || err) };
        return { ok: false, cuo: zhuangTai.cuo };
    }
}

/** 存档转移：把当前世界（玩家/NPC 背包 + 图鉴）写进存档文件夹；payload 可选传入快照 */
export async function baoCunDangQian(getContext, payload = {}) {
    const cun = huoQuDangQianCunDang(getContext || getCtxFn);
    if (!cun) return { ok: false, cuo: CUN_DANG_TISHI };
    const xinXi = shuJuXinXiMing(cun);
    return qingQiuChaJian(
        '/savedata/save',
        { 存档: cun.jian, 名称: cun.ming, 文件夹: xinXi, 当前世界: payload.当前世界, 世界图鉴: payload.世界图鉴 },
        'POST'
    );
}

/**
 * 删除聊天时同时删除这份存档。
 * 酒馆事件 CHAT_DELETED 只给聊天文件名（不含 .jsonl），没有角色信息 → 用 文件夹名 定位（<聊天名>数据信息）。
 * @param {string} ming 聊天名（不含 .jsonl）
 */
export async function shanChuCunDang(ming) {
    const m = String(ming || '').trim();
    if (!m) return { ok: false, cuo: '没有聊天名' };
    const xinXi = `${m.replace(/[\\/:*?"<>|\x00-\x1f\s]/g, '_').slice(0, 60) || '存档'}${SHU_JU_XIN_XI}`;
    try {
        const r = await qingQiuChaJian('/savedata/remove', { 名称: m, 文件夹: xinXi }, 'POST');
        if (zhuangTai.xinXi === xinXi) zhuangTai = { cun: '', ming: '', xinXi: '', tongBu: false, shiJian: Date.now(), cuo: '' };
        return { ok: true, ...r };
    } catch (err) {
        return { ok: false, cuo: String(err?.message || err) };
    }
}

/**
 * 挂事件：
 *   · 切换聊天 → 重新整理（把该聊天的存档同步回当前世界）
 *   · 删除聊天（CHAT_DELETED）→ 同时删除存档文件夹
 * 只挂一次；不在这里发任何请求（真正同步在 chongXinZhengLi / shanChuCunDang 里，由面板打开 / 切档触发）。
 */
export function anZhuangCangKuTongBu(getContext) {
    if (typeof getContext === 'function') getCtxFn = getContext;
    if (yiZhuCeDingYue) return;
    yiZhuCeDingYue = true;

    dingYueCunDang((id) => {
        if (!id) return;
        // 等酒馆把 chatId 换好再同步（延迟一点，避免拿到旧 chatId）
        setTimeout(() => {
            chongXinZhengLi(getCtxFn).catch(() => {});
        }, 800);
    });

    // CHAT_DELETED 要等酒馆事件源就绪（启动时可能还没好）：有限次重试
    let chongShi = 0;
    const guaShanChu = () => {
        let ctx = null;
        try {
            ctx = typeof getCtxFn === 'function' ? getCtxFn() : getCtxFn;
        } catch {
            ctx = null;
        }
        const es = ctx?.eventSource;
        const et = ctx?.eventTypes;
        if (es && typeof es.on === 'function') {
            es.on(et?.CHAT_DELETED || 'chat_deleted', (ming) => {
                const name = String(ming || '').trim();
                if (!name) return;
                shanChuCunDang(name).catch(() => {});
            });
            return;
        }
        if (chongShi < 20) {
            chongShi++;
            setTimeout(guaShanChu, 500);
        }
    };
    guaShanChu();
}

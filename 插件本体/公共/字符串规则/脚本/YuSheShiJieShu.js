/**
 * YuSheShiJieShu.js — 插件预设世界书（位置：插件本体/公共/字符串规则/脚本/）
 *
 * 「插件预设世界书」= 插件自己带的条款，按物品规则激活：
 *   · 数据放在 插件本体/主面板/智能体/预设世界书/<物品名>/条款.md（一个物品一个文件夹）
 *   · 只有当前这局聊天「读到」了对应物品（聊天消息里的 <物品>…</物品> 标记、当前世界背包、图鉴物品），
 *     对应条款才激活
 *   · 激活的条款拼成一段，经酒馆的 setExtensionPrompt 注入到聊天用的上下文里（官方公开接口）
 *
 * 只读 getContext() 公开字段（chat / setExtensionPrompt / eventSource），不碰酒馆内部模块。
 *
 * 导出：
 *   YU_SHE_ZHU_RU_KEY                 注入用的 key
 *   tiQuYiDuWuPin(messages)           从聊天消息里提取读到的物品名
 *   saoMiaoYuSheShiJieShu(getContext) 扫描预设世界书（带 已激活 标记，给世界书面板用）
 *   shuaXinYuSheZhuRu(getContext)     重新计算并注入聊天上下文
 *   anZhuangYuSheShiJieShu(getContext) 启动时调用一次：挂事件 + 首次注入
 */
import { huoQuDangQianCunDang } from '../../脚本/CunDang.js';
import { qingQiuChaJian } from '../../脚本/JiuGuanShuJu.js';

export const YU_SHE_ZHU_RU_KEY = 'wo-de-jiuguan-yushe-sjs';

const SHI_JIAN_ZI = {
    MESSAGE_RECEIVED: 'message_received',
    MESSAGE_EDITED: 'message_edited',
    MESSAGE_SWIPED: 'message_swiped',
    MESSAGE_SENT: 'message_sent',
    CHAT_CHANGED: 'chat_id_changed',
};
const CHU_LI_SHI_JIAN = ['MESSAGE_RECEIVED', 'MESSAGE_EDITED', 'MESSAGE_SWIPED', 'MESSAGE_SENT', 'CHAT_CHANGED'];
const CHONG_SHI_CI_SHU = 20;

let getCtxFn = null;
let anZhuang = false;
let anZhuangZhongShi = 0;
let 刷新计时 = null;

function ctxOf(getContext) {
    try {
        const f = getContext || getCtxFn || globalThis.SillyTavern?.getContext;
        return (typeof f === 'function' ? f() : f) || {};
    } catch {
        return {};
    }
}

/** 从聊天消息里找 <物品>…</物品>，取物品名（去掉 <物品种类>…</物品种类>，取第一个分隔符之前） */
export function tiQuYiDuWuPin(messages) {
    const out = new Set();
    for (const m of Array.isArray(messages) ? messages : []) {
        const text = String(m?.mes ?? '');
        if (!text.includes('<物品>')) continue;
        const re = /<物品>([\s\S]*?)<\/物品>/g;
        let hit;
        while ((hit = re.exec(text))) {
            const 内容 = String(hit[1] || '')
                .replace(/<物品种类>[\s\S]*?<\/物品种类>/g, '')
                .trim();
            const 名 = String(内容.split(/[：:\n，,。；;（(]/)[0] || '')
                .trim()
                .slice(0, 40);
            if (名) out.add(名);
        }
    }
    return [...out];
}

/** 扫描插件预设世界书（已按当前聊天 + 当前存档背包/图鉴算好 已激活） */
export async function saoMiaoYuSheShiJieShu(getContext) {
    const ctx = ctxOf(getContext);
    const cun = huoQuDangQianCunDang(getContext || ctxOf);
    if (!cun) return [];
    const 已读 = tiQuYiDuWuPin(ctx.chat).join(',');
    const q = `存档=${encodeURIComponent(cun.jian)}&名称=${encodeURIComponent(cun.ming)}&已读=${encodeURIComponent(已读)}`;
    const r = await qingQiuChaJian(`/agent2/preset-books?${q}`, undefined, 'GET');
    return Array.isArray(r.条目) ? r.条目 : [];
}

/** 重新计算已激活条款 → setExtensionPrompt 注入聊天上下文（没有激活的条款就注入空串） */
export async function shuaXinYuSheZhuRu(getContext) {
    const ctx = ctxOf(getContext);
    if (typeof ctx.setExtensionPrompt !== 'function') {
        return { ok: false, cuo: '酒馆没提供 setExtensionPrompt，无法注入插件预设世界书' };
    }
    const key = huoQuDangQianCunDang(ctx)?.jian;
    let 条目 = [];
    try {
        条目 = await saoMiaoYuSheShiJieShu(getContext);
    } catch (err) {
        return { ok: false, cuo: String(err?.message || err) };
    }
    if (key !== huoQuDangQianCunDang(getContext)?.jian) return { ok: false, cuo: '聊天已切换' };
    const 激活 = 条目.filter((x) => x && x.已激活 && String(x.内容 || '').trim());
    const text = 激活.length
        ? [
              '【插件预设世界书 · 已激活条款】',
              '（只列出这局已经读到对应物品的条款，按物品规则激活）',
              ...激活.map((x) => `〔${x.物品}〕\n${String(x.内容).trim()}`),
          ].join('\n\n')
        : '';
    try {
        // position 0 = IN_PROMPT，role 0 = SYSTEM
        ctx.setExtensionPrompt(YU_SHE_ZHU_RU_KEY, text, 0, 0, false, 0);
    } catch (err) {
        return { ok: false, cuo: String(err?.message || err) };
    }
    return { ok: true, 条目, 激活: 激活.map((x) => x.物品), 字数: text.length };
}

function 稍后刷新() {
    if (刷新计时) clearTimeout(刷新计时);
    刷新计时 = setTimeout(() => {
        刷新计时 = null;
        shuaXinYuSheZhuRu(getCtxFn).catch(() => {});
    }, 180);
}

/**
 * 启动时挂事件（只挂一次）：收到 / 发送 / 编辑 / 换候选 / 切聊天 → 稍后重算激活条款并刷新注入。
 * 酒馆还没就绪时有限次重试。
 */
export function anZhuangYuSheShiJieShu(getContext) {
    if (anZhuang) return true;
    getCtxFn = getContext;
    const c = ctxOf(getContext);
    const es = c.eventSource;
    if (!es || typeof es.on !== 'function') {
        if (anZhuangZhongShi < CHONG_SHI_CI_SHU) {
            anZhuangZhongShi++;
            setTimeout(() => anZhuangYuSheShiJieShu(getContext), 500);
        }
        return false;
    }
    anZhuang = true;
    const et = c.event_types || c.eventTypes || {};
    const 名 = (k) => et[k] || SHI_JIAN_ZI[k];
    for (const k of CHU_LI_SHI_JIAN) {
        es.on(名(k), () => {
            try {
                if (k === 'CHAT_CHANGED') ctxOf(getCtxFn).setExtensionPrompt?.(YU_SHE_ZHU_RU_KEY, '', 0, 0, false, 0);
                稍后刷新();
            } catch {
                /* 刷新失败不影响酒馆 */
            }
        });
    }
    try {
        shuaXinYuSheZhuRu(getContext).catch(() => {});
    } catch {
        /* 忽略 */
    }
    return true;
}

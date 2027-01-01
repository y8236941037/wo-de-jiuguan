/**
 * TuJianZiDong.js — 世界图鉴：自动识别与归档（位置：插件功能区/故事区/图鉴/框架/脚本/）
 *
 * 常驻系统：酒馆加载时由 插件本体/ZhuRuKou.js 调用 anZhuangTuJian() 挂上事件，之后不依赖面板是否打开。
 * 触发时机（都做了防抖，不会每条消息都重扫）：
 *   · 开局扫描（设置 tuJian.kaiJuSaoMiao，默认开）：插件加载时，以及切换到新存档时，
 *     若这份存档本局还没扫过 → 完整识别 = 聊天 + 正在使用的世界书 + 聊天补全预设；同一存档只扫一次
 *   · 收到 / 发出 / 重新渲染 / 编辑 / 切换候选消息：只识别聊天（世界书和预设不重新读）
 *   · 面板里点「立即扫描」：完整识别
 * 同一存档第一次识别一定是完整的；之后同一份内容不会重复发给服务端。
 * 设置 tuJian.ziDongShiBie 关闭后，只有手动扫描会运行。
 *
 * 识别结果由 TuJianShiBie.js 给出，保存由服务端 TuJian.mjs 完成（接口见该文件头部）。
 *
 * 导出：
 *   anZhuangTuJian(getContext, getSettings)  挂事件（只挂一次；启动时调用，不做任何网络请求）
 *   huoQuTuJianSheZhi(getSettings)           { ziDongShiBie }（不存在时补默认值）
 *   zhiXingSaoMiao({ shouDong })             立即完整识别 → { ok, cuo?, xinZeng, gengXin }
 *   huoQuTuJianZhuangTai()                   { cunDang, zhengZai, zuiHou, cuo, xinZeng, gengXin }
 *   dingYueTuJian(fn)                        结果变化时回调；返回取消订阅的函数
 */
import { huoQuDangQianCunDang, CUN_DANG_TISHI } from '../../../../../插件本体/公共/脚本/CunDang.js';
import {
    qingQiuChaJian,
    saoMiaoJiuGuanShiJieShu,
    duQuJiuGuanYuSe,
} from '../../../../../插件本体/公共/脚本/JiuGuanShuJu.js';
import { shiBieWenBen, chatSources, worldbookSources, presetSources } from './TuJianShiBie.js';

/** 酒馆事件名兜底（优先用 eventTypes，拿不到就用这里的字符串） */
const SHI_JIAN_ZI = {
    CHAT_CHANGED: 'chat_id_changed',
    MESSAGE_RECEIVED: 'message_received',
    MESSAGE_SENT: 'message_sent',
    CHARACTER_MESSAGE_RENDERED: 'character_message_rendered',
    MESSAGE_EDITED: 'message_edited',
    MESSAGE_SWIPED: 'message_swiped',
};
const LIAO_TIAN_SHI_JIAN = ['MESSAGE_RECEIVED', 'MESSAGE_SENT', 'CHARACTER_MESSAGE_RENDERED', 'MESSAGE_EDITED', 'MESSAGE_SWIPED'];

const QIE_HUAN_YAN_CHI = 800;
const LIAO_TIAN_YAN_CHI = 1500;
const PI_LIANG = 100;

let anZhuang = false;
let getCtxFn = null;
let getSettingsFn = null;

let dingShiQi = null;
let daiBanMoShi = null;
let zhengZai = false;
let chongPao = null; // 正在识别时又来了新的触发：结束后再跑一次

/** 本次会话里已经做过完整识别的存档（存档目录名） */
const yiWanZheng = new Set();
/** 存档 → (种类\n名称 → 指纹)：已成功保存过的记录，内容没变就不再发 */
const yiFaSong = new Map();
const 待补存 = new Map();
export async function buCunTuJian(key) {
    const chat = 待补存.get(key);
    if (!chat || !kaiQiZiDong()) return;
    await baoCunJiLu(key, shiBieWenBen(chatSources(chat)));
    if (待补存.get(key) === chat) 待补存.delete(key);
}
export function qingLiTuJianHuanCun(key) {
    待补存.delete(key);
    yiWanZheng.delete(key);
    yiFaSong.delete(key);
    if (huoQuDangQianCunDang(getCtxFn)?.jian === key) {
        clearTimeout(dingShiQi);
        daiBanMoShi = chongPao = null;
    }
}
const dingYue = new Set();

let zhuangTai = { cunDang: '', zhengZai: false, zuiHou: 0, cuo: '', xinZeng: 0, gengXin: 0 };

export function huoQuTuJianSheZhi(getSettings) {
    const s = getSettings?.();
    if (!s) return { ziDongShiBie: true, kaiJuSaoMiao: true };
    if (!s.tuJian || typeof s.tuJian !== 'object') s.tuJian = {};
    if (typeof s.tuJian.ziDongShiBie !== 'boolean') s.tuJian.ziDongShiBie = true;
    if (typeof s.tuJian.kaiJuSaoMiao !== 'boolean') s.tuJian.kaiJuSaoMiao = true;
    return s.tuJian;
}

export function huoQuTuJianZhuangTai() {
    return { ...zhuangTai };
}

export function dingYueTuJian(fn) {
    if (typeof fn !== 'function') return () => {};
    dingYue.add(fn);
    return () => dingYue.delete(fn);
}

function tongZhi() {
    const snap = { ...zhuangTai };
    for (const fn of dingYue) {
        try {
            fn(snap);
        } catch {
            /* 订阅者出错不影响识别 */
        }
    }
}

function ctxSafe() {
    try {
        const f = getCtxFn || globalThis.SillyTavern?.getContext;
        return (typeof f === 'function' ? f() : f) || {};
    } catch {
        return {};
    }
}

/** 挂上酒馆事件（只挂一次）。酒馆没就绪时返回 false，之后可以再调一次 */
export function anZhuangTuJian(getContext, getSettings) {
    if (anZhuang) return true;
    getCtxFn = getContext;
    getSettingsFn = getSettings;
    const c = ctxSafe();
    const es = c.eventSource;
    if (!es || typeof es.on !== 'function') return false;
    anZhuang = true;

    const et = c.event_types || c.eventTypes || {};
    const ming = (k) => et[k] || SHI_JIAN_ZI[k];

    es.on(ming('CHAT_CHANGED'), () => anPai('open', QIE_HUAN_YAN_CHI));
    for (const k of LIAO_TIAN_SHI_JIAN) {
        es.on(ming(k), () => {
            const key = huoQuDangQianCunDang(getCtxFn)?.jian;
            if (key && kaiQiZiDong()) {
                // 仅保留最近一次变动时的消息引用，切档或主动保存时补做尚未执行的识别。
                待补存.set(key, (ctxSafe().chat || []).slice());
            }
            anPai('chat', LIAO_TIAN_YAN_CHI);
        });
    }
    // 插件加载时：如果已经打开了存档，也做一次开局扫描
    if (huoQuDangQianCunDang(getContext)) anPai('open', QIE_HUAN_YAN_CHI);
    return true;
}

function kaiQiZiDong() {
    return huoQuTuJianSheZhi(getSettingsFn).ziDongShiBie !== false;
}

function kaiJuSaoMiao() {
    return huoQuTuJianSheZhi(getSettingsFn).kaiJuSaoMiao !== false;
}

/** 防抖排期：full 覆盖 chat */
function anPai(mode, yanChi) {
    if (!kaiQiZiDong()) return;
    if (mode === 'open' && !kaiJuSaoMiao()) return;
    daiBanMoShi = daiBanMoShi === 'full' || mode === 'full' ? 'full' : daiBanMoShi === 'open' || mode === 'open' ? 'open' : 'chat';
    const 目标档 = huoQuDangQianCunDang(getCtxFn)?.jian;
    if (dingShiQi) clearTimeout(dingShiQi);
    dingShiQi = setTimeout(() => {
        dingShiQi = null;
        const m = daiBanMoShi || 'chat';
        daiBanMoShi = null;
        if (!目标档 || huoQuDangQianCunDang(getCtxFn)?.jian !== 目标档) return;
        zhiXing({ mode: m }).catch(() => {});
    }, yanChi);
}

/** 立即完整识别（面板的「立即扫描」按钮用） */
export function zhiXingSaoMiao({ shouDong = true } = {}) {
    return zhiXing({ mode: 'full', shouDong });
}

async function zhiXing({ mode, shouDong = false }) {
    if (zhengZai) {
        chongPao = chongPao === 'full' || mode === 'full' ? 'full' : chongPao === 'open' || mode === 'open' ? 'open' : 'chat';
        return { ok: true, paiDui: true };
    }

    const cun = huoQuDangQianCunDang(getCtxFn);
    if (!cun) {
        zhuangTai = { ...zhuangTai, cuo: CUN_DANG_TISHI, zhengZai: false };
        tongZhi();
        return { ok: false, cuo: CUN_DANG_TISHI };
    }
    // 开局扫描：这份存档本局已经扫过，就什么也不做（不重复读世界书和预设）
    if (mode === 'open' && yiWanZheng.has(cun.jian)) return { ok: true, yiSao: true };
    // 「开局」的完整识别与手动完整识别一样，只读一次；之后的聊天消息只识别聊天
    if (mode === 'open') mode = 'full';

    zhengZai = true;
    zhuangTai = { ...zhuangTai, cunDang: cun.jian, zhengZai: true, cuo: '' };
    let jieGuo;
    try {
        // 切换到新存档、或手动扫描、或这份存档还没完整识别过 → 完整识别
        const wanZheng = mode === 'full' || shouDong || !yiWanZheng.has(cun.jian);
        const c = ctxSafe();
        const pending = 待补存.get(cun.jian);
        const sources = chatSources(c.chat);

        if (wanZheng) {
            try {
                const books = await saoMiaoJiuGuanShiJieShu();
                sources.push(...worldbookSources(books));
            } catch {
                /* 世界书读不到就只识别聊天和预设 */
            }
            try {
                const prompts = await duQuJiuGuanYuSe(getCtxFn);
                sources.push(...presetSources(prompts));
            } catch {
                /* 预设读不到就跳过 */
            }
        }

        if (huoQuDangQianCunDang(getCtxFn)?.jian !== cun.jian) return { ok: false, cuo: '聊天已切换' };
        const records = shiBieWenBen(sources);
        const { xinZeng, gengXin } = await baoCunJiLu(cun.jian, records);
        if (pending === 待补存.get(cun.jian)) 待补存.delete(cun.jian);
        if (wanZheng) yiWanZheng.add(cun.jian);
        jieGuo = { ok: true, xinZeng, gengXin };
        zhuangTai = { ...zhuangTai, zuiHou: Date.now(), xinZeng, gengXin, cuo: '' };
    } catch (err) {
        const cuo = String(err?.message || err);
        jieGuo = { ok: false, cuo };
        zhuangTai = { ...zhuangTai, cuo };
    } finally {
        zhengZai = false;
        zhuangTai = { ...zhuangTai, zhengZai: false };
        tongZhi();
        if (chongPao) {
            const m = chongPao;
            chongPao = null;
            anPai(m, 500);
        }
    }
    return jieGuo;
}

/** 只发送内容有变化的记录（同一存档、同一种类、同一名称，内容和来源都没变就跳过） */
async function baoCunJiLu(jian, records) {
    let map = yiFaSong.get(jian);
    if (!map) {
        map = new Map();
        yiFaSong.set(jian, map);
    }
    const todo = [];
    for (const r of records) {
        const key = r.种类 + '\n' + r.名称;
        const fp = (r.已接触 ? "1" : "0") + r.分类 + '\u0001' + r.内容 + '\u0001' + r.来源.join('\u0002');
        if (map.get(key) === fp) continue;
        todo.push({ r, key, fp });
    }

    let xinZeng = 0;
    let gengXin = 0;
    for (let i = 0; i < todo.length; i += PI_LIANG) {
        const batch = todo.slice(i, i + PI_LIANG);
        const res = await qingQiuChaJian(
            '/tujian/save',
            {
                存档: jian,
                条目: batch.map((x) => ({
                    种类: x.r.种类,
                    名称: x.r.名称,
                    分类: x.r.分类,
                    内容: x.r.内容,
                    已接触: !!x.r.已接触,
                    来源: x.r.来源,
                })),
            },
            'POST'
        );
        xinZeng += Number(res?.新增) || 0;
        gengXin += Number(res?.更新) || 0;
        for (const x of batch) map.set(x.key, x.fp);
    }
    return { xinZeng, gengXin };
}

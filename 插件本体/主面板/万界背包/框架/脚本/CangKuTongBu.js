/** 万界背包/框架/脚本。聊天切换只读取当前档，保存与删除都绑定触发时的聊天。
 * 插件资料各自落盘，万界仓库不参加存档读写和删除。 */
import { shanChuBiaoShi, huoQuDangQianCunDang, dingYueCunDang, CUN_DANG_TISHI } from '../../../../公共/脚本/CunDang.js';
import { qingLiTuJianHuanCun, buCunTuJian } from '../../../../../插件功能区/故事区/图鉴/框架/脚本/TuJianZiDong.js';
import { tongBuTouFang, qingLiRenWu, dengDaiRenWu } from '../../../../公共/字符串规则/脚本/RenWu.js';
import { qingQiuChaJian } from '../../../../公共/脚本/JiuGuanShuJu.js';

const SHU_JU_XIN_XI = '数据信息';

let getCtxFn = null;
let 同步序号 = 0;
let yiZhuCeDingYue = false;
let zhuangTai = { cun: '', ming: '', xinXi: '', tongBu: false, shiJian: 0, cuo: '' };
let 取设置, 持久化, 活动档;
const 已删 = new Set(), 就绪 = new Set(), 定时 = new Map(), 队列 = new Map();
const 表名 = ['jiaoSeShuXing', 'youXiaLeiBie', 'shiJieJianJie', 'yuShe'];
function 表(s, k, 创建 = false) {
    if (!s) return;
    if (k === 'yuShe') {
        if (创建) s.ziDing ??= {};
        s = s.ziDing;
    }
    if (!s) return;
    if (创建) s[k] ??= {};
    return s[k];
}

function 清空缓存(key) {
    clearTimeout(定时.get(key));
    定时.delete(key);
    就绪.delete(key);
    qingLiTuJianHuanCun(key);
    qingLiRenWu(key);
    const s = 取设置?.();
    for (const k of 表名) {
        const map = 表(s, k);
        if (map) delete map[key];
    }
}

function 清理本机(key) {
    已删.add(key);
    清空缓存(key);
    if (活动档?.jian === key) 活动档 = null;
    if (zhuangTai.cun === key) zhuangTai = { cun: '', ming: '', xinXi: '', tongBu: false, shiJian: 0, cuo: '' };
    持久化?.();
}

function 失败(err) {
    const cuo = String(err?.message || err);
    if (zhuangTai.cuo !== cuo) globalThis.toastr?.warning?.('我的酒馆：' + cuo);
    zhuangTai.cuo = cuo;
    return { ok: false, cuo };
}

function 串行(key, run) {
    const task = (队列.get(key) || Promise.resolve()).then(run).catch(失败);
    队列.set(key, task);
    task.then(() => { if (队列.get(key) === task) 队列.delete(key); });
    return task;
}

/** 调用时固定存档键。切换聊天也不从新档取旧档的数据。 */
export function tongBuBaoCun(cun = huoQuDangQianCunDang(getCtxFn), 补存 = true) {
    if (!cun || 已删.has(cun.jian)) return Promise.resolve({ ok: false, cuo: '没有活动存档' });
    const key = cun.jian;
    clearTimeout(定时.get(key));
    定时.delete(key);
    return 串行(key, async () => {
        if (已删.has(key)) return;
        const s = 取设置?.();
        const 设置 = {};
        if (s) for (const k of 表名) {
            const v = 表(s, k)?.[key];
            if (v !== undefined || 就绪.has(key)) 设置[k] = v ?? null;
        }
        // 图鉴失败也要保住角色属性等其它分区。
        const 归档 = 补存 ? Promise.allSettled([buCunTuJian(key), dengDaiRenWu()]) : null;
        if (已删.has(key)) return;
        const r = await qingQiuChaJian('/savedata/checkpoint', { 存档: key, 名称: cun.ming, 设置 });
        if (归档 && (await 归档).some(x => x.status === 'rejected')) return 失败('部分资料未能归档，请检查服务端并重试');
        if (活动档?.jian === key) zhuangTai = { ...zhuangTai, cun: key, ming: cun.ming, xinXi: r.文件夹, shiJian: r.同步时间, cuo: '' };
        return r;
    });
}

export function anPaiBaoCun() {
    if (!yiZhuCeDingYue) return;
    const cun = huoQuDangQianCunDang(getCtxFn);
    if (!cun || 已删.has(cun.jian)) return;
    clearTimeout(定时.get(cun.jian));
    定时.set(cun.jian, setTimeout(() => tongBuBaoCun(cun, false), 400));
}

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
export async function chongXinZhengLi(getContext, 新建 = false) {
    const cun = huoQuDangQianCunDang(getContext || getCtxFn);
    if (!cun) return { ok: false, cuo: CUN_DANG_TISHI };
    if (!新建 && 已删.has(cun.jian)) return { ok: false, cuo: '聊天已删除' };
    const xinXi = shuJuXinXiMing(cun);
    const seq = ++同步序号;
    try {
        const r = await qingQiuChaJian('/savedata/sync', { 存档: cun.jian, 名称: cun.ming, 新建 }, 'POST');
        if (新建 && r.ok) 已删.delete(cun.jian);
        // 即使已切档，也不能把同名旧局缓存写回刚重建的存档。
        if (r.重新开局) {
            清空缓存(cun.jian);
            持久化?.();
        }
        if (已删.has(cun.jian) || seq !== 同步序号 || huoQuDangQianCunDang(getContext || getCtxFn)?.jian !== cun.jian) return { ok: false, cuo: '存档已切换' };
        const s = 取设置?.();
        let restored = false;
        if (s) for (const k of 表名) {
            if (!Object.hasOwn(r.设置 || {}, k) || 表(s, k)?.[cun.jian] !== undefined) continue;
            表(s, k, true)[cun.jian] = r.设置[k];
            restored = true;
        }
        就绪.add(cun.jian);
        if (restored) 持久化?.();
        if (restored || r.重新开局) {
            globalThis.window?.dispatchEvent?.(new Event('wdjg-save-restored'));
        }
        tongBuTouFang(cun.jian, r.当前世界?.NPC);
        zhuangTai = { cun: cun.jian, ming: cun.ming, xinXi: r.文件夹 || xinXi, tongBu: true, shiJian: Date.now(), cuo: '' };
        // /sync 已创建完整快照，不再用第二次异步写入覆盖刚投放的物品。
        return { ok: true, ...r };
    } catch (err) {
        if (seq !== 同步序号) return { ok: false, cuo: '存档已切换' };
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

/** 只响应整份聊天删除。携带身份时按键删除，只有名称时由服务端核对唯一归属。 */
export async function shanChuCunDang(data) {
    const { ming, jian, beiXuan } = shanChuBiaoShi(data);
    if (!ming && !jian) return { ok: false, cuo: '没有聊天标识' };
    // 仅有文件名时也要等同名存档登记完成，不能在切档过程中把已有的一份当成唯一匹配。
    const 等待 = jian ? [jian, beiXuan].filter(Boolean) : [...队列.keys()];
    await Promise.all(等待.map(key => 队列.get(key)));
    for (let i = 0; i < 4; i++) {
        try {
            const r = await qingQiuChaJian('/savedata/remove', { 名称: ming, 存档: jian, 备选存档: beiXuan });
            if (r.存档) 清理本机(r.存档);
            return r;
        } catch (e) {
            if (i === 3 || !String(e.message).includes('智能体正在停止')) return 失败(e);
            await new Promise(resolve => setTimeout(resolve, 350 * (i + 1)));
        }
    }
}

export function anZhuangCangKuTongBu(getContext, getSettings, persist) {
    if (yiZhuCeDingYue) return;
    getCtxFn = getContext;
    取设置 = getSettings;
    持久化 = persist;
    yiZhuCeDingYue = true;
    const 当前 = () => huoQuDangQianCunDang(getContext);
    function 切换(新建 = false) {
        const 旧 = 活动档;
        活动档 = 当前();
        if (旧 && 旧.jian !== 活动档?.jian) tongBuBaoCun(旧);
        if (!活动档) return;
        const cun = 活动档;
        return 串行(cun.jian, async () => {
            if (当前()?.jian !== cun.jian) return;
            const r = await chongXinZhengLi(getContext, 新建);
            if (!r.ok && 当前()?.jian === cun.jian && !已删.has(cun.jian)) 失败(r.cuo);
        });
    }
    dingYueCunDang(() => 切换());
    function 监听(n = 0) {
        const c = getContext?.();
        const es = c?.eventSource;
        if (!es?.on) {
            if (n < 20) setTimeout(() => 监听(n + 1), 500);
            return;
        }
        const et = c.event_types || c.eventTypes || {};
        const on = (k, fn) => es.on(et[k] || k.toLowerCase(), fn);
        for (const k of ['CHAT_DELETED', 'GROUP_CHAT_DELETED']) on(k, shanChuCunDang);
        for (const k of ['CHAT_CREATED', 'GROUP_CHAT_CREATED']) on(k, () => 切换(true));
        for (const k of ['CHAT_SAVED', 'GROUP_CHAT_SAVED']) on(k, () => tongBuBaoCun());
        for (const k of ['MESSAGE_SENT', 'MESSAGE_RECEIVED', 'MESSAGE_EDITED', 'MESSAGE_DELETED',
            'MESSAGE_SWIPED', 'CHARACTER_MESSAGE_RENDERED', 'GENERATION_ENDED']) on(k, anPaiBaoCun);
        切换();
    }
    监听();
}

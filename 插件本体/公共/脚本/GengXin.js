/**
 * GengXin.js — 版本升级（位置：插件本体/公共/脚本/）
 *
 * 两种触发方式：
 *   · 自动：酒馆启动后静默检查（每 12 小时最多一次），有新版本就自动升级，
 *           升级完弹出「先重启酒馆，再刷新」提示（服务端代码要重启酒馆才生效，前端要刷新页面）。
 *   · 手动：设置面板里「检查更新」，结果用小提示告诉你。
 *
 * 检查新版本 = **直接连官方 GitHub 仓库**拉取 main 分支的 manifest.json 对比版本，
 * 不依赖服务端插件、不需要 git（浏览器直接请求，失败自动退回服务端插件兜底）。
 * 实际升级（git fetch + 快进合并）仍由服务端插件完成（浏览器不能执行 git）：
 *   POST /api/plugins/wo-de-jiuguan/update/apply
 *
 * 导出：
 *   jianChaBingShengJi(dangQianBanBen) 直接检查 + 有新版本就升级
 *     → { gengXinLe, dangQianBanBen, jiuBanBen?, xinBanBen?, shengJiShiBai? }
 *   zhiJianJianCha(dangQianBanBen)     只直接检查（不升级）
 *     → { youGengXin, dangQianBanBen, xinBanBen }
 *   shengJiDao()                       只执行升级（手动流程：用户在确认框点「更新」后调用）
 *     → { gengXinLe, dangQianBanBen, jiuBanBen?, xinBanBen? }
 *   zidongJianCha(settings, persist, dangQianBanBen) 启动时调用：节流 + 开关 + 自动升级
 *   tiXingShuaXin(banBen)             弹出「已升级，点此刷新」提示
 */
import { faSong } from './KaiFaRiZhi.js';


/** 官方仓库（只认这一个，防被伪造源诱导） */
const KU_MING_DAN_YI_FU = 'y8236941037/wo-de-jiuguan';
const KU_MANIFEST_RAW = `https://raw.githubusercontent.com/${KU_MING_DAN_YI_FU}/main/manifest.json`;
const KU_MANIFEST_API = `https://api.github.com/repos/${KU_MING_DAN_YI_FU}/contents/manifest.json?ref=main`;
const JIE_KOU = '/api/plugins/wo-de-jiuguan';
const JIAN_GE_MS = 12 * 60 * 60 * 1000;

let huanCunDeTou = null;

/** 酒馆的请求头（带 CSRF 令牌）；拿不到就返回空对象 */
async function jiuGuanTou() {
    if (huanCunDeTou) return huanCunDeTou;
    try {
        const url = new URL('../../../../../../../script.js', import.meta.url).href;
        const m = await import(url);
        huanCunDeTou = typeof m.getRequestHeaders === 'function' ? m.getRequestHeaders() || {} : {};
    } catch {
        huanCunDeTou = {};
    }
    return huanCunDeTou;
}

async function qingQiu(luJing, fangFa = 'GET') {
    const tou = { Accept: 'application/json' };
    if (fangFa !== 'GET') {
        Object.assign(tou, await jiuGuanTou(), { 'Content-Type': 'application/json' });
    }
    let res;
    try {
        res = await faSong('自动升级', JIE_KOU + luJing, {
            method: fangFa,
            headers: tou,
            body: fangFa === 'GET' ? undefined : '{}',
            cache: 'no-store',
        });
    } catch {
        throw new Error('连不上酒馆服务，请确认酒馆还在运行');
    }

    const leiXing = res.headers.get('content-type') || '';
    if (!leiXing.includes('application/json')) {
        throw new Error('未检测到「我的酒馆」服务端插件：请先双击插件目录里的「安装服务端插件.bat」并重启酒馆');
    }
    const data = await res.json();
    if (!data.ok) throw new Error(data.cuo || '升级操作失败');
    return data;
}

/* ---------------- 直接连官方仓库检查 ---------------- */

/** 版本号比较：a > b 返回正数，a < b 返回负数，相等返回 0 */
function banBenDaXiao(a, b) {
    const pa = String(a || '').split('.').map((x) => parseInt(x, 10) || 0);
    const pb = String(b || '').split('.').map((x) => parseInt(x, 10) || 0);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
        const x = pa[i] || 0;
        const y = pb[i] || 0;
        if (x !== y) return x - y;
    }
    return 0;
}

/**
 * 直接从官方 GitHub 仓库拉取 main 分支的 manifest.json，取最新版本号。
 * 先试 raw 地址，失败再试 GitHub API（contents 接口），都失败抛中文错误。
 */
async function huoQuKuBanBen() {
    // 1) raw.githubusercontent.com（带 CORS，浏览器可直接读）
    try {
        const res = await faSong('自动升级', KU_MANIFEST_RAW, { cache: 'no-store' });
        if (res.ok) {
            const data = await res.json();
            if (data?.version) return String(data.version);
        }
    } catch {
        /* 换下一个方式 */
    }

    // 2) GitHub API（contents 返回 base64 内容）
    try {
        const res = await faSong('自动升级', KU_MANIFEST_API, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (typeof data?.content === 'string') {
            const neiRong = atob(data.content);
            const json = JSON.parse(neiRong);
            if (json?.version) return String(json.version);
        }
    } catch (err) {
        throw new Error('连不上 GitHub 官方仓库（' + (err?.message || err) + '）');
    }

    throw new Error('官方仓库里没有读到版本号');
}

/** 只直接检查、不升级：{ youGengXin, dangQianBanBen, xinBanBen } */
export async function zhiJianJianCha(dangQianBanBen) {
    const dangQian = String(dangQianBanBen || '');
    const xinBanBen = await huoQuKuBanBen();
    return {
        youGengXin: !!dangQian && banBenDaXiao(xinBanBen, dangQian) > 0,
        dangQianBanBen: dangQian,
        xinBanBen,
    };
}

/**
 * 检查远端版本；有新版本就升级。
 * 检查走「直接连官方仓库」；升级仍走服务端插件（需要 git）。
 * 返回：{ gengXinLe, dangQianBanBen, jiuBanBen?, xinBanBen?, shengJiShiBai? }
 */
export async function jianChaBingShengJi(dangQianBanBen) {
    const dangQian = String(dangQianBanBen || '');

    // —— 第一步：直接连官方仓库检查（不依赖服务端插件 / git）——
    let xinBanBen = '';
    let zhiJianChengGong = false;
    try {
        xinBanBen = await huoQuKuBanBen();
        zhiJianChengGong = true;
    } catch {
        /* 直连失败：后面用服务端插件兜底 */
    }

    if (zhiJianChengGong && dangQian) {
        if (banBenDaXiao(xinBanBen, dangQian) > 0) {
            // 发现新版本：升级由服务端插件执行（需要 git），失败给出原因
            try {
                const sheng = await qingQiu('/update/apply', 'POST');
                return {
                    gengXinLe: !!sheng.gengXinLe,
                    dangQianBanBen: sheng.gengXinLe ? sheng.xinBanBen : dangQian,
                    jiuBanBen: sheng.jiuBanBen,
                    xinBanBen,
                };
            } catch (err) {
                return {
                    gengXinLe: false,
                    dangQianBanBen: dangQian,
                    xinBanBen,
                    shengJiShiBai: err?.message || String(err),
                };
            }
        }
        // 直接检查已是最新（权威结果），不用再问服务端插件
        return { gengXinLe: false, dangQianBanBen: dangQian, xinBanBen };
    }

    // —— 直连失败 / 拿不到当前版本：退回服务端插件检查 ——
    const jian = await qingQiu('/update/check');
    if (!jian.youGengXin) {
        return { gengXinLe: false, dangQianBanBen: jian.dangQianBanBen || dangQian, xinBanBen };
    }
    const sheng = await qingQiu('/update/apply', 'POST');
    return {
        gengXinLe: !!sheng.gengXinLe,
        dangQianBanBen: sheng.gengXinLe ? sheng.xinBanBen : sheng.dangQianBanBen,
        jiuBanBen: sheng.jiuBanBen,
        xinBanBen: sheng.xinBanBen,
    };
}

/**
 * 只执行升级（不再检查版本）：手动检查发现新版本后，用户在确认框里点「更新」才调用。
 * 返回：{ gengXinLe, dangQianBanBen, jiuBanBen?, xinBanBen? }
 */
export async function shengJiDao() {
    const sheng = await qingQiu('/update/apply', 'POST');
    return {
        gengXinLe: !!sheng.gengXinLe,
        dangQianBanBen: sheng.gengXinLe ? sheng.xinBanBen : sheng.dangQianBanBen,
        jiuBanBen: sheng.jiuBanBen,
        xinBanBen: sheng.xinBanBen,
    };
}

/**
 * 升级完成后的提示。注意：服务端插件的代码要关掉酒馆再打开才会重新加载，
 * 只刷新页面的话，物品等依赖新接口的面板会报「服务端插件缺少接口」。
 */
export function tiXingShuaXin(banBen) {
    globalThis.toastr?.success?.(`「我的酒馆」已升级到 v${banBen}。请先关掉酒馆再重新打开（服务端插件要重启才生效），然后点此刷新页面`, '版本升级', {
        timeOut: 0,
        extendedTimeOut: 0,
        closeButton: true,
        onclick: () => location.reload(),
    });
}

/**
 * 启动时的自动检查（节流 12 小时、可在设置里关闭）
 * @param {object} settings 扩展设置对象（会写入 lastCheckAt）
 * @param {() => void} [persist] 保存设置
 * @param {string} [dangQianBanBen] 当前版本号（用于直接对比 GitHub 新版本）
 */
export async function zidongJianCha(settings, persist, dangQianBanBen) {
    if (!settings || settings.autoUpdate === false) return;
    const now = Date.now();
    if (settings.lastCheckAt && now - settings.lastCheckAt < JIAN_GE_MS) return;

    try {
        const jieGuo = await jianChaBingShengJi(dangQianBanBen);
        settings.lastCheckAt = now;
        persist?.();
        if (jieGuo.gengXinLe) {
            tiXingShuaXin(jieGuo.xinBanBen);
        } else if (jieGuo.xinBanBen && jieGuo.shengJiShiBai) {
            // 直接检查到了新版本，但升级没成功（没服务端插件 / 没有 git）：提醒一下
            globalThis.toastr?.warning?.(
                `发现新版本 v${jieGuo.xinBanBen}，但自动升级失败：${jieGuo.shengJiShiBai}`,
                '版本升级',
                { timeOut: 8000 }
            );
        }
    } catch (err) {
        // 直连 GitHub / 服务端插件都不可用：自动检查只记日志，不打扰玩家
        console.info('[我的酒馆] 自动检查更新未完成：', err?.message || err);
    }
}

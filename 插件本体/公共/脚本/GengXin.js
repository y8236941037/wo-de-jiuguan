/**
 * GengXin.js — 版本升级（位置：插件本体/公共/脚本/）
 *
 * 两种触发方式：
 *   · 自动：酒馆启动后静默检查（每 12 小时最多一次），有新版本就自动升级，
 *           升级完弹出「点此刷新」提示（新代码要刷新页面才生效）。
 *   · 手动：设置面板里「检查更新」，结果用小提示告诉你。
 *
 * 实际的检查 / 升级由服务端插件完成（基于 git，只允许快进合并）：
 *   GET  /api/plugins/wo-de-jiuguan/update/check
 *   POST /api/plugins/wo-de-jiuguan/update/apply
 *
 * 导出：
 *   jianChaBingShengJi()            检查 + 有新版本就升级 → { gengXinLe, dangQianBanBen, jiuBanBen?, xinBanBen? }
 *   zidongJianCha(settings, persist) 启动时调用：读取节流与开关，必要时自动升级（失败只打日志）
 *   tiXingShuaXin(banBen)           弹出「已升级，点此刷新」提示
 */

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
        res = await fetch(JIE_KOU + luJing, {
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

/**
 * 检查远端版本；有新版本就直接升级。
 * 返回：{ gengXinLe: boolean, dangQianBanBen, jiuBanBen?, xinBanBen? }
 */
export async function jianChaBingShengJi() {
    const jian = await qingQiu('/update/check');
    if (!jian.youGengXin) {
        return { gengXinLe: false, dangQianBanBen: jian.dangQianBanBen };
    }
    const sheng = await qingQiu('/update/apply', 'POST');
    return {
        gengXinLe: !!sheng.gengXinLe,
        dangQianBanBen: sheng.gengXinLe ? sheng.xinBanBen : sheng.dangQianBanBen,
        jiuBanBen: sheng.jiuBanBen,
        xinBanBen: sheng.xinBanBen,
    };
}

/** 升级完成后的提示：点一下刷新页面即可生效 */
export function tiXingShuaXin(banBen) {
    globalThis.toastr?.success?.(`「我的酒馆」已升级到 v${banBen}，点此刷新页面后生效`, '版本升级', {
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
 */
export async function zidongJianCha(settings, persist) {
    if (!settings || settings.autoUpdate === false) return;
    const now = Date.now();
    if (settings.lastCheckAt && now - settings.lastCheckAt < JIAN_GE_MS) return;

    try {
        const jieGuo = await jianChaBingShengJi();
        settings.lastCheckAt = now;
        persist?.();
        if (jieGuo.gengXinLe) tiXingShuaXin(jieGuo.xinBanBen);
    } catch (err) {
        // 没装服务端插件 / 没有 git / 没网：自动检查只记日志，不打扰玩家
        console.info('[我的酒馆] 自动检查更新未完成：', err?.message || err);
    }
}

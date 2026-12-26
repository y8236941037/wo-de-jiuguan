/**
 * WuPin.mjs — 「物品」面板的接口（位置：服务端插件/wo-de-jiuguan/，由 index.mjs 注册路由）
 *
 * 物品数据和世界图鉴的「物品」共用一份（存储见 TuJian.mjs）：
 *   插件功能区/故事区/图鉴/框架/数据/存档/<存档目录>/物品/<名称>-<编号>/…
 * 「签页」= 物品的分类。背板样式（颜色 / 圆角）仍放在旧位置，所有存档共用：
 *   插件功能区/故事区/物品/框架面板/面板数据样式/面板样式.json
 *
 * 没有存档时，签页接口返回中文提示，不读写任何物品。
 *
 * 接口（挂在 /api/plugins/wo-de-jiuguan 下，返回 { ok, … } 或 { ok:false, cuo }）：
 *   GET  /items/state?存档=…                  → { ok, 签页:[{名称,图标,排序,数量}], 样式:{…}, 路径 }
 *   GET  /items/list?签页=食物&存档=…          → { ok, 签页, 物品:[…] }
 *   POST /items/save   { 存档, 签页, 物品 }    → { ok, 物品, 新建 }    物品.id 为空就新建
 *   POST /items/delete { 存档, id }           → { ok, yiShan }
 *   POST /items/tab/create { 存档, 名称, 图标? } → { ok, 名称 }
 *   POST /items/tab/delete { 存档, 名称 }      → { ok, yiShan }     只能删空签页
 */
import fs from 'node:fs';
import path from 'node:path';
import {
    TuJianCuo,
    jiaoYanCunDang,
    tuJianLuJing,
    queBaoCunDang,
    wuPinSiYe,
    wuPinLie,
    wuPinBaoCun,
    wuPinShanChu,
    wuPinChuangJianSiYe,
    wuPinShanSiYe,
} from './TuJian.mjs';

export { jiaoYanCunDang };

/** 背板样式所在目录（相对扩展目录），所有存档共用 */
export const WU_PIN_LU = ['插件功能区', '故事区', '物品', '框架面板', '面板数据样式'];
const YANG_SHI_WEN_JIAN = '面板样式.json';

const CUN_DANG_TISHI = '请先打开一个聊天存档：在酒馆里选中角色或群聊，打开它的聊天记录，再使用这个面板。';

/** 背板样式默认值（面板样式.json 缺字段时用）：v0.9.1 起为暖色纸质，v0.9.2 起圆角收成 6 与方章纸签统一 */
export const MO_REN_YANG_SHI = {
    背板颜色: 'transparent',
    卡片颜色: 'rgba(248, 240, 220, 0.55)',
    边框颜色: 'rgba(91, 61, 34, 0.4)',
    强调颜色: '#9a3b26',
    文字颜色: '#3b2a1a',
    圆角: 6,
};
/** 旧版默认样式（v0.9.0 及以前的金棕底）：六项都没被改过时，视为未自定义，自动换成纸质默认 */
const JIU_MO_REN_YANG_SHI = {
    背板颜色: '#1a0f08',
    卡片颜色: 'rgba(255, 190, 90, 0.05)',
    边框颜色: 'rgba(226, 170, 74, 0.28)',
    强调颜色: '#e2aa4a',
    文字颜色: '#f3e2c6',
    圆角: 14,
};
const YANG_SHI_YANSE_JIE = ['背板颜色', '卡片颜色', '边框颜色', '强调颜色', '文字颜色'];

const okTi = (ti) => ({ zhuangTai: 200, ti: { ok: true, ...ti } });
const cuoTi = (zhuangTai, cuo) => ({ zhuangTai, ti: { ok: false, cuo } });

function duJson(file, moRen) {
    try {
        const j = JSON.parse(fs.readFileSync(file, 'utf8'));
        return j && typeof j === 'object' && !Array.isArray(j) ? j : moRen;
    } catch {
        return moRen;
    }
}

function xieJson(file, obj) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const linShi = file + '.tmp-' + process.pid + '-' + Date.now();
    fs.writeFileSync(linShi, JSON.stringify(obj, null, 2) + '\n', 'utf8');
    fs.renameSync(linShi, file);
}

/** 背板样式文件路径（扩展目录不存在返回 null） */
export function wuPinYangShiLuJing(kuoZhan) {
    return kuoZhan ? path.join(kuoZhan, ...WU_PIN_LU, YANG_SHI_WEN_JIAN) : null;
}

/** 读背板样式：缺的字段用默认值；颜色只放行安全字符，防止 CSS 注入 */
/** 是否还是旧版金棕默认样式的六项（用户没改过） */
function shiJiuMoRen(yuan) {
    if (!yuan || typeof yuan !== 'object') return false;
    return (
        YANG_SHI_YANSE_JIE.every((k) => yuan[k] === JIU_MO_REN_YANG_SHI[k]) &&
        Number(yuan.圆角) === JIU_MO_REN_YANG_SHI.圆角
    );
}

export function duYangShi(file) {
    if (!fs.existsSync(file)) xieJson(file, MO_REN_YANG_SHI);
    const yuan = duJson(file, {});
    // v0.9.1：旧版默认（金棕底）还没被改过时，自动换成暖色纸质默认；改过的不动
    if (shiJiuMoRen(yuan)) {
        try {
            xieJson(file, MO_REN_YANG_SHI);
        } catch {
            /* 写不进去就只在内存里用纸质默认 */
        }
        return { ...MO_REN_YANG_SHI };
    }
    // v0.9.2：v0.9.1 的纸质默认（颜色相同、圆角 12）自动把圆角跟进成 6；自己改过圆角的不动
    if (YANG_SHI_YANSE_JIE.every((k) => yuan[k] === MO_REN_YANG_SHI[k]) && Number(yuan.圆角) === 12) {
        yuan.圆角 = MO_REN_YANG_SHI.圆角;
        try {
            xieJson(file, { ...yuan });
        } catch {
            /* 写不进去就只在内存里用新圆角 */
        }
    }
    const jie = { ...MO_REN_YANG_SHI };
    for (const k of YANG_SHI_YANSE_JIE) {
        const v = typeof yuan[k] === 'string' ? yuan[k].trim() : '';
        if (v && v.length <= 80 && /^[#\w\s(),.%+/-]+$/.test(v) && !/url|expression|import/i.test(v)) {
            jie[k] = v;
        }
    }
    const r = Number(yuan.圆角);
    if (Number.isFinite(r)) jie.圆角 = Math.min(40, Math.max(0, Math.round(r)));
    return jie;
}

/**
 * 处理一次「物品」请求（纯逻辑：不碰 express，方便单测）
 * @param {object} opts
 * @param {string} opts.fangFa   'GET' | 'POST'
 * @param {string} opts.lu       '/items/state' 等
 * @param {object} [opts.canShu] 查询参数
 * @param {object} [opts.shuJu]  POST 的 JSON 体
 * @param {string} [opts.kuoZhan] 扩展目录（index.mjs 传入）
 */
export function chuLiWuPin({ fangFa = 'GET', lu = '/', canShu = {}, shuJu = {}, kuoZhan } = {}) {
    const fang = String(fangFa || 'GET').toUpperCase();
    const luJing = String(lu || '/');
    const yangShiFile = wuPinYangShiLuJing(kuoZhan);
    if (!yangShiFile) return cuoTi(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');

    try {
        const yangShi = duYangShi(yangShiFile);

        const cunRaw = fang === 'GET' ? canShu?.存档 : shuJu?.存档;
        const 有存档 = !(cunRaw === undefined || cunRaw === null || String(cunRaw).trim() === '');

        if (luJing === '/items/state' && fang === 'GET') {
            if (!有存档) return okTi({ 签页: [], 样式: yangShi, 路径: WU_PIN_LU.join('/'), 需要存档: true });
            const lj = tuJianLuJing(kuoZhan, jiaoYanCunDang(cunRaw));
            queBaoCunDang(lj, kuoZhan);
            return okTi({ 签页: wuPinSiYe(lj), 样式: yangShi, 路径: WU_PIN_LU.join('/') });
        }

        if (!有存档) return cuoTi(400, CUN_DANG_TISHI);
        const lj = tuJianLuJing(kuoZhan, jiaoYanCunDang(cunRaw));
        queBaoCunDang(lj, kuoZhan);

        if (luJing === '/items/list' && fang === 'GET') {
            const siYe = String(canShu?.签页 ?? '').trim();
            if (!siYe) return okTi({ 签页: '', 物品: [] });
            return okTi({ 签页: siYe, 物品: wuPinLie(lj, siYe) });
        }

        if (luJing === '/items/save' && fang === 'POST') {
            const r = wuPinBaoCun(lj, shuJu?.签页 ?? shuJu?.物品?.签页, shuJu?.物品 || {});
            return okTi({ 物品: r.wuPin, 新建: r.xinJian });
        }

        if (luJing === '/items/delete' && fang === 'POST') {
            return okTi({ yiShan: wuPinShanChu(lj, shuJu?.id) });
        }

        if (luJing === '/items/tab/create' && fang === 'POST') {
            const ming = wuPinChuangJianSiYe(lj, { ming: shuJu?.名称, tuBiao: shuJu?.图标, paiXu: shuJu?.排序 });
            return okTi({ 名称: ming });
        }

        if (luJing === '/items/tab/delete' && fang === 'POST') {
            return okTi({ yiShan: wuPinShanSiYe(lj, shuJu?.名称) });
        }

        return cuoTi(404, `未知接口：${fang} ${luJing}`);
    } catch (err) {
        if (err instanceof TuJianCuo || (err && typeof err.zhuangTai === 'number')) return cuoTi(err.zhuangTai, err.message);
        return cuoTi(500, '操作失败：' + String(err?.message || err));
    }
}

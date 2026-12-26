/**
 * WuPin.mjs — 物品面板的文件读写（位置：服务端插件/wo-de-jiuguan/，由 index.mjs 注册路由）
 *
 * 物品数据全部在扩展自己的文件夹里，而且是「活的」，并且按「存档」分开保存：
 *   插件功能区/故事区/物品/框架面板/面板数据样式/
 *     面板样式.json                         背板样式（颜色 / 圆角），所有存档共用
 *     存档/<存档目录>/签页分类.json          这份存档的签页图标 / 排序（没写的用默认）
 *     存档/<存档目录>/内容/<签页名>/<物品id>.json  这份存档的物品，一个物品一个 JSON
 *
 * 「存档」= 酒馆里正在打开的聊天记录；<存档目录> 由插件前端（CunDang.js）算出并随每个请求传来（字段「存档」）。
 * 没有存档时，所有物品接口都返回中文提示，不读写任何文件。
 * 旧版本放在 面板数据样式/内容 下的全局物品不会再显示，文件保留未动。
 *
 * 签页不用手动建：添加一个「食物」物品，内容/食物/ 就会自动出现，面板上多出「食物」签页。
 * 删光了物品的签页会保留（文件夹还在），要删请在面板里点「删除签页」。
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
import { qingXiWenJianMing } from './GongJu.mjs';

/** 没有存档时的提示（和前端 CunDang.js 里的文字保持一致） */
const CUN_DANG_TISHI = '请先打开一个聊天存档：在酒馆里选中角色或群聊，打开它的聊天记录，再使用这个面板。';

/** 物品面板数据所在目录（相对扩展目录） */
export const WU_PIN_LU = ['插件功能区', '故事区', '物品', '框架面板', '面板数据样式'];

/** 每份存档的数据放在这个子目录下面 */
const CUN_DANG_MU_LU = '存档';
const NEI_RONG_MU_LU = '内容';
const YANG_SHI_WEN_JIAN = '面板样式.json';
const FEN_LEI_WEN_JIAN = '签页分类.json';

/** 签页默认图标（签页分类.json 里没写图标时用） */
const MO_REN_TU_BIAO = 'fa-solid fa-box-open';
const TU_BIAO_GUI_ZE = /^fa-[a-z0-9-]+( fa-[a-z0-9-]+)?$/;

/** 背板样式默认值（面板样式.json 缺字段时用） */
export const MO_REN_YANG_SHI = {
    背板颜色: '#1a0f08',
    卡片颜色: 'rgba(255, 190, 90, 0.05)',
    边框颜色: 'rgba(226, 170, 74, 0.28)',
    强调颜色: '#e2aa4a',
    文字颜色: '#f3e2c6',
    圆角: 14,
};
const YANG_SHI_YANSE_JIE = ['背板颜色', '卡片颜色', '边框颜色', '强调颜色', '文字颜色'];

/** 签页名最多几个字 */
const SI_YE_MING_ZUI_CHANG = 20;
/** 物品名最多几个字 */
const WU_PIN_MING_ZUI_CHANG = 60;

class WuPinCuo extends Error {
    constructor(zhuangTai, message) {
        super(message);
        this.zhuangTai = zhuangTai;
    }
}

const okTi = (ti) => ({ zhuangTai: 200, ti: { ok: true, ...ti } });
const cuoTi = (zhuangTai, cuo) => ({ zhuangTai, ti: { ok: false, cuo } });

/* ---------------- 路径 ---------------- */

/**
 * 扩展目录 + 存档目录 → 物品面板各个路径（扩展目录不存在返回 null）。
 * 没传存档目录时，只有背板样式的路径（neiRong / fenLei 为 null，不能读写物品）。
 */
export function wuPinLuJing(kuoZhan, cunDang = '') {
    if (!kuoZhan) return null;
    const shuJu = path.join(kuoZhan, ...WU_PIN_LU);
    const cunMuLu = cunDang ? path.join(shuJu, CUN_DANG_MU_LU, cunDang) : null;
    return {
        shuJu,
        cunDang: cunDang || '',
        yangShi: path.join(shuJu, YANG_SHI_WEN_JIAN),
        neiRong: cunMuLu ? path.join(cunMuLu, NEI_RONG_MU_LU) : null,
        fenLei: cunMuLu ? path.join(cunMuLu, FEN_LEI_WEN_JIAN) : null,
    };
}

/** 存档目录名校验：能当文件夹名、不超长、不能以点开头（防路径穿越）；不合格抛 400 */
export function jiaoYanCunDang(ming) {
    const s = String(ming ?? '').trim();
    if (!s) throw new WuPinCuo(400, CUN_DANG_TISHI);
    if (s.length > 160 || s.startsWith('.') || qingXiWenJianMing(s) !== s) {
        throw new WuPinCuo(400, '存档标识不合法，请关掉聊天重新打开');
    }
    return s;
}

/* ---------------- 小工具 ---------------- */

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

function shiJianChuo() {
    return Date.now();
}

/** 生成物品 id：时间（36 进制）+ 随机串，只含字母数字和 - */
function xinId() {
    return shiJianChuo().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

/** 签页名校验：能当文件夹名、不超长；不合格抛 400 */
export function jiaoYanSiYeMing(ming) {
    const s = String(ming ?? '').trim();
    if (!s) throw new WuPinCuo(400, '签页名不能为空');
    if (s.length > SI_YE_MING_ZUI_CHANG) throw new WuPinCuo(400, `签页名最多 ${SI_YE_MING_ZUI_CHANG} 个字`);
    if (qingXiWenJianMing(s) !== s) {
        throw new WuPinCuo(400, '签页名里有不能当文件夹名的字符（\\ / : * ? " < > |），换一个名字吧');
    }
    return s;
}

/** 物品 id 校验：只允许字母数字和 -（防止路径穿越） */
function jiaoYanId(id) {
    const s = String(id ?? '').trim();
    if (!/^[A-Za-z0-9-]{1,80}$/.test(s)) throw new WuPinCuo(400, '物品 id 不合法');
    return s;
}

function qingLiTuBiao(tu) {
    const s = String(tu ?? '').trim();
    return TU_BIAO_GUI_ZE.test(s) ? s : '';
}

/* ---------------- 确保目录和默认文件 ---------------- */

/** 目录和默认配置缺了就补上（已有的文件不覆盖）。没有存档时只补背板样式 */
export function queBaoMoRen(lj) {
    fs.mkdirSync(path.dirname(lj.yangShi), { recursive: true });
    if (!fs.existsSync(lj.yangShi)) xieJson(lj.yangShi, MO_REN_YANG_SHI);
    if (!lj.neiRong) return;
    fs.mkdirSync(lj.neiRong, { recursive: true });
    if (!fs.existsSync(lj.fenLei)) xieJson(lj.fenLei, { 签页: {} });
}

/* ---------------- 样式 ---------------- */

/** 读背板样式：缺的字段用默认值；颜色只放行安全字符，防止 CSS 注入 */
export function duYangShi(lj) {
    const yuan = duJson(lj.yangShi, {});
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

/* ---------------- 签页 ---------------- */

function shuWuPinWenJian(dir) {
    try {
        return fs
            .readdirSync(dir, { withFileTypes: true })
            .filter((d) => d.isFile() && /\.json$/i.test(d.name) && !d.name.startsWith('.'));
    } catch {
        return [];
    }
}

/** 所有签页（内容里的文件夹），按排序再按名字 */
export function liSiYeQian(lj) {
    queBaoMoRen(lj);
    const fenLei = duJson(lj.fenLei, {}).签页 || {};
    const tabs = [];
    for (const d of fs.readdirSync(lj.neiRong, { withFileTypes: true })) {
        if (!d.isDirectory() || d.name.startsWith('.')) continue;
        const cfg = fenLei[d.name] && typeof fenLei[d.name] === 'object' ? fenLei[d.name] : {};
        const paiXu = Number(cfg.排序);
        tabs.push({
            名称: d.name,
            图标: qingLiTuBiao(cfg.图标) || MO_REN_TU_BIAO,
            排序: Number.isFinite(paiXu) ? paiXu : 999,
            数量: shuWuPinWenJian(path.join(lj.neiRong, d.name)).length,
        });
    }
    tabs.sort((a, b) => a.排序 - b.排序 || a.名称.localeCompare(b.名称, 'zh'));
    return tabs;
}

function siYeMuLu(lj, ming) {
    return path.join(lj.neiRong, jiaoYanSiYeMing(ming));
}

/* ---------------- 物品 ---------------- */

function guiYiWuPin(raw, siYe, wenJianMing) {
    const shuXing = Array.isArray(raw?.属性)
        ? raw.属性
              .map((x) => ({ 名: String(x?.名 ?? '').trim(), 值: String(x?.值 ?? '').trim() }))
              .filter((x) => x.名)
        : [];
    const shu = Number(raw?.数量);
    return {
        id: String(raw?.id ?? wenJianMing ?? ''),
        名称: String(raw?.名称 ?? '').trim(),
        签页: siYe,
        描述: String(raw?.描述 ?? ''),
        数量: Number.isFinite(shu) ? Math.max(0, Math.floor(shu)) : 1,
        属性: shuXing,
        创建时间: Number(raw?.创建时间) || 0,
        更新时间: Number(raw?.更新时间) || 0,
    };
}

/** 某个物品 id 所在的文件（找不到返回 null） */
function zhaoWuPin(lj, id) {
    if (!fs.existsSync(lj.neiRong)) return null;
    for (const d of fs.readdirSync(lj.neiRong, { withFileTypes: true })) {
        if (!d.isDirectory()) continue;
        const file = path.join(lj.neiRong, d.name, id + '.json');
        if (fs.existsSync(file)) return { siYe: d.name, file };
    }
    return null;
}

/** 某个签页下的全部物品（按添加先后） */
export function liWuPin(lj, siYeMing) {
    const dir = siYeMuLu(lj, siYeMing);
    const siYe = path.basename(dir);
    const out = [];
    for (const d of shuWuPinWenJian(dir)) {
        const id = d.name.replace(/\.json$/i, '');
        const raw = duJson(path.join(dir, d.name), null);
        if (!raw) continue;
        out.push(guiYiWuPin({ ...raw, id: raw.id || id }, siYe, id));
    }
    out.sort((a, b) => a.创建时间 - b.创建时间 || a.名称.localeCompare(b.名称, 'zh'));
    return out;
}

/** 新建或修改物品。物品.签页 变了就搬到新签页（旧文件删掉） */
export function baoCunWuPin(lj, shuJu) {
    const raw = shuJu?.物品 && typeof shuJu.物品 === 'object' ? shuJu.物品 : {};
    const siYe = jiaoYanSiYeMing(shuJu?.签页 ?? raw.签页);
    const mingCheng = String(raw.名称 ?? '').trim();
    if (!mingCheng) throw new WuPinCuo(400, '物品名称不能为空');
    if (mingCheng.length > WU_PIN_MING_ZUI_CHANG) throw new WuPinCuo(400, `物品名称最多 ${WU_PIN_MING_ZUI_CHANG} 个字`);

    const now = shiJianChuo();
    const yiId = String(raw.id ?? '').trim();
    const jiu = yiId ? zhaoWuPin(lj, jiaoYanId(yiId)) : null;
    const id = yiId ? jiaoYanId(yiId) : xinId();

    const dir = path.join(lj.neiRong, siYe);
    fs.mkdirSync(dir, { recursive: true });
    const muBiao = path.join(dir, id + '.json');
    if (!path.resolve(muBiao).startsWith(path.resolve(dir) + path.sep)) throw new WuPinCuo(400, '物品位置不合法');

    const jiuJie = jiu ? duJson(jiu.file, {}) : {};
    const data = guiYiWuPin(
        {
            ...raw,
            id,
            名称: mingCheng,
            数量: raw.数量 === undefined || raw.数量 === '' ? 1 : raw.数量,
            创建时间: jiuJie.创建时间 || now,
            更新时间: now,
        },
        siYe,
        id
    );
    xieJson(muBiao, data);
    if (jiu && path.resolve(jiu.file) !== path.resolve(muBiao)) {
        try {
            fs.unlinkSync(jiu.file);
        } catch {
            /* 旧文件删不掉就留着，不影响新文件 */
        }
    }
    return { wuPin: data, xinJian: !jiu };
}

export function shanChuWuPin(lj, id) {
    const jiaoYan = jiaoYanId(id);
    const zhao = zhaoWuPin(lj, jiaoYan);
    if (!zhao) return false;
    fs.unlinkSync(zhao.file);
    return true;
}

/* ---------------- 签页增删 ---------------- */

export function chuangJianSiYe(lj, { ming, tuBiao, paiXu } = {}) {
    const siYe = jiaoYanSiYeMing(ming);
    const dir = path.join(lj.neiRong, siYe);
    if (fs.existsSync(dir)) throw new WuPinCuo(400, `已经有「${siYe}」这个签页了`);
    fs.mkdirSync(dir, { recursive: true });
    const fenLei = duJson(lj.fenLei, {});
    fenLei.签页 = fenLei.签页 && typeof fenLei.签页 === 'object' ? fenLei.签页 : {};
    const cfg = {};
    const tu = qingLiTuBiao(tuBiao);
    if (tu) cfg.图标 = tu;
    const px = Number(paiXu);
    if (Number.isFinite(px)) cfg.排序 = px;
    if (Object.keys(cfg).length) fenLei.签页[siYe] = cfg;
    xieJson(lj.fenLei, fenLei);
    return siYe;
}

export function shanSiYe(lj, ming) {
    const siYe = jiaoYanSiYeMing(ming);
    const dir = path.join(lj.neiRong, siYe);
    if (!fs.existsSync(dir)) return false;
    const entries = fs.readdirSync(dir);
    if (entries.length) {
        const shu = shuWuPinWenJian(dir).length;
        if (shu) throw new WuPinCuo(400, `签页「${siYe}」里还有 ${shu} 个物品，先把它们删掉或移到别的签页`);
        throw new WuPinCuo(400, `签页「${siYe}」的文件夹里还有 ${entries.length} 个其它文件，先清空再删`);
    }
    fs.rmdirSync(dir);
    const fenLei = duJson(lj.fenLei, {});
    if (fenLei.签页 && typeof fenLei.签页 === 'object' && siYe in fenLei.签页) {
        delete fenLei.签页[siYe];
        xieJson(lj.fenLei, fenLei);
    }
    return true;
}

/* ---------------- 路由分发（纯逻辑，不碰 express） ---------------- */

/**
 * @param {object} opts
 * @param {string} opts.fangFa   'GET' | 'POST'
 * @param {string} opts.lu       '/items/state' 等
 * @param {object} [opts.canShu] 查询参数
 * @param {object} [opts.shuJu]  POST 的 JSON 体
 * @param {string} [opts.kuoZhan] 扩展目录（index.mjs 传入）
 * @returns {{ zhuangTai: number, ti: object }}
 */
export function chuLiWuPin({ fangFa = 'GET', lu = '/', canShu = {}, shuJu = {}, kuoZhan } = {}) {
    const fang = String(fangFa || 'GET').toUpperCase();
    const luJing = String(lu || '/');
    if (!wuPinLuJing(kuoZhan)) return cuoTi(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');

    try {
        // 物品都按存档分开：请求里必须带存档目录（GET 放在查询参数，POST 放在 JSON 体）
        const cunRaw = fang === 'GET' ? canShu?.存档 : shuJu?.存档;
        const cunDang = cunRaw === undefined || cunRaw === null || String(cunRaw).trim() === '' ? '' : jiaoYanCunDang(cunRaw);
        const lj = wuPinLuJing(kuoZhan, cunDang);

        if (luJing === '/items/state' && fang === 'GET') {
            queBaoMoRen(lj);
            if (!lj.neiRong) {
                // 没有存档：只给样式，签页为空，前端会提示先打开存档
                return okTi({ 签页: [], 样式: duYangShi(lj), 路径: WU_PIN_LU.join('/'), 需要存档: true });
            }
            return okTi({
                签页: liSiYeQian(lj),
                样式: duYangShi(lj),
                路径: WU_PIN_LU.join('/'),
            });
        }

        if (!lj.neiRong) return cuoTi(400, CUN_DANG_TISHI);

        if (luJing === '/items/list' && fang === 'GET') {
            queBaoMoRen(lj);
            const siYe = String(canShu?.签页 ?? '').trim();
            if (!siYe) return okTi({ 签页: '', 物品: [] });
            const jiaoYan = jiaoYanSiYeMing(siYe);
            return okTi({ 签页: jiaoYan, 物品: liWuPin(lj, jiaoYan) });
        }

        if (luJing === '/items/save' && fang === 'POST') {
            queBaoMoRen(lj);
            const r = baoCunWuPin(lj, shuJu || {});
            return okTi({ 物品: r.wuPin, 新建: r.xinJian });
        }

        if (luJing === '/items/delete' && fang === 'POST') {
            queBaoMoRen(lj);
            return okTi({ yiShan: shanChuWuPin(lj, shuJu?.id) });
        }

        if (luJing === '/items/tab/create' && fang === 'POST') {
            queBaoMoRen(lj);
            const ming = chuangJianSiYe(lj, { ming: shuJu?.名称, tuBiao: shuJu?.图标, paiXu: shuJu?.排序 });
            return okTi({ 名称: ming });
        }

        if (luJing === '/items/tab/delete' && fang === 'POST') {
            queBaoMoRen(lj);
            return okTi({ yiShan: shanSiYe(lj, shuJu?.名称) });
        }

        return cuoTi(404, `未知接口：${fang} ${luJing}`);
    } catch (err) {
        if (err instanceof WuPinCuo) return cuoTi(err.zhuangTai, err.message);
        return cuoTi(500, '操作失败：' + String(err?.message || err));
    }
}

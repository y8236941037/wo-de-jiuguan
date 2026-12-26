/**
 * TuJian.mjs — 世界图鉴的文件读写（位置：服务端插件/wo-de-jiuguan/，由 index.mjs 注册路由）
 *
 * 图鉴记录全部放在扩展自己的文件夹里，按「存档」分开，再按「种类」分文件夹：
 *   插件功能区/故事区/图鉴/框架/数据/
 *     存档/<存档目录>/物品/<id>.json      这份存档识别到的物品
 *     存档/<存档目录>/角色/<id>.json      这份存档识别到的角色
 *     存档/<存档目录>/技能/<id>.json      这份存档识别到的技能
 *
 * 「存档」= 酒馆里正在打开的聊天记录；<存档目录> 由前端（CunDang.js）算出，随每个请求传来（字段「存档」）。
 * 没有存档时，所有接口都返回中文提示，不读写任何文件。
 *
 * 同一个（种类 + 名称）只会有一条记录：id = 种类和名称的 SHA-1 前 16 位，所以重复识别只会更新，不会重复建文件。
 * 更新时：内容用新的（新内容为空则保留旧的）、来源取并集（最多 20 条）、首次出现时间保持不变。
 *
 * 接口（挂在 /api/plugins/wo-de-jiuguan 下，返回 { ok, … } 或 { ok:false, cuo }）：
 *   GET  /tujian/state?存档=…                 → { ok, 数量:{物品,角色,技能}, 路径 }   顺便建好三个种类文件夹
 *   GET  /tujian/list?存档=…&种类=物品         → { ok, 种类, 条目:[…], 总数 }          按更新时间倒序，最多 1000 条
 *   POST /tujian/save   { 存档, 条目:[…] }    → { ok, 新增, 更新, 未变 }              一次最多 200 条
 *   POST /tujian/delete { 存档, 种类, id }    → { ok, yiShan }
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { jiaoYanCunDang } from './WuPin.mjs';

/** 图鉴数据目录（相对扩展目录） */
export const TU_JIAN_LU = ['插件功能区', '故事区', '图鉴', '框架', '数据'];
/** 种类 = 文件夹名，只允许这三种（防止路径穿越） */
export const TU_JIAN_ZHONG_LEI = Object.freeze(['物品', '角色', '技能']);

const CUN_DANG_MU_LU = '存档';
const MING_ZUI_CHANG = 40;
const NEI_RONG_ZUI_CHANG = 2000;
const FEN_LEI_ZUI_CHANG = 20;
const LAI_YUAN_ZUI_DUO = 20;
const LAI_YUAN_ZI_ZUI_CHANG = 80;
const LIST_ZUI_DUO = 1000;
const SAVE_PI_LIANG = 200;

class TuJianCuo extends Error {
    constructor(zhuangTai, message) {
        super(message);
        this.zhuangTai = zhuangTai;
    }
}

const okTi = (ti) => ({ zhuangTai: 200, ti: { ok: true, ...ti } });
const cuoTi = (zhuangTai, cuo) => ({ zhuangTai, ti: { ok: false, cuo } });

/** 扩展目录 + 存档目录 → 图鉴各路径（扩展目录不存在返回 null） */
export function tuJianLuJing(kuoZhan, cunDang = '') {
    if (!kuoZhan) return null;
    const shuJu = path.join(kuoZhan, ...TU_JIAN_LU);
    const cunMuLu = cunDang ? path.join(shuJu, CUN_DANG_MU_LU, cunDang) : null;
    return {
        shuJu,
        cunMuLu,
        zhongLei: (zl) => (cunMuLu ? path.join(cunMuLu, zl) : null),
    };
}

function jiaoYanZhongLei(zl) {
    const s = String(zl ?? '').trim();
    if (!TU_JIAN_ZHONG_LEI.includes(s)) throw new TuJianCuo(400, '图鉴种类只能是 物品、角色、技能');
    return s;
}

function jiaoYanCun(raw) {
    const s = raw === undefined || raw === null ? '' : String(raw).trim();
    if (!s) throw new TuJianCuo(400, '请先打开一个聊天存档：在酒馆里选中角色或群聊，打开它的聊天记录，再使用图鉴');
    return jiaoYanCunDang(s);
}

function duJson(file) {
    try {
        const j = JSON.parse(fs.readFileSync(file, 'utf8'));
        return j && typeof j === 'object' && !Array.isArray(j) ? j : null;
    } catch {
        return null;
    }
}

function xieJson(file, obj) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const linShi = file + '.tmp-' + process.pid + '-' + Date.now();
    fs.writeFileSync(linShi, JSON.stringify(obj, null, 2) + '\n', 'utf8');
    fs.renameSync(linShi, file);
}

/** 种类 + 名称 → 记录 id（固定长度的十六进制，可直接当文件名） */
export function tuJianId(zhongLei, ming) {
    return crypto.createHash('sha1').update(zhongLei + '\n' + ming, 'utf8').digest('hex').slice(0, 16);
}

function qieZi(s, n) {
    const t = String(s ?? '').trim();
    return t.length > n ? t.slice(0, n) : t;
}

function qingLiLaiYuan(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const x of list) {
        const s = qieZi(x, LAI_YUAN_ZI_ZUI_CHANG);
        if (s && !out.includes(s)) out.push(s);
        if (out.length >= LAI_YUAN_ZUI_DUO) break;
    }
    return out;
}

/* ---------------- 接口实现 ---------------- */

function chuLiState(lj, cunDang) {
    const 数量 = {};
    for (const zl of TU_JIAN_ZHONG_LEI) {
        const dir = lj.zhongLei(zl);
        fs.mkdirSync(dir, { recursive: true });
        数量[zl] = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).length;
    }
    return okTi({ 存档: cunDang, 数量, 路径: lj.cunMuLu });
}

function chuLiList(lj, canShu) {
    const zl = jiaoYanZhongLei(canShu?.种类);
    const dir = lj.zhongLei(zl);
    if (!fs.existsSync(dir)) return okTi({ 种类: zl, 条目: [], 总数: 0 });

    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
    const 条目 = [];
    for (const f of files) {
        const j = duJson(path.join(dir, f));
        if (!j || typeof j.名称 !== 'string') continue;
        条目.push({
            id: j.id,
            种类: zl,
            名称: j.名称,
            分类: j.分类 || '',
            内容: j.内容 || '',
            来源: Array.isArray(j.来源) ? j.来源 : [],
            首次: j.首次 || 0,
            更新: j.更新 || 0,
        });
    }
    条目.sort((a, b) => (b.更新 || 0) - (a.更新 || 0) || a.名称.localeCompare(b.名称, 'zh'));
    return okTi({ 种类: zl, 条目: 条目.slice(0, LIST_ZUI_DUO), 总数: 条目.length });
}

function chuLiSave(lj, shuJu) {
    const list = Array.isArray(shuJu?.条目) ? shuJu.条目 : [];
    if (list.length > SAVE_PI_LIANG) throw new TuJianCuo(400, `一次最多保存 ${SAVE_PI_LIANG} 条`);

    const now = Date.now();
    let xinZeng = 0;
    let gengXin = 0;
    let weiBian = 0;

    for (const raw of list) {
        const zl = jiaoYanZhongLei(raw?.种类);
        const ming = qieZi(raw?.名称, MING_ZUI_CHANG);
        if (!ming) continue;
        const id = tuJianId(zl, ming);
        const file = path.join(lj.zhongLei(zl), id + '.json');
        const xinNeiRong = qieZi(raw?.内容, NEI_RONG_ZUI_CHANG);
        const xinFenLei = qieZi(raw?.分类, FEN_LEI_ZUI_CHANG);
        const xinLaiYuan = qingLiLaiYuan(raw?.来源);

        const old = duJson(file);
        if (!old) {
            xieJson(file, {
                id,
                种类: zl,
                名称: ming,
                分类: xinFenLei,
                内容: xinNeiRong,
                来源: xinLaiYuan,
                首次: now,
                更新: now,
            });
            xinZeng++;
            continue;
        }

        const laiYuan = qingLiLaiYuan([...(Array.isArray(old.来源) ? old.来源 : []), ...xinLaiYuan]);
        const next = {
            ...old,
            id,
            种类: zl,
            名称: ming,
            分类: xinFenLei || old.分类 || '',
            内容: xinNeiRong || old.内容 || '',
            来源: laiYuan,
            首次: old.首次 || now,
        };
        const same =
            next.分类 === old.分类 &&
            next.内容 === old.内容 &&
            JSON.stringify(next.来源) === JSON.stringify(old.来源);
        if (same) {
            weiBian++;
            continue;
        }
        next.更新 = now;
        xieJson(file, next);
        gengXin++;
    }
    return okTi({ 新增: xinZeng, 更新: gengXin, 未变: weiBian });
}

function chuLiDelete(lj, shuJu) {
    const zl = jiaoYanZhongLei(shuJu?.种类);
    const id = String(shuJu?.id ?? '').trim();
    if (!/^[a-f0-9]{16}$/.test(id)) throw new TuJianCuo(400, '图鉴记录 id 不合法');
    const file = path.join(lj.zhongLei(zl), id + '.json');
    if (!fs.existsSync(file)) return okTi({ yiShan: false });
    fs.unlinkSync(file);
    return okTi({ yiShan: true });
}

/**
 * 处理一次图鉴请求（纯逻辑：不碰 express，方便单测）
 * @param {object} opts
 * @param {string} opts.fangFa   'GET' | 'POST'
 * @param {string} opts.lu       '/state' | '/list' | '/save' | '/delete'
 * @param {object} [opts.canShu] 查询参数（GET）
 * @param {object} [opts.shuJu]  POST 的 JSON 体
 * @param {string} [opts.kuoZhan] 扩展目录
 * @returns {{ zhuangTai: number, ti: object }}
 */
export function chuLiTuJian({ fangFa = 'GET', lu = '/', canShu = {}, shuJu = {}, kuoZhan } = {}) {
    const fang = String(fangFa || 'GET').toUpperCase();
    const luJing = String(lu || '/');
    if (!kuoZhan) return cuoTi(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');

    try {
        const cunRaw = fang === 'GET' ? canShu?.存档 : shuJu?.存档;
        const cunDang = jiaoYanCun(cunRaw);
        const lj = tuJianLuJing(kuoZhan, cunDang);

        if (luJing === '/state' && fang === 'GET') return chuLiState(lj, cunDang);
        if (luJing === '/list' && fang === 'GET') return chuLiList(lj, canShu);
        if (luJing === '/save' && fang === 'POST') return chuLiSave(lj, shuJu);
        if (luJing === '/delete' && fang === 'POST') return chuLiDelete(lj, shuJu);
        return cuoTi(404, '图鉴接口不存在：' + fang + ' ' + luJing);
    } catch (err) {
        // 自己抛的、以及 WuPin.mjs 里校验存档名时抛的，都带 zhuangTai（400）
        if (err && typeof err.zhuangTai === 'number') return cuoTi(err.zhuangTai, err.message);
        return cuoTi(500, '图鉴读写失败：' + String(err?.message || err));
    }
}

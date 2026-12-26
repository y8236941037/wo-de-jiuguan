/**
 * YiJianBen.mjs — 万界背包「意见本」的存储（位置：服务端插件/wo-de-jiuguan/，由 index.mjs 注册路由）
 *
 * 用户在「万界背包 → 意见本」里写的意见 / 建议，也不一定是插件使用中的问题，就是给开发者的参考意见。
 * 存在插件目录里，一个存档一个 JSON 文件，方便开发者直接看：
 *   插件本体/主面板/万界背包/意见本/<存档目录>.json   （没有打开聊天存档时：公共.json）
 * 结构：{ 存档, 条目:[{ id, 标题, 内容, 类型, 状态, 时间, 提交人 }] }
 *   同一天同一存档里已经有未采纳的意见，就追加到它内容后面（不重复造条目）——避免刷屏。
 *
 * 接口（挂在 /api/plugins/wo-de-jiuguan 下）：
 *   GET  /opinion/list?存档=…          → { ok, 条目:[…], 文件, 已采纳? }
 *        存档 不传 = 公共.json；存档='全部' = 所有存档的意见合在一起（开发者看全局意见用）
 *   POST /opinion/add   { 存档?, 内容, 类型?, 标题? }
 *        → { ok, 追加, 条目 }
 */
import fs from 'node:fs';
import path from 'node:path';
import { qingXiWenJianMing } from './GongJu.mjs';

/** 意见本目录（相对扩展目录） */
export const YI_JIAN_LU = ['插件本体', '主面板', '万界背包', '意见本'];

const NEI_RONG_ZUI_CHANG = 2000;
/** 公共（没打开存档时写的）意见，从这一刻起对每个存档都可见 */
const DI_GAI_KAI_SHI = 1790000000000;
const TIAO_SHU_ZUI_DUO = 200;

const okTi = (ti) => ({ zhuangTai: 200, ti: { ok: true, ...ti } });
const cuoTi = (zhuangTai, cuo) => ({ zhuangTai, ti: { ok: false, cuo } });

function muLu(kuoZhan) {
    return path.join(kuoZhan, ...YI_JIAN_LU);
}

/** 存档目录名（没打开聊天就是 公共） */
function wenJianMing(cun) {
    const s = qingXiWenJianMing(String(cun || '').trim());
    return (s || '公共') + '.json';
}

function duXie(kuoZhan, cun) {
    const dir = muLu(kuoZhan);
    const file = path.join(dir, wenJianMing(cun));
    let rec = { 存档: String(cun || ''), 条目: [] };
    try {
        const j = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (j && Array.isArray(j.条目)) rec = { 存档: j.存档 || '', 条目: j.条目 };
    } catch {
        /* 没有文件或坏 JSON：当空 */
    }
    return { dir, file, rec };
}

/** 所有存档的意见合在一起（按时间倒序），每条带上是哪个文件 */
function lieJuQuanBu(kuoZhan) {
    const dir = muLu(kuoZhan);
    let names = [];
    try {
        names = fs.readdirSync(dir).filter((n) => /\.json$/i.test(n));
    } catch {
        return [];
    }
    const list = [];
    for (const n of names) {
        try {
            const j = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
            for (const x of Array.isArray(j?.条目) ? j.条目 : []) {
                if (x && typeof x === 'object') list.push({ ...x, 存档: j.存档 || n.replace(/\.json$/i, '') });
            }
        } catch {
            /* 坏 JSON 跳过 */
        }
    }
    list.sort((a, b) => Number(b.时间 || 0) - Number(a.时间 || 0));
    return list;
}

function xie(kuoZhan, cun, rec) {
    const dir = muLu(kuoZhan);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, wenJianMing(cun));
    const tmp = file + '.tmp-' + process.pid + '-' + Date.now();
    fs.writeFileSync(tmp, JSON.stringify(rec, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, file);
    return file;
}

/**
 * 处理一次意见本请求（纯逻辑：不碰 express，方便单测）。
 * @param {object} opts { fangFa, lu, canShu, shuJu, kuoZhan }
 */
export function chuLiYiJian({ fangFa = 'GET', lu = '/', canShu = {}, shuJu = {}, kuoZhan } = {}) {
    const fang = String(fangFa || 'GET').toUpperCase();
    const luJing = String(lu || '/');
    if (!kuoZhan) return cuoTi(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');
    try {
        if (luJing === '/list' && fang === 'GET') {
            if (canShu?.存档 === '全部') {
                return okTi({ 条目: lieJuQuanBu(kuoZhan), 文件: path.relative(kuoZhan, muLu(kuoZhan)).replace(/\\/g, '/') });
            }
            // 有存档：看这份存档的（同存档回退到当天新增的公共意见里的那几条）；没存档：只见公共
            const cun = canShu?.存档 ?? '';
            const cunFile = duXie(kuoZhan, cun).file;
            // 新写的：这份存档的在前（倒序），公共的在后；旧的公共条目只在没存档时可见
            const list = duXie(kuoZhan, cun).rec.条目
                .map((x) => ({ x, pub: false }))
                .concat(cun ? duXie(kuoZhan, '').rec.条目.map((x) => ({ x, pub: true })) : []);
            const shown = list
                .filter(({ x, pub }) => x && (pub ? x.时间 >= DI_GAI_KAI_SHI : true))
                .sort((a, b) => Number(b.x.时间 || 0) - Number(a.x.时间 || 0))
                .map(({ x, pub }) => (pub ? { ...x, 来自: '公共' } : x));
            return okTi({ 条目: shown, 文件: path.relative(kuoZhan, cunFile).replace(/\\/g, '/') });
        }
        if (luJing === '/add' && fang === 'POST') {
            const wen = String(shuJu?.内容 ?? '').trim();
            if (!wen) return cuoTi(400, '意见内容不能为空');
            const { rec } = duXie(kuoZhan, shuJu?.存档);
            const 内容 = wen.slice(0, NEI_RONG_ZUI_CHANG);
            const 类型 = String(shuJu?.类型 || '').trim().slice(0, 10) || '建议';
            const 标题 = String(shuJu?.标题 || '').trim().slice(0, 40) || 内容.replace(/\s+/g, ' ').slice(0, 20);
            const now = Date.now();
            // 同一天里刚提交过、还没被采纳的意见：追加到那一条后面
            const jin = rec.条目.find((x) => x && x.状态 !== '已采纳' && now - Number(x.时间 || 0) < 24 * 3600 * 1000);
            if (jin) {
                jin.内容 = String(jin.内容 || '') + '\n\n' + 内容;
                if (jin.内容.length > NEI_RONG_ZUI_CHANG * 2) jin.内容 = jin.内容.slice(-NEI_RONG_ZUI_CHANG * 2);
                jin.时间 = now;
                xie(kuoZhan, shuJu?.存档, rec);
                return okTi({ 追加: true, 条目: jin });
            }
            const tiao = { id: 'yj_' + now.toString(36) + Math.random().toString(36).slice(2, 6), 标题, 内容, 类型, 状态: '待看', 时间: now, 提交人: String(shuJu?.提交人 || '').trim().slice(0, 20) || '我' };
            rec.条目.push(tiao);
            if (rec.条目.length > TIAO_SHU_ZUI_DUO) rec.条目 = rec.条目.slice(-TIAO_SHU_ZUI_DUO);
            xie(kuoZhan, shuJu?.存档, rec);
            return okTi({ 追加: false, 条目: tiao });
        }
        return cuoTi(404, `意见本接口不存在：${fang} ${luJing}`);
    } catch (err) {
        return cuoTi(500, '意见本读写失败：' + String(err?.message || err));
    }
}

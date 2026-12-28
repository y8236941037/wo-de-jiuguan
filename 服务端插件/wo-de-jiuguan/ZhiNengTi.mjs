/**
 * ZhiNengTi.mjs — 插件集成智能体的服务端接口（位置：服务端插件/wo-de-jiuguan/，由 index.mjs 注册路由）
 *
 * 参考 F:/游戏创作/修仙游戏2/…/智能体/ 的内置方案（思考 → 调工具 → 把结果喂回模型 → 再思考），
 * 但这里不另存密钥：大模型、生图都直接用插件「方案库」里现成的 API 方案。
 *
 * 为什么走服务端：
 *   · 浏览器直连外部模型接口常被跨域拦截；服务端 fetch 没这个问题；
 *   · 生图返回的是 1MB 级 base64，服务端落到插件目录（公共/素材/智能体/），前端只拿网址。
 *
 * 接口（挂在 /api/plugins/wo-de-jiuguan 下，返回 { ok, … } 或 { ok:false, cuo }）：
 *   GET  /agent/plans                  → { ok, yuyan:[{名称,模型,网址}], huitu:[{名称,模型,网址}] }（不返回密钥）
 *   POST /agent/chat   { 库:'yuyan', 方案, messages:[…], tools?[], 温度?, 思考? }
 *        → { ok, 内容, 工具调用:[{id,名称,参数}], 用法, 原文? }
 *   POST /agent/image  { 库:'huitu', 方案, 提示词, 数量?, 尺寸?, 前缀? }
 *        → { ok, 图片:[{ 网址, 文件, 字节 }] }
 *   GET  /agent/images?prefix=…        → { ok, 图片:[{ 网址, 文件, 字节 }] }（列出 公共/素材/智能体/ 里生成过的图）
 *   GET  /agent/source                 → { ok, 文件:[{ 路径, 内容 }], 数量 }（扩展里的文本源码，给「找源码」工具用）
 *
 * 思考档位：关 / 少 / 中 / 多 → 不传 / low / medium / high 的 reasoning_effort；
 * 有些模型不认 reasoning_effort 会报 400，这时自动去掉该字段重试一次。
 */
import fs from 'node:fs';
import path from 'node:path';

/** 两个方案库的档案目录（相对扩展目录） */
const KU_MU_LU = {
    yuyan: ['插件本体', '主面板', '设置面板', 'API设置面板', '语言API设置', '储存的语言API'],
    huitu: ['插件本体', '主面板', '设置面板', 'API设置面板', '绘图API设置', '储存的绘图API'],
};

/** 生图落盘目录（相对扩展目录） */
export const TU_MU_LU = ['插件本体', '公共', '素材', '智能体'];

/** 思考档位 → reasoning_effort */
const SI_KAO_DANG = { 少: 'low', 中: 'medium', 多: 'high' };

const okTi = (ti) => ({ zhuangTai: 200, ti: { ok: true, ...ti } });
const cuoTi = (zhuangTai, cuo) => ({ zhuangTai, ti: { ok: false, cuo } });

function jieQu(s, n) {
    const t = String(s ?? '');
    return t.length > n ? t.slice(0, n) + '…' : t;
}

/** 拼 chat/completions 地址（网址没写协议就补 https） */
export function shengChengLianJie(网址, houZui) {
    let u = String(网址 || '').trim().replace(/\/+$/, '');
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    if (!u.endsWith(houZui)) u += houZui;
    return u;
}

/** 扫描某个库的方案（每个 JSON 一个方案），读不到返回空数组 */
export function saoFangAn(kuoZhan, ku) {
    const zi = KU_MU_LU[ku];
    if (!zi || !kuoZhan) return [];
    const muLu = path.join(kuoZhan, ...zi);
    let dirents = [];
    try {
        dirents = fs.readdirSync(muLu, { withFileTypes: true });
    } catch {
        return [];
    }
    const list = [];
    for (const d of dirents) {
        if (!d.isFile() || !/\.json$/i.test(d.name) || d.name.startsWith('.')) continue;
        const ming = d.name.replace(/\.json$/i, '');
        try {
            const j = JSON.parse(fs.readFileSync(path.join(muLu, d.name), 'utf8'));
            const nei = j && typeof j === 'object' && !Array.isArray(j) ? j : {};
            const qu = (...keys) => {
                for (const k of keys) {
                    if (nei[k] !== undefined && nei[k] !== null && String(nei[k]).trim()) return String(nei[k]).trim();
                }
                return '';
            };
            list.push({
                名称: ming,
                模型: qu('模型', 'moXing'),
                网址: qu('网址', 'wangZhi'),
                密钥: qu('密钥', 'miYao'),
                类型: qu('类型', 'leiXing') || '中转站',
            });
        } catch {
            /* 坏 JSON 跳过 */
        }
    }
    return list;
}

/** 按名称找方案：找不到就用第一个有网址+模型的方案 */
function zhaoFangAn(kuoZhan, ku, ming) {
    const list = saoFangAn(kuoZhan, ku);
    const can = list.filter((x) => x.网址 && x.模型);
    if (!can.length) {
        throw new Error(
            `「${ku === 'huitu' ? '绘图 API' : '语言 API'}」方案库里还没有可用的方案：请先到设置 → API 设置里添加（要填网址和模型）`
        );
    }
    if (ming) {
        const hit = can.find((x) => x.名称 === ming);
        if (!hit) throw new Error(`方案库里找不到「${ming}」，请在设置 → API 设置里重新选择方案`);
        return hit;
    }
    return can[0];
}

/* ---------------- 调模型 ---------------- */

async function qingQiuMoXing(fangAn, body, signal) {
    const url = shengChengLianJie(fangAn.网址, '/chat/completions');
    if (!url) throw new Error('这个方案没有网址，请在语言 API 设置里补上');
    const tou = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (fangAn.密钥) tou.Authorization = 'Bearer ' + fangAn.密钥;
    let res;
    try {
        res = await fetch(url, { method: 'POST', headers: tou, body: JSON.stringify(body), signal });
    } catch (err) {
        if (err?.name === 'AbortError') throw new Error('已取消');
        throw new Error('网络请求失败：' + (err?.message || err));
    }
    const raw = await res.text();
    return { res, raw };
}

/**
 * 发一轮对话。
 * @param {object} opts { kuoZhan, 库?, 方案?, messages, tools?, 温度?, 思考?, signal? }
 * @returns {{ 内容, 工具调用:[{id,名称,参数}], 用法, 模型 }}
 */
export async function duiHua({ kuoZhan, 库 = 'yuyan', 方案, messages, tools, 温度, 思考, 强制JSON, signal } = {}) {
    const fangAn = zhaoFangAn(kuoZhan, 库, 方案);
    const si = Math.max(0, Math.min(2, Number(温度 ?? 0.3)));
    const body = {
        model: fangAn.模型,
        messages: Array.isArray(messages) ? messages : [],
        temperature: si,
    };
    if (Array.isArray(tools) && tools.length) {
        body.tools = tools;
        body.tool_choice = 'auto';
    }
    const dang = SI_KAO_DANG[思考];
    if (dang) body.reasoning_effort = dang;
    // 双智能体的故事智能体 JSON 模式：要求模型只回 JSON 对象（response_format）
    if (强制JSON) body.response_format = { type: 'json_object' };

    let { res, raw } = await qingQiuMoXing(fangAn, body, signal);
    // 有的模型不认 reasoning_effort：去掉再试一次
    if (!res.ok && body.reasoning_effort && (res.status === 400 || res.status === 422)) {
        delete body.reasoning_effort;
        ({ res, raw } = await qingQiuMoXing(fangAn, body, signal));
    }
    // 中转 / 模型不认 response_format：去掉再试一次
    if (!res.ok && body.response_format && (res.status === 400 || res.status === 422)) {
        delete body.response_format;
        ({ res, raw } = await qingQiuMoXing(fangAn, body, signal));
    }
    if (!res.ok) {
        let cuo = jieQu(raw, 300);
        try {
            const j = JSON.parse(raw);
            cuo = j?.error?.message || j?.message || cuo;
        } catch {
            /* 不是 JSON */
        }
        throw new Error(`模型接口返回 ${res.status}：${cuo}`);
    }
    let j;
    try {
        j = JSON.parse(raw);
    } catch {
        throw new Error('模型返回的不是 JSON：' + jieQu(raw, 200));
    }
    const msg = j?.choices?.[0]?.message || {};
    const 工具调用 = [];
    for (const tc of Array.isArray(msg.tool_calls) ? msg.tool_calls : []) {
        let 参数 = {};
        try {
            参数 = JSON.parse(tc?.function?.arguments || '{}');
        } catch {
            参数 = { _原始: String(tc?.function?.arguments || '').slice(0, 500) };
        }
        工具调用.push({ id: tc?.id || 'call_' + Date.now(), 名称: tc?.function?.name || '', 参数 });
    }
    return {
        内容: String(msg.content || ''),
        工具调用,
        用法: j?.usage || null,
        模型: fangAn.模型,
        方案: fangAn.名称,
    };
}

/* ---------------- 生图 ---------------- */

/** 把返回的 base64 存成文件，返回 { 文件, 字节 } */
function cunTu(muLu, qianZhui, i, b64) {
    fs.mkdirSync(muLu, { recursive: true });
    const an = String(qianZhui || '图').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 30) || '图';
    const p = (n) => String(n).padStart(2, '0');
    const d = new Date();
    const shiJian = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
    let wenJian = `${an}-${shiJian}${i ? '-' + (i + 1) : ''}.png`;
    let n = 1;
    while (fs.existsSync(path.join(muLu, wenJian))) {
        wenJian = `${an}-${shiJian}-${++n}.png`;
    }
    const buf = Buffer.from(b64, 'base64');
    fs.writeFileSync(path.join(muLu, wenJian), buf);
    return { 文件: wenJian, 字节: buf.length };
}

/**
 * 生图：走绘图方案库里的 OpenAI 兼容接口（/images/generations，返回 b64_json），存到插件目录。
 * @param {object} opts { kuoZhan, 库?, 方案?, 提示词, 数量?, 尺寸?, 前缀?, signal? }
 * @returns {{ 图片:[{网址, 文件, 字节}], 模型 }}
 */
export async function shengTu({ kuoZhan, 库 = 'huitu', 方案, 提示词, 数量, 尺寸, 前缀, signal } = {}) {
    const wen = String(提示词 || '').trim();
    if (!wen) throw new Error('提示词不能为空');
    const fangAn = zhaoFangAn(kuoZhan, 库, 方案);
    const n = Math.max(1, Math.min(4, Number(数量) || 1));
    const url = shengChengLianJie(fangAn.网址, '/images/generations');
    const tou = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (fangAn.密钥) tou.Authorization = 'Bearer ' + fangAn.密钥;
    const body = { model: fangAn.模型, prompt: wen, n, size: String(尺寸 || '1024x1024'), response_format: 'b64_json' };
    let res;
    try {
        res = await fetch(url, { method: 'POST', headers: tou, body: JSON.stringify(body), signal });
    } catch (err) {
        if (err?.name === 'AbortError') throw new Error('已取消');
        throw new Error('生图请求失败：' + (err?.message || err));
    }
    const raw = await res.text();
    if (!res.ok) throw new Error(`生图接口返回 ${res.status}：${jieQu(raw, 300)}`);
    let j;
    try {
        j = JSON.parse(raw);
    } catch {
        throw new Error('生图返回的不是 JSON：' + jieQu(raw, 200));
    }
    if (j?.error) throw new Error('生图接口报错：' + (j.error.message || JSON.stringify(j.error)).slice(0, 300));
    const muLu = kuoZhan ? path.join(kuoZhan, ...TU_MU_LU) : '';
    if (!muLu) throw new Error('找不到插件目录，无法保存图片');
    const 图片 = [];
    const data = Array.isArray(j?.data) ? j.data : [];
    for (let i = 0; i < data.length; i++) {
        const b64 = data[i]?.b64_json;
        if (!b64) continue;
        const cun = cunTu(muLu, 前缀, i, b64);
        图片.push({ ...cun, 网址: `插件本体/公共/素材/智能体/${cun.文件}` });
    }
    if (!图片.length) throw new Error('生图接口没有返回图片数据');
    return { 图片, 模型: fangAn.模型, 方案: fangAn.名称 };
}

/** 列出已生成的图（最新在前，最多 100 张） */
export function lieChuTu(kuoZhan, qianZhui = '') {
    if (!kuoZhan) return [];
    const muLu = path.join(kuoZhan, ...TU_MU_LU);
    let dirents = [];
    try {
        dirents = fs.readdirSync(muLu, { withFileTypes: true });
    } catch {
        return [];
    }
    const qz = String(qianZhui || '');
    const list = [];
    for (const d of dirents) {
        if (!d.isFile() || !/\.(png|jpg|jpeg|webp)$/i.test(d.name)) continue;
        if (qz && !d.name.startsWith(qz)) continue;
        let st;
        try {
            st = fs.statSync(path.join(muLu, d.name));
        } catch {
            continue;
        }
        list.push({ 文件: d.name, 字节: st.size, 时间: st.mtimeMs, 网址: `插件本体/公共/素材/智能体/${d.name}` });
    }
    list.sort((a, b) => b.时间 - a.时间);
    return list.slice(0, 100);
}

/* ---------------- 源码索引（给「找源码」工具用） ---------------- */

/** 找源码时跳过的目录名（素材、工具脚本、依赖、隐藏目录） */
const TIAO_GUO_MU = new Set(['node_modules', '素材', '资源', '工具', '参考图', '.git', '.workbuddy', '用户数据', '自定义世界书', '数据信息', '万界仓库', '储存的会话']);
const YUAN_MA_HOU_ZHUI = /\.(js|mjs|cjs|css|json|md)$/i;
const ZUI_DUO_WEN_JIAN = 500;
const DAN_WEN_JIAN_ZI = 200000;

/**
 * 列出扩展目录下的文本源码（相对路径 + 内容），最多 500 个文件、单文件截到 20 万字。
 * 顺序：插件本体 优先，其次 服务端插件，最后其它。
 */
export function shouJiYuanMa(kuoZhan) {
    if (!kuoZhan) return [];
    const out = [];
    const zou = (dir, qian) => {
        if (out.length >= ZUI_DUO_WEN_JIAN) return;
        let dirents;
        try {
            dirents = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
            return;
        }
        dirents.sort((a, b) => a.name.localeCompare(b.name));
        for (const d of dirents) {
            if (out.length >= ZUI_DUO_WEN_JIAN) break;
            const rel = qian ? qian + '/' + d.name : d.name;
            if (d.isDirectory()) {
                if (TIAO_GUO_MU.has(d.name) || d.name.startsWith('.')) continue;
                zou(path.join(dir, d.name), rel);
            } else if (d.isFile() && YUAN_MA_HOU_ZHUI.test(d.name)) {
                try {
                    const buf = fs.readFileSync(path.join(dir, d.name));
                    if (buf.length > 600000) continue; // 大文件（多为数据）不搜
                    let text = buf.toString('utf8');
                    if (text.length > DAN_WEN_JIAN_ZI) text = text.slice(0, DAN_WEN_JIAN_ZI) + '…';
                    out.push({ 路径: rel, 内容: text, 字节: buf.length });
                } catch {
                    /* 读不了跳过 */
                }
            }
        }
    };
    zou(kuoZhan, '');
    // 跟目录按字母排会把「服务端插件」排到「插件本体」前面，再排一次：插件本体 在前，服务端插件 其次
    const pai = (x) => (x.startsWith('插件本体') ? 0 : x.startsWith('服务端插件') ? 1 : 2);
    out.sort((a, b) => pai(a.路径) - pai(b.路径));
    return out;
}

/* ---------------- 路由（/agent/*） ---------------- */

/**
 * 处理一次智能体请求（纯逻辑：不碰 express，方便单测）。
 * @param {object} opts { fangFa, lu, canShu, shuJu, kuoZhan }
 */
export async function chuLiZhiNengTi({ fangFa = 'GET', lu = '/', canShu = {}, shuJu = {}, kuoZhan } = {}) {
    const fang = String(fangFa || 'GET').toUpperCase();
    const luJing = String(lu || '/');
    if (!kuoZhan) return cuoTi(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');

    try {
        if (luJing === '/plans' && fang === 'GET') {
            const bian = (x) => ({ 名称: x.名称, 模型: x.模型, 网址: x.网址, 类型: x.类型 });
            return okTi({
                yuyan: saoFangAn(kuoZhan, 'yuyan').map(bian),
                huitu: saoFangAn(kuoZhan, 'huitu').map(bian),
            });
        }
        if (luJing === '/chat' && fang === 'POST') {
            const r = await duiHua({
                kuoZhan,
                库: 'yuyan',
                方案: shuJu?.方案,
                messages: shuJu?.messages,
                tools: shuJu?.tools,
                温度: shuJu?.温度,
                思考: shuJu?.思考,
            });
            return okTi(r);
        }
        if (luJing === '/image' && fang === 'POST') {
            const r = await shengTu({
                kuoZhan,
                库: 'huitu',
                方案: shuJu?.方案,
                提示词: shuJu?.提示词,
                数量: shuJu?.数量,
                尺寸: shuJu?.尺寸,
                前缀: shuJu?.前缀,
            });
            return okTi(r);
        }
        if (luJing === '/source' && fang === 'GET') {
            const list = shouJiYuanMa(kuoZhan);
            return okTi({ 文件: list.map((x) => ({ 路径: x.路径, 内容: x.内容 })), 数量: list.length });
        }
        if (luJing === '/images' && fang === 'GET') {
            return okTi({ 图片: lieChuTu(kuoZhan, canShu?.prefix || '') });
        }
        return cuoTi(404, `智能体接口不存在：${fang} ${luJing}`);
    } catch (err) {
        return cuoTi(400, String(err?.message || err));
    }
}

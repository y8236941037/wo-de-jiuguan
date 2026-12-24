/**
 * HuiTuQingQiu.js — 绘图 API 请求（纯逻辑，不碰界面）
 * 位置：插件本体/主面板/设置面板/API设置面板/绘图API设置/脚本/
 *
 * 三种类型：
 *   local    本地绘图（SD WebUI / 本地 OpenAI 兼容网关）
 *   relay    中转站（OpenAI 兼容 /v1/images/generations，如 az.aizlapi.com）
 *   official 官方（OpenAI https://api.openai.com/v1）
 *
 * 导出：
 *   LEI_XING                         类型 id → 中文名
 *   huoQuHuiTuMoXing({...})          拉模型列表 → string[]
 *   shengTu({...})                   生成图片 → { tuUrl, moShi, yuanWen }
 *   ceShiHuiTu({...})                测试绘图（发一张小图）
 *
 * 以后聊天里真正要生图，也直接 import 这个模块，不要依赖面板 DOM。
 */

/** 类型 id → 中文名（档案里的「类型:」字段用这里的中文名） */
export const LEI_XING = {
    local: '本地绘图',
    relay: '中转站',
    official: '官方',
};

/** 中文名 → 类型 id */
export function leiXingId(ming) {
    for (const [id, m] of Object.entries(LEI_XING)) {
        if (m === ming) return id;
    }
    return '';
}

const GUAN_FANG_WANG_ZHI = 'https://api.openai.com/v1';

/* ---------------- 模型列表 ---------------- */

/**
 * 拉取模型列表（按类型试不同候选地址）
 * @returns {Promise<string[]>}
 */
export async function huoQuHuiTuMoXing({ leiXing = 'relay', wangZhi = '', miYao = '' } = {}) {
    const base = chongZhengWangZhi(leiXing, wangZhi);
    if (!base) throw new Error('请先填写网址');

    const lianJieLieBiao = shengChengModelsLianJieLieBiao(leiXing, base);
    let zuihouCuo = null;

    for (const lianJie of lianJieLieBiao) {
        try {
            const tou = { Accept: 'application/json' };
            if (miYao) tou.Authorization = 'Bearer ' + miYao;

            const res = await fetch(lianJie, { method: 'GET', headers: tou, cache: 'no-store' });
            const raw = await res.text();
            if (!res.ok) {
                // 404 / 405：这个地址没有该接口，换下一个候选
                if (res.status === 404 || res.status === 405) {
                    throw Object.assign(new Error('HTTP ' + res.status), { huanXiaYiGe: true });
                }
                const tiShi =
                    res.status === 401 || res.status === 403
                        ? '（密钥无效或没有权限）'
                        : res.status === 429
                          ? '（请求太频繁或额度不足）'
                          : '';
                throw new Error(`HTTP ${res.status}${tiShi}：${raw.replace(/\s+/g, ' ').slice(0, 100)}`);
            }

            let shuJu;
            try {
                shuJu = JSON.parse(raw);
            } catch {
                throw new Error('返回的不是 JSON（可能是拦截页/错误页）：' + raw.replace(/\s+/g, ' ').slice(0, 80));
            }

            const names = jieXiMoXingLieBiao(shuJu);
            if (!names.length) throw new Error('模型列表是空的');
            return [...new Set(names)].sort((a, b) => a.localeCompare(b));
        } catch (err) {
            zuihouCuo = err;
            if (err?.huanXiaYiGe) continue;
            // 有明确响应（密钥错误等）就不再试别的候选
            if (/^HTTP \d|返回的不是 JSON|模型列表是空的/.test(String(err?.message || ''))) throw err;
        }
    }

    throw zuihouCuo || new Error('拉取模型列表失败');
}

/** 拉模型列表的候选地址（按类型不同） */
function shengChengModelsLianJieLieBiao(leiXing, base) {
    const jieWei = [/\/v\d+(?:beta\d*)?$/i.test(base), /\/api$/i.test(base)].some(Boolean);
    if (jieWei) {
        // 已经是 …/v1 之类的结尾：只试 /models
        return [base + '/models'];
    }
    if (leiXing === 'local') {
        return [base + '/sdapi/v1/sd-models', base + '/v1/models', base + '/models'];
    }
    return [base + '/v1/models', base + '/models'];
}

/** 解析模型列表 JSON（OpenAI / Ollama / SD WebUI 都兼容） */
function jieXiMoXingLieBiao(shuJu) {
    let data = shuJu?.data;
    if (!Array.isArray(data)) data = shuJu?.models; // 兼容 Ollama
    if (!Array.isArray(data) && Array.isArray(shuJu)) data = shuJu;
    if (!Array.isArray(data)) throw new Error('返回里没有模型列表（缺少 data / models 字段）');

    return data
        .map((x) => (x && (x.model_name ?? x.title ?? x.id ?? x.name ?? x.model)) || '')
        .filter(Boolean)
        .map(String);
}

/* ---------------- 测试绘图 / 生成图片 ---------------- */

/**
 * 测试绘图：发一张图，确认网址 / 密钥 / 模型能用
 * @returns {Promise<{tuUrl:string, moShi:string, yuanWen:any}>}
 */
export function ceShiHuiTu({ leiXing = 'relay', wangZhi = '', miYao = '', moXing = '' } = {}) {
    return shengTu({
        leiXing,
        wangZhi,
        miYao,
        moXing,
        tiShiCi: '一只坐在窗台上的橘猫，水彩风格',
        chiCun: leiXing === 'local' ? '512x512' : '1024x1024',
        shuLiang: 1,
        chaoShiMs: 120000,
    });
}

/**
 * 生成图片
 * @param {{leiXing?:string, wangZhi:string, miYao?:string, moXing?:string,
 *          tiShiCi?:string, chiCun?:string, shuLiang?:number, chaoShiMs?:number}} opt
 * @returns {Promise<{tuUrl:string, moShi:string, yuanWen:any}>}
 */
export async function shengTu({
    leiXing = 'relay',
    wangZhi = '',
    miYao = '',
    moXing = '',
    tiShiCi = '一只坐在窗台上的橘猫，水彩风格',
    chiCun = '1024x1024',
    shuLiang = 1,
    chaoShiMs = 120000,
} = {}) {
    const base = chongZhengWangZhi(leiXing, wangZhi);
    if (!base) throw new Error('请先填写网址');
    if (leiXing === 'official' && !miYao) throw new Error('官方接口必须填写密钥');
    if (leiXing !== 'local' && !moXing) throw new Error('请先填写模型名称');

    const cuoLieBiao = [];

    // ① OpenAI 兼容：{base}/images/generations
    for (const lianJie of shengChengImagesLianJieLieBiao(base)) {
        try {
            const jieGuo = await faQiOpenAiShengTu(lianJie, { miYao, moXing, tiShiCi, chiCun, shuLiang, chaoShiMs });
            return { ...jieGuo, moShi: 'openai' };
        } catch (err) {
            cuoLieBiao.push(err);
            // 404 / 405：这个地址不对，换下一个；其他错误（密钥/参数）直接抛出
            if (!err?.huanXiaYiGe) throw err;
        }
    }

    // ② 本地再试 SD WebUI：{base}/sdapi/v1/txt2img
    if (leiXing === 'local') {
        try {
            const jieGuo = await faQiSdWebUiShengTu(sdTxt2ImgLianJie(base), {
                miYao,
                moXing,
                tiShiCi,
                chiCun,
                shuLiang,
                chaoShiMs,
            });
            return { ...jieGuo, moShi: 'sdwebui' };
        } catch (err) {
            cuoLieBiao.push(err);
        }
    }

    const zuihou = cuoLieBiao[cuoLieBiao.length - 1];
    throw new Error(cuoWenZi(zuihou));
}

/** OpenAI 兼容生图 */
async function faQiOpenAiShengTu(lianJie, { miYao, moXing, tiShiCi, chiCun, shuLiang, chaoShiMs }) {
    const tou = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (miYao) tou.Authorization = 'Bearer ' + miYao;

    const body = { prompt: tiShiCi, n: shuLiang, size: chiCun };
    if (moXing) body.model = moXing;

    const { shuJu, raw } = await qingQiuJson(lianJie, { method: 'POST', headers: tou, body: JSON.stringify(body) }, chaoShiMs);
    const tuUrl = jieXiShengTuJieGuo(shuJu);
    if (!tuUrl) throw new Error('接口没有返回图片（' + raw.slice(0, 120) + '）');
    return { tuUrl, yuanWen: shuJu };
}

/** SD WebUI 生图（本地） */
async function faQiSdWebUiShengTu(lianJie, { miYao, tiShiCi, chiCun, shuLiang, chaoShiMs }) {
    const [w, h] = String(chiCun).split('x').map((n) => parseInt(n, 10));
    const width = Number.isFinite(w) && w > 0 ? Math.min(w, 1024) : 512;
    const height = Number.isFinite(h) && h > 0 ? Math.min(h, 1024) : 512;

    const tou = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (miYao) tou.Authorization = 'Bearer ' + miYao;

    const body = {
        prompt: tiShiCi,
        steps: 20,
        width,
        height,
        batch_size: Math.max(1, Math.min(4, shuLiang || 1)),
        sampler_name: 'Euler a',
    };

    const { shuJu, raw } = await qingQiuJson(lianJie, { method: 'POST', headers: tou, body: JSON.stringify(body) }, chaoShiMs);
    const tuUrl = jieXiShengTuJieGuo(shuJu);
    if (!tuUrl) throw new Error('SD WebUI 没有返回图片（' + raw.slice(0, 120) + '）');
    return { tuUrl, yuanWen: shuJu };
}

/** 统一请求：处理超时、非 2xx、非 JSON */
async function qingQiuJson(lianJie, options, chaoShiMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), chaoShiMs || 120000);
    let res;
    try {
        res = await fetch(lianJie, { ...options, signal: ctrl.signal, cache: 'no-store' });
    } catch (err) {
        if (err?.name === 'AbortError') {
            throw new Error(`请求超时（超过 ${Math.round((chaoShiMs || 120000) / 1000)} 秒）`);
        }
        throw err;
    } finally {
        clearTimeout(timer);
    }

    const raw = await res.text();
    if (!res.ok) {
        const msg = `HTTP ${res.status}：${raw.replace(/\s+/g, ' ').slice(0, 140)}`;
        // 404 / 405：路径不对，让上层换候选地址
        const huan = res.status === 404 || res.status === 405;
        throw Object.assign(new Error(msg), { huanXiaYiGe: huan });
    }

    let shuJu;
    try {
        shuJu = JSON.parse(raw);
    } catch {
        throw new Error('返回的不是 JSON（可能是拦截页/错误页）：' + raw.replace(/\s+/g, ' ').slice(0, 80));
    }
    return { shuJu, raw };
}

/** 从各种返回格式里抠出图片地址（dataURL 或 http 链接） */
function jieXiShengTuJieGuo(shuJu) {
    // OpenAI: { data: [{ b64_json }] } 或 { data: [{ url }] }
    if (Array.isArray(shuJu?.data) && shuJu.data.length) {
        const x = shuJu.data[0];
        const b64 = x?.b64_json || x?.base64 || x?.image;
        if (b64) return b64ToTuUrl(b64);
        if (x?.url) return String(x.url);
    }
    // SD WebUI: { images: ["base64…"] }
    if (Array.isArray(shuJu?.images) && shuJu.images.length) {
        const img = shuJu.images[0];
        if (img) return b64ToTuUrl(img);
    }
    // 单个字段
    const dan = shuJu?.image || shuJu?.b64_json || shuJu?.url;
    if (dan) return /^https?:\/\//i.test(dan) ? String(dan) : b64ToTuUrl(dan);
    return '';
}

function b64ToTuUrl(b64) {
    const s = String(b64 || '').trim();
    if (!s) return '';
    if (s.startsWith('data:')) return s;
    if (/^https?:\/\//i.test(s)) return s;
    // 简单判断图片格式：iVBOR = png，/9j/ = jpeg，UklGR = webp
    let mime = 'image/png';
    if (s.startsWith('/9j/')) mime = 'image/jpeg';
    else if (s.startsWith('UklGR')) mime = 'image/webp';
    return `data:${mime};base64,${s}`;
}

/* ---------------- 网址整理 ---------------- */

/** 网址整理：官方留空用默认；去掉末尾斜杠 */
function chongZhengWangZhi(leiXing, wangZhi) {
    let base = String(wangZhi || '').trim().replace(/\/+$/, '');
    if (!base && leiXing === 'official') base = GUAN_FANG_WANG_ZHI;
    return base;
}

/** OpenAI 兼容生图地址候选 */
function shengChengImagesLianJieLieBiao(base) {
    let b = base.replace(/\/images\/generations$/i, '');
    if (/\/v\d+(?:beta\d*)?$/i.test(b)) return [b + '/images/generations'];
    return [b + '/v1/images/generations', b + '/images/generations'];
}

function sdTxt2ImgLianJie(base) {
    return base.replace(/\/sdapi\/v1\/txt2img$/i, '') + '/sdapi/v1/txt2img';
}

/** 网络错误翻译成人话 */
function cuoWenZi(err) {
    const msg = String(err?.message || err || '未知错误');
    if (/failed to fetch|networkerror|load failed|network request failed|err_/i.test(msg)) {
        return '网络请求失败（浏览器直连被拦：跨域限制 / 网址不通 / 代理没开）';
    }
    return msg;
}

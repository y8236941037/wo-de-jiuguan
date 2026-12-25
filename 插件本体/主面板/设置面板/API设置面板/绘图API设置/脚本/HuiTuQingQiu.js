/**
 * HuiTuQingQiu.js — 绘图 API 请求（纯逻辑，不碰界面）
 * 位置：插件本体/主面板/设置面板/API设置面板/绘图API设置/脚本/
 *
 * 三种类型：
 *   local    本地绘图（再分三种后端：ComfyUI / SD WebUI / 其他=OpenAI 兼容网关）
 *   relay    中转站（OpenAI 兼容 /v1/images/generations，如 az.aizlapi.com）
 *   official 官方（OpenAI https://api.openai.com/v1）
 *
 * 导出：
 *   LEI_XING                         类型 id → 中文名
 *   leiXingId(中文名)                中文名 → 类型 id
 *   HOU_DUAN                         本地绘图后端 id → 中文名（ComfyUI / SD WebUI / 其他）
 *   houDuanId(中文名或id)             → 后端 id
 *   huoQuHuiTuMoXing({...})          拉模型列表 → string[]
 *   huoQuComfyUiJieDianKeXuan({...}) 拉 ComfyUI 各节点（Checkpoint/VAE/CLIP…）可选模型
 *   jianCeComfyUi({...})             检测正在运行的 ComfyUI 网址（/system_stats）
 *   lieChuComfyUiGongZuoLiu({...})   列出 ComfyUI 最近执行 / 已保存的工作流（检测用）
 *   duQuComfyUiGongZuoLiuWenJian({...})  读已保存的工作流文件内容
 *   huoQuComfyUiObjectInfo({...})    拉 ComfyUI 整份节点定义（/object_info）
 *   shengTu({...})                   生成图片 → { tuUrl, moShi, yuanWen }
 *   ceShiHuiTu({...})                测试绘图（发一张小图）
 *
 * 以后聊天里真正要生图，也直接 import 这个模块，不要依赖面板 DOM。
 */
import { faSong } from '../../../../../公共/脚本/KaiFaRiZhi.js';
import { tianChongGongZuoLiu } from './GongZuoLiu.js';

/** 类型 id → 中文名（档案里的「类型:」字段用这里的中文名） */
export const LEI_XING = {
    local: '本地绘图',
    relay: '中转站',
    official: '官方',
};

/** 本地绘图的后端 id → 中文名（档案里的「后端:」字段用这里的中文名） */
export const HOU_DUAN = {
    comfyui: 'ComfyUI',
    sdwebui: 'SD WebUI',
    other: '其他',
};

/** 中文名 → 类型 id */
export function leiXingId(ming) {
    for (const [id, m] of Object.entries(LEI_XING)) {
        if (m === ming) return id;
    }
    return '';
}

/** 中文名（或本身就是 id）→ 后端 id；认不出返回 '' */
export function houDuanId(ming) {
    const s = String(ming || '').trim();
    if (HOU_DUAN[s]) return s;
    for (const [id, m] of Object.entries(HOU_DUAN)) {
        if (m === s) return id;
    }
    return '';
}

const GUAN_FANG_WANG_ZHI = 'https://api.openai.com/v1';

/* ---------------- 模型列表 ---------------- */

/**
 * 拉取模型列表（按类型 / 本地后端试不同候选地址）
 * @returns {Promise<string[]>}
 */
export async function huoQuHuiTuMoXing({ leiXing = 'relay', houDuan = '', wangZhi = '', miYao = '' } = {}) {
    const base = chongZhengWangZhi(leiXing, wangZhi);
    if (!base) throw new Error('请先填写网址');

    // ComfyUI：模型列表从 /object_info 里抠 checkpoint 列表，格式和 OpenAI / SD WebUI 都不一样
    if (houDuan === 'comfyui') return huoQuComfyUiMoXing(base);

    const lianJieLieBiao = shengChengModelsLianJieLieBiao(leiXing, base, houDuan);
    let zuihouCuo = null;

    for (const lianJie of lianJieLieBiao) {
        try {
            const tou = { Accept: 'application/json' };
            if (miYao) tou.Authorization = 'Bearer ' + miYao;

            const res = await faSong('绘图API', lianJie, { method: 'GET', headers: tou, cache: 'no-store' });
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

/** 拉模型列表的候选地址（按类型 / 本地后端不同） */
function shengChengModelsLianJieLieBiao(leiXing, base, houDuan = '') {
    const jieWei = [/\/v\d+(?:beta\d*)?$/i.test(base), /\/api$/i.test(base)].some(Boolean);
    if (jieWei) {
        // 已经是 …/v1 之类的结尾：只试 /models
        return [base + '/models'];
    }
    if (houDuan === 'sdwebui') return [base + '/sdapi/v1/sd-models'];
    if (houDuan === 'other') return [base + '/v1/models', base + '/models'];
    if (leiXing === 'local') {
        return [base + '/sdapi/v1/sd-models', base + '/v1/models', base + '/models'];
    }
    return [base + '/v1/models', base + '/models'];
}

/** ComfyUI 拉 checkpoint 列表（/object_info/CheckpointLoaderSimple） */
async function huoQuComfyUiMoXing(base) {
    const houXuan = [
        base + '/object_info/CheckpointLoaderSimple',
        base + '/object_info/CheckpointLoader',
        base + '/object_info',
    ];
    let zuihouCuo = null;

    for (const lianJie of houXuan) {
        try {
            const res = await faSong('绘图API', lianJie, { method: 'GET', headers: { Accept: 'application/json' }, cache: 'no-store' });
            const raw = await res.text();
            if (!res.ok) {
                const huan = res.status === 404 || res.status === 405;
                throw Object.assign(new Error(`HTTP ${res.status}：${raw.replace(/\s+/g, ' ').slice(0, 100)}`), {
                    huanXiaYiGe: huan,
                });
            }
            let shuJu;
            try {
                shuJu = JSON.parse(raw);
            } catch {
                throw new Error('返回的不是 JSON（可能是拦截页/错误页）：' + raw.replace(/\s+/g, ' ').slice(0, 80));
            }
            const names = jieXiComfyUiMoXing(shuJu);
            if (!names.length) throw new Error('ComfyUI 没有可用的 checkpoint 模型');
            return [...new Set(names)].sort((a, b) => a.localeCompare(b));
        } catch (err) {
            zuihouCuo = err;
            if (err?.huanXiaYiGe) continue;
            throw err;
        }
    }
    throw zuihouCuo || new Error('拉取 ComfyUI 模型列表失败');
}

/** 从 ComfyUI 的 object_info 返回里抠 ckpt_name 列表 */
function jieXiComfyUiMoXing(shuJu) {
    // /object_info/CheckpointLoaderSimple → { CheckpointLoaderSimple: { input: { required: { ckpt_name: [ [..], {} ] } } } }
    // /object_info → { 一堆节点: {...}, CheckpointLoaderSimple: {...} }
    const jieDian =
        shuJu?.CheckpointLoaderSimple ||
        shuJu?.CheckpointLoader ||
        Object.values(shuJu || {}).find((v) => v?.input?.required?.ckpt_name);
    const yuan = jieDian?.input?.required?.ckpt_name;
    const lie = Array.isArray(yuan) && Array.isArray(yuan[0]) ? yuan[0] : Array.isArray(yuan) ? yuan : [];
    return lie.filter((x) => typeof x === 'string');
}

/**
 * 拉取 ComfyUI 工作流里可调整节点（Checkpoint / VAE / CLIP / LoRA …）的可选模型
 * 先按节点类型请求 /object_info/<class_type>，拿不到再退到整份 /object_info（只拉一次）
 * @param {{wangZhi:string, jieDian:Array<{classType:string, input:string}>}} opt
 * @returns {Promise<Object<string, Object<string, string[]>>>}  { 节点类型: { 输入名: [可选值…] } }
 */
export async function huoQuComfyUiJieDianKeXuan({ wangZhi = '', jieDian = [] } = {}) {
    const base = chongZhengWangZhi('local', wangZhi);
    if (!base) throw new Error('请先填写网址');

    const jieGuo = {};
    const leiXingLie = [...new Set(jieDian.map((x) => x?.classType).filter(Boolean))];
    if (!leiXingLie.length) return jieGuo;

    let quanBu = null;
    let quanBuCuo = null;

    for (const ct of leiXingLie) {
        let obj = null;
        try {
            const res = await faSong('绘图API', base + '/object_info/' + encodeURIComponent(ct), {
                method: 'GET',
                headers: { Accept: 'application/json' },
                cache: 'no-store',
            });
            if (res.ok) {
                const raw = await res.text();
                try {
                    obj = JSON.parse(raw);
                } catch {
                    obj = null;
                }
            }
        } catch (err) {
            // 网络错误（跨域 / 网址不通）直接抛
            throw err;
        }

        if (!obj) {
            // 单个节点类型拿不到（旧版 ComfyUI 没这个接口）→ 退到整份 /object_info
            if (quanBu === null && !quanBuCuo) {
                try {
                    const res = await faSong('绘图API', base + '/object_info', {
                        method: 'GET',
                        headers: { Accept: 'application/json' },
                        cache: 'no-store',
                    });
                    const raw = await res.text();
                    if (!res.ok) throw new Error(`HTTP ${res.status}：${raw.replace(/\s+/g, ' ').slice(0, 100)}`);
                    try {
                        quanBu = JSON.parse(raw);
                    } catch {
                        throw new Error('返回的不是 JSON（可能是拦截页/错误页）：' + raw.replace(/\s+/g, ' ').slice(0, 80));
                    }
                } catch (err) {
                    quanBuCuo = err;
                }
            }
            if (quanBuCuo) throw quanBuCuo;
            obj = quanBu;
        }

        const info = obj?.[ct];
        const input = { ...(info?.input?.required || {}), ...(info?.input?.optional || {}) };
        const map = {};
        for (const [key, val] of Object.entries(input)) {
            // 常见格式：[[ "a.safetensors", … ], {…}]；新版 ComfyUI：["COMBO", { options: […] }]
            let lie = [];
            if (Array.isArray(val)) {
                if (Array.isArray(val[0])) lie = val[0];
                else if (val[0] === 'COMBO' && Array.isArray(val[1]?.options)) lie = val[1].options;
            }
            lie = lie.filter((x) => typeof x === 'string');
            if (lie.length) map[key] = lie;
        }
        jieGuo[ct] = map;
    }
    return jieGuo;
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
 * 测试绘图：发一张图，确认网址 / 密钥 / 模型 / 工作流能用
 * @returns {Promise<{tuUrl:string, moShi:string, yuanWen:any}>}
 */
export function ceShiHuiTu({
    leiXing = 'relay',
    houDuan = '',
    wangZhi = '',
    miYao = '',
    moXing = '',
    gongZuoLiu = null,
    jieDianTiaoZheng = null,
    chiCun = '',
} = {}) {
    return shengTu({
        leiXing,
        houDuan,
        wangZhi,
        miYao,
        moXing,
        gongZuoLiu,
        jieDianTiaoZheng,
        tiShiCi: '一只坐在窗台上的橘猫，水彩风格',
        // ComfyUI 不传尺寸就用工作流里原来的尺寸
        chiCun: chiCun || (houDuan === 'comfyui' ? '' : leiXing === 'local' ? '512x512' : '1024x1024'),
        shuLiang: 1,
        chaoShiMs: 120000,
    });
}

/**
 * 生成图片
 * @param {{leiXing?:string, houDuan?:string, wangZhi:string, miYao?:string, moXing?:string,
 *          gongZuoLiu?:object|string, jieDianTiaoZheng?:Object<string, Object<string, string>>,
 *          tiShiCi?:string, chiCun?:string, shuLiang?:number, chaoShiMs?:number}} opt
 *   houDuan：本地绘图的后端（comfyui / sdwebui / other）；不传按老逻辑（先 OpenAI 兼容再 SD WebUI）
 *   gongZuoLiu：ComfyUI 工作流对象（空则用内置默认工作流）
 *   jieDianTiaoZheng：ComfyUI 节点模型调整 { 节点id: { 输入名: 值 } }
 *   chiCun：ComfyUI 留空 = 用工作流原来的尺寸；其他接口默认 512x512（本地）/ 1024x1024
 * @returns {Promise<{tuUrl:string, moShi:string, yuanWen:any}>}
 */
export async function shengTu({
    leiXing = 'relay',
    houDuan = '',
    wangZhi = '',
    miYao = '',
    moXing = '',
    gongZuoLiu = null,
    jieDianTiaoZheng = null,
    tiShiCi = '一只坐在窗台上的橘猫，水彩风格',
    chiCun = '',
    shuLiang = 1,
    chaoShiMs = 120000,
} = {}) {
    const base = chongZhengWangZhi(leiXing, wangZhi);
    if (!base) throw new Error('请先填写网址');
    if (leiXing === 'official' && !miYao) throw new Error('官方接口必须填写密钥');
    if (leiXing !== 'local' && !moXing) throw new Error('请先填写模型名称');

    // ComfyUI：走 /prompt → 轮询 /history → /view 取图
    if (houDuan === 'comfyui') {
        try {
            const jieGuo = await faQiComfyUiShengTu(base, {
                moXing,
                gongZuoLiu,
                jieDianTiaoZheng,
                tiShiCi,
                chiCun,
                shuLiang,
                chaoShiMs,
            });
            return { ...jieGuo, moShi: 'comfyui' };
        } catch (err) {
            throw new Error(cuoWenZi(err));
        }
    }

    const chiCunYong = chiCun || (leiXing === 'local' ? '512x512' : '1024x1024');

    // SD WebUI：只走 /sdapi/v1/txt2img
    if (houDuan === 'sdwebui') {
        try {
            const jieGuo = await faQiSdWebUiShengTu(sdTxt2ImgLianJie(base), {
                miYao,
                moXing,
                tiShiCi,
                chiCun: chiCunYong,
                shuLiang,
                chaoShiMs,
            });
            return { ...jieGuo, moShi: 'sdwebui' };
        } catch (err) {
            throw new Error(cuoWenZi(err));
        }
    }

    // 其他（本地 OpenAI 兼容网关）：只走 /v1/images/generations
    if (houDuan === 'other') {
        const cuoLieBiao = [];
        for (const lianJie of shengChengImagesLianJieLieBiao(base)) {
            try {
                const jieGuo = await faQiOpenAiShengTu(lianJie, {
                    miYao,
                    moXing,
                    tiShiCi,
                    chiCun: chiCunYong,
                    shuLiang,
                    chaoShiMs,
                });
                return { ...jieGuo, moShi: 'openai' };
            } catch (err) {
                cuoLieBiao.push(err);
                if (!err?.huanXiaYiGe) throw err;
            }
        }
        throw new Error(cuoWenZi(cuoLieBiao[cuoLieBiao.length - 1]));
    }

    const cuoLieBiao = [];

    // ① OpenAI 兼容：{base}/images/generations
    for (const lianJie of shengChengImagesLianJieLieBiao(base)) {
        try {
            const jieGuo = await faQiOpenAiShengTu(lianJie, {
                miYao,
                moXing,
                tiShiCi,
                chiCun: chiCunYong,
                shuLiang,
                chaoShiMs,
            });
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
                chiCun: chiCunYong,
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

/* ---------------- ComfyUI 生图 ---------------- */

/**
 * ComfyUI：POST /prompt 提交工作流 → 轮询 /history/{prompt_id} → 拼 /view 图片地址
 */
async function faQiComfyUiShengTu(base, { moXing, gongZuoLiu, jieDianTiaoZheng, tiShiCi, chiCun, shuLiang, chaoShiMs }) {
    const wf = tianChongGongZuoLiu(gongZuoLiu, { moXing, tiShiCi, chiCun, shuLiang, jieDianTiaoZheng });
    const clientId = 'wdjg-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    const tou = { 'Content-Type': 'application/json', Accept: 'application/json' };

    const { shuJu } = await qingQiuJson(
        base + '/prompt',
        { method: 'POST', headers: tou, body: JSON.stringify({ prompt: wf, client_id: clientId }) },
        Math.min(chaoShiMs || 120000, 60000)
    );
    if (shuJu?.node_errors && Object.keys(shuJu.node_errors).length) {
        const diYi = Object.values(shuJu.node_errors)[0];
        const cuo = diYi?.errors?.[0]?.message || diYi?.errors?.[0]?.details || '节点报错';
        throw new Error('ComfyUI 工作流节点报错：' + cuo);
    }
    const promptId = shuJu?.prompt_id;
    if (!promptId) throw new Error('ComfyUI 没有返回 prompt_id（' + JSON.stringify(shuJu || {}).slice(0, 120) + '）');

    const lishi = await dengDaiComfyUi(base, promptId, chaoShiMs || 120000);
    const tuUrl = quComfyUiTuUrl(lishi, base);
    if (!tuUrl) throw new Error('ComfyUI 没有返回图片（检查工作流里有没有 SaveImage 节点）');
    return { tuUrl, yuanWen: lishi };
}

/** 轮询 /history/{promptId} 直到出结果或超时 */
async function dengDaiComfyUi(base, promptId, chaoShiMs) {
    const jieShu = Date.now() + (chaoShiMs || 120000);
    let cuoCi = 0;

    while (Date.now() < jieShu) {
        await shui((cuoCi === 0 ? 300 : 1000));
        cuoCi++;
        let res;
        try {
            res = await faSong('绘图API', base + '/history/' + encodeURIComponent(promptId), {
                headers: { Accept: 'application/json' },
                cache: 'no-store',
            });
        } catch {
            continue; // 偶尔一次网络抖动，下一轮再查
        }
        if (!res.ok) continue;
        let shuJu;
        try {
            shuJu = JSON.parse(await res.text());
        } catch {
            continue;
        }
        const jieGuo = shuJu?.[promptId];
        if (!jieGuo) continue; // 还在排队 / 生成中

        const zhuangTai = jieGuo.status?.status_str;
        if (zhuangTai === 'error') {
            const cuo = (jieGuo.status?.messages || [])
                .map((x) => (Array.isArray(x) && x[1]?.message) || '')
                .filter(Boolean)
                .join('；');
            throw new Error('ComfyUI 执行失败' + (cuo ? '：' + cuo : ''));
        }
        if (jieGuo.outputs && Object.keys(jieGuo.outputs).length) return jieGuo;
        if (zhuangTai === 'success') return jieGuo; // 成功但没有输出节点
    }
    throw new Error(`ComfyUI 生成超时（超过 ${Math.round((chaoShiMs || 120000) / 1000)} 秒）`);
}

/** 从 history 的 outputs 里取第一张图，拼成 /view 地址 */
function quComfyUiTuUrl(lishi, base) {
    const outputs = lishi?.outputs || {};
    for (const jieDian of Object.values(outputs)) {
        const imgs = jieDian?.images;
        if (!Array.isArray(imgs) || !imgs.length) continue;
        const img = imgs[0];
        if (!img?.filename) continue;
        const cs = new URLSearchParams();
        cs.set('filename', img.filename);
        cs.set('subfolder', img.subfolder || '');
        cs.set('type', img.type || 'output');
        return base + '/view?' + cs.toString();
    }
    return '';
}

function shui(ms) {
    return new Promise((r) => setTimeout(r, ms));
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
async function faQiSdWebUiShengTu(lianJie, { miYao, moXing, tiShiCi, chiCun, shuLiang, chaoShiMs }) {
    const [w, h] = String(chiCun).split('x').map((n) => parseInt(n, 10));
    const width = Number.isFinite(w) && w > 0 ? Math.min(w, 1024) : 512;
    const height = Number.isFinite(h) && h > 0 ? Math.min(h, 1024) : 512;

    const tou = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (miYao) tou.Authorization = 'Bearer ' + miYao;

    // 选了模型：先切 SD WebUI 当前 checkpoint（接口不支持也不影响生图）
    if (moXing) {
        const base = lianJie.replace(/\/sdapi\/v1\/txt2img$/i, '');
        try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 5000);
            try {
                await faSong('绘图API', base + '/sdapi/v1/options', {
                    method: 'POST',
                    headers: tou,
                    body: JSON.stringify({ sd_model_checkpoint: moXing }),
                    signal: ctrl.signal,
                    cache: 'no-store',
                });
            } finally {
                clearTimeout(timer);
            }
        } catch {
            /* 忽略：有些 SD WebUI 关了 options 接口 */
        }
    }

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
        res = await faSong('绘图API', lianJie, { ...options, signal: ctrl.signal, cache: 'no-store' });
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

/* ---------------- ComfyUI 检测（自动识别网址 / 当前工作流） ---------------- */

/** 常见 ComfyUI 地址（检测时尝试；输入框已有地址会排在最前） */
const COMFY_MO_REN_DI_ZHI = [
    'http://127.0.0.1:8188',
    'http://localhost:8188',
    'http://127.0.0.1:8189',
    'http://127.0.0.1:8190',
    'http://127.0.0.1:8191',
];

/** 时间戳（毫秒）→ MM-DD HH:mm */
export function shiJianWen(ts) {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return '';
    const d = new Date(n);
    const p = (x) => String(x).padStart(2, '0');
    return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 探测单个地址：GET /system_stats，确认是 ComfyUI 就返回系统信息 */
async function tanComfyUi(base, chaoShiMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), chaoShiMs);
    try {
        const res = await faSong('绘图API', base + '/system_stats', {
            method: 'GET',
            headers: { Accept: 'application/json' },
            cache: 'no-store',
            signal: ctrl.signal,
        });
        if (!res.ok) return null;
        const shuJu = JSON.parse(await res.text());
        if (!shuJu || typeof shuJu !== 'object' || !shuJu.system || typeof shuJu.system !== 'object') return null;
        return { wangZhi: base, xiTong: shuJu.system, sheBei: Array.isArray(shuJu.devices) ? shuJu.devices : [] };
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

/**
 * 检测正在运行的 ComfyUI：输入框有地址先测它，再并行试常见本机地址
 * @returns {Promise<{wangZhi:string, xiTong:object, sheBei:object[]}>}
 */
export async function jianCeComfyUi({ wangZhi = '', chaoShiMs = 2500 } = {}) {
    const houXuan = [];
    const yi = String(wangZhi || '').trim().replace(/\/+$/, '');
    if (yi) houXuan.push(/^https?:\/\//i.test(yi) ? yi : 'http://' + yi);
    const moRen = COMFY_MO_REN_DI_ZHI.filter((u) => !houXuan.includes(u));

    if (houXuan.length) {
        const r = await tanComfyUi(houXuan[0], chaoShiMs);
        if (r) return r;
    }
    const jieGuo = await Promise.all(moRen.map((u) => tanComfyUi(u, chaoShiMs)));
    const zhong = jieGuo.find(Boolean);
    if (zhong) return zhong;

    throw new Error('未检测到正在运行的 ComfyUI（试过 ' + [...houXuan, ...moRen].join('、') + '），请确认已启动或手动填写网址');
}

/** 从 API 格式工作流里摘一段提示词做名称参考 */
function zhaiTiShiCi(api) {
    for (const node of Object.values(api || {})) {
        if (!node || typeof node !== 'object') continue;
        const t = node.inputs?.text;
        if (typeof t !== 'string') continue;
        const s = t.replace(/\{\{prompt\}\}/g, '').replace(/\s+/g, ' ').trim();
        if (!s || /^(worst quality|low quality|text, watermark|bad anatomy|blurry)/i.test(s)) continue;
        return s.length > 24 ? s.slice(0, 24) + '…' : s;
    }
    return '';
}

/** 列出 workflows 目录下的已保存工作流文件（单用户模式可直接读；多用户模式会失败） */
async function lieChuComfyUiWenJian(base) {
    const lianJie = base + '/userdata?dir=workflows&recurse=true&split=false&full_info=true';
    const { shuJu } = await qingQiuJson(lianJie, { method: 'GET', headers: { Accept: 'application/json' } }, 8000);
    const arr = Array.isArray(shuJu) ? shuJu : Array.isArray(shuJu?.files) ? shuJu.files : [];
    return arr
        .map((f) =>
            typeof f === 'string'
                ? { path: f, modified: 0 }
                : { path: String(f?.path || f?.name || ''), modified: Number(f?.modified) || 0 }
        )
        .filter((f) => f.path);
}

/** 判断 ComfyUI 是否开了多用户模式（/users 返回用户表且没有 default） */
async function shiDuoYongHu(base) {
    try {
        const res = await faSong('绘图API', base + '/users', { headers: { Accept: 'application/json' }, cache: 'no-store' });
        if (!res.ok) return false;
        const j = JSON.parse(await res.text());
        const users = j?.users;
        return !!users && typeof users === 'object' && !Array.isArray(users) && Object.keys(users).length > 0 && !('default' in users);
    } catch {
        return false;
    }
}

/**
 * 列出 ComfyUI 里能拿到的工作流候选：
 *   ① 最近执行（/history，API 格式，跨域可读）—— 最接近「当前正在使用的工作流」
 *   ② 已保存的工作流文件（/userdata?dir=workflows，单用户模式可读；多用户模式浏览器跨域读不到）
 * @returns {Promise<{houXuan:Array<object>, tiShi:string}>}
 *   houXuan 项：
 *     history → { id, laiYuan:'history', ming, tiShiCi, jieDianShu, shiJian, gongZuoLiu }
 *     file    → { id, laiYuan:'file', ming, luJing, shiJian, jieDianShu:0 }
 */
export async function lieChuComfyUiGongZuoLiu({ wangZhi = '', zuiDuo = 12 } = {}) {
    const base = chongZhengWangZhi('local', wangZhi);
    if (!base) throw new Error('请先填写网址');

    const houXuan = [];
    const tiShiLie = [];

    // ① 最近执行
    try {
        const { shuJu } = await qingQiuJson(
            base + '/history?max_items=30',
            { method: 'GET', headers: { Accept: 'application/json' } },
            8000
        );
        const items = Object.entries(shuJu || {})
            .map(([pid, it]) => {
                const p = it?.prompt;
                const api = Array.isArray(p) ? p[2] : null;
                const ts = Number(Array.isArray(p) ? p[3]?.create_time : it?.extra_data?.create_time) || 0;
                return { pid, api, ts, seq: Number(Array.isArray(p) ? p[0] : 0) || 0 };
            })
            .filter((x) => x.api && typeof x.api === 'object' && !Array.isArray(x.api))
            .sort((a, b) => b.ts - a.ts || b.seq - a.seq);

        const yiJian = new Set();
        let n = 0;
        for (const it of items) {
            const jian = JSON.stringify(it.api);
            if (yiJian.has(jian)) continue;
            yiJian.add(jian);
            const jieDianShu = Object.values(it.api).filter((x) => x && typeof x.class_type === 'string').length;
            if (!jieDianShu) continue;
            houXuan.push({
                id: 'history:' + it.pid,
                laiYuan: 'history',
                ming: '最近执行 · ' + (shiJianWen(it.ts) || '未知时间'),
                tiShiCi: zhaiTiShiCi(it.api),
                jieDianShu,
                shiJian: it.ts,
                gongZuoLiu: it.api,
            });
            if (++n >= zuiDuo) break;
        }
    } catch (err) {
        tiShiLie.push('读取最近执行记录失败：' + cuoWenZi(err));
    }

    // ② 已保存的工作流文件
    try {
        const wenJian = await lieChuComfyUiWenJian(base);
        for (const f of wenJian.sort((a, b) => (b.modified || 0) - (a.modified || 0))) {
            if (!/\.json$/i.test(f.path)) continue;
            const ming = f.path.replace(/\.json$/i, '');
            houXuan.push({
                id: 'file:' + f.path,
                laiYuan: 'file',
                ming,
                luJing: f.path,
                shiJian: Number(f.modified) || 0,
                jieDianShu: 0,
            });
        }
    } catch (err) {
        const msg = String(err?.message || err || '');
        if (/HTTP (500|403|401)/i.test(msg) && (await shiDuoYongHu(base))) {
            tiShiLie.push('已保存的工作流读不到（ComfyUI 开了多用户模式，浏览器跨域发不了用户标识），只列出最近执行的工作流');
        } else {
            tiShiLie.push('读取已保存的工作流失败：' + cuoWenZi(err));
        }
    }

    return { houXuan, tiShi: tiShiLie.join('；') };
}

/** 读已保存的工作流文件内容（界面格式或 API 格式的 JSON） */
export async function duQuComfyUiGongZuoLiuWenJian({ wangZhi = '', luJing = '' } = {}) {
    const base = chongZhengWangZhi('local', wangZhi);
    if (!base) throw new Error('请先填写网址');
    const rel = /^workflows\//i.test(luJing) ? luJing : 'workflows/' + String(luJing || '').replace(/^\/+/, '');
    const { shuJu } = await qingQiuJson(
        base + '/userdata/' + encodeURIComponent(rel),
        { method: 'GET', headers: { Accept: 'application/json' } },
        15000
    );
    return shuJu;
}

/** 拉 ComfyUI 整份节点定义（/object_info），界面格式工作流转 API 格式时要用 */
export async function huoQuComfyUiObjectInfo({ wangZhi = '' } = {}) {
    const base = chongZhengWangZhi('local', wangZhi);
    if (!base) throw new Error('请先填写网址');
    const { shuJu } = await qingQiuJson(
        base + '/object_info',
        { method: 'GET', headers: { Accept: 'application/json' } },
        15000
    );
    if (!shuJu || typeof shuJu !== 'object' || Array.isArray(shuJu)) {
        throw new Error('ComfyUI 节点定义格式不对（/object_info）');
    }
    return shuJu;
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

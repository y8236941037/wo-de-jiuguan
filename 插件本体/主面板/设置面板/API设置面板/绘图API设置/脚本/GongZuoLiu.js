/**
 * GongZuoLiu.js — ComfyUI 工作流（纯逻辑，不碰界面）
 * 位置：插件本体/主面板/设置面板/API设置面板/绘图API设置/脚本/
 *
 * ComfyUI 的「Save (API Format)」导出的 JSON：
 *   { "3": { "class_type": "KSampler", "inputs": { ... } }, "4": { ... } }
 * 界面格式（含 nodes / links 数组）不支持 —— 导入时提示改用 API Format 导出。
 *
 * 导出：
 *   MO_REN_GONG_ZUO_LIU              内置默认工作流（文生图，未导入时用）
 *   MO_XING_SHU_RU                   可调整的模型输入名 → 中文标签（ckpt_name / vae_name / clip_name …）
 *   jieXiGongZuoLiu(文本或对象)       校验并解析 → { gongZuoLiu, jieDianShu, tiShiJieDian, moXingJieDian, youZhanWeiFu }
 *   zhaoKeTiaoJieDian(工作流)         找可调整的模型节点 → [{ id, classType, biaoTi, input, biaoQian, zhi }]
 *   quChiCun(工作流)                  读 EmptyLatentImage 的宽高 → { width, height }
 *   quMoXing(工作流, 节点调整)         取主模型名（优先 Checkpoint 的 ckpt_name）
 *   tianChongGongZuoLiu(工作流, {...}) 填入模型 / 提示词 / 尺寸 / 数量 / 节点调整 → 新工作流对象（不改原对象）
 *   xuLieHuaGongZuoLiu(工作流)        压成单行 JSON 字符串（存档案用）
 */

/** 内置默认工作流：CheckpointLoaderSimple → CLIPTextEncode(正/负) → KSampler → VAEDecode → SaveImage */
export const MO_REN_GONG_ZUO_LIU = {
    '3': {
        class_type: 'KSampler',
        inputs: {
            seed: 156680208700286,
            steps: 20,
            cfg: 7,
            sampler_name: 'euler',
            scheduler: 'normal',
            denoise: 1,
            model: ['4', 0],
            positive: ['6', 0],
            negative: ['7', 0],
            latent_image: ['5', 0],
        },
    },
    '4': {
        class_type: 'CheckpointLoaderSimple',
        inputs: { ckpt_name: 'v1-5-pruned-emaonly.ckpt' },
    },
    '5': {
        class_type: 'EmptyLatentImage',
        inputs: { width: 512, height: 512, batch_size: 1 },
    },
    '6': {
        class_type: 'CLIPTextEncode',
        inputs: { text: '{{prompt}}', clip: ['4', 1] },
    },
    '7': {
        class_type: 'CLIPTextEncode',
        inputs: { text: 'text, watermark, low quality', clip: ['4', 1] },
    },
    '8': {
        class_type: 'VAEDecode',
        inputs: { samples: ['3', 0], vae: ['4', 2] },
    },
    '9': {
        class_type: 'SaveImage',
        inputs: { filename_prefix: 'ComfyUI', images: ['8', 0] },
    },
};

/** 可调整的模型输入名 → 中文标签（工作流里这些输入的字符串值就是模型文件名） */
export const MO_XING_SHU_RU = {
    ckpt_name: '检查点',
    vae_name: 'VAE',
    clip_name: 'CLIP',
    clip_name1: 'CLIP 1',
    clip_name2: 'CLIP 2',
    clip_name3: 'CLIP 3',
    clip_vision_name: 'CLIP 视觉',
    lora_name: 'LoRA',
    unet_name: 'UNet',
    control_net_name: 'ControlNet',
    model_name: '模型',
    style_model_name: '风格模型',
    gligen_name: 'GLIGEN',
    hypernetwork_name: '超网络',
    ipadapter_file: 'IPAdapter',
};

/** 是不是模型文件名类的输入（表里有的直接用；表外的 xxx_name / xxx_file 按前缀兜底识别） */
function shiMoXingShuRu(key) {
    if (MO_XING_SHU_RU[key]) return true;
    return /^(ckpt|vae|clip|lora|unet|control_net|upscale_model|style_model|gligen|hypernetwork|clip_vision)(_?(name|file))?\d*$/i.test(
        key
    );
}

/**
 * 解析工作流（文本或对象）
 * 失败抛 Error（中文原因，直接给用户看）
 * @returns {{gongZuoLiu:object, jieDianShu:number, tiShiJieDian:string[], moXingJieDian:string[], youZhanWeiFu:boolean}}
 */
export function jieXiGongZuoLiu(yuan) {
    let obj = yuan;
    if (typeof yuan === 'string') {
        const s = yuan.trim();
        if (!s) throw new Error('工作流内容为空');
        try {
            obj = JSON.parse(s);
        } catch {
            throw new Error('不是合法的 JSON 文件');
        }
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        throw new Error('工作流格式不对（应为 ComfyUI 的 API 格式 JSON）');
    }
    if (Array.isArray(obj.nodes)) {
        throw new Error('这是 ComfyUI 的界面格式：请在 ComfyUI 里用「Save (API Format)」导出 API 格式后再导入');
    }

    const ids = Object.keys(obj).filter(
        (k) => obj[k] && typeof obj[k] === 'object' && typeof obj[k].class_type === 'string'
    );
    if (!ids.length) {
        throw new Error('不是 ComfyUI 的 API 格式工作流（节点缺少 class_type）');
    }

    const gongZuoLiu = {};
    for (const id of ids) gongZuoLiu[id] = obj[id];

    // 提示词节点：优先 CLIPTextEncode，其次任何带 text 字符串输入的节点
    const tiShi = ids.filter((id) => typeof gongZuoLiu[id]?.inputs?.text === 'string');
    const clip = tiShi.filter((id) => /CLIPTextEncode/i.test(gongZuoLiu[id].class_type));
    const tiShiJieDian = clip.length ? clip : tiShi;
    const moXingJieDian = ids.filter((id) => /^CheckpointLoader/i.test(gongZuoLiu[id].class_type));
    const youZhanWeiFu = ids.some((id) => {
        const t = gongZuoLiu[id]?.inputs?.text;
        return typeof t === 'string' && t.includes('{{prompt}}');
    });

    return {
        gongZuoLiu,
        jieDianShu: ids.length,
        tiShiJieDian,
        moXingJieDian,
        youZhanWeiFu,
    };
}

/**
 * 找出工作流里可调整的模型节点（Checkpoint / VAE / CLIP / LoRA / UNet / ControlNet …）
 * 只认字符串值的输入；像 VAEDecode 的 vae: ['4', 2] 是连线，不算。
 * 没传工作流时按内置默认工作流找（#4 CheckpointLoaderSimple）。
 * @returns {Array<{id:string, classType:string, biaoTi:string, input:string, biaoQian:string, zhi:string}>}
 */
export function zhaoKeTiaoJieDian(gongZuoLiu) {
    const wf = gongZuoLiu || MO_REN_GONG_ZUO_LIU;
    const lie = [];
    for (const [id, node] of Object.entries(wf || {})) {
        if (!node || typeof node !== 'object') continue;
        const classType = String(node.class_type || '');
        const inputs = node.inputs || {};
        for (const [key, val] of Object.entries(inputs)) {
            if (typeof val !== 'string') continue;
            if (!shiMoXingShuRu(key)) continue;
            lie.push({
                id,
                classType,
                biaoTi: String(node?._meta?.title || ''),
                input: key,
                biaoQian: MO_XING_SHU_RU[key] || key,
                zhi: val,
            });
        }
    }
    return lie;
}

/** 读工作流里的长宽（EmptyLatentImage 等节点）；没有就按 512×512 */
export function quChiCun(gongZuoLiu) {
    const wf = gongZuoLiu || MO_REN_GONG_ZUO_LIU;
    for (const node of Object.values(wf || {})) {
        if (!node || typeof node !== 'object') continue;
        if (!/^Empty.*LatentImage$/i.test(String(node.class_type || ''))) continue;
        const w = parseInt(node.inputs?.width, 10);
        const h = parseInt(node.inputs?.height, 10);
        if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) return { width: w, height: h };
    }
    return { width: 512, height: 512 };
}

/** 取主模型名（优先 Checkpoint 的 ckpt_name，其次 UNet，再其次第一个模型节点）；可叠加节点调整 */
export function quMoXing(gongZuoLiu, jieDianTiaoZheng = null) {
    const lie = zhaoKeTiaoJieDian(gongZuoLiu);
    if (!lie.length) return '';
    const zhi = (j) => {
        const gai = jieDianTiaoZheng?.[j.id]?.[j.input];
        return typeof gai === 'string' && gai ? gai : j.zhi;
    };
    const ckpt = lie.find((j) => j.input === 'ckpt_name');
    if (ckpt) return zhi(ckpt);
    const unet = lie.find((j) => j.input === 'unet_name');
    if (unet) return zhi(unet);
    return zhi(lie[0]);
}

/**
 * 把模型 / 提示词 / 尺寸 / 数量 / 节点调整填进工作流（深拷贝，不改原对象）
 * @param {object} gongZuoLiu  工作流对象（空则用内置默认）
 * @param {{moXing?:string, tiShiCi?:string, chiCun?:string, shuLiang?:number,
 *          jieDianTiaoZheng?:Object<string, Object<string, string>>}} opt
 *   tiShiCi 为空时不动提示词（保住 {{prompt}} 占位符，方便「只调节点不生成」时物化工作流）
 *   chiCun 为空或非法时不动工作流原来的尺寸
 *   jieDianTiaoZheng：{ 节点id: { 输入名: 值 } }，最后应用，优先级最高
 */
export function tianChongGongZuoLiu(
    gongZuoLiu,
    { moXing = '', tiShiCi = '', chiCun = '', shuLiang = 1, jieDianTiaoZheng = null } = {}
) {
    const wf = JSON.parse(JSON.stringify(gongZuoLiu || MO_REN_GONG_ZUO_LIU));
    const ids = Object.keys(wf);

    // ① 提示词：先替换 {{prompt}} 占位符；没有占位符就把第一个 CLIPTextEncode 的 text 换掉
    if (tiShiCi) {
        let yiHuan = false;
        for (const id of ids) {
            const t = wf[id]?.inputs?.text;
            if (typeof t === 'string' && t.includes('{{prompt}}')) {
                wf[id].inputs.text = t.split('{{prompt}}').join(tiShiCi);
                yiHuan = true;
            }
        }
        if (!yiHuan) {
            const jieDian =
                ids.find((id) => /CLIPTextEncode/i.test(wf[id]?.class_type || '') && typeof wf[id]?.inputs?.text === 'string') ||
                ids.find((id) => typeof wf[id]?.inputs?.text === 'string');
            if (jieDian) wf[jieDian].inputs.text = tiShiCi;
        }
    }

    // ② 模型：所有 CheckpointLoader 节点的 ckpt_name
    if (moXing) {
        for (const id of ids) {
            const node = wf[id];
            if (/^CheckpointLoader/i.test(node?.class_type || '') && typeof node.inputs?.ckpt_name === 'string') {
                node.inputs.ckpt_name = moXing;
            }
        }
    }

    // ③ 尺寸 / 数量：EmptyLatentImage（chiCun 不合法就不动工作流原来的尺寸）
    const [w, h] = String(chiCun || '')
        .split('x')
        .map((n) => parseInt(n, 10));
    const n = Math.max(1, Math.min(4, parseInt(shuLiang, 10) || 1));
    if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
        for (const id of ids) {
            const node = wf[id];
            if (/^Empty.*LatentImage$/i.test(String(node?.class_type || '')) && node.inputs) {
                node.inputs.width = w;
                node.inputs.height = h;
                node.inputs.batch_size = n;
            }
        }
    }

    // ④ 节点调整：用户在下拉里选的模型（VAE / CLIP / LoRA …）覆盖前面的填充
    if (jieDianTiaoZheng && typeof jieDianTiaoZheng === 'object') {
        for (const [id, biao] of Object.entries(jieDianTiaoZheng)) {
            const node = wf[id];
            if (!node?.inputs || !biao) continue;
            for (const [k, v] of Object.entries(biao)) {
                if (typeof v === 'string' && v !== '') node.inputs[k] = v;
            }
        }
    }

    return wf;
}

/** 工作流 → 单行 JSON 字符串（存档案的「工作流:」一行） */
export function xuLieHuaGongZuoLiu(gongZuoLiu) {
    if (!gongZuoLiu) return '';
    if (typeof gongZuoLiu === 'string') return gongZuoLiu.replace(/\s*\r?\n\s*/g, ' ').trim();
    return JSON.stringify(gongZuoLiu);
}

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
 *   jieXiGongZuoLiu(文本或对象)       校验并解析 → { gongZuoLiu, jieDianShu, tiShiJieDian, moXingJieDian, youZhanWeiFu }
 *   tianChongGongZuoLiu(工作流, {...}) 填入模型 / 提示词 / 尺寸 / 数量 → 新工作流对象（不改原对象）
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
 * 把模型 / 提示词 / 尺寸 / 数量填进工作流（深拷贝，不改原对象）
 * @param {object} gongZuoLiu  工作流对象（空则用内置默认）
 * @param {{moXing?:string, tiShiCi?:string, chiCun?:string, shuLiang?:number}} opt
 */
export function tianChongGongZuoLiu(gongZuoLiu, { moXing = '', tiShiCi = '', chiCun = '', shuLiang = 1 } = {}) {
    const wf = JSON.parse(JSON.stringify(gongZuoLiu || MO_REN_GONG_ZUO_LIU));
    const ids = Object.keys(wf);

    // ① 提示词：先替换 {{prompt}} 占位符；没有占位符就把第一个 CLIPTextEncode 的 text 换掉
    let yiHuan = false;
    for (const id of ids) {
        const t = wf[id]?.inputs?.text;
        if (typeof t === 'string' && t.includes('{{prompt}}')) {
            wf[id].inputs.text = t.split('{{prompt}}').join(tiShiCi);
            yiHuan = true;
        }
    }
    if (!yiHuan && tiShiCi) {
        const jieDian =
            ids.find((id) => /CLIPTextEncode/i.test(wf[id]?.class_type || '') && typeof wf[id]?.inputs?.text === 'string') ||
            ids.find((id) => typeof wf[id]?.inputs?.text === 'string');
        if (jieDian) wf[jieDian].inputs.text = tiShiCi;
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

    // ③ 尺寸 / 数量：EmptyLatentImage
    const [w, h] = String(chiCun).split('x').map((n) => parseInt(n, 10));
    const n = Math.max(1, Math.min(4, parseInt(shuLiang, 10) || 1));
    for (const id of ids) {
        const node = wf[id];
        if (node?.class_type === 'EmptyLatentImage' && node.inputs) {
            if (Number.isFinite(w) && w > 0) node.inputs.width = w;
            if (Number.isFinite(h) && h > 0) node.inputs.height = h;
            node.inputs.batch_size = n;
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

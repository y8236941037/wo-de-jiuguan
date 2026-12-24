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
 *   MO_XING_SHU_RU                   模型输入名 → 中文标签（ckpt_name / vae_name / clip_name …）
 *   CAN_SHU_SHU_RU                   参数输入名 → 中文标签（seed / steps / cfg / denoise …）
 *   MEI_JU_SHU_RU                    常见枚举输入的内置候选（sampler_name / scheduler …）
 *   CAN_SHU_FEN_ZU                   参数分组定义（提示词 / 采样参数 / 尺寸批量 / 模型 / 其他）
 *   jieXiGongZuoLiu(文本或对象)       校验并解析 → { gongZuoLiu, jieDianShu, tiShiJieDian, moXingJieDian, youZhanWeiFu }
 *   zhaoKeTiaoJieCanShu(工作流)       找工作流里所有可调参数 → [{ id, classType, biaoTi, input, biaoQian, zhi, kind, qun }]
 *   zhaoKeTiaoJieDian(工作流)         只取模型类参数（兼容旧调用）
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

/** 采样器 / 尺寸等参数输入名 → 中文标签（表外的直接用输入名） */
export const CAN_SHU_SHU_RU = {
    seed: '随机种子',
    noise_seed: '噪声种子',
    steps: '步数',
    cfg: 'CFG 强度',
    sampler_name: '采样器',
    scheduler: '调度器',
    denoise: '降噪幅度',
    start_at_step: '起始步数',
    end_at_step: '结束步数',
    add_noise: '添加噪声',
    return_with_leftover_noise: '保留剩余噪声',
    batch_size: '批量数量',
    width: '宽',
    height: '高',
};

/** 常见枚举输入的内置候选（ComfyUI 读不到选项时兜底；当前值总会出现在下拉里） */
export const MEI_JU_SHU_RU = {
    sampler_name: [
        'euler',
        'euler_ancestral',
        'euler_cfg_pp',
        'euler_ancestral_cfg_pp',
        'heun',
        'heunpp2',
        'dpm_2',
        'dpm_2_ancestral',
        'lms',
        'dpm_fast',
        'dpm_adaptive',
        'dpmpp_2s_ancestral',
        'dpmpp_2s_ancestral_cfg_pp',
        'dpmpp_sde',
        'dpmpp_sde_gpu',
        'dpmpp_2m',
        'dpmpp_2m_cfg_pp',
        'dpmpp_2m_sde',
        'dpmpp_2m_sde_gpu',
        'dpmpp_3m_sde',
        'dpmpp_3m_sde_gpu',
        'ddpm',
        'lcm',
        'ipndm',
        'ipndm_v',
        'deis',
        'res_multistep',
        'res_multistep_cfg_pp',
        'res_multistep_ancestral',
        'res_multistep_ancestral_cfg_pp',
        'gradient_estimation',
        'er_sde',
        'seeds_2',
        'seeds_3',
        'ddim',
    ],
    scheduler: ['normal', 'karras', 'exponential', 'sgm_uniform', 'simple', 'ddim_uniform', 'beta', 'linear_quadratic', 'kl_optimal'],
    add_noise: ['enable', 'disable'],
    return_with_leftover_noise: ['enable', 'disable'],
};

/** 参数分组（界面按这个顺序显示） */
export const CAN_SHU_FEN_ZU = [
    { id: 'tishi', wen: '提示词' },
    { id: 'caiji', wen: '采样参数' },
    { id: 'chicun', wen: '尺寸 / 批量' },
    { id: 'moxing', wen: '模型' },
    { id: 'qita', wen: '其他参数' },
];

/** 采样类参数名（决定归到「采样参数」组） */
const CAI_JI_KEY = new Set([
    'seed',
    'noise_seed',
    'steps',
    'cfg',
    'sampler_name',
    'scheduler',
    'denoise',
    'start_at_step',
    'end_at_step',
    'add_noise',
    'return_with_leftover_noise',
]);

/** 枚举类参数名（字符串值用下拉选，而不是当普通文本） */
const MEI_JU_KEY = new Set([
    'sampler_name',
    'scheduler',
    'add_noise',
    'upscale_method',
    'crop',
    'resize_mode',
    'interpolation',
    'mode',
    'device',
    'precision',
    'dtype',
    'weight_dtype',
]);

/** 不列出来的输入（输出文件名之类，调了也没意义） */
const HU_LVE_KEY = new Set(['filename_prefix']);

/** 是不是模型文件名类的输入（表里有的直接用；表外的 xxx_name / xxx_file 按前缀兜底识别） */
function shiMoXingShuRu(key) {
    if (MO_XING_SHU_RU[key]) return true;
    return /^(ckpt|vae|clip|lora|unet|control_net|upscale_model|style_model|gligen|hypernetwork|clip_vision)(_?(name|file))?\d*$/i.test(
        key
    );
}

/** 是不是提示词类的文本输入 */
function shiTiShiCiShuRu(key, classType) {
    if (/^(text|text_g|text_l|prompt|positive_prompt|negative_prompt)$/i.test(key)) return true;
    return /TextEncode|TextEncoder|CLIPText/i.test(classType) && /text|prompt/i.test(key);
}

/** 是不是采样器节点（KSampler / KSamplerAdvanced / SamplerCustom …） */
function shiCaiYangJieDian(classType) {
    return /Sampler/i.test(classType);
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
 * 从采样器的 positive / negative 连线反查提示词节点 id
 * （中间可能隔着 ControlNetApply 之类，沿 conditioning 往上追几层）
 */
function zhaoTiaoJianJieDian(wf, ref, maxCeng = 6) {
    let cur = ref;
    for (let n = 0; n < maxCeng && Array.isArray(cur); n++) {
        const id = String(cur[0]);
        const node = wf[id];
        if (!node) return '';
        const ct = String(node.class_type || '');
        if (/TextEncode|TextEncoder|CLIPText/i.test(ct)) return id;
        const next = node.inputs?.conditioning || node.inputs?.positive || node.inputs?.negative;
        if (!Array.isArray(next)) return id; // 不是文本节点但也没法再追：就把它当提示词来源
        cur = next;
    }
    return '';
}

/**
 * 找出工作流里所有可调整参数（提示词 / 采样器参数 / 尺寸批量 / 模型 / 其他）
 * 只认字面值输入（字符串 / 数字 / 布尔）；数组是连线，跳过。
 * 没传工作流时按内置默认工作流找。
 * @returns {Array<{id:string, classType:string, biaoTi:string, input:string, biaoQian:string,
 *                  zhi:string|number|boolean, kind:'model'|'text'|'number'|'bool'|'enum',
 *                  qun:'tishi'|'caiji'|'chicun'|'moxing'|'qita'}>}
 */
export function zhaoKeTiaoJieCanShu(gongZuoLiu) {
    const wf = gongZuoLiu || MO_REN_GONG_ZUO_LIU;

    // 正向 / 负向提示词节点 id（按采样器连线判断）
    const zheng = new Set();
    const fu = new Set();
    for (const node of Object.values(wf || {})) {
        if (!node || typeof node !== 'object') continue;
        if (!shiCaiYangJieDian(String(node.class_type || ''))) continue;
        const z = zhaoTiaoJianJieDian(wf, node.inputs?.positive);
        if (z) zheng.add(z);
        const f = zhaoTiaoJianJieDian(wf, node.inputs?.negative);
        if (f) fu.add(f);
    }
    // 只有文本节点且没被任何采样器引用 → 当正向提示词（简化版文生图工作流）
    if (!zheng.size && !fu.size) {
        for (const [id, node] of Object.entries(wf || {})) {
            if (/CLIPTextEncode/i.test(String(node?.class_type || '')) && typeof node?.inputs?.text === 'string') {
                zheng.add(id);
                break;
            }
        }
    }

    const lie = [];
    for (const [id, node] of Object.entries(wf || {})) {
        if (!node || typeof node !== 'object' || !node.inputs) continue;
        const classType = String(node.class_type || '');
        const biaoTi = String(node._meta?.title || '');
        const shiLatent = /^Empty.*LatentImage$/i.test(classType);
        const shiCaiYang = shiCaiYangJieDian(classType);

        for (const [key, val] of Object.entries(node.inputs)) {
            if (HU_LVE_KEY.has(key)) continue;
            if (val === null || val === undefined || Array.isArray(val) || typeof val === 'object') continue;

            let kind = '';
            let qun = 'qita';
            let biaoQian = '';

            // 尺寸区单独管 EmptyLatentImage 的宽高，这里不重复列
            if (shiLatent && (key === 'width' || key === 'height')) continue;

            if (typeof val === 'string') {
                if (shiMoXingShuRu(key)) {
                    kind = 'model';
                    qun = 'moxing';
                    biaoQian = MO_XING_SHU_RU[key] || key;
                } else if (shiTiShiCiShuRu(key, classType)) {
                    kind = 'text';
                    qun = 'tishi';
                    biaoQian = zheng.has(id) ? '正向提示词' : fu.has(id) ? '负向提示词' : '提示词';
                } else if (MEI_JU_KEY.has(key) || key in MEI_JU_SHU_RU) {
                    kind = 'enum';
                    qun = CAI_JI_KEY.has(key) ? 'caiji' : 'qita';
                    biaoQian = CAN_SHU_SHU_RU[key] || key;
                } else {
                    kind = 'text';
                    qun = 'qita';
                    biaoQian = CAN_SHU_SHU_RU[key] || key;
                }
            } else if (typeof val === 'number') {
                kind = 'number';
                qun = CAI_JI_KEY.has(key) ? 'caiji' : shiLatent ? 'chicun' : shiCaiYang ? 'caiji' : 'qita';
                biaoQian = CAN_SHU_SHU_RU[key] || key;
            } else if (typeof val === 'boolean') {
                kind = 'bool';
                qun = shiCaiYang ? 'caiji' : 'qita';
                biaoQian = CAN_SHU_SHU_RU[key] || key;
            } else {
                continue;
            }

            lie.push({ id, classType, biaoTi, input: key, biaoQian, zhi: val, kind, qun });
        }
    }

    // 排序：按分组顺序 → 组内按节点在文件里的先后
    const zuHao = new Map(CAN_SHU_FEN_ZU.map((z, i) => [z.id, i]));
    const jieHao = new Map(Object.keys(wf || {}).map((id, i) => [id, i]));
    lie.sort((a, b) => (zuHao.get(a.qun) ?? 99) - (zuHao.get(b.qun) ?? 99) || (jieHao.get(a.id) ?? 0) - (jieHao.get(b.id) ?? 0));
    return lie;
}

/**
 * 只取可调整的模型节点（Checkpoint / VAE / CLIP / LoRA / UNet / ControlNet …）
 * 兼容旧调用；新代码用 zhaoKeTiaoJieCanShu。
 */
export function zhaoKeTiaoJieDian(gongZuoLiu) {
    return zhaoKeTiaoJieCanShu(gongZuoLiu)
        .filter((x) => x.kind === 'model')
        .map((x) => ({
            id: x.id,
            classType: x.classType,
            biaoTi: x.biaoTi,
            input: x.input,
            biaoQian: x.biaoQian,
            zhi: x.zhi,
        }));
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
        return gai !== undefined && gai !== null && gai !== '' ? String(gai) : j.zhi;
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
 *          jieDianTiaoZheng?:Object<string, Object<string, string|number|boolean>>}} opt
 *   tiShiCi 为空时不动提示词（保住 {{prompt}} 占位符，方便「只调节点不生成」时物化工作流）
 *   chiCun 为空或非法时不动工作流原来的尺寸
 *   jieDianTiaoZheng：{ 节点id: { 输入名: 值 } }，最后应用，优先级最高（保留值类型：数字 / 布尔 / 字符串）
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

    // ④ 节点调整：用户在面板里改的提示词 / 采样参数 / 模型（VAE / CLIP / LoRA …）覆盖前面的填充
    if (jieDianTiaoZheng && typeof jieDianTiaoZheng === 'object') {
        for (const [id, biao] of Object.entries(jieDianTiaoZheng)) {
            const node = wf[id];
            if (!node?.inputs || !biao) continue;
            for (const [k, v] of Object.entries(biao)) {
                if (v === '' || v === null || v === undefined) continue;
                node.inputs[k] = v;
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

/**
 * 提示词预设文本库：文件在 插件本体/主面板/设置面板/提示词/预设文本/。
 * 一个预设一个 Markdown 文件，文内每个 `##` 是一条；面板保存/删除文件，文件改动下次读取也反映到面板。
 */
import { qingQiuChaJian } from '../../脚本/JiuGuanShuJu.js';
import { REN_WU_TI_SHI } from './RenWuGuiZe.js';

const 默认世界简介 = [
    '【最高优先级 · 世界简介 · 只在新开存档的第一次回复生效】',
    '这是这段故事的开头。请先写出世界简介：把故事的背景、地点、时代、主要势力等，用 <世界简介> 与 </世界简介> 包裹，',
    '放在回复的最前面、故事正文之前。',
    '格式示例：<世界简介>这里写世界简介（两三句话到一小段）</世界简介>',
    '世界简介写完，再接着写故事正文（正文里不要重复世界简介）。',
    '此后每一轮的回复都不需要再写世界简介。',
].join('\n');

let 列表 = null;
let 已加载 = false;
const 通知事件 = () => globalThis.window?.dispatchEvent?.(new Event('wdjg-yushe-changed'));

function 默认列表() {
    return [
        { 名称: '世界简介', 元数据: { id: 'shiJieJianJie', 启用: true, 只第一次: true, 优先级: '最高', 顺序: 10, 说明: '新开存档第一次回复时先输出世界简介。', 开始: '<世界简介>', 结束: '</世界简介>', 示例: '<世界简介>这是一片被薄雾笼罩的边陲小镇……</世界简介>' }, 条目: [{ 名称: '世界简介规则', 内容: 默认世界简介 }] },
        { 名称: '人物卡', 元数据: { id: 'renWu', 启用: true, 只第一次: false, 优先级: '高', 顺序: 20, 说明: '故事正文与图鉴 AI 提取共用的人物信息卡格式。', 开始: '<人物>', 结束: '<人物>' }, 条目: [{ 名称: '人物卡规则', 内容: REN_WU_TI_SHI }] },
    ];
}

export function yuSheKuYiJiaZai() {
    return 已加载;
}

export function quYuSheKu() {
    return 列表 || 默认列表();
}

/** 读取一条预设的合并文字；id 或名称匹配。未加载时用 fallback，加载后找不到返回 null（表示被文件删除）。 */
export function quYuSheWen(名 = '', fallback = null) {
    if (!已加载) return fallback;
    const r = (列表 || []).find((x) => x.名称 === 名 || x.元数据?.id === 名);
    if (!r || r.元数据?.启用 === false) return null;
    const t = r.条目.map((e) => String(e?.内容 || '').trim()).filter(Boolean).join('\n\n').trim();
    return t || null;
}

export function quShiJieYuSheWen() {
    return quYuSheWen('shiJieJianJie', 默认世界简介);
}

export function quRenWuYuSheWen() {
    return quYuSheWen('renWu', REN_WU_TI_SHI);
}

/** 用户新增的其它预设：无触发词常驻；有触发词时命中聊天/材料，或由已激活预设的正文相互触发。 */
export function quQiTaYuSheWen(文本 = undefined) {
    if (!已加载) return [];
    const 候选 = (列表 || []).filter((r) => r.元数据?.启用 !== false && !['shiJieJianJie', 'renWu'].includes(r.元数据?.id))
        .map((r) => {
            const t = r.条目.map((e) => String(e?.内容 || '').trim()).filter(Boolean).join('\n\n').trim();
            const 触发 = String(r.元数据?.触发词 || '').split(/[,，、;；|\/\n]+/).map((x) => x.trim()).filter(Boolean);
            return t ? { 名称: r.名称, 文本: t, 触发 } : null;
        }).filter(Boolean);
    if (文本 === undefined) return 候选.map(({ 名称, 文本: t }) => ({ 名称, 文本: t }));
    const 已激活 = new Set();
    let 有变化 = true;
    while (有变化) {
        有变化 = false;
        for (const r of 候选) {
            if (已激活.has(r)) continue;
            const 命中 = !r.触发.length || r.触发.some((k) => 文本.includes(k) || [...已激活].some((a) => a.文本.includes(k)));
            if (命中) { 已激活.add(r); 有变化 = true; }
        }
    }
    return 候选.filter((r) => 已激活.has(r)).map(({ 名称, 文本: t }) => ({ 名称, 文本: t }));
}

export async function shuaXinYuSheKu() {
    const r = await qingQiuChaJian('/tiShiYuShe/list', undefined, 'GET');
    列表 = Array.isArray(r?.预设) ? r.预设 : [];
    已加载 = true;
    通知事件();
    return 列表;
}

/** 文件改动/保存后刷新提示词和图鉴共用的运行缓存。 */
export async function tongBuYuSheBianHua(getContext, getSettings) {
    await shuaXinYuSheKu();
    try {
        const { shuaXinTiShi } = await import('./ZiFuGuiZe.js');
        shuaXinTiShi(getContext, getSettings);
    } catch { /* 注入刷新失败不影响文件同步 */ }
    try {
        const { shuaXinRenWu } = await import('./RenWu.js');
        shuaXinRenWu();
    } catch { /* 人物未安装时忽略 */ }
}

/** 启动时读取文件一次；失败时仍保留代码兜底，不阻塞酒馆。 */
export async function anZhuangYuSheKu(getContext, getSettings) {
    try {
        await tongBuYuSheBianHua(getContext, getSettings);
    } catch {
        /* 服务端未重启或目录不存在：使用默认文案 */
    }
}

/**
 * TuJianTiQu.js — 世界图鉴：用 API 提取物品、角色、技能（位置：插件功能区/故事区/图鉴/框架/脚本/）
 *
 * 流程：
 *   1. 把当前聊天、正在使用的世界书、聊天补全预设整理成一段「材料」（有字数上限，聊天取最近的部分）
 *   2. 连同字符串规则的格式说明，发给「语言 API 库」里选中的方案（OpenAI 兼容的 chat/completions）
 *   3. 模型按 <物品>、<角色>、<技能> 包裹输出 → 用 TuJianShiBie.js 解析
 *   4. 解析结果写入图鉴（服务端 /tujian/save，和被动识别共用同一份数据）
 *
 * 导出：
 *   qingQiuAPIFangAn()                          语言 API 库里的方案列表 → [{ mingCheng, wangZhi, miYao, moXing }]
 *   zhiXingAITiQu({ plan, laiYuan, cunDang, signal })
 *       laiYuan = { liaoTian:bool, shiJieShu:bool, yuSe:bool }   要用哪些材料
 *       → { ok, shiBie, xinZeng, gengXin, weiBian, caiLiao:{字数,截断} }
 *   gouJianTiShi(getSettings, caiLiaoWen)       组装发给模型的内容（导出方便检查）
 */
import { faSong } from '../../../../../插件本体/公共/脚本/KaiFaRiZhi.js';
import { huoQuDangQianCunDang } from '../../../../../插件本体/公共/脚本/CunDang.js';
import { qingQiuChaJian, saoMiaoJiuGuanShiJieShu, duQuJiuGuanYuSe } from '../../../../../插件本体/公共/脚本/JiuGuanShuJu.js';
import { huoQuGuiZe, shengChengTiShi } from '../../../../../插件本体/公共/字符串规则/脚本/ZiFuGuiZe.js';
import { shuaXinYuSheKu, quRenWuYuSheWen } from '../../../../../插件本体/公共/字符串规则/脚本/TiShiYuSheKu.js';
import { saoTiaoMu, KU_YU_YAN } from '../../../../../插件本体/主面板/设置面板/API设置面板/方案库/脚本/APIDangAn.js';
import { shiBieWenBen } from './TuJianShiBie.js';

/** 材料总字数上限（超过就只保留最近的聊天）。字数大 = 费用高、模型慢 */
const CAI_LIAO_ZUI_DA = 24000;
const LIAO_TIAN_ZUI_DA = 14000;
const SHI_JIE_SHU_ZUI_DA = 6000;
const YU_SE_ZUI_DA = 4000;
const PI_LIANG = 100;

/** 语言 API 库里的方案（只要名称、网址、密钥、模型） */
export async function qingQiuAPIFangAn() {
    const list = await saoTiaoMu(KU_YU_YAN);
    return list.map((x) => ({
        mingCheng: x.mingCheng,
        wangZhi: x.wangZhi,
        miYao: x.miYao,
        moXing: x.moXing,
    }));
}

function shengChengChatLianJie(wangZhi) {
    let url = String(wangZhi || '').trim().replace(/\/+$/, '');
    if (!url.endsWith('/chat/completions')) url += '/chat/completions';
    return url;
}

/** 聊天 → 材料文字：从最近的消息往前取，直到超过字数上限 */
function jianLiaoLiaoTian(messages) {
    const list = Array.isArray(messages) ? messages : [];
    const lines = [];
    let total = 0;
    let jieDuan = false;
    for (let i = list.length - 1; i >= 0; i--) {
        const m = list[i];
        const text = typeof m?.mes === 'string' ? m.mes.trim() : '';
        if (!text) continue;
        const who = m.is_user ? '玩家' : String(m.name || '角色');
        const line = `第${i + 1}条（${who}）：${text}`;
        if (total + line.length > LIAO_TIAN_ZUI_DA) {
            jieDuan = true;
            break;
        }
        lines.unshift(line);
        total += line.length;
    }
    return { wen: lines.join('\n'), jieDuan };
}

function jieQu(s, n) {
    const t = String(s || '');
    return t.length > n ? { wen: t.slice(0, n), jieDuan: true } : { wen: t, jieDuan: false };
}

/**
 * 组装材料文字（不发请求，方便查看）。
 * @returns {{ wen: string, zi: number, jieDuan: boolean }}
 */
export async function jianLiaoWen(getContext, laiYuan) {
    const parts = [];
    let jieDuan = false;
    if (laiYuan.liaoTian) {
        const c = typeof getContext === 'function' ? getContext() : null;
        const r = jianLiaoLiaoTian(c?.chat);
        if (r.wen) parts.push('【聊天记录】\n' + r.wen);
        jieDuan = jieDuan || r.jieDuan;
    }
    if (laiYuan.shiJieShu) {
        try {
            const books = await saoMiaoJiuGuanShiJieShu();
            const lines = [];
            for (const b of books) {
                for (const e of Array.isArray(b.entries) ? b.entries : []) {
                    if (e.enabled === false || !e.content) continue;
                    lines.push(`【${b.name}】${e.content}`);
                }
            }
            const r = jieQu(lines.join('\n'), SHI_JIE_SHU_ZUI_DA);
            if (r.wen) parts.push('【世界书】\n' + r.wen);
            jieDuan = jieDuan || r.jieDuan;
        } catch {
            /* 读不到世界书就跳过 */
        }
    }
    if (laiYuan.yuSe) {
        try {
            const prompts = await duQuJiuGuanYuSe(getContext);
            const lines = prompts.map((p) => `【${p.name}】${p.content}`);
            const r = jieQu(lines.join('\n'), YU_SE_ZUI_DA);
            if (r.wen) parts.push('【预设】\n' + r.wen);
            jieDuan = jieDuan || r.jieDuan;
        } catch {
            /* 读不到预设就跳过 */
        }
    }
    const wen = parts.join('\n\n');
    return { wen, zi: wen.length, jieDuan: jieDuan || wen.length > CAI_LIAO_ZUI_DA };
}

/** 发给模型的完整内容：格式说明 + 人物卡预设 + 材料 */
export function gouJianTiShi(getSettings, caiLiaoWen, renWuWen = quRenWuYuSheWen()) {
    // 图鉴提取只要字符串规则、附加预设和人物卡；cun=null 不把「世界简介 · 首次回复」混进整理提示。
    const rules = shengChengTiShi(huoQuGuiZe(getSettings), '', getSettings, null, caiLiaoWen);
    const 人物卡 = String(renWuWen ?? '').trim();
    const system =
        '你是一个故事资料整理员。请阅读用户给出的材料，找出其中出现的物品、角色（人物）和技能，并严格按下面的格式输出。\n' +
        rules +
        (人物卡 ? '\n【人物卡预设（世界图鉴人物提取也使用这个格式）】\n' + 人物卡 : '') +
        '\n只输出包裹好的条目，每个条目单独一段；不要输出解释、标题或其他文字；' +
        '不要编造材料里没有的内容；同一个物品、人物或技能只写一次；拿不准的不要写。' +
        (人物卡 ? '\n人物使用 <人物>…<人物> 信息卡输出，每个字段用同名标签包裹；按人物卡预设读取字段。' : '');
    const user = caiLiaoWen ? `材料如下：\n\n${caiLiaoWen}` : '材料为空。';
    return { system, user };
}

/** 请求模型一次（失败抛中文错误） */
async function qingQiuMoXing(plan, system, user, signal) {
    const tou = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (plan.miYao) tou.Authorization = 'Bearer ' + plan.miYao;
    let res;
    try {
        res = await faSong('图鉴提取', shengChengChatLianJie(plan.wangZhi), {
            method: 'POST',
            headers: tou,
            signal,
            body: JSON.stringify({
                model: plan.moXing,
                messages: [
                    { role: 'system', content: system },
                    { role: 'user', content: user },
                ],
                temperature: 0.3,
            }),
        });
    } catch (err) {
        if (err?.name === 'AbortError') throw new Error('已取消');
        throw new Error('网络请求失败（网址不通，或浏览器跨域拦截）');
    }
    const raw = await res.text();
    if (!res.ok) throw new Error('服务器返回 ' + res.status + '：' + raw.slice(0, 160));
    let shuJu;
    try {
        shuJu = JSON.parse(raw);
    } catch {
        throw new Error('返回数据格式不对：' + raw.slice(0, 160));
    }
    const neiRong = String(shuJu?.choices?.[0]?.message?.content || '').trim();
    if (!neiRong) throw new Error('模型没有返回内容（' + raw.slice(0, 160) + '）');
    return neiRong;
}

/**
 * 用一个 API 方案提取并归档。
 * @param {{ plan: {mingCheng,wangZhi,miYao,moXing}, laiYuan?: {liaoTian?,shiJieShu?,yuSe?}, cunDang?: string, signal?: AbortSignal, getContext: Function, getSettings: Function }} opts
 */
export async function zhiXingAITiQu({ plan, laiYuan = {}, getContext, getSettings, cunDang, signal }) {
    if (!plan?.wangZhi) throw new Error('这个方案没有网址，请在语言 API 设置里补上');
    if (!plan?.moXing) throw new Error('这个方案没有模型名称，请在语言 API 设置里补上');
    const cun = cunDang || huoQuDangQianCunDang(getContext);
    if (!cun) throw new Error('请先打开一个聊天存档');

    const lai = {
        liaoTian: laiYuan.liaoTian !== false,
        shiJieShu: !!laiYuan.shiJieShu,
        yuSe: !!laiYuan.yuSe,
    };
    if (!lai.liaoTian && !lai.shiJieShu && !lai.yuSe) throw new Error('至少选一种材料：聊天、世界书或预设');

    const cai = await jianLiaoWen(getContext, lai);
    if (!cai.wen) throw new Error('材料是空的：这份聊天还没有内容，或选中的世界书、预设没有文字');

    try {
        await shuaXinYuSheKu();
    } catch {
        /* 预设文本读取失败时使用代码内置人物卡规范 */
    }
    const { system, user } = gouJianTiShi(getSettings, cai.wen, quRenWuYuSheWen());
    const neiRong = await qingQiuMoXing(plan, system, user, signal);

    const 方式 = lai.liaoTian && !lai.shiJieShu && !lai.yuSe ? '聊天提取' : 'AI提取';
    const records = shiBieWenBen([{ 来源: `${方式}（${plan.mingCheng || '未命名方案'}）`, 文本: neiRong }]);
    let xinZeng = 0;
    let gengXin = 0;
    let weiBian = 0;
    for (let i = 0; i < records.length; i += PI_LIANG) {
        const batch = records.slice(i, i + PI_LIANG);
        const res = await qingQiuChaJian(
            '/tujian/save',
            {
                存档: cun.jian,
                条目: batch.map((r) => ({
                    种类: r.种类,
                    名称: r.名称,
                    分类: r.分类,
                    内容: r.内容,
                    已接触: !!r.已接触,
                    来源: r.来源,
                })),
            },
            'POST'
        );
        xinZeng += Number(res?.新增) || 0;
        gengXin += Number(res?.更新) || 0;
        weiBian += Number(res?.未变) || 0;
    }
    return {
        ok: true,
        shiBie: records.length,
        xinZeng,
        gengXin,
        weiBian,
        caiLiao: { zi: cai.zi, jieDuan: cai.jieDuan },
    };
}

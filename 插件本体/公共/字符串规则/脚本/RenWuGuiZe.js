/** 人物字符串总表、读卡和表现计算。纯函数，不读写聊天或存档。 */
import { XING_GE_KU } from '../../../系统数据/性格库/XingGeKu.js';
import { XIN_QING_KU } from '../../../系统数据/心情库/XinQingKu.js';
export { XING_GE_KU, XIN_QING_KU };

export const REN_WU_ZI_DUAN = Object.freeze([
    '姓名', '性别', '年龄', '身高', '体重', '胸围', '腰围', '臀围', '性格', '心情',
    '经历', '人物介绍', '职业', '收入', '物品', '关系网', '种族', '别名',
]);

// 单独的物品卡使用 <物品>；人物随身物不应被仓库当成独立物品再次入库。
export function renWuBiaoJi(字段) {
    return 字段 === '物品' ? '人物物品' : 字段;
}

const 示例 = {
    姓名: '沈禾', 性别: '女', 年龄: '26岁', 身高: '165cm', 体重: '55kg', 胸围: '86cm', 腰围: '68cm', 臀围: '92cm',
    性格: '安静60%、冷静40%', 心情: '愤怒50%', 经历: '历元三年出生；二十一年入医馆学艺',
    人物介绍: '常在渡口义诊', 职业: '医师', 收入: '每月五两', 物品: '药囊、银针', 关系网: '周先生：师父', 种族: '人族', 别名: '阿禾',
};
export const REN_WU_TI_SHI = [
    '【故事人物卡】仅为正文中实际出场的非玩家人物建卡，不为玩家、作品名或整张酒馆角色卡建卡。',
    '新人物首次出场时，在正文末尾按示例逐人附卡。姓名固定，别称写入别名。未知字段省略，不臆造；未成年人不填三围。示例仅演示格式，不要照搬。',
    '<人物>' + REN_WU_ZI_DUAN.map((字段) => {
        const 标签 = `<${renWuBiaoJi(字段)}>`;
        return `${字段}：${标签}${示例[字段]}${标签}`;
    }).join('，') + '<人物>',
    '已建卡人物无变化不重复出卡；有变化时仅输出姓名和变化字段。经历按出生年份、重大事件写完整时间线；更新列表须保留原有仍有效的内容。',
    `基础性格用词语加百分比，总和不超过100%，可选：${Object.keys(XING_GE_KU).join('、')}。`,
    `心情用当前强度而非增量，可选：${Object.keys(XIN_QING_KU).join('、')}。心情消退写平静。临时影响最多30%，不要用情绪改写基础性格。`,
].join('\n');

const 字段别名 = new Map(REN_WU_ZI_DUAN.map((字段) => [字段, 字段]));
for (const 字段 of REN_WU_ZI_DUAN) 字段别名.set(renWuBiaoJi(字段), 字段);
for (const [名, 字段] of Object.entries({ 经历简介: '经历', 人物关系网: '关系网', 人物种族: '种族', 性格标签: '性格', 简介: '人物介绍' })) {
    字段别名.set(名, 字段);
}

function duKa(正文) {
    const 卡 = {};
    // 值内不可跨标签，残缺字段不会串到下一个字段。只认白名单里的完整字段。
    for (const [, 标签, 原始] of 正文.matchAll(/<([\u4e00-\u9fff]{1,8})>([^<>]*)<\/?\1>/gu)) {
        const 字段 = 字段别名.get(标签);
        const 值 = 原始.trim();
        if (!字段 || !值 || /^(未知|不详|待定|未提及|待补充|不明|\?+|？+)$/.test(值)) continue;
        if (字段 === '姓名' && (卡.姓名 || 值.length > 100 || /[\x00-\x1f\x7f-\x9f]/.test(值))) return null;
        if (值.length <= 8192) 卡[字段] = 值;
    }
    return 卡.姓名 && !/^(?:玩家|XX+|某某|姓名|\{\{user\}\})$/i.test(卡.姓名) ? 卡 : null;
}

/** 兼容 <人物>…<人物> 和 <人物>…</人物>。未完成的外层卡不落盘。 */
export function jieXiRenWu(text) {
    const 结果 = [];
    if (typeof text !== 'string' || !text.includes('<人物>')) return 结果;
    const 正文 = text.replace(/<(think|thinking)>[\s\S]*?(?:<\/\1>|$)/gi, '');
    let 起点 = -1;
    for (const 标记 of 正文.matchAll(/<\/?人物>/g)) {
        const 卡 = 起点 < 0 ? null : duKa(正文.slice(起点, 标记.index));
        if (卡) 结果.push(卡);
        起点 = !卡 && 标记[0] === '<人物>' ? 标记.index + 标记[0].length : -1;
    }
    return 结果;
}

/** 未标比例的词均分剩余份额。超额按比例缩小，不足的显式份额不自动补满。 */
function duBiZhong(原文, 仅心情 = false) {
    const 词表 = new Map();
    for (const 片段 of String(原文 ?? '').slice(0, 8192).split(/[,，、;；|/\n+]+|\s+(?=[\p{L}])/u)) {
        const 匹配 = /^([\p{L}·]{1,16})\s*(?:[：:=（(]?\s*(\d{1,6}(?:\.\d{1,4})?)\s*[%％]?[）)]?)?$/u.exec(片段.trim());
        if (!匹配) continue;
        const [, 词, 数] = 匹配;
        if (仅心情 && !Object.hasOwn(XIN_QING_KU, 词)) continue;
        词表.set(词, 数 === undefined ? null : Number(数));
        if (词表.size >= 64) break;
    }
    let 显式 = 0, 待分 = 0;
    for (const 比重 of 词表.values()) {
        if (比重 === null) 待分++;
        else 显式 += 比重;
    }
    for (const [词, 比重] of 词表) {
        const 数 = 比重 ?? Math.max(0, 100 - 显式) / 待分;
        词表.set(词, 数 * 100 / Math.max(100, 显式));
    }
    return 词表;
}

/** 最大余数法分配整数百分点，不能因多个独立四舍五入超出上限。 */
function fenPei(词表, 上限) {
    const 条 = Array.from(词表, ([词, 数]) => ({ 词, 比重: Math.floor(数), 余: 数 % 1 }));
    const 总和 = Math.min(上限, Math.round([...词表.values()].reduce((合, 数) => 合 + 数, 0)));
    const 余量 = 总和 - 条.reduce((合, 项) => 合 + 项.比重, 0);
    for (const 项 of [...条].sort((a, b) => b.余 - a.余).slice(0, Math.max(0, 余量))) 项.比重++;
    return 条.filter((项) => 项.比重 > 0).map(({ 词, 比重 }) => ({
        词, 比重, 说明: Object.hasOwn(XING_GE_KU, 词) ? XING_GE_KU[词] : `按故事中已有的「${词}」表现理解，不扩写新设定。`,
    }));
}

/** 心情为快照，不回写基础值。先分配临时份额再缩放基础份额，最后合并同名词。 */
export function suanXingGe(卡 = {}) {
    const 基础 = duBiZhong(卡?.性格);
    const 临时 = new Map();
    for (const [心情, 强度] of duBiZhong(卡?.心情, true)) {
        for (const [词, 占比] of Object.entries(XIN_QING_KU[心情])) {
            临时.set(词, (临时.get(词) || 0) + 强度 * 0.3 * 占比 / 100);
        }
    }
    const 临时条 = fenPei(临时, 30);
    const 临时影响 = 临时条.reduce((合, 项) => 合 + 项.比重, 0);
    const 保留 = new Map([...基础].map(([词, 数]) => [词, 数 * (100 - 临时影响) / 100]));
    const 合并 = new Map(fenPei(保留, 100 - 临时影响).map(({ 词, 比重 }) => [词, 比重]));
    for (const { 词, 比重 } of 临时条) 合并.set(词, (合并.get(词) || 0) + 比重);
    return { 性格条: fenPei(合并, 100), 基础条: fenPei(基础, 100), 临时影响 };
}

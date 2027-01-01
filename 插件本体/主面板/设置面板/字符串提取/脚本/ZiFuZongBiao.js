/** 字符串总表：展示用，不把人物字段当成独立的聊天提取规则重复注入。 */
import { REN_WU_ZI_DUAN, renWuBiaoJi } from '../../../../公共/字符串规则/脚本/RenWuGuiZe.js';
import { YU_SHE_SHEN_MING } from '../../../../公共/字符串规则/脚本/TiShiYuShe.js';
import { huoQuGuiZe } from '../../../../公共/字符串规则/脚本/ZiFuGuiZe.js';

export function ziFuZongBiao(getSettings) {
    const 规则 = huoQuGuiZe(getSettings);
    const 人物 = ['人物', ...REN_WU_ZI_DUAN].map((名称) => {
        const 标签 = 名称 === '人物' ? 名称 : renWuBiaoJi(名称);
        return { 名称, 开始: `<${标签}>`, 结束: `<${标签}>` };
    });
    return [
        { 分类: '故事人物', 条目: 人物 },
        { 分类: '内置规则', 条目: 规则.filter((x) => x.内置) },
        { 分类: '提示词预设', 条目: YU_SHE_SHEN_MING },
        { 分类: '手动开局', 条目: ['开局状态', '玩家', '人物', '物品'].map((名称) => ({ 名称, 开始: `<${名称}>`, 结束: `</${名称}>` })) },
        { 分类: '自定义', 条目: 规则.filter((x) => !x.内置) },
    ];
}

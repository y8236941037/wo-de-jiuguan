/** 各行是临时份额内部的分配比例，不是直接加到基础性格上的百分点。 */
export const XIN_QING_KU = Object.freeze({
    愤怒: Object.freeze({ 易怒: 60, 莽撞: 40 }),
    焦虑: Object.freeze({ 敏感: 50, 犹豫: 30, 谨慎: 20 }),
    恐惧: Object.freeze({ 谨慎: 60, 多疑: 40 }),
    悲伤: Object.freeze({ 内敛: 60, 悲观: 40 }),
    喜悦: Object.freeze({ 开朗: 60, 热情: 40 }),
    兴奋: Object.freeze({ 热情: 50, 好奇: 30, 莽撞: 20 }),
    安心: Object.freeze({ 温柔: 50, 冷静: 50 }),
    坚定: Object.freeze({ 坚韧: 60, 果断: 40 }),
    平静: Object.freeze({}), // 恢复基础性格
});

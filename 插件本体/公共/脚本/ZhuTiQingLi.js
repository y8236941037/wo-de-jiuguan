/**
 * ZhuTiQingLi.js — 面板清理登记表（位置：插件本体/公共/脚本/）
 *
 * 每个面板（方案库 / 语言 API 设置 / …）构建时用 zhuCeQingLi(fn) 登记一个销毁函数：
 * 移除自己的 DOM、解绑 document / window 上的监听、卸载自己的样式。
 * 主窗口关闭时调用 zhiXingQingLi() 把登记过的面板一次全部销毁，只留下顶栏启动按钮。
 */
const lieBiao = new Set();

/** 登记一个销毁函数（重复登记同一个函数只算一次） */
export function zhuCeQingLi(fn) {
    if (typeof fn === 'function') lieBiao.add(fn);
}

/** 执行全部销毁函数并清空登记表 */
export function zhiXingQingLi() {
    for (const fn of [...lieBiao]) {
        try {
            fn();
        } catch (err) {
            console.warn('[我的酒馆] 清理面板失败:', err);
        }
    }
    lieBiao.clear();
}

/**
 * ZhuJiuGuan.js — 「主酒馆」签页的内容（位置：插件本体/主面板/开发者/开发者界面本体脚本/脚本/）
 *
 * 两个二级签页：
 *   · 日志              ：酒馆本体的报错、酒馆接口失败、酒馆弹出的错误提示（会检测报错）
 *   · 即将发送的内容    ：酒馆每次发给 API 的内容，左边导航分块看：聊天内容、激活的世界书、预设、上下文、请求参数、原始请求
 */
import { mountZiTab } from './ZiTab.js';
import { mountRiZhi } from '../../日志/脚本/RiZhiLieBiao.js';
import { mountZhuJiuGuanFaSongShiTu } from '../../即将发送的全部内容/脚本/ZhuJiuGuanFaSongShiTu.js';
import { LEI_BIE } from '../../../../公共/脚本/KaiFaRiZhi.js';

export function mountZhuJiuGuan(container, ctx = {}) {
    return mountZiTab(
        container,
        [
            {
                id: 'riZhi',
                ming: '日志',
                mount: (el, c) =>
                    mountRiZhi(el, {
                        leiBie: LEI_BIE.ZHU,
                        tip: '酒馆本体的报错、酒馆接口返回的失败、酒馆弹出的错误提示，最新在前。',
                        ctx: c,
                    }),
            },
            {
                id: 'faSong',
                ming: '即将发送的内容',
                mount: (el, c) => mountZhuJiuGuanFaSongShiTu(el, c),
            },
        ],
        ctx
    );
}

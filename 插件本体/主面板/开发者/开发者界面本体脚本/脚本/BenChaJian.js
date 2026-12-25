/**
 * BenChaJian.js — 「本插件」签页的内容（位置：插件本体/主面板/开发者/开发者界面本体脚本/脚本/）
 *
 * 两个二级签页：
 *   · 日志      ：本插件发出的请求、本插件出的错（最新在前，可筛选）
 *   · 发送内容  ：扫描本插件用到的 API，每个一个按钮，点开看即将发送的内容
 */
import { mountZiTab } from './ZiTab.js';
import { mountRiZhi } from '../../日志/脚本/RiZhiLieBiao.js';
import { mountBenChaJianFaSong } from '../../即将发送的全部内容/脚本/BenChaJianFaSong.js';
import { LEI_BIE } from '../../../../公共/脚本/KaiFaRiZhi.js';

export function mountBenChaJian(container, ctx = {}) {
    return mountZiTab(
        container,
        [
            {
                id: 'riZhi',
                ming: '日志',
                mount: (el, c) =>
                    mountRiZhi(el, {
                        leiBie: LEI_BIE.BEN,
                        tip: '本插件发出的请求、本插件出的错，最新在前。点一条展开细节。',
                        ctx: c,
                    }),
            },
            {
                id: 'faSong',
                ming: '发送内容',
                mount: (el, c) => mountBenChaJianFaSong(el, c),
            },
        ],
        ctx
    );
}

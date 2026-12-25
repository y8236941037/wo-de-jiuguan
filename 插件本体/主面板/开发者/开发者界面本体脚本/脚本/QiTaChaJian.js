/**
 * QiTaChaJian.js — 「其他插件」签页的内容（位置：插件本体/主面板/开发者/开发者界面本体脚本/脚本/）
 *
 * 两个二级签页：
 *   · 日志      ：其他插件出的错、它们请求失败的记录（可筛选）
 *   · 发送内容  ：其他插件发出的请求，按插件分组
 */
import { mountZiTab } from './ZiTab.js';
import { mountRiZhi } from '../../日志/脚本/RiZhiLieBiao.js';
import { mountQiTaChaJianFaSong } from '../../即将发送的全部内容/脚本/QiTaChaJianFaSong.js';
import { LEI_BIE } from '../../../../公共/脚本/KaiFaRiZhi.js';

export function mountQiTaChaJian(container, ctx = {}) {
    return mountZiTab(
        container,
        [
            {
                id: 'riZhi',
                ming: '日志',
                mount: (el, c) =>
                    mountRiZhi(el, {
                        leiBie: LEI_BIE.QI_TA,
                        tip: '其他插件（第三方扩展）出的错、请求失败的记录，最新在前。归属靠脚本来源判断。',
                        ctx: c,
                    }),
            },
            {
                id: 'faSong',
                ming: '发送内容',
                mount: (el, c) => mountQiTaChaJianFaSong(el, c),
            },
        ],
        ctx
    );
}

/**
 * ChuanRuJianCe.js — 开发者监测的统一入口（位置：插件本体/公共/开发者监测/脚本/）
 *
 * 由 插件本体/ZhuRuKou.js 在酒馆加载时调用一次，把三类监测挂上：
 *   · QuanJuJianCe.js   ：页面错误、酒馆提示、请求（本插件 / 主酒馆 / 其他插件）
 *   · ZhuJiuGuanFaSong.js：酒馆每次即将发给 API 的内容（聊天内容、世界书、预设…）
 *   · BianHuaJianCe.js  ：酒馆「当前设置」的变化（换预设、换模型、换连接、改聊天…）
 *
 * 为什么不等打开面板再挂：发送内容和报错在面板打开之前就发生了，要先记下来，
 * 开发者面板打开时才能看到。这些监测只是读取和记录，不加载任何界面。
 * 发送记录只在生成那一刻才有，所以「换了预设但还没生成」这件事必须由 BianHuaJianCe 盯着，
 * 不然面板看着就像不刷新。
 */
import { anZhuangQuanJuJianCe } from './QuanJuJianCe.js';
import { anZhuangFaSongJianCe } from './ZhuJiuGuanFaSong.js';
import { anZhuangBianHuaJianCe } from './BianHuaJianCe.js';
import { anZhuangCunDang } from '../../脚本/CunDang.js';

let yiAnZhuang = false;

/** @param {() => any} getContext  SillyTavern 的 getContext（拿事件与设置用） */
export function anZhuangJianCe(getContext) {
    if (yiAnZhuang) return;
    yiAnZhuang = true;
    anZhuangQuanJuJianCe();
    try {
        anZhuangFaSongJianCe(getContext);
    } catch (err) {
        console.warn('[我的酒馆] 发送内容监测挂载失败：', err);
    }
    try {
        anZhuangCunDang(getContext); // 记下当前存档（切换聊天时通知已打开的面板）
    } catch (err) {
        console.warn('[我的酒馆] 存档监测挂载失败：', err);
    }
    try {
        anZhuangBianHuaJianCe(getContext);
    } catch (err) {
        console.warn('[我的酒馆] 设置变化监测挂载失败：', err);
    }
}

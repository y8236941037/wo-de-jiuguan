/**
 * 我的酒馆 (wo-de-jiuguan) — SillyTavern 扩展 · 入口
 * 0005 · v0.3.0
 *
 * 加载策略「哪里使用哪里启动」：
 *   酒馆加载时只做三件事（其余界面代码一律不加载）：
 *     1) 在顶栏挂一个圆形启动按钮（按钮样式/脚本/QiDongAnNiu.js + 外观/QiDongAnNiu.css）
 *     2) 监听酒馆事件，顶栏重绘后把按钮补回去
 *     3) 挂上开发者监测（公共/开发者监测/）：只记录报错和发出的内容，不加载任何界面。
 *        必须一开始就挂，否则面板打开之前发生的报错和发送内容就没有记下来
 *
 *   点按钮才启动面板，各面板再用到才加载：
 *     点按钮        → 动态 import 公共/脚本/ZhuTi.js（主窗口 + 主面板）
 *     点齿轮        → 动态 import 设置面板（主面板/设置面板/）
 *     点「语言 API 设置」→ 动态 import 方案库（API设置面板/方案库/）
 *     点添加/双击方案 → 动态 import 语言 API 设置
 *     点应用选择/保存方案 → 动态 import 对应子面板
 *
 *   启动后会静默检查一次新版本（有新版本就自动升级，见 公共/脚本/GengXin.js）。
 *
 *   提示词（v0.18.0 起）：
 *     · 字符串规则提示词（ZiFuGuiZe.anZhuangZiFuTiShi）：文首的「世界简介」预设 + 字符串规则
 *     · 世界简介预设（TiShiYuShe.anZhuangTiShiYuShe）：每份存档只注入一次；收到消息后自动提取
 *   插件预设世界书（v0.19.0 起）：
 *     · YuSheShiJieShu.anZhuangYuSheShiJieShu：按物品规则激活条款，只把已读到物品的条款注入聊天上下文
 *   自定义世界书动态提示词（v0.20.0 起）：
 *     · ZiDingZhuRu.anZhuangZiDingZhuRu：聊天里提到自定义世界书里的物品 / 人物 / 其他条目时，把该条资料注入聊天上下文
 *   旧版设置 zhiNengTiDuiHua（v0.19.0 起）：直接丢弃，由双智能体的服务端会话替换
 *
 *   关闭主窗口 = 退出：子面板、主窗口、全局监听、面板样式全部清掉，只留顶栏按钮；
 *   下次再点按钮重新启动。
 */
import { getContext, extension_settings } from '../../../../extensions.js';
import { saveSettingsDebounced } from '../../../../../script.js';
import { jiaZaiMoKuai } from './公共/脚本/AnXuJiaZai.js';
import { createTopButton } from './按钮样式/脚本/QiDongAnNiu.js';
import { anZhuangJianCe } from './公共/开发者监测/脚本/ChuanRuJianCe.js';
import { anZhuangZiFuTiShi } from './公共/字符串规则/脚本/ZiFuGuiZe.js';
import { anZhuangTiShiYuShe } from './公共/字符串规则/脚本/TiShiYuShe.js';
import { anZhuangYuSheKu } from './公共/字符串规则/脚本/TiShiYuSheKu.js';
import { anZhuangYuSheShiJieShu } from './公共/字符串规则/脚本/YuSheShiJieShu.js';
import { anZhuangZiDingZhuRu } from './公共/字符串规则/脚本/ZiDingZhuRu.js';
import { anZhuangRenWu } from './公共/字符串规则/脚本/RenWu.js';
import { anZhuangTuJian } from '../插件功能区/故事区/图鉴/框架/脚本/TuJianZiDong.js';
import { anZhuangCangKuTongBu, anPaiBaoCun } from './主面板/万界背包/框架/脚本/CangKuTongBu.js';

const MODULE_NAME = 'wo-de-jiuguan';
const VERSION = '0.25.1';
const ICON_URL = new URL('./公共/资源/TuBiao.png', import.meta.url).href;
const ZHU_TI_JS = new URL('./公共/脚本/ZhuTi.js', import.meta.url).href;
const GENG_XIN_JS = new URL('./公共/脚本/GengXin.js', import.meta.url).href;

/** 已启动的面板运行时（关闭后置空，下次点击重新启动） */
let runtime = null;
/** 正在启动中，防止连点重复加载 */
let starting = false;

/* ---------------- 设置 ---------------- */

function getSettings() {
    if (!extension_settings[MODULE_NAME]) {
        extension_settings[MODULE_NAME] = {};
    }
    const s = extension_settings[MODULE_NAME];
    if (s.rememberRect === undefined) s.rememberRect = true;
    if (s.autoUpdate === undefined) s.autoUpdate = true;
    return s;
}

/** 旧版设置里的 zhiNengTiDuiHua 对话：直接丢弃（替换为双智能体的服务端会话），不再迁移/读取 */
function qingLiJiuDuiHua() {
    const s = getSettings();
    if (!Object.prototype.hasOwnProperty.call(s, 'zhiNengTiDuiHua')) return false;
    delete s.zhiNengTiDuiHua;
    return true;
}

function persist() {
    anPaiBaoCun();
    try {
        saveSettingsDebounced?.();
    } catch {
        /* 忽略 */
    }
}

/* ---------------- 启动 / 关闭面板 ---------------- */

async function daKaiZhuTi() {
    if (runtime || starting) return;
    starting = true;
    try {
        const m = await jiaZaiMoKuai(ZHU_TI_JS);
        runtime = m.qiDongZhuTi({
            iconUrl: ICON_URL,
            version: VERSION,
            getSettings,
            persist,
            onClose: () => {
                runtime = null;
            },
        });
    } catch (err) {
        console.error('[我的酒馆] 面板启动失败:', err);
        globalThis.toastr?.error?.('启动失败：' + (err?.message || err), '我的酒馆');
    } finally {
        starting = false;
    }
}

/** 点顶栏按钮：开着 → 关闭并退出；没开 → 加载并启动 */
function dianJiQiDong() {
    if (runtime) runtime.guanBi();
    else daKaiZhuTi();
}

/* ---------------- 顶栏按钮 ---------------- */

function ensureTopButton() {
    createTopButton({ iconUrl: ICON_URL, onClick: dianJiQiDong });
}

/* ---------------- 初始化（只挂按钮） ---------------- */

jQuery(async () => {
    getSettings();

    // 开发者监测：报错、酒馆提示、请求、即将发给 API 的内容（只记录，不加载界面）
    anZhuangJianCe(getContext);

    // 字符串规则提示词：启动时就按已保存的设置注入（面板关闭也继续生效）
    anZhuangZiFuTiShi(getContext, getSettings);

    // 提示词预设「世界简介」（v0.18.0）：收到 / 编辑 / 重roll 消息后自动提取 <世界简介>…</世界简介>，每份存档只触发一次
    anZhuangTiShiYuShe(getContext, getSettings);
    // 提示词预设文本（世界简介 / 人物卡 / 用户新增）从文件库加载，人物与图鉴共用。
    anZhuangYuSheKu(getContext, getSettings);

    // 插件预设世界书（v0.19.0）：按物品规则激活条款，只把已读到物品的条款注入聊天上下文
    anZhuangYuSheShiJieShu(getContext);

    // 自定义世界书动态提示词（v0.20.0）：聊天里提到条目名称 / 别称 / 专属字符串时，把条目资料注入聊天上下文
    anZhuangZiDingZhuRu(getContext, getSettings);
    anZhuangRenWu(getContext, getSettings, persist);

    // 旧版设置 zhiNengTiDuiHua 对话：替换，直接丢弃
    qingLiJiuDuiHua();

    // 世界图鉴：挂上聊天事件，之后自动识别并归档（只挂事件，启动时不做网络请求）
    anZhuangTuJian(getContext, getSettings);

    // 万界仓库 · 当前世界存档同步：挂「切换聊天」事件（只挂事件，真正同步在面板打开 / 切档后触发）
    anZhuangCangKuTongBu(getContext, getSettings, persist);

    const tryInit = () => {
        if (!document.getElementById('top-settings-holder')) {
            return setTimeout(tryInit, 300);
        }
        ensureTopButton();
    };
    tryInit();

    // 启动后稍等几秒，静默检查新版本（节流 12 小时，可在设置里关闭）
    setTimeout(async () => {
        try {
        const m = await jiaZaiMoKuai(GENG_XIN_JS);
        await m.zidongJianCha(getSettings(), persist, VERSION);
        } catch (err) {
            console.info('[我的酒馆] 版本检查模块未加载：', err?.message || err);
        }
    }, 6000);

    // 酒馆切换聊天 / 重绘时，确保按钮还在
    try {
        const { eventSource, event_types } = getContext();
        if (eventSource && event_types) {
            [event_types.APP_READY, event_types.CHAT_CHANGED].forEach((t) => {
                if (t) eventSource.on(t, () => ensureTopButton());
            });
        }
    } catch (err) {
        console.warn('[我的酒馆] 事件挂载失败:', err);
    }

    persist();
    console.log('[我的酒馆] 已加载 v' + VERSION + '（只挂顶栏按钮，点开才加载面板）');
});

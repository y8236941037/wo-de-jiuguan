/**
 * ZhuTi.js — 面板运行时（位置：插件本体/公共/脚本/）
 *
 * 只有在玩家点击顶栏启动按钮后，入口 ZhuRuKou.js 才会动态 import 本模块。
 * 负责：
 *   · 建主窗口（标题栏 / 主面板 / 底部）
 *   · 主面板卡片（主面板/脚本/Zhu-ChuangKou.js，随本模块一起加载）
 *   · 设置面板：第一次点齿轮才动态 import 设置面板模块和样式
 *   · 方案库：点「语言 API 设置 → 打开」才动态 import 方案库模块
 *   · 关闭主窗口：销毁所有子面板（ZhuTiQingLi）、解绑全局监听、移除 DOM、卸载样式，
 *     只留下顶栏启动按钮；下次再点按钮重新启动
 *
 * 导出：qiDongZhuTi(options) → { guanBi, kaiQi, isOpen, reset }
 *   options: { iconUrl, version, getSettings, persist, onClose }
 */
import { faSong } from './KaiFaRiZhi.js';
import { loadCss, xieZaiCss } from './YangShiJiaZai.js';
import { huoQuDangQianCunDang, dingYueCunDang, CUN_DANG_TISHI } from './CunDang.js';
import { qingQiuChaJian, saoMiaoJiuGuanShiJieShu, zhuCeZhenDuanFuWu } from './JiuGuanShuJu.js';
import { saoMiaoYuSheShiJieShu } from '../字符串规则/脚本/YuSheShiJieShu.js';
import { jiaZaiMoKuai } from './AnXuJiaZai.js';
import { zhiXingQingLi } from './ZhuTiQingLi.js';
import { initFloatingWindow } from './ChuangKou.js';
import { mountMainView, mountSettingsButton, setSettingsButtonActive } from '../../主面板/脚本/Zhu-ChuangKou.js';
import { yingYongKuanShi } from '../../主面板/款式/脚本/KuanShi.js';
const ZI_FU_JS = new URL('../../主面板/设置面板/字符串提取/脚本/ZiFuChuanTiQu.js', import.meta.url).href;
const TI_SHI_JS = new URL('../../主面板/设置面板/提示词/脚本/TiShiYuShe.js', import.meta.url).href;
const KUAN_SHI_XUAN_ZE_JS = new URL('../../主面板/设置面板/款式选择/脚本/KuanShiXuanZe.js', import.meta.url).href;

const GONG_GONG_CSS = new URL('../外观/GongGongYangShi.css', import.meta.url).href;
const ZHU_CSS = new URL('../../主面板/外观/Zhu-ChuangKou.css', import.meta.url).href;
const SHE_ZHI_CSS = new URL('../../主面板/设置面板/外观/SheZhi-ChuangKou.css', import.meta.url).href;
const SHE_ZHI_JS = new URL('../../主面板/设置面板/脚本/SheZhi-ChuangKou.js', import.meta.url).href;
const API_KU_JS = new URL('../../主面板/设置面板/API设置面板/方案库/脚本/YuYanAPIKu.js', import.meta.url).href;
const JIAO_SE_KU_JS = new URL('../../../插件功能区/故事区/人物/界面的脚本/角色库.js', import.meta.url).href;
const SHI_JIE_SHU_JS = new URL('../../../插件功能区/故事区/世界书/界面框架/世界书.js', import.meta.url).href;
const WU_PIN_JS = new URL('../../../插件功能区/故事区/物品/脚本/WuPin.js', import.meta.url).href;
const WU_PIN_CSS = new URL('../../../插件功能区/故事区/物品/框架面板/物品面板.css', import.meta.url).href;
const TU_JIAN_JS = new URL('../../../插件功能区/故事区/图鉴/框架/脚本/TuJian.js', import.meta.url).href;
const KAI_FA_ZHE_JS = new URL('../../主面板/开发者/开发者框架面板/脚本/KaiFaKuangJia.js', import.meta.url).href;
const DANG_QIAN_SHI_JIE_JS = new URL('../../主面板/当前世界/框架/脚本/DangQianShiJie.js', import.meta.url).href;
const WAN_JIE_BEI_BAO_JS = new URL('../../主面板/万界背包/框架/脚本/WanJieBeiBao.js', import.meta.url).href;
const ZHI_NENG_TI_JS = new URL('../../主面板/智能体/脚本/ZhiNengTi.js', import.meta.url).href;
const JIAO_SE_SHU_XING_JS = new URL('../../主面板/角色属性/框架/脚本/JiaoSeShuXing.js', import.meta.url).href;

/** 面板版本号（qiDongZhuTi 时写入），用来和服务端插件启动时的版本比对 */
let BAN_BEN = '';


/* ---------------- 玩家属性扫描（角色库「玩家」标签页用） ----------------
 * 酒馆相关接口（都走本机酒馆服务，同源请求）：
 *   GET  /api/characters/all      角色卡列表（拿不到再退回 POST）
 *   POST /api/worldinfo/list     世界书列表（酒馆接口是 worldinfo，没有中间的横线）
 *   POST /api/worldinfo/get      { name } 读取某本世界书内容（含 entries）
 *   GET  /api/status              当前状态（尽力取故事名）
 *
 * 属性类别不写死：内置一组常见类别关键词（灵气 / 真气 / 内力 …），
 * 先在世界书内容里扫一遍作为初始类别，玩家角色卡里也能扫出属性值，
 * 剩下的类别由玩家在面板里按故事自行添加修改，存进扩展设置。
 */

/** 常见属性类别关键词（世界书扫描用，可随故事增改） */
const SHU_XING_LEI_BIE_CI = [
    '灵气', '真气', '灵力', '法力', '内力', '真元', '修为', '灵根',
    '气血', '生命', '体力', '精神', '法力值', '道行', '罡气', '怒气',
    '剑意', '魔力', '魔法', '经验', '等级', '攻击', '防御', '速度',
    '暴击', '闪避',
];

/** 版本号比较：a 比 b 旧返回 true（只比数字段，解析失败按不旧处理） */
function banBenHenJiu(a, b) {
    const pa = String(a || '').split('.').map((x) => parseInt(x, 10) || 0);
    const pb = String(b || '').split('.').map((x) => parseInt(x, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const x = pa[i] || 0;
        const y = pb[i] || 0;
        if (x !== y) return x < y;
    }
    return false;
}

/** 服务端返回的版本号 vs 面板版本号，给出一句中文说明 */
function fuWuBanBenShuoMing(fuWuBanBen) {
    if (!fuWuBanBen) {
        return '服务端插件是旧版（启动时没有版本号）。升级后要关掉酒馆再重新打开，新版服务端才会生效';
    }
    if (BAN_BEN && banBenHenJiu(fuWuBanBen, BAN_BEN)) {
        return `服务端插件还是 v${fuWuBanBen}，面板已经是 v${BAN_BEN}。请关掉酒馆再重新打开，新版服务端才会生效`;
    }
    return '服务端版本与面板一致';
}

/** 服务端返回 404 时调用：/ping 能通就是旧版没重启；ping 也不通才是没装 */
async function zhenDuanFuWu() {
    let res;
    try {
        res = await faSong('服务端诊断', '/api/plugins/wo-de-jiuguan/ping', {
            method: 'GET',
            headers: { Accept: 'application/json' },
            cache: 'no-store',
        });
    } catch {
        return '连不上酒馆服务，请确认酒馆还在运行';
    }
    let data = null;
    try {
        data = await res.json();
    } catch {
        /* 不是 JSON */
    }
    if (!res.ok || !data || data.ok === false) {
        return '服务端插件没有装好：请双击插件目录里的「安装服务端插件.bat」，然后重启酒馆';
    }
    // ping 能通，但这个接口 404：服务端代码比面板旧（没有这个接口），重启酒馆即可
    return `服务端插件缺少这个接口。${fuWuBanBenShuoMing(data.banBen)}`;
}

// 把诊断函数交给 JiuGuanShuJu：服务端 404 时由它说明原因（图鉴等不在 ZhuTi 里的请求也能用）
zhuCeZhenDuanFuWu(zhenDuanFuWu);

/** 开发者面板的「检查服务端」：返回版本对比结果，不抛错 */
async function jianChaFuWu() {
    try {
        const d = await qingQiuChaJian('/ping', undefined, 'GET');
        const shuoMing = fuWuBanBenShuoMing(d.banBen);
        return {
            ok: true,
            zhengChang: !!d.banBen && shuoMing === '服务端版本与面板一致',
            banBen: d.banBen || '',
            mianBanBen: BAN_BEN,
            shuoMing,
        };
    } catch (err) {
        return { ok: false, cuo: err?.message || String(err) };
    }
}

/** 角色卡的 avatar 字段转成可用的图片地址 */
function zhengLiTouXiang(avatar) {
    if (!avatar) return '';
    const s = String(avatar);
    if (s.startsWith('http')) return s;
    if (s.startsWith('/')) return s;
    const m = s.match(/(img\/avatars\/[^?#]*)/i);
    return m ? '/' + m[1] : '';
}

/** 从文本里按关键词扫属性：命中关键词即生成一条 { 类别, 名, 值 }，能顺带提取数值 */
function qiuShuXing(text) {
    const shuXing = [];
    const neiRong = String(text || '');
    for (const ci of SHU_XING_LEI_BIE_CI) {
        if (!neiRong.includes(ci)) continue;
        const re = new RegExp(
            ci.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^\\d\\n]{0,6}([\\d]+(?:\\.[\\d]+)?)',
            'g'
        );
        const matches = [...neiRong.matchAll(re)];
        if (!shuXing.some((s) => s.类别 === ci)) {
            shuXing.push({ 类别: ci, 名: ci, 值: matches.length ? matches[0][1] : '' });
        }
    }
    return shuXing;
}

export function qiDongZhuTi(options = {}) {
    const { iconUrl = '', version = '0.0.0', getSettings, persist, onClose } = options;
    BAN_BEN = String(version || '');

    let win = null;
    let floating = null;
    let currentView = 'main';
    let settingsMounted = false;
    let dangQianShiJie = null;
    let loadingDangQian = false;
    let wanJiePanel = null;
    let loadingWanJie = false;
    let worldBook = null;
    let loadingWorldBook = false;
    let itemPanel = null;
    let tuJianPanel = null;
    let loadingTuJian = false;
    let loadingItemPanel = false;
    let zifuPanel = null;
    let loadingZiFu = false;
    let tiShiPanel = null;
    let loadingTiShi = false;
    let devPanel = null;
    let kuanShiPanel = null;
    let loadingKuanShi = false;
    let loadingDevPanel = false;
    let zhiNengTiPanel = null;
    let loadingZhiNengTi = false;
    let jiaoSeShuXingPanel = null;
    let loadingJiaoSeShuXing = false;
    let toastTimer = null;
    let apiCtx = null;
    let destroyed = false;

    /* ---------------- 小提示 ---------------- */

    function toast(text) {
        let el = document.getElementById('wdjg-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'wdjg-toast';
            el.className = 'wdjg-toast';
            document.body.appendChild(el);
        }
        el.textContent = text;
        el.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
    }

    /* ---------------- 建窗口 ---------------- */

    function build() {
        loadCss(GONG_GONG_CSS);

        win = document.createElement('div');
        win.id = 'wdjg-window';
        win.className = 'wdjg-window';
        win.setAttribute('role', 'dialog');
        win.setAttribute('aria-label', '我的酒馆');
        win.innerHTML = `
            <div class="wdjg-zoom" id="wdjg-zoom">
                <header class="wdjg-header" data-window-drag>
                    <div class="wdjg-header-left">
                        <div class="wdjg-logo"><img src="${iconUrl}" alt="" draggable="false"></div>
                        <div class="wdjg-title-wrap">
                            <div class="wdjg-title">我的酒馆</div>
                            <div class="wdjg-subtitle">WO DE JIU GUAN · 扩展面板</div>
                        </div>
                    </div>
                    <div class="wdjg-header-actions" id="wdjg-header-actions">
                        <button type="button" class="wdjg-icon-btn" id="wdjg-btn-back" title="返回" style="display:none">
                            <i class="fa-solid fa-chevron-left"></i>
                        </button>
                        <button type="button" class="wdjg-icon-btn" id="wdjg-btn-close" title="关闭">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                </header>
                <div class="wdjg-view" id="wdjg-view-main"></div>
                <div class="wdjg-view" id="wdjg-view-settings"></div>
                <div class="wdjg-view" id="wdjg-view-characters"></div>
                <div class="wdjg-view" id="wdjg-view-wanjie"></div>
                <div class="wdjg-view" id="wdjg-view-worldbook"></div>
                <div class="wdjg-view" id="wdjg-view-items"></div>
                <div class="wdjg-view" id="wdjg-view-dev"></div>
                <div class="wdjg-view" id="wdjg-view-zifu"></div>
                <div class="wdjg-view" id="wdjg-view-tishi"></div>
                <div class="wdjg-view" id="wdjg-view-tujian"></div>
                <div class="wdjg-view" id="wdjg-view-kuanshi"></div>
                <div class="wdjg-view" id="wdjg-view-agent"></div>
                <div class="wdjg-view" id="wdjg-view-jssx"></div>
                <footer class="wdjg-footer">
                    <span class="wdjg-ver">v${version}</span>
                    <span class="wdjg-dot"></span>
                    <span>我的酒馆</span>
                </footer>
            </div>
        `;
        document.body.appendChild(win);

        // 主面板（卡片 + 齿轮按钮）
        mountMainView(win.querySelector('#wdjg-view-main'), {
            toast,
            openWorldBook: dakaiShiJieShu,
            openItems: dakaiWuPin,
            openTuJian: dakaiTuJian,
            openDev: dakaiKaiFaZhe,
            openCharacters: dakaiDangQianShiJie,
            openWanJie: () => dakaiWanJieBeiBao(),
            openAgent: () => dakaiZhiNengTi(),
        });
        // 按设置里保存的款式套上主面板（默认款式不加任何类名）
        yingYongKuanShi(win, getSettings?.()?.skin);

        // API 系统共用上下文：方案库 ↔ 语言API设置 互相打开、回填都靠它
        apiCtx = { iconUrl, getSettings, persist, toast };
        apiCtx.openApiLib = async (tab) => {
            try {
                const m = await jiaZaiMoKuai(API_KU_JS);
                m.openYuYanAPIKu(apiCtx, tab);
            } catch (err) {
                toast('API 库加载失败：' + (err?.message || err));
            }
        };

        // 可拖动 / 可调整大小的浮动窗口
        floating = initFloatingWindow(win, {
            storageKey: 'main',
            baseWidth: 560,
            baseHeight: 540,
            shouldSave: () => getSettings?.()?.rememberRect !== false,
        });

        // 设置按钮（齿轮）由主面板脚本创建，插到关闭按钮前面
        const actionsEl = win.querySelector('#wdjg-header-actions');
        const settingsBtn = mountSettingsButton(actionsEl, { onToggle: dianSheZhi });
        if (settingsBtn) actionsEl.insertBefore(settingsBtn, win.querySelector('#wdjg-btn-close'));

        win.querySelector('#wdjg-btn-close').addEventListener('click', guanBi);
        win.querySelector('#wdjg-btn-back').addEventListener('click', () => showView(['zifu', 'kuanshi', 'tishi'].includes(currentView) ? 'settings' : 'main'));

        document.addEventListener('keydown', onKeydown);
        showView('main');
    }

    /* ---------------- 设置面板（按需加载） ---------------- */

    async function dianSheZhi() {
        if (currentView === 'settings') {
            showView('main');
            return;
        }
        if (!settingsMounted) {
            try {
                const m = await jiaZaiMoKuai(SHE_ZHI_JS);
                if (!win || destroyed) return;
                m.mountSettingsView(win.querySelector('#wdjg-view-settings'), {
                    version,
                    getSettings,
                    persist,
                    resetWindow: () => floating?.reset(),
                    toast,
                    openApiLib: apiCtx.openApiLib,
                    openZiFu: () => dakaiZiFu(),
                    openTiShi: () => dakaiTiShi(),
                    openKuanShi: () => dakaiKuanShi(),
                });
                settingsMounted = true;
            } catch (err) {
                toast('设置面板加载失败：' + (err?.message || err));
                return;
            }
        }
        showView('settings');
    }

    /* ---------------- 角色库（按需加载） ---------------- */

    /**
     * 当前聊天在用的玩家身份（酒馆 persona，没有 persona 时退回角色卡）。
     *   · name / desc：name1、persona_description（{{user}} 等占位换成真名）
     *   · title：persona 自带的头衔（power_user.persona_descriptions[头像].title，可空）
     *   · avatar：persona 头像（/thumbnail?type=persona&file=…），没设 persona 头像时退回角色卡立绘
     *   · 身份 / 所属：persona 描述第一行按「·｜|,，、/」拆出来的身份、所属（没有就留空）
     */
    function saoMiaoYouXiaRenWu() {
        const c = globalThis.SillyTavern?.getContext?.() || {};
        // 新版酒馆把 power_user 并进了 powerUserSettings（getContext() 上不一定有 power_user），两处都看
        const ps = c.powerUserSettings || {};
        const pu = c.power_user || ps;
        const 角色 = c.characters?.[c.characterId] || {};
        const tiHuan = (s) =>
            String(s || '')
                .replace(/\{\{\s*user\s*\}\}/gi, String(c.name1 || '你'))
                .replace(/\{\{\s*char\s*\}\}/gi, String(角色.name || '角色'))
                .replace(/<\s*user\s*>/gi, String(c.name1 || '你'))
                .replace(/<\s*bot\s*>/gi, String(角色.name || '角色'));
        const name = String(c.name1 || '').trim() || '玩家';
        const desc = tiHuan(ps.persona_description || '').slice(0, 2000);
        // 当前 persona 头像：ctx.user_avatar 可能不挂在 getContext() 上，再看 power_user 的 default_persona，最后看 persona 列表第一项
        const personas = pu.personas && typeof pu.personas === 'object' ? pu.personas : {};
        const descs = pu.persona_descriptions && typeof pu.persona_descriptions === 'object' ? pu.persona_descriptions : {};
        // 「已有头像文件」的 persona：既在 personas 表里，又有描述记录（persona_descriptions 的 key 就是实际头像文件名）
        // 实测酒馆里 personas 可能残留改名前/改名后的旧 key（文件已不存在），拿它去请求 /thumbnail 会 404，所以要挑实际存在的
        const avatars = Object.keys(personas).filter((k) => descs[k] !== undefined || Object.keys(descs).length === 0);
        const 候选 = [
            String(c.user_avatar || '').trim(),
            String(ps.user_avatar || '').trim(),
            String(pu.default_persona || '').trim(),
        ].filter((k) => k && (descs[k] !== undefined || personas[k] !== undefined));
        // 同名的有一堆时，优先有描述记录、且 persona 自带 title/persona_description 的那个
        const 实存 = (k) => descs[k] !== undefined;
        let personaAv =
            候选.find((k) => 实存(k) && avatars.includes(k)) ||
            候选.find((k) => avatars.includes(k)) ||
            avatars.find((k) => personas[k] === name && 实存(k)) ||
            avatars.find((k) => personas[k] === name) ||
            avatars[0] ||
            '';
        if (!personaAv) personaAv = 候选[0] || '';
        let 头像 = '';
        if (personaAv && personas[personaAv] !== undefined) {
            头像 = `/thumbnail?type=persona&file=${encodeURIComponent(personaAv)}`;
        } else {
            const av = 角色.avatar ? String(角色.avatar) : '';
            if (av) {
                const m = av.match(/(?:^|\/)img\/avatars\/([^?#]+)/i);
                const wen = m ? m[1] : av.replace(/^.*\//, '');
                if (/^https?:\/\//i.test(av) || av.startsWith('/characters/')) 头像 = av;
                else 头像 = '/characters/' + encodeURIComponent(decodeURIComponent(wen));
            }
        }
        const title = String((personaAv && descs[personaAv]?.title) || '').replace(/<[^>]+>/g, '').trim().slice(0, 12);
        // 身份 · 所属只从「短字段」里拆（标题 / 姓名括号 / 首行很短才认），
        // 不要把一整段 persona 描述的第一句当成身份（v0.16.0 实测：真人描述第一句有 80 多字，整段塞进身份行会被截断）。
        // 规则：① persona title 按「·｜|,，、/」拆出 身份 · 所属；② 名字后面括号里的字（如「潇潇下（38岁）」）；③ 描述首行 ≤ 16 字且含分隔符。
        const splitDuan = (txt) => {
            const arr = String(txt || '').split(/[·•｜|,，、/]/).map((x) => x.trim()).filter(Boolean);
            return arr;
        };
        let 身份 = '';
        let 所属 = '';
        // title 常见两种写法：「身份：门派弟子」「门派弟子·青云宗」「某派弟子·门派」，也可能是年龄「38岁」——年龄不当身份
        const nianLing = /^\d+\s*岁$/;
        const titleClean = String(title || '').replace(/^身份\s*[:：]\s*/, '').trim();
        const tDuan = splitDuan(titleClean);
        if (tDuan.length >= 2) {
            [身份, 所属] = tDuan;
        } else if (tDuan.length === 1 && !nianLing.test(tDuan[0])) {
            身份 = tDuan[0];
        }
        // 名字后面的括号（如「张三（剑客）」）：是「身份」类型的才拿去当身份，「38岁」这种年龄跳过
        if (!身份) {
            const kuo = String(c.name1 || '').match(/[（(]([^）)]{1,20})[）)]/);
            if (kuo && !/^\d+\s*岁$/.test(kuo[1].trim())) 身份 = kuo[1].trim();
        }
        if (!身份 && desc) {
            const diYi = desc.split(/\n/)[0].replace(/^[#\s*>-]+/, '').trim();
            if (diYi.length <= 16 && /[·•｜|,，、\/]/.test(diYi)) {
                const p = splitDuan(diYi);
                if (p.length >= 2) {
                    [身份, 所属] = p;
                }
            }
        }
        // 去掉身份里重复出现的名字（title 有时写「潇潇下·38岁」）
        if (身份 === name) 身份 = '';
        return { name, desc, title, avatar: 头像, 身份, 所属 };
    }

    /** 玩家扫描回调：角色库「玩家」标签页的数据来源 */
    const youXiaCtx = {
        /** 扫描玩家信息：玩家 = 当前聊天里正在用的玩家身份（persona）。没打开聊天返回 null */
        async saoMiaoYouXia() {
            if (!huoQuDangQianCunDang()) return null;
            const ren = saoMiaoYouXiaRenWu();
            return {
                name: ren.name,
                desc: ren.desc,
                title: ren.title,
                avatar: ren.avatar,
                身份: ren.身份,
                所属: ren.所属,
                shuXing: qiuShuXing(ren.desc),
            };
        },

        /** 扫描这份存档正在用的世界书里的属性分类（不看别的世界书）；没打开聊天返回 [] */
        async saoMiaoLeiBie() {
            if (!huoQuDangQianCunDang()) return [];
            let books = [];
            try {
                books = await saoMiaoJiuGuanShiJieShu();
            } catch {
                return [];
            }
            const found = [];
            for (const book of books) {
                const text = JSON.stringify(book.entries || []);
                for (const ci of SHU_XING_LEI_BIE_CI) {
                    if (text.includes(ci) && !found.includes(ci)) found.push(ci);
                }
            }
            return found;
        },

        /** 当前存档的名字（数据的分开键）；没打开聊天返回空字符串 */
        async quGuShiMing() {
            return huoQuDangQianCunDang()?.jian || '';
        },

        /** 读取这份存档已保存的属性类别。没有存档或没保存过 → 空，不再回退到别的存档 */
        async quLeiBie(guShiMing) {
            if (!guShiMing) return [];
            const map = getSettings?.()?.youXiaLeiBie;
            return map && typeof map === 'object' && Array.isArray(map[guShiMing]) ? map[guShiMing] : [];
        },

        /** 保存这份存档的属性类别（没有存档时报错，不默默丢掉） */
        async baoCunLeiBie(guShiMing, leiBie) {
            if (!guShiMing) throw new Error(CUN_DANG_TISHI);
            const s = getSettings?.();
            if (!s) return;
            if (!s.youXiaLeiBie || typeof s.youXiaLeiBie !== 'object') s.youXiaLeiBie = {};
            s.youXiaLeiBie[guShiMing] = leiBie;
            persist?.();
        },

        /** 非玩家角色 = 当前聊天里的角色（群聊取群成员）。没打开聊天返回空 */
        async loadCharacters(kind) {
            if (kind !== 'npc' || !huoQuDangQianCunDang()) return [];
            const c = globalThis.SillyTavern?.getContext?.() || {};
            let list = [];
            if (c.groupId) {
                const g = (c.groups || []).find((x) => String(x.id) === String(c.groupId));
                list = (g?.members || []).map((av) => (c.characters || []).find((x) => x.avatar === av)).filter(Boolean);
            } else {
                const ch = c.characters?.[c.characterId];
                if (ch) list = [ch];
            }
            return list.map((ch) => ({
                name: ch.name || '未命名角色',
                desc: String(ch.description || '').replace(/\s+/g, ' ').trim().slice(0, 200),
                avatar: zhengLiTouXiang(ch.avatar),
                身份: [String(ch.title || '').trim(), String(ch.subtitle || '').trim().replace(/\{\{\s*char\s*\}\}/gi, String(ch.name || '').trim())]
                    .filter(Boolean)
                    .join(' · ')
                    .slice(0, 24),
            }));
        },
    };

    /* ---------------- 世界书（按需加载） ---------------- */

    async function dakaiShiJieShu() {
        if (!win || destroyed || currentView === 'worldbook') return;
        if (worldBook) {
            worldBook.reload?.(); // 已挂载：按当前存档重新扫描
        } else {
            if (loadingWorldBook) return;
            loadingWorldBook = true;
            try {
                const m = await jiaZaiMoKuai(SHI_JIE_SHU_JS);
                if (!win || destroyed) return;
                worldBook = m.mountWorldBook(win.querySelector('#wdjg-view-worldbook'), {
                    toast,
                    loadJiuGuanBooks: saoMiaoJiuGuanShiJieShu,
                    loadYuSheShu: () => saoMiaoYuSheShiJieShu(() => globalThis.SillyTavern?.getContext?.() || {}),
                });
            } catch (err) {
                toast('世界书面板加载失败：' + (err?.message || err));
                return;
            } finally {
                loadingWorldBook = false;
            }
        }
        showView('worldbook');
    }

    /* ---------------- 物品（按需加载） ---------------- */

    /** 物品面板的数据接口：走服务端插件，错误原因原样显示 */
    const wuPinCtx = {
        api(luJing, shuJu, fangFa) {
            // 物品按存档分开保存：每次请求都带上当前存档；没打开聊天就直接报错，不请求服务端
            const cun = huoQuDangQianCunDang();
            if (!cun) throw new Error(CUN_DANG_TISHI);
            if (fangFa === 'GET') {
                const sep = luJing.includes('?') ? '&' : '?';
                return qingQiuChaJian(luJing + sep + '存档=' + encodeURIComponent(cun.jian), undefined, 'GET');
            }
            return qingQiuChaJian(luJing, { ...(shuJu || {}), 存档: cun.jian }, fangFa);
        },
        toast,
    };

    /* ---------------- 世界图鉴（按需加载；识别在 TuJianZiDong.js 里常驻，不依赖这里） ---------------- */

    async function dakaiTuJian(journal = false) {
        if (!win || destroyed || currentView === 'tujian') return;
        if (!tuJianPanel) {
            if (loadingTuJian) return;
            loadingTuJian = true;
            try {
                const m = await jiaZaiMoKuai(TU_JIAN_JS);
                if (!win || destroyed) return;
                tuJianPanel = m.mountTuJian(win.querySelector('#wdjg-view-tujian'), {
                    journal,
                    getContext: () => globalThis.SillyTavern?.getContext?.() || null,
                    getSettings,
                    persist,
                    toast,
                });
            } catch (err) {
                toast('世界图鉴加载失败：' + (err?.message || err));
                return;
            } finally {
                loadingTuJian = false;
            }
        } else {
            tuJianPanel.setJournal(journal);
        }
        showView('tujian');
    }

    async function dakaiWuPin() {
        if (!win || destroyed || currentView === 'items') return;
        if (!itemPanel) {
            if (loadingItemPanel) return;
            loadingItemPanel = true;
            try {
                const m = await jiaZaiMoKuai(WU_PIN_JS);
                if (!win || destroyed) return;
                itemPanel = m.mountItemPanel(win.querySelector('#wdjg-view-items'), wuPinCtx);
            } catch (err) {
                toast('物品面板加载失败：' + (err?.message || err));
                return;
            } finally {
                loadingItemPanel = false;
            }
        } else {
            // 已经挂载过：每次打开都重新取一次数据，改了文件夹 / 样式马上看到
            itemPanel.reload?.();
        }
        showView('items');
    }

    /* ---------------- 字符串提取（设置面板里的入口，按需加载） ---------------- */

    async function dakaiZiFu() {
        if (!win || destroyed || currentView === 'zifu') return;
        if (zifuPanel) {
            zifuPanel.reload?.();
        } else {
            if (loadingZiFu) return;
            loadingZiFu = true;
            try {
                const m = await jiaZaiMoKuai(ZI_FU_JS);
                if (!win || destroyed) return;
                zifuPanel = m.mountZiFuChuanTiQu(win.querySelector('#wdjg-view-zifu'), {
                    getContext: () => globalThis.SillyTavern?.getContext?.() || null,
                    getSettings,
                    persist,
                    toast,
                });
            } catch (err) {
                toast('字符串提取面板加载失败：' + (err?.message || err));
                return;
            } finally {
                loadingZiFu = false;
            }
        }
        showView('zifu');
    }

    /* ---------------- 提示词（设置面板里的入口，按需加载；v0.18.0） ---------------- */

    async function dakaiTiShi() {
        if (!win || destroyed || currentView === 'tishi') return;
        if (tiShiPanel) {
            tiShiPanel.reload?.();
        } else {
            if (loadingTiShi) return;
            loadingTiShi = true;
            try {
                const m = await jiaZaiMoKuai(TI_SHI_JS);
                if (!win || destroyed) return;
                tiShiPanel = m.mountTiShiYuShe(win.querySelector('#wdjg-view-tishi'), {
                    getContext: () => globalThis.SillyTavern?.getContext?.() || null,
                    getSettings,
                    persist,
                    toast,
                });
            } catch (err) {
                toast('提示词面板加载失败：' + (err?.message || err));
                return;
            } finally {
                loadingTiShi = false;
            }
        }
        showView('tishi');
    }

    /* ---------------- 开发者面板（按需加载） ---------------- */

    async function dakaiKaiFaZhe() {
        if (!win || destroyed || currentView === 'dev') return;
        if (!devPanel) {
            if (loadingDevPanel) return;
            loadingDevPanel = true;
            try {
                const m = await jiaZaiMoKuai(KAI_FA_ZHE_JS);
                if (!win || destroyed) return;
                devPanel = m.mountDeveloperView(win.querySelector('#wdjg-view-dev'), {
                    version,
                    jianChaFuWu,
                    toast,
                    getSettings,
                    getStContext: () => globalThis.SillyTavern?.getContext?.() || null,
                    openApiLib: (tab) => apiCtx?.openApiLib?.(tab),
                });
            } catch (err) {
                toast('开发者面板加载失败：' + (err?.message || err));
                return;
            } finally {
                loadingDevPanel = false;
            }
        }
        showView('dev');
    }

    /* ---------------- 界面款式选择（设置面板里的入口，按需加载） ---------------- */

    async function dakaiKuanShi() {
        if (!win || destroyed || currentView === 'kuanshi') return;
        if (kuanShiPanel) {
            kuanShiPanel.refresh?.();
        } else {
            if (loadingKuanShi) return;
            loadingKuanShi = true;
            try {
                const m = await jiaZaiMoKuai(KUAN_SHI_XUAN_ZE_JS);
                if (!win || destroyed) return;
                kuanShiPanel = m.mountKuanShiView(win.querySelector('#wdjg-view-kuanshi'), {
                    getSettings,
                    persist,
                    toast,
                    // 选中款式后立即套到主面板上
                    onApply: (id) => yingYongKuanShi(win, id),
                });
            } catch (err) {
                toast('款式选择加载失败：' + (err?.message || err));
                return;
            } finally {
                loadingKuanShi = false;
            }
        }
        showView('kuanshi');
    }

    /* ---------------- 当前世界（按需加载；v0.11.0 起 = 角色库 / 世界书 / 物品 三个签页 + 意见本页脚） ---------------- */

    /**
     * 打开当前世界；tab 传 'opinion' 一打开直接进「意见本」（原万界背包的意见本）
     * v0.16.0 起「背包」不在当前世界签页里了：入口在「角色属性」面板右页页脚（dakaiJiaoSeShuXing 传 wuPin）
     */
    async function dakaiDangQianShiJie(tab) {
        if (!win || destroyed) return;
        if (currentView === 'characters' && !tab) return;
        if (dangQianShiJie) {
            if (!tab) dangQianShiJie.reload?.(); // 已挂载：按当前存档重新取数据
        } else {
            if (loadingDangQian) return;
            loadingDangQian = true;
            try {
                const m = await jiaZaiMoKuai(DANG_QIAN_SHI_JIE_JS);
                if (!win || destroyed) return;
                dangQianShiJie = m.mountDangQianShiJie(win.querySelector('#wdjg-view-characters'), {
                    toast,
                    getContext: () => globalThis.SillyTavern?.getContext?.() || null,
                    getSettings,
                    persist,
                    youXia: youXiaCtx,
                    wuPin: wuPinCtx,
                    // v0.20.0：主面板不再放「角色属性」卡，入口挪到 当前世界 → 角色库 → 玩家 的人物卡上
                    openJiaoSeShuXing: dakaiJiaoSeShuXing,
                    loadJiuGuanBooks: saoMiaoJiuGuanShiJieShu,
                    openApiLib: (tab) => apiCtx?.openApiLib?.(tab),
                    // 提示词签页「写入开局状态」成功后：世界书签页挂着就让它重新扫一遍（自定义世界书多了条目）
                    onSynced: () => {
                        // 通知各面板（世界书 / 物品 / 角色属性…）按需刷新；当前世界里的世界书签页挂着时会跟着刷新
                        try {
                            globalThis.dispatchEvent(new CustomEvent('wdjg-ziding-changed'));
                        } catch {
                            /* 忽略 */
                        }
                    },
                    openedWith: tab || '',
                });
            } catch (err) {
                toast('当前世界加载失败：' + (err?.message || err));
                return;
            } finally {
                loadingDangQian = false;
            }
        }
        showView('characters');
        if (tab && dangQianShiJie) dangQianShiJie.switchTo?.(tab === 'opinion' ? 'opinion' : tab);
    }

    /* ---------------- 万界背包（按需加载；通用存储区：角色 / 物品 / 技能 / 意见本） ---------------- */

    async function dakaiWanJieBeiBao(tab) {
        if (!win || destroyed) return;
        if (currentView === 'wanjie' && !tab) return;
        if (wanJiePanel) {
            if (!tab) wanJiePanel.reload?.(); // 已挂载：按当前存档重新取数据
        } else {
            if (loadingWanJie) return;
            loadingWanJie = true;
            try {
                const m = await jiaZaiMoKuai(WAN_JIE_BEI_BAO_JS);
                if (!win || destroyed) return;
                wanJiePanel = m.mountWanJieBeiBao(win.querySelector('#wdjg-view-wanjie'), {
                    toast,
                    getContext: () => globalThis.SillyTavern?.getContext?.() || null,
                    openedWith: tab || '',
                });
            } catch (err) {
                toast('万界背包加载失败：' + (err?.message || err));
                return;
            } finally {
                loadingWanJie = false;
            }
        }
        showView('wanjie');
        if (tab && wanJiePanel) wanJiePanel.switchTo?.(tab === 'opinion' ? '意见本' : tab);
    }

    /* ---------------- 插件集成智能体（按需加载） ---------------- */

    async function dakaiZhiNengTi() {
        if (!win || destroyed || currentView === 'agent') return;
        if (zhiNengTiPanel) {
            zhiNengTiPanel.reload?.();
        } else {
            if (loadingZhiNengTi) return;
            loadingZhiNengTi = true;
            try {
                const m = await jiaZaiMoKuai(ZHI_NENG_TI_JS);
                if (!win || destroyed) return;
                zhiNengTiPanel = m.mountZhiNengTi(win.querySelector('#wdjg-view-agent'), {
                    toast,
                    getContext: () => globalThis.SillyTavern?.getContext?.() || null,
                    getSettings,
                    persist,
                    gotoOpinion: () => dakaiWanJieBeiBao('opinion'),
                    gotoTuJian: () => dakaiTuJian(),
                    resetRect: () => floating?.reset(),
                });
            } catch (err) {
                toast('智能体面板加载失败：' + (err?.message || err));
                return;
            } finally {
                loadingZhiNengTi = false;
            }
        }
        showView('agent');
    }

    /* ---------------- 角色属性（按需加载；线装书对页：人物卡 + 可翻页的属性册） ---------------- */

    /**
     * 打开角色属性面板。
     *   ren 省略 → 玩家那份；ren = { 类型:'npc', 名称, 头像?, 身份?, 所属?, 简介? } → 该非玩家 NPC 那份（v0.20.0）。
     * 已经挂载过：先 reload() 再 open(ren)（reload 会把 ren 清回玩家、回到第一页，open 再指定对象）。
     */
    async function dakaiJiaoSeShuXing(ren) {
        if (!win || destroyed) return;
        if (currentView === 'jssx' && !ren) return;
        if (jiaoSeShuXingPanel) {
            jiaoSeShuXingPanel.reload?.();
            jiaoSeShuXingPanel.open?.(ren ? { ren } : null);
        } else {
            if (loadingJiaoSeShuXing) return;
            loadingJiaoSeShuXing = true;
            try {
                const m = await jiaZaiMoKuai(JIAO_SE_SHU_XING_JS);
                if (!win || destroyed) return;
                jiaoSeShuXingPanel = m.mountJiaoSeShuXing(win.querySelector('#wdjg-view-jssx'), {
                    toast,
                    getContext: () => globalThis.SillyTavern?.getContext?.() || null,
                    getSettings,
                    persist,
                    // 右页页脚的「背包」：当前世界存档里玩家 / NPC 的个人背包（/tujian/world + 存档转移）
                    wuPin: wuPinCtx,
                });
                if (ren) jiaoSeShuXingPanel.open?.({ ren });
            } catch (err) {
                toast('角色属性面板加载失败：' + (err?.message || err));
                return;
            } finally {
                loadingJiaoSeShuXing = false;
            }
        }
        showView('jssx');
    }

    /* ---------------- 视图切换 ---------------- */

    function showView(name) {
        if (!win) return;
        currentView = name;
        win.querySelector('#wdjg-view-main').classList.toggle('active', name === 'main');
        win.querySelector('#wdjg-view-settings').classList.toggle('active', name === 'settings');
        win.querySelector('#wdjg-view-characters').classList.toggle('active', name === 'characters');
        win.querySelector('#wdjg-view-wanjie').classList.toggle('active', name === 'wanjie');
        win.querySelector('#wdjg-view-worldbook').classList.toggle('active', name === 'worldbook');
        win.querySelector('#wdjg-view-items').classList.toggle('active', name === 'items');
        win.querySelector('#wdjg-view-dev').classList.toggle('active', name === 'dev');
        win.querySelector('#wdjg-view-zifu').classList.toggle('active', name === 'zifu');
        win.querySelector('#wdjg-view-tishi').classList.toggle('active', name === 'tishi');
        win.querySelector('#wdjg-view-tujian').classList.toggle('active', name === 'tujian');
        win.querySelector('#wdjg-view-kuanshi').classList.toggle('active', name === 'kuanshi');
        win.querySelector('#wdjg-view-agent').classList.toggle('active', name === 'agent');
        win.querySelector('#wdjg-view-jssx').classList.toggle('active', name === 'jssx');
        setSettingsButtonActive(win.querySelector('#wdjg-btn-settings'), name === 'settings');
        const backBtn = win.querySelector('#wdjg-btn-back');
        if (backBtn) backBtn.style.display = ['characters', 'wanjie', 'worldbook', 'items', 'dev', 'zifu', 'tishi', 'tujian', 'kuanshi', 'agent', 'jssx'].includes(name) ? '' : 'none';
    }

    /* ---------------- 开关 / 销毁 ---------------- */

    function kaiQi() {
        if (!win) return;
        win.classList.add('open');
        floating?.refresh();
    }

    function onKeydown(e) {
        if (e.key === 'Escape' && win && win.classList.contains('open')) guanBi();
    }

    /** 关闭 = 退出：子面板 + 主窗口 + 样式 + 监听全部清掉，只留顶栏按钮 */
    function guanBi() {
        if (destroyed) return;
        destroyed = true;

        document.removeEventListener('keydown', onKeydown);
        quXiaoCunDang();
        window.removeEventListener('wdjg-save-restored', shuaXinCunDang);

        // 先销毁登记过的子面板（方案库 / 语言API设置 / 它们自己的监听和样式）
        zhiXingQingLi();

        dangQianShiJie?.destroy?.();
        dangQianShiJie = null;

        wanJiePanel?.destroy?.();
        wanJiePanel = null;

        worldBook?.destroy?.();
        worldBook = null;

        itemPanel?.destroy?.();
        itemPanel = null;

        zifuPanel?.destroy?.();
        zifuPanel = null;

        tiShiPanel?.destroy?.();
        tiShiPanel = null;

        tuJianPanel?.destroy?.();
        tuJianPanel = null;

        devPanel?.destroy?.();
        devPanel = null;

        kuanShiPanel?.destroy?.();
        kuanShiPanel = null;

        zhiNengTiPanel?.destroy?.();
        zhiNengTiPanel = null;

        jiaoSeShuXingPanel?.destroy?.();
        jiaoSeShuXingPanel = null;

        floating?.destroy();
        floating = null;

        win?.remove();
        win = null;

        clearTimeout(toastTimer);
        document.getElementById('wdjg-toast')?.remove();

        // 卸载面板用到的样式（顶栏按钮的样式保留）
        xieZaiCss(SHE_ZHI_CSS);
        xieZaiCss(ZHU_CSS);
        xieZaiCss(GONG_GONG_CSS);
        xieZaiCss(WU_PIN_CSS);
        // 卸载款式的样式（不带 el，只卸载）
        yingYongKuanShi(null, null);

        onClose?.();
    }

    // 切换聊天（存档）时，已经打开的子面板跟着换成这份存档的数据
    function shuaXinCunDang() {
        if (destroyed) return;
        dangQianShiJie?.reload?.();
        wanJiePanel?.reload?.();
        worldBook?.reload?.();
        itemPanel?.reload?.();
        zhiNengTiPanel?.reload?.();
        jiaoSeShuXingPanel?.reload?.();
    }
    const quXiaoCunDang = dingYueCunDang(shuaXinCunDang);
    window.addEventListener('wdjg-save-restored', shuaXinCunDang);

    build();
    kaiQi();

    return {
        guanBi,
        kaiQi,
        isOpen: () => !!win && win.classList.contains('open'),
        reset: () => floating?.reset(),
    };
}

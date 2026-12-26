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
import { jiaZaiMoKuai } from './AnXuJiaZai.js';
import { zhiXingQingLi } from './ZhuTiQingLi.js';
import { initFloatingWindow } from './ChuangKou.js';
import { mountMainView, mountSettingsButton, setSettingsButtonActive } from '../../主面板/脚本/Zhu-ChuangKou.js';
const ZI_FU_JS = new URL('../../主面板/设置面板/字符串提取/脚本/ZiFuChuanTiQu.js', import.meta.url).href;

const GONG_GONG_CSS = new URL('../外观/GongGongYangShi.css', import.meta.url).href;
const ZHU_CSS = new URL('../../主面板/外观/Zhu-ChuangKou.css', import.meta.url).href;
const SHE_ZHI_CSS = new URL('../../主面板/设置面板/外观/SheZhi-ChuangKou.css', import.meta.url).href;
const SHE_ZHI_JS = new URL('../../主面板/设置面板/脚本/SheZhi-ChuangKou.js', import.meta.url).href;
const API_KU_JS = new URL('../../主面板/设置面板/API设置面板/方案库/脚本/YuYanAPIKu.js', import.meta.url).href;
const JIAO_SE_KU_JS = new URL('../../../插件功能区/故事区/人物/界面的脚本/角色库.js', import.meta.url).href;
const SHI_JIE_SHU_JS = new URL('../../../插件功能区/故事区/世界书/界面框架/世界书.js', import.meta.url).href;
const WU_PIN_JS = new URL('../../../插件功能区/故事区/物品/脚本/WuPin.js', import.meta.url).href;
const WU_PIN_CSS = new URL('../../../插件功能区/故事区/物品/框架面板/物品面板.css', import.meta.url).href;
/* 酒馆 public/ 根目录：本文件在 <酒馆>/public/scripts/extensions/third-party/wo-de-jiuguan/插件本体/公共/脚本/，往上 7 层才到 public/
 * （注意：world-info.js / power-user.js 在 scripts/ 下面，script.js 在 public/ 根上；层数错了会 404） */
const JIU_GUAN_GEN = new URL('../../../../../../../', import.meta.url);
const JIU_GUAN_SHI_JIE_SHU_MOD = new URL('scripts/world-info.js', JIU_GUAN_GEN).href;
const JIU_GUAN_SCRIPT_MOD = new URL('script.js', JIU_GUAN_GEN).href;
const JIU_GUAN_POWER_USER_MOD = new URL('scripts/power-user.js', JIU_GUAN_GEN).href;
const KAI_FA_ZHE_JS = new URL('../../主面板/开发者/开发者框架面板/脚本/KaiFaKuangJia.js', import.meta.url).href;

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

let huanCunDeTou = null;

/** 酒馆的请求头（带 CSRF 令牌）；拿不到就返回空对象 */
async function jiuGuanTou() {
    if (huanCunDeTou) return huanCunDeTou;
    try {
        const m = await import(JIU_GUAN_SCRIPT_MOD);
        huanCunDeTou = typeof m.getRequestHeaders === 'function' ? m.getRequestHeaders() || {} : {};
    } catch {
        huanCunDeTou = {};
    }
    return huanCunDeTou;
}

/** 请求酒馆接口；失败抛中文错误 */
async function qingQiuJiuGuan(luJing, shuJu, fangFa = 'POST') {
    const tou = { Accept: 'application/json' };
    if (shuJu !== undefined) {
        Object.assign(tou, await jiuGuanTou(), { 'Content-Type': 'application/json' });
    }
    let res;
    try {
        res = await faSong('酒馆接口', luJing, {
            method: fangFa,
            headers: tou,
            body: shuJu === undefined ? undefined : JSON.stringify(shuJu),
            cache: 'no-store',
        });
    } catch {
        throw new Error('连不上酒馆服务，请确认酒馆还在运行');
    }
    if (!res.ok) throw new Error(`酒馆接口 ${luJing} 返回 ${res.status}`);
    try {
        return await res.json();
    } catch {
        throw new Error(`酒馆接口 ${luJing} 返回的不是 JSON`);
    }
}

/** 请求本扩展的服务端插件（/api/plugins/wo-de-jiuguan/…）。
 *  失败时优先显示服务端返回的中文原因（{ ok:false, cuo }），没装服务端插件时给出安装提示 */
async function qingQiuChaJian(luJing, shuJu, fangFa = 'POST') {
    const tou = { Accept: 'application/json' };
    if (fangFa !== 'GET') Object.assign(tou, await jiuGuanTou(), { 'Content-Type': 'application/json' });
    let res;
    try {
        res = await faSong('服务端插件', '/api/plugins/wo-de-jiuguan' + luJing, {
            method: fangFa,
            headers: tou,
            body: fangFa === 'GET' || shuJu === undefined ? undefined : JSON.stringify(shuJu),
            cache: 'no-store',
        });
    } catch {
        throw new Error('连不上酒馆服务，请确认酒馆还在运行');
    }
    let data = null;
    try {
        data = await res.json();
    } catch {
        /* 不是 JSON：多半是服务端插件没装（酒馆回的是 404 页面） */
    }
    if (!data) {
        if (res.status === 404) throw new Error(await zhenDuanFuWu());
        throw new Error(`酒馆接口返回 ${res.status}`);
    }
    if (!res.ok || data.ok === false) throw new Error(data.cuo || `酒馆接口返回 ${res.status}`);
    return data;
}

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
    let characterLib = null;
    let loadingCharacters = false;
    let worldBook = null;
    let loadingWorldBook = false;
    let itemPanel = null;
    let loadingItemPanel = false;
    let zifuPanel = null;
    let loadingZiFu = false;
    let devPanel = null;
    let loadingDevPanel = false;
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
                <div class="wdjg-view" id="wdjg-view-worldbook"></div>
                <div class="wdjg-view" id="wdjg-view-items"></div>
                <div class="wdjg-view" id="wdjg-view-dev"></div>
                <div class="wdjg-view" id="wdjg-view-zifu"></div>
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
            openCharacters: dakaiJiaoSeKu,
            openWorldBook: dakaiShiJieShu,
            openItems: dakaiWuPin,
            openDev: dakaiKaiFaZhe,
        });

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
        win.querySelector('#wdjg-btn-back').addEventListener('click', () => showView(currentView === 'zifu' ? 'settings' : 'main'));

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

    /** 玩家扫描回调：角色库「玩家」标签页的数据来源 */
    const youXiaCtx = {
        /** 扫描玩家信息：玩家 = 当前聊天里正在用的玩家身份（persona）。没打开聊天返回 null */
        async saoMiaoYouXia() {
            if (!huoQuDangQianCunDang()) return null;
            const c = globalThis.SillyTavern?.getContext?.() || {};
            const name = String(c.name1 || '').trim() || '玩家';
            const desc = String(c.powerUserSettings?.persona_description || '').slice(0, 2000);
            return { name, desc, shuXing: qiuShuXing(desc) };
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
            }));
        },
    };

    async function dakaiJiaoSeKu() {
        if (!win || destroyed || currentView === 'characters') return;
        if (characterLib) {
            characterLib.reload?.(); // 已挂载：按当前存档重新取数据
        } else {
            if (loadingCharacters) return;
            loadingCharacters = true;
            try {
                const m = await jiaZaiMoKuai(JIAO_SE_KU_JS);
                if (!win || destroyed) return;
                characterLib = m.mountCharacterLibrary(win.querySelector('#wdjg-view-characters'), {
                    toast,
                    ...youXiaCtx,
                });
            } catch (err) {
                toast('角色库加载失败：' + (err?.message || err));
                return;
            } finally {
                loadingCharacters = false;
            }
        }
        showView('characters');
    }

    /* ---------------- 世界书（按需加载） ---------------- */

    /** 扫描酒馆当前正在使用的世界书（与酒馆组装提示词时的来源一致）：
     *  全局选中 / 当前聊天绑定 / 当前角色主世界书与额外世界书 / 玩家人设世界书 */
    async function saoMiaoJiuGuanShiJieShu() {
        const [wi, sc, pu] = await Promise.all([
            import(JIU_GUAN_SHI_JIE_SHU_MOD),
            import(JIU_GUAN_SCRIPT_MOD),
            import(JIU_GUAN_POWER_USER_MOD),
        ]);

        /** 名称 → 来源列表（同一本书可能来自多处） */
        const laiYuan = new Map();
        const jia = (name, from) => {
            if (!name || typeof name !== 'string') return;
            if (!laiYuan.has(name)) laiYuan.set(name, []);
            const list = laiYuan.get(name);
            if (!list.includes(from)) list.push(from);
        };

        (wi.selected_world_info || []).forEach((n) => jia(n, '全局'));
        jia(sc.chat_metadata?.[wi.METADATA_KEY], '当前聊天');

        const ch = sc.characters?.[sc.this_chid];
        jia(ch?.data?.extensions?.world, '当前角色');
        const fileName = ch?.avatar ? String(ch.avatar).replace(/\.[^/.]+$/, '') : '';
        const extra = wi.world_info?.charLore?.find((e) => e.name === fileName);
        (extra?.extraBooks || []).forEach((n) => jia(n, '当前角色'));

        jia(pu.power_user?.persona_description_lorebook, '玩家人设');

        // 只保留酒馆里真实存在的世界书（已删除的引用直接忽略）
        const exist = Array.isArray(wi.world_names) && wi.world_names.length ? new Set(wi.world_names) : null;

        const result = [];
        for (const [name, from] of laiYuan) {
            if (exist && !exist.has(name)) continue;
            const desc = '来源：' + from.join(' · ');
            try {
                const full = await qingQiuJiuGuan('/api/worldinfo/get', { name });
                const raw = full?.entries && typeof full.entries === 'object' ? Object.values(full.entries) : [];
                const entries = raw.map((e) => {
                    const keys = Array.isArray(e?.key) ? e.key.join(', ') : String(e?.key || '');
                    return {
                        key: keys || e?.comment || '未命名条目',
                        content: e?.content || '',
                        enabled: !e?.disable,
                    };
                });
                result.push({ name, desc, enabled: true, entries });
            } catch {
                /* 单本读取失败也保留在列表里，只是没有条目 */
                result.push({ name, desc, enabled: true, entries: [] });
            }
        }
        return result;
    }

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

    /* ---------------- 视图切换 ---------------- */

    function showView(name) {
        if (!win) return;
        currentView = name;
        win.querySelector('#wdjg-view-main').classList.toggle('active', name === 'main');
        win.querySelector('#wdjg-view-settings').classList.toggle('active', name === 'settings');
        win.querySelector('#wdjg-view-characters').classList.toggle('active', name === 'characters');
        win.querySelector('#wdjg-view-worldbook').classList.toggle('active', name === 'worldbook');
        win.querySelector('#wdjg-view-items').classList.toggle('active', name === 'items');
        win.querySelector('#wdjg-view-dev').classList.toggle('active', name === 'dev');
        win.querySelector('#wdjg-view-zifu').classList.toggle('active', name === 'zifu');
        setSettingsButtonActive(win.querySelector('#wdjg-btn-settings'), name === 'settings');
        const backBtn = win.querySelector('#wdjg-btn-back');
        if (backBtn) backBtn.style.display = ['characters', 'worldbook', 'items', 'dev', 'zifu'].includes(name) ? '' : 'none';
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

        // 先销毁登记过的子面板（方案库 / 语言API设置 / 它们自己的监听和样式）
        zhiXingQingLi();

        characterLib?.destroy?.();
        characterLib = null;

        worldBook?.destroy?.();
        worldBook = null;

        itemPanel?.destroy?.();
        itemPanel = null;

        zifuPanel?.destroy?.();
        zifuPanel = null;

        devPanel?.destroy?.();
        devPanel = null;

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

        onClose?.();
    }

    // 切换聊天（存档）时，已经打开的子面板跟着换成这份存档的数据
    const quXiaoCunDang = dingYueCunDang(() => {
        if (destroyed) return;
        characterLib?.reload?.();
        worldBook?.reload?.();
        itemPanel?.reload?.();
    });

    build();
    kaiQi();

    return {
        guanBi,
        kaiQi,
        isOpen: () => !!win && win.classList.contains('open'),
        reset: () => floating?.reset(),
    };
}

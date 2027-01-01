/**
 * JiaoSeShuXing.js — 「角色属性」面板（位置：插件本体/主面板/角色属性/框架/脚本/）
 * 样式：../外观/JiaoSeShuXing.css    素材：../../素材/（底图、头像、九宫格切件，全部内置生图 API 出的成品）
 *
 * 原型：第三版「线装书对页」参考图（.workbuddy/tmp/jssx/fangan3_v.jpg）。
 *   · 左页 = 人物卡：圆框头像 / 姓名 / 身份（身份 · 所属）/ 编号 / 页脚朱印
 *   · 中缝 = 装订线
 *   · 右页 = 属性册：标题「角色属性」+ 朱印 + 花饰线；
 *              册页签（五维 / 状态 / 属性 / 战绩 …）可自由增减与改名；
 *              一页一页翻（‹ 上一页 / 下一页 ›，也可点页签、按左右方向键），
 *              页底显示「第壹页 · 共叁页」；
 *              底部「背包 / 编辑 / 重置」木刻方钮。
 *   v0.16.0：「背包」入口挪到这里（原「当前世界」面板的「我的背包」签页，不和世界书 / 物品排在一起）。
 *              点右页页脚「背包」→ 右页换成背包册（同纸笺样式）：可看 玩家 / NPC 的个人背包（只展示拥有物），
 *              「重新整理」按这份聊天的存档重新同步，「存档转移」把当前世界 + 图鉴写进存档文件夹；
 *              左上「‹ 返回」回到属性册。数据来自 /tujian/world（当前世界.json）与 CangKuTongBu.js。
 *
 * 数据：按「当前存档」分开，存扩展设置（getSettings / persist），键 jiaoSeShuXing（参照角色库 youXiaLeiBie 的存法）：
 *   { [存档 jian]: { 姓名, 身份, 所属, 编号, 头像?, 页:[{ 标题, 类型, 项:[{ 名, 值 }] }] } }
 *   字段缺省时从酒馆 persona（name1 / persona_description）和当前角色卡取一份名字 / 身份，
 *   属性数值由玩家在「编辑」里自己填（不臆造数值）。
 *
 * v0.20.0：支持「非玩家」——open({ ren })，ren 是 NPC 时（{ 类型:'npc', 名称, 头像?, 简介?, 身份?, 所属? }）：
 *   自填属性存 jiaoSeShuXing[存档 jian].NPC[名称]；故事资料实时读当前存档的人物档案，不读酒馆角色卡，
 *   不会拿玩家 persona 兜底；右页标题旁多一枚「非玩家」小签（标题仍是「角色属性」）。
 *   再点玩家的入口 → open() / open({ ren: 玩家 }) 切回玩家那份。
 *
 * 导出：mountJiaoSeShuXing(container, ctx) → { reload, destroy, open }
 *   ctx.toast(text)        小提示（可选）
 *   ctx.getContext?()      酒馆 getContext（取当前存档 / persona / 角色卡）
 *   ctx.getSettings?()     扩展设置（必填，数据来源）
 *   ctx.persist?()         保存扩展设置
 *   ctx.wuPin?             可选：物品/存档接口（保留给后续扩展）；背包现在直接走 CangKuTongBu + /tujian/world
 */
import { loadCss, xieZaiCss } from '../../../../公共/脚本/YangShiJiaZai.js';
import { huoQuDangQianCunDang } from '../../../../公共/脚本/CunDang.js';
import { duRenWu } from '../../../../公共/字符串规则/脚本/RenWu.js';
import { qingQiuChaJian } from '../../../../公共/脚本/JiuGuanShuJu.js';
import { shuJuXinXiMing, chongXinZhengLi, baoCunDangQian } from '../../../万界背包/框架/脚本/CangKuTongBu.js';

const CSS_URL = new URL('../外观/JiaoSeShuXing.css', import.meta.url).href;
/** 素材按模块地址算成绝对 URL：面板在别的目录下打开时，写在 HTML 里的相对路径会按文档地址解析而 404 */
const SU_CAI = (name) => new URL('../../素材/' + name, import.meta.url).href;
/** 背包册页脚方钮的小酒坛图标：跟「当前世界」的背包图标同一张素材（当前世界/素材/图标-玩家背包.png） */
const SU_CAI_BAG = new URL('../../../当前世界/素材/图标-玩家背包.png', import.meta.url).href;

/** 五维固定碑名（原型图里那五块竖碑）；自定义页签的维度不限于此 */
const WU_WEI = ['力', '敏', '智', '体', '运'];

/** 默认册页：没保存过数据时给这几页打底（值为空，等玩家在「编辑」里填） */
function moRenYe() {
    return [
        { 标题: '五维', 类型: '五维', 项: WU_WEI.map((名) => ({ 名, 值: '' })) },
        { 标题: '状态', 类型: '状态', 项: [] },
        { 标题: '属性', 类型: '格子', 项: [] },
    ];
}

const SHU_ZI = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾'];

function hanShuZi(n) {
    const v = Math.max(0, Math.floor(Number(n) || 0));
    if (v <= 10) return SHU_ZI[v];
    if (v < 20) return '拾' + SHU_ZI[v - 10];
    const shi = Math.floor(v / 10);
    const ge = v % 10;
    return (shi > 1 ? SHU_ZI[shi] : '') + '拾' + (ge ? SHU_ZI[ge] : '');
}

function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** 存档键：没打开聊天时返回空字符串（不写到公共池里，免得串档） */
function cunJian(ctx) {
    try {
        return huoQuDangQianCunDang(ctx.getContext)?.jian || '';
    } catch {
        return '';
    }
}

/** 整份角色属性的设置池（引用） */
function ciDian(getSettings) {
    const s = getSettings?.() || {};
    if (!s.jiaoSeShuXing || typeof s.jiaoSeShuXing !== 'object') s.jiaoSeShuXing = {};
    return s.jiaoSeShuXing;
}

/** 当前存档的数据（没有就建一份空的；返回引用）。根对象除玩家那份外，v0.20.0 起还挂 NPC: { [名]: 同一份结构 } */
function duShuJu(getSettings, jian) {
    const ci = ciDian(getSettings);
    if (!Object.hasOwn(ci, jian) || !ci[jian] || typeof ci[jian] !== 'object') {
        Object.defineProperty(ci, jian, { value: { 姓名: '', 身份: '', 所属: '', 编号: '', 头像: '', 页: moRenYe() }, writable: true, configurable: true, enumerable: true });
    }
    const d = ci[jian];
    if (!Array.isArray(d.页) || !d.页.length) d.页 = moRenYe();
    // 把每页的项规整成 { 名, 值, 类? }（截图 / 导入的旧数据可能是裸字符串）
    d.页 = d.页.map((ye) => ({
        标题: String(ye?.标题 || '未命名'),
        类型: ye?.类型 === '五维' || ye?.类型 === '状态' || ye?.类型 === '格子' ? ye.类型 : '格子',
        项: Array.isArray(ye?.项)
            ? ye.项.map((it) => (typeof it === 'string' ? { 名: it, 值: '' } : { 名: String(it?.名 ?? ''), 值: String(it?.值 ?? ''), 类: it?.类 || '' }))
            : [],
    }));
    for (const k of ['姓名', '身份', '所属', '编号', '头像']) if (d[k] === undefined) d[k] = '';
    if (!d.NPC || typeof d.NPC !== 'object' || Array.isArray(d.NPC)) d.NPC = {};
    return d;
}

/** 某个非玩家 NPC 的数据（挂在存档根对象的 NPC[名] 下，同一份结构；没有就建一份空的；返回引用） */
function duNpcShuJu(getSettings, jian, npcMing) {
    const d = duShuJu(getSettings, jian);
    const ming = String(npcMing || '未命名').trim() || '未命名';
    if (!Object.hasOwn(d.NPC, ming) || !d.NPC[ming] || typeof d.NPC[ming] !== 'object') {
        Object.defineProperty(d.NPC, ming, { value: { 姓名: '', 身份: '', 所属: '', 编号: '', 头像: '', 页: moRenYe() }, writable: true, configurable: true, enumerable: true });
    }
    const n = d.NPC[ming];
    if (!Array.isArray(n.页) || !n.页.length) n.页 = moRenYe();
    n.页 = n.页.map((ye) => ({
        标题: String(ye?.标题 || '未命名'),
        类型: ye?.类型 === '五维' || ye?.类型 === '状态' || ye?.类型 === '格子' ? ye.类型 : '格子',
        项: Array.isArray(ye?.项)
            ? ye.项.map((it) => (typeof it === 'string' ? { 名: it, 值: '' } : { 名: String(it?.名 ?? ''), 值: String(it?.值 ?? ''), 类: it?.类 || '' }))
            : [],
    }));
    for (const k of ['姓名', '身份', '所属', '编号', '头像']) if (n[k] === undefined) n[k] = '';
    return n;
}

/** 非玩家只取当前故事。属性册的手填部分与故事原文分离，编辑不会改写 AI 档案。 */
function moRenNpc(ren) {
    return {
        name: ren.姓名,
        身份: ren.职业 || '',
        所属: ren.种族 || '',
        头像: '',
    };
}

const GU_SHI_YE = ['档案', '性格', '生平'];

function guShiYe(ka, i) {
    const hang = (k, v = ka[k]) => `<div class="wdjg-jssx-info-row"><b>${esc(k)}</b><span>${esc(v || '—')}</span></div>`;
    const grid = (keys) => `<div class="wdjg-jssx-profile-grid">${keys.map(k => hang(k)).join('')}</div>`;
    const duan = (k) => `<div class="wdjg-jssx-section"><b>${esc(k)}</b><div>${esc(ka[k] || '暂无记载')}</div></div>`;
    const tiao = (items) => (items || []).map(t => {
        const zhi = Math.max(0, Math.min(100, Number(t.比重) || 0));
        return `<div class="wdjg-jssx-trait"><div><b>${esc(t.词)}</b><span>${zhi}%</span></div>
            <div class="wdjg-jssx-meter" aria-hidden="true"><i style="width:${zhi}%"></i></div>
            ${t.说明 ? `<small>${esc(t.说明)}</small>` : ''}</div>`;
    }).join('');
    let text = '';
    if (i === 0) {
        text = hang('姓名') + (ka.别名 ? hang('别名') : '') + grid(['性别', '年龄', '种族', '职业', '身高', '体重', '胸围', '腰围', '臀围', '收入']) + duan('人物介绍');
    } else if (i === 1) {
        text = hang('心情') + `<div class="wdjg-jssx-effect">心情影响 <b>${esc(ka.临时影响 ?? 0)}%</b> · 上限 30%</div>`
            + (tiao(ka.性格条) || hang('性格'))
            + (ka.基础条?.length ? `<details><summary>基础性格 · 不受心情影响</summary>${tiao(ka.基础条)}</details>` : '');
    } else {
        text = duan('经历') + duan('关系网') + duan('物品');
    }
    return `<div class="wdjg-jssx-profile">${text}</div>`;
}

/** 从酒馆取默认的人名 / 身份 / 头像（只在没保存过时用作兜底，不写回） */
function moRenRenWu(ctx) {
    const c = (() => {
        try {
            return ctx.getContext?.() || {};
        } catch {
            return {};
        }
    })();
    // 把 {{user}} / {{char}} / <user> 这类模板占位换成真名（persona 描述里常见）
    const 角色 = c.characters?.[c.characterId] || {};
    const tiHuan = (s) => String(s || '')
        .replace(/\{\{\s*user\s*\}\}/gi, String(c.name1 || '你'))
        .replace(/\{\{\s*char\s*\}\}/gi, String(角色.name || '角色'))
        .replace(/<\s*user\s*>/gi, String(c.name1 || '你'))
        .replace(/<\s*bot\s*>/gi, String(角色.name || '角色'));
    const name = tiHuan(c.name1).trim() || String(角色.name || '').trim() || '未命名';
    const desc = tiHuan(c.powerUserSettings?.persona_description || '').trim();
    let 身份 = '';
    let 所属 = '';
    if (desc) {
        // persona 的描述第一行常写身份，如「剑客 · 江南」或「剑客，江南人士」
        const diYi = desc.split(/\n/)[0].replace(/^[#\s*>-]+/, '').trim().slice(0, 24);
        const p = diYi.split(/[·•｜|,，、/]/).map((x) => x.trim()).filter(Boolean);
        if (p.length >= 2) {
            身份 = p[0];
            所属 = p[1];
        } else if (p.length === 1) {
            身份 = p[0];
        }
    }
    if (!身份 && 角色.name) 身份 = String(角色.name).slice(0, 12);
    // 头像：persona 没有图，退而用当前角色卡的立绘。
    // 酒馆里角色卡头像的真实地址是 /characters/<文件名>（或 /thumbnail?type=avatar&file=<文件名>）；
    // 写 /img/avatars/… 会被当成插件静态资源而 404。给了 http(s) 绝对地址就原样用，否则统一拼 /characters/。
    let 头像 = '';
    const av = 角色.avatar ? String(角色.avatar) : '';
    if (av) {
        const m = av.match(/(?:^|\/)img\/avatars\/([^?#]+)/i);
        const wen = m ? m[1] : av.replace(/^.*\//, '');
        if (/^https?:\/\//i.test(av)) 头像 = av;
        else if (av.startsWith('/characters/')) 头像 = av;
        else 头像 = '/characters/' + encodeURIComponent(decodeURIComponent(wen));
    }
    return { name, 身份, 所属, 头像 };
}

export function mountJiaoSeShuXing(container, ctx = {}) {
    loadCss(CSS_URL);

    let destroyed = false;
    let jian = cunJian(ctx);
    let shuJu = duShuJu(ctx.getSettings, jian || '__none__');
    let moRen = moRenRenWu(ctx);
    // v0.20.0：当前看的是谁的数据。ren 为空 = 玩家（jiaoSeShuXing[存档]），ren 为 NPC = 非玩家（jiaoSeShuXing[存档].NPC[名称]）
    let ren = null;
    let ka = null;
    // 负下标是故事卡的只读签页；非负下标沿用原有手填页，避免将自动档案写回设置。
    const shouYe = () => ka ? -GU_SHI_YE.length : 0;
    let qianYe = 0; // 当前册页下标
    let sheet = ''; // '' | 'edit' | 'reset'（编辑 / 重置 浮层）| 'bag'（背包册，占满右页）
    let bagState = null; // { 载入中, 玩家背包:[], NPC:[], 属性:{}, cuo }
    let bagWho = '玩家';
    let bagSeq = 0;
    const toast = (t) => ctx.toast?.(t);
    const shiNpc = () => !!ren && ren.类型 === 'npc';

    container.innerHTML = `
        <div class="wdjg-jssx">
            <div class="wdjg-jssx-book">
                <div class="wdjg-jssx-page wdjg-jssx-page-l" data-role="left"></div>
                <div class="wdjg-jssx-spine" aria-hidden="true"></div>
                <div class="wdjg-jssx-page wdjg-jssx-page-r" data-role="right"></div>
            </div>
        </div>`;
    const root = container.querySelector('.wdjg-jssx');
    // 全部素材走 CSS 变量（绝对 URL），CSS 里只写 var(--jssx-…)
    const SU_CAI_MAP = {
        '--jssx-bg': '背景-角色属性.jpg',
        '--jssx-avatar': '头像-女子.png',
        '--jssx-mo1': '墨迹-标题.png',
        '--jssx-mo2': '墨迹-短.png',
        '--jssx-line': '墨线-分隔.png',
        '--jssx-bei': '竖碑.png',
        '--jssx-qian': '纸签.png',
        '--jssx-qianzhu': '纸签-朱.png',
        '--jssx-yin': '朱印.png',
        '--jssx-btn': '方钮.png',
        '--jssx-jiao': '角签.png',
        '--jssx-huan': '墨圈-头像.png',
        '--jssx-zhi': '纸笺-编辑.jpg',
    };
    for (const [k, f] of Object.entries(SU_CAI_MAP)) root.style.setProperty(k, `url("${SU_CAI(f)}")`);
    root.style.setProperty('--jssx-bag', `url("${SU_CAI_BAG}")`);
    const leftEl = root.querySelector('[data-role="left"]');
    const rightEl = root.querySelector('[data-role="right"]');

    /* ---------------- 取数 ---------------- */

    /** 按当前 存档 + ren（玩家 / 某个 NPC）取数据引用 */
    function quShuJu() {
        jian = cunJian(ctx);
        ka = shiNpc() && jian && (!ren.存档 || ren.存档 === jian) ? duRenWu().find(c => c.姓名 === ren.名称) : null;
        if (!ka) ren = null;
        if (shiNpc()) {
            shuJu = duNpcShuJu(ctx.getSettings, jian, ka.姓名);
            moRen = moRenNpc(ka);
        } else {
            shuJu = duShuJu(ctx.getSettings, jian || '__none__');
            moRen = moRenRenWu(ctx);
        }
        if (qianYe >= shuJu.页.length) qianYe = Math.max(0, shuJu.页.length - 1);
        if (qianYe < shouYe()) qianYe = shouYe();
        render();
    }

    function shuaXin() {
        quShuJu();
    }

    function ming() {
        return String(shuJu.姓名 || moRen.name || '').trim() || '未命名';
    }

    function baoCun() {
        try {
            ctx.persist?.();
        } catch {
            /* 存设置失败不影响当前界面 */
        }
    }

    /* ---------------- 左页：人物卡 ---------------- */

    /** 左页人物卡上要显示的 姓名 / 身份 / 所属（编辑表单也用它，保证「看到的」和「编辑里填的」是同一份） */
    function zuoYe() {
        // 未单独编辑过身份 / 所属时走酒馆 persona 推断；persona 里没有身份信息时
        // moRen.身份 会兜底成角色卡名 —— 那就不显示，免得自家人名重复两遍
        let 身份 = String(shuJu.身份 || moRen.身份 || '').trim();
        let 所属 = String(shuJu.所属 || moRen.所属 || '').trim();
        if (!shuJu.身份 && !shuJu.所属) {
            const zi = String(moRen.name || '').trim();
            if (身份 && 身份 === zi) 身份 = '';
            if (所属 && 所属 === zi) 所属 = '';
        }
        return { 姓名: ming(), 身份, 所属 };
    }

    function renderLeft() {
        const tou = String(shuJu.头像 || moRen.头像 || '').trim();
        const xing = ming().slice(0, 1);
        const { 身份, 所属 } = zuoYe();
        const 编号 = String(shuJu.编号 || '').trim();
        leftEl.innerHTML = `
            <div class="wdjg-jssx-avatar">
                ${tou ? `<img src="${esc(tou)}" alt="" onerror="this.style.display='none'">` : `<span class="wdjg-jssx-avatar-kong">${esc(xing)}</span>`}
            </div>
            <div class="wdjg-jssx-name">${esc(ming())}</div>
            ${身份 || 所属 ? `<div class="wdjg-jssx-role">${esc(身份)}${身份 && 所属 ? '<span>·</span>' : ''}${esc(所属)}</div>` : ''}
            <div class="wdjg-jssx-rule"></div>
            <div class="wdjg-jssx-no">编号 <b>${esc(编号 || '—')}</b></div>
            <div class="wdjg-jssx-seal" title="印章" aria-hidden="true"></div>`;
    }

    /* ---------------- 右页：册页 ---------------- */

    /** 数据归属小字：玩家 = 存档名；非玩家 = 「非玩家 · NPC 名 · 存档名」 */
    function guiShuWenZi() {
        const cunMing = jian ? esc(jian.split('-').slice(0, -1).join('-') || jian) : '未开档';
        if (shiNpc()) return `非玩家 · ${esc(String(ren.名称 || ren.name || '').trim() || '未命名')} · ${cunMing}`;
        return cunMing;
    }

    function renderRight() {
        const 页 = ka ? [...GU_SHI_YE.map(标题 => ({ 标题 })), ...shuJu.页] : shuJu.页;
        const n = 页.length;
        const i = qianYe - shouYe();
        const ye = 页[i];

        if (sheet === 'bag') {
            rightEl.innerHTML = `
                <div class="wdjg-jssx-bag" data-role="bag">${renderBagHtml()}</div>`;
            return;
        }

        rightEl.innerHTML = `
            <div class="wdjg-jssx-top">
                <div class="wdjg-jssx-title">角色属性</div>
                ${shiNpc() ? `<span class="wdjg-jssx-who" title="查看的是非玩家角色：${esc(ren.名称 || '')}">非玩家 · ${esc(ren.名称 || '')}</span>` : ''}
                <span class="wdjg-jssx-cun" title="${esc(jian ? '当前存档：' + jian : '尚未打开聊天')}">${guiShuWenZi()}</span>
                <div class="wdjg-jssx-title-seal" title="印" aria-hidden="true"></div>
            </div>
            <div class="wdjg-jssx-orn" aria-hidden="true"></div>
            <div class="wdjg-jssx-ce">
                <div class="wdjg-jssx-tabs" role="tablist">
                    ${页.map((y, k) => `<button type="button" class="wdjg-jssx-tab${k === i ? ' active' : ''}" data-act="go" data-i="${k + shouYe()}" role="tab" aria-selected="${k === i}">${esc(y.标题)}<span class="wdjg-jssx-tab-n">${k + 1}</span></button>`).join('')}
                </div>
                <div class="wdjg-jssx-leaf" data-role="leaf"></div>
                <div class="wdjg-jssx-pager">
                    <button type="button" class="wdjg-jssx-pager-btn" data-act="prev" ${i === 0 ? 'disabled' : ''} title="上一页">‹ 上一页</button>
                    <span class="wdjg-jssx-pageno">第 <b>${hanShuZi(i + 1)}</b> 页 · 共 ${hanShuZi(n)} 页</span>
                    <button type="button" class="wdjg-jssx-pager-btn" data-act="next" ${i >= n - 1 ? 'disabled' : ''} title="下一页">下一页 ›</button>
                </div>
            </div>
            <div class="wdjg-jssx-foot">
                <button type="button" class="wdjg-jssx-btn wdjg-jssx-btn-bag" data-act="bag" title="玩家 / NPC 的个人背包"><i class="wdjg-jssx-foot-ico" aria-hidden="true"></i>背包</button>
                ${qianYe < 0 ? '<span class="wdjg-jssx-auto">随故事更新</span>' : `<button type="button" class="wdjg-jssx-btn" data-act="edit">编辑</button>
                <button type="button" class="wdjg-jssx-btn" data-act="reset">重置</button>`}
            </div>`;

        const leaf = rightEl.querySelector('[data-role="leaf"]');
        leaf.innerHTML = qianYe < 0 ? guShiYe(ka, i) : renderLeaf(ye, qianYe);

        if (qianYe >= 0 && sheet) rightEl.insertAdjacentHTML('beforeend', sheet === 'reset' ? renderResetSheet() : renderEditSheet(qianYe));
    }

    /* ---------------- 背包册（右页整页；入口 = 页脚「背包」） ---------------- */

    function renderBagHtml() {
        const st = bagState;
        const cun = cunMing();
        if (!st || st.载入中) {
            return `
                <div class="wdjg-jssx-bag-head">
                    <button type="button" class="wdjg-jssx-bag-back" data-act="bag-close">‹ 返回</button>
                    <div class="wdjg-jssx-bag-title">背包</div>
                </div>
                <div class="wdjg-jssx-bag-empty"><i class="fa-solid fa-spinner fa-spin"></i><p>正在读当前世界的存档……</p></div>`;
        }
        const npcList = Array.isArray(st.NPC) ? st.NPC : [];
        const 列表 = bagWho === '玩家' ? (Array.isArray(st.玩家背包) ? st.玩家背包 : []) : (npcList.find((n) => n.名称 === bagWho)?.物品 || []);
        const who = (id, label, on) => `<button type="button" class="wdjg-jssx-bag-who${on ? ' active' : ''}" data-act="bag-who" data-who="${esc(id)}" role="tab" aria-selected="${on}">${esc(label)}</button>`;
        return `
            <div class="wdjg-jssx-bag-head">
                <button type="button" class="wdjg-jssx-bag-back" data-act="bag-close">‹ 返回</button>
                <div class="wdjg-jssx-bag-title">背包</div>
                <span class="wdjg-jssx-bag-cun" title="${esc(cun.jian)}">${esc(cun.cun ? cun.ming : '未开档')}</span>
            </div>
            <div class="wdjg-jssx-bag-whos" role="tablist">
                ${who('玩家', '玩家', bagWho === '玩家')}
                ${npcList.map((n) => who(n.名称, n.名称, n.名称 === bagWho)).join('')}
            </div>
            ${st.cuo
                ? `<div class="wdjg-jssx-bag-empty"><i class="fa-solid fa-triangle-exclamation"></i><p>${esc(st.cuo)}</p></div>`
                : `<div class="wdjg-jssx-bag-list">
                    ${列表.length
                        ? 列表.map((it) => `
                            <div class="wdjg-jssx-bag-item">
                                <span class="wdjg-jssx-bag-item-name">${esc(it.名称)}</span>
                                <span class="wdjg-jssx-bag-item-n">× ${esc(it.数量 ?? 1)}</span>
                                <span class="wdjg-jssx-bag-item-d">${esc(it.分类 || '')}${it.分类 && it.简介 ? ' · ' : ''}${esc(it.简介 || '')}</span>
                            </div>`).join('')
                        : `<div class="wdjg-jssx-bag-empty"><i class="fa-solid fa-feather-pointed"></i><p>${bagWho === '玩家' ? '玩家背包还是空的。' : '这个 NPC 的背包还是空的。'}</p><p class="wdjg-jssx-bag-hint">当前世界只在存档里有内容：把物品放进背包后，这里才会显示。</p></div>`}
                </div>`}
            <div class="wdjg-jssx-bag-acts">
                <button type="button" class="wdjg-jssx-pager-btn" data-act="bag-sync" title="按这份聊天的存档重新同步当前世界"><i class="fa-solid fa-rotate"></i> 重新整理</button>
                <button type="button" class="wdjg-jssx-btn" data-act="bag-save" title="把当前世界 + 世界图鉴写进存档文件夹">存档转移</button>
            </div>`;
    }

    /** 当前存档的显示名（没有存档返回 { cun:false }） */
    function cunMing() {
        try {
            const c = huoQuDangQianCunDang(ctx.getContext);
            if (!c) return { cun: false, jian: '', ming: '' };
            return { cun: true, jian: c.jian, ming: `${c.ming} · ${shuJuXinXiMing(c)}` };
        } catch {
            return { cun: false, jian: '', ming: '' };
        }
    }

    async function loadBag() {
        const my = ++bagSeq;
        bagState = { 载入中: true, 玩家背包: [], NPC: [], 属性: {}, cuo: '' };
        if (sheet === 'bag') renderRight();
        const c = (() => {
            try {
                return huoQuDangQianCunDang(ctx.getContext);
            } catch {
                return null;
            }
        })();
        if (!c) {
            bagState = { 载入中: false, 玩家背包: [], NPC: [], 属性: {}, cuo: '' };
            if (sheet === 'bag' && my === bagSeq) renderRight();
            return;
        }
        try {
            await chongXinZhengLi(ctx.getContext);
            const w = await qingQiuChaJian(`/tujian/world?存档=${encodeURIComponent(c.jian)}&名称=${encodeURIComponent(c.ming)}`, undefined, 'GET');
            if (my !== bagSeq) return;
            const dq = w?.当前世界 || {};
            bagState = {
                载入中: false,
                玩家背包: Array.isArray(dq.玩家背包) ? dq.玩家背包 : [],
                NPC: Array.isArray(dq.NPC) ? dq.NPC : [],
                属性: dq.属性 || {},
                cuo: '',
            };
            if (bagWho !== '玩家' && !bagState.NPC.some((n) => n.名称 === bagWho)) bagWho = '玩家';
        } catch (err) {
            if (my !== bagSeq) return;
            bagState = { 载入中: false, 玩家背包: [], NPC: [], 属性: {}, cuo: String(err?.message || err) };
        }
        if (sheet === 'bag' && !destroyed) renderRight();
    }

    /** 一页的内容：按类型分三种排法（五维 / 状态 / 格子） */
    function renderLeaf(ye, i) {
        const 项 = ye.项 || [];
        const 有值 = 项.some((it) => String(it.值 || '').trim() !== '');
        const 头 = `<div class="wdjg-jssx-leaf-title">${esc(ye.标题)}</div>`;
        const 空 = (t) => `<div class="wdjg-jssx-kong"><i class="fa-solid fa-feather-pointed"></i><div>${t}</div><div>点下面「编辑」填写本页。</div></div>`;

        if (ye.类型 === '五维') {
            // 固定五块竖碑（力敏智体运）；少于五个也把五维补齐，缺的值显示「—」
            const map = new Map(项.map((it) => [String(it.名 || ''), it]));
            const list = WU_WEI.map((k) => map.get(k) || { 名: k, 值: '' });
            return 头 + `<div class="wdjg-jssx-wuwei">
                ${list.map((it) => { const v = String(it.值 ?? '').trim(); return `<div class="wdjg-jssx-bei"><span class="wdjg-jssx-bei-zi">${esc(it.名)}</span><span class="wdjg-jssx-bei-zhi${v ? (v.length >= 3 ? ' chang' : '') : ' kong'}">${esc(v || '—')}</span></div>`; }).join('')}
            </div>`;
        }

        if (ye.类型 === '状态') {
            if (!项.length || !有值 && !项.some((it) => String(it.名 || '').trim())) return 头 + 空('还没有状态标签');
            return 头 + `<div class="wdjg-jssx-tags">
                ${项.map((it) => {
                    const lei = it.类 === '朱' ? ' zhuhong' : it.类 === '淡' ? ' tan' : '';
                    return `<span class="wdjg-jssx-tag${lei}">${esc(it.名 || it.值 || '')}</span>`;
                }).join('')}
            </div>`;
        }

        // 格子：名 + 值
        const 有用 = 项.filter((it) => String(it.名 || '').trim() || String(it.值 || '').trim());
        if (!有用.length) return 头 + 空('这一页还是空的');
        return 头 + `<div class="wdjg-jssx-grid">
            ${有用.map((it) => `<div class="wdjg-jssx-cell"><span class="wdjg-jssx-cell-k">${esc(it.名 || '—')}</span><span class="wdjg-jssx-cell-v">${esc(it.值 || '—')}</span></div>`).join('')}
        </div>`;
    }

    /* ---------------- 编辑浮层 ---------------- */

    function renderEditSheet(i) {
        const ye = shuJu.页[i];
        const 是状态 = ye.类型 === '状态';
        return `
        <div class="wdjg-jssx-sheet" data-role="sheet">
            <h4>编辑 · ${esc(ye.标题)}</h4>
            <div class="wdjg-jssx-form">
                <div class="wdjg-jssx-row"><label>姓名</label><input type="text" name="姓名" maxlength="16" value="${esc(shuJu.姓名 || moRen.name || '')}" placeholder="角色姓名"></div>
                <div class="wdjg-jssx-row"><label>身份</label><input type="text" name="身份" maxlength="16" value="${esc(zuoYe().身份)}" placeholder="如：医者 / 剑客"></div>
                <div class="wdjg-jssx-row"><label>所属</label><input type="text" name="所属" maxlength="16" value="${esc(zuoYe().所属)}" placeholder="如：南疆 / 江南·青溪"></div>
                <div class="wdjg-jssx-row"><label>编号</label><input type="text" name="编号" maxlength="12" value="${esc(shuJu.编号 || '')}" placeholder="如：007"></div>
            </div>
            <div class="wdjg-jssx-row"><label>本页</label><input type="text" name="页标题" maxlength="8" value="${esc(ye.标题)}" placeholder="页签名字，如 五维 / 状态 / 战绩"></div>
            <h4 style="margin-top:4px">${esc(ye.标题)} · ${是状态 ? '标签' : '条目'}</h4>
            <div class="wdjg-jssx-form" data-role="items">
                ${(ye.项 || []).map((it, k) => 是状态
                    ? `<div class="wdjg-jssx-row" data-k="${k}"><label>标签</label><input type="text" name="状态名" maxlength="12" value="${esc(it.名 || it.值 || '')}" placeholder="如：安好 / 疲惫 / 灵力+2"><button type="button" class="wdjg-jssx-pager-btn" data-act="del-item" data-i="${k}" title="删掉">删</button></div>`
                    : `<div class="wdjg-jssx-row" data-k="${k}"><label>${esc(it.名 || '条目')}</label><input type="text" name="项名" maxlength="10" value="${esc(it.名 || '')}" placeholder="名"><input type="text" name="项值" maxlength="16" value="${esc(it.值 || '')}" placeholder="值"><button type="button" class="wdjg-jssx-pager-btn" data-act="del-item" data-i="${k}" title="删掉">删</button></div>`).join('')}
            </div>
            <p class="wdjg-jssx-sheet-hint">五维页的五个值填在「力 / 敏 / 智 / 体 / 运」里；状态页每条是一个标签（第一枚可设成朱红）。</p>
            <div class="wdjg-jssx-sheet-acts">
                <button type="button" class="wdjg-jssx-pager-btn wdjg-jssx-addbtn" data-act="add-item">＋ 加一条</button>
                <button type="button" class="wdjg-jssx-pager-btn" data-act="edit-cancel">取消</button>
                <button type="button" class="wdjg-jssx-btn" data-act="edit-save">保存</button>
            </div>
        </div>`;
    }

    function renderResetSheet() {
        return `
        <div class="wdjg-jssx-sheet" data-role="sheet">
            <h4>重置</h4>
            <p class="wdjg-jssx-sheet-hint">把这份存档的角色属性恢复成初始状态（姓名 / 身份 / 编号清空，三页恢复为「五维 / 状态 / 属性」的空册）。<br>只影响当前存档，万界仓库与图鉴不受影响。</p>
            <div class="wdjg-jssx-sheet-acts">
                <button type="button" class="wdjg-jssx-pager-btn" data-act="reset-cancel">取消</button>
                <button type="button" class="wdjg-jssx-btn" data-act="reset-ok">确定重置</button>
            </div>
        </div>`;
    }

    /**
     * 收集编辑浮层里的输入。
     * @param {boolean} jinShu  true = 保存（空条目丢掉）；false = 只看当前输入（保留空行，等重绘后继续填）
     */
    function shouJiBiaoDan(jinShu = false) {
        const sh = root.querySelector('[data-role="sheet"]');
        if (!sh) return;
        for (const k of ['姓名', '身份', '所属', '编号']) {
            const inp = sh.querySelector(`[name="${k}"]`);
            if (inp) shuJu[k] = inp.value.trim();
        }
        const ye = shuJu.页[qianYe];
        if (!ye) return;
        const 标题 = sh.querySelector('[name="页标题"]')?.value.trim();
        if (标题) ye.标题 = 标题;
        const 行 = [...sh.querySelectorAll('[data-role="items"] [data-k]')];
        const 新项 = [];
        for (const row of 行) {
            if (ye.类型 === '状态') {
                const v = row.querySelector('[name="状态名"]')?.value.trim() || '';
                if (v || !jinShu) 新项.push({ 名: v, 值: '', 类: v ? (新项.length === 0 ? '朱' : '') : '' });
            } else {
                const 名 = row.querySelector('[name="项名"]')?.value.trim() || '';
                const 值 = row.querySelector('[name="项值"]')?.value.trim() || '';
                if (名 || 值 || !jinShu) 新项.push({ 名, 值, 类: '' });
            }
        }
        if (ye.类型 === '五维') {
            // 五个固定碑都要在，缺的补空；自定义的条目排在后面
            const map = new Map();
            for (const it of 新项) if (it.名 && !map.has(it.名)) map.set(it.名, it);
            ye.项 = WU_WEI.map((k) => map.get(k) || { 名: k, 值: '', 类: '' })
                .concat(新项.filter((it) => !WU_WEI.includes(it.名)));
        } else {
            ye.项 = 新项;
        }
    }

    function render() {
        root.classList.toggle('wdjg-jssx-story', !!ka);
        renderLeft();
        renderRight();
    }

    /* ---------------- 事件 ---------------- */

    let bagBusy = false; // 背包册的「重新整理 / 存档转移」进行中

    function onRootClick(e) {
        const el = e.target.closest('[data-act]');
        if (!el || !root.contains(el)) return;
        const act = el.dataset.act;

        /* ---- 背包册 ---- */
        if (act === 'bag') {
            if (sheet === 'bag') return;
            sheet = 'bag';
            bagState = null;
            renderRight();
            loadBag().catch(() => {});
            return;
        }
        if (act === 'bag-close') { sheet = ''; renderRight(); return; }
        if (act === 'bag-who') {
            const w = el.dataset.who || '玩家';
            if (w === bagWho) return;
            bagWho = w;
            renderRight();
            return;
        }
        if (act === 'bag-sync') {
            if (bagBusy) return;
            bagBusy = true;
            loadBag().then(() => { bagBusy = false; toast('已按这份聊天的存档重新整理'); }).catch(() => { bagBusy = false; });
            return;
        }
        if (act === 'bag-save') {
            if (bagBusy) return;
            bagBusy = true;
            baoCunDangQian(ctx.getContext)
                .then((r) => toast(r?.ok === false ? r.cuo : '已存档转移：当前世界 + 世界图鉴 → 数据信息存档'))
                .catch((err) => toast(err?.message || String(err)))
                .finally(() => { bagBusy = false; });
            return;
        }

        if (act === 'prev') { if (qianYe > shouYe()) { qianYe--; sheet = ''; renderRight(); } return; }
        if (act === 'next') { if (qianYe < shuJu.页.length - 1) { qianYe++; sheet = ''; renderRight(); } return; }
        if (act === 'go') { const k = Number(el.dataset.i); if (Number.isInteger(k) && k >= shouYe() && k < shuJu.页.length) { qianYe = k; sheet = ''; renderRight(); } return; }
        if (qianYe < 0) return;
        if (act === 'edit') { sheet = sheet === 'edit' ? '' : 'edit'; renderRight(); return; }
        if (act === 'reset') { sheet = sheet === 'reset' ? '' : 'reset'; renderRight(); return; }
        if (act === 'edit-cancel' || act === 'reset-cancel') { sheet = ''; renderRight(); return; }
        if (act === 'reset-ok') {
            shuJu.页 = moRenYe();
            shuJu.姓名 = '';
            shuJu.身份 = '';
            shuJu.所属 = '';
            shuJu.编号 = '';
            shuJu.头像 = '';
            qianYe = 0;
            sheet = '';
            baoCun();
            toast('已重置这份存档的角色属性');
            render();
            return;
        }
        if (act === 'del-item' || act === 'add-item') {
            // 浮层里改了还没保存：先把输入框的当前内容收进 shuJu（暂存），再增删，避免重绘丢字
            shouJiBiaoDan();
            const ye = shuJu.页[qianYe];
            if (!ye) return;
            if (act === 'del-item') {
                const k = Number(el.dataset.i);
                if (Number.isInteger(k) && k >= 0 && k < ye.项.length) ye.项.splice(k, 1);
            } else {
                ye.项.push({ 名: '', 值: '', 类: '' });
            }
            renderRight();
            return;
        }
        if (act === 'edit-save') {
            shouJiBiaoDan(true);
            sheet = '';
            baoCun();
            toast('已保存');
            render();
            return;
        }
    }

    /** 左右方向键翻页（只在面板内、且不在输入框里时生效） */
    function onKey(e) {
        if (destroyed) return;
        const tag = String(e.target?.tagName || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        // 面板没打开（视图切走了）/ 背包册打开时不抢方向键
        if (!container.querySelector('.wdjg-jssx') || container.offsetParent === null || sheet) return;
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        // 焦点在按钮上时：阻止浏览器把方向键当「移动焦点」再触发 click，统一由这里翻页
        e.preventDefault();
        if (e.key === 'ArrowLeft') { if (qianYe > shouYe()) { qianYe--; sheet = ''; renderRight(); } }
        else if (qianYe < shuJu.页.length - 1) { qianYe++; sheet = ''; renderRight(); }
    }

    function onRenWu() {
        if (destroyed || !shiNpc()) return;
        if (jian !== cunJian(ctx) || !duRenWu().some(c => c.姓名 === ren.名称)) {
            ren = null;
            bagSeq++;
            sheet = '';
            qianYe = 0;
        } else if (sheet) return; // 同档编辑时不要重绘导致输入丢失
        quShuJu();
    }
    window.addEventListener('wdjg-renwu', onRenWu);
    root.addEventListener('click', onRootClick);
    document.addEventListener('keydown', onKey);

    /* ---------------- 启动 ---------------- */

    render();

    return {
        reload() {
            if (destroyed) return;
            ren = null;
            bagSeq++;
            bagWho = '玩家';
            sheet = '';
            qianYe = 0; // 换存档 / 重新打开：回到第一页
            shuaXin();
        },
        /**
         * v0.20.0：打开某个角色的属性册。
         *   open()                          → 玩家（jiaoSeShuXing[存档]）
         *   open({ ren: { 类型:'npc', 名称, 头像?, 身份?, 所属?, 简介? } }) → 非玩家（jiaoSeShuXing[存档].NPC[名称]）
         * 切换对象时：关掉浮层 / 背包册，回第一页，重取数据重渲。
         */
        open(x = null) {
            if (destroyed) return;
            ren = x && x.ren && x.ren.类型 === 'npc' ? { ...x.ren } : null;
            bagSeq++;
            bagWho = ren?.名称 || '玩家';
            sheet = '';
            qianYe = ren ? -GU_SHI_YE.length : 0;
            quShuJu();
        },
        destroy() {
            if (destroyed) return;
            destroyed = true;
            bagSeq++;
            window.removeEventListener('wdjg-renwu', onRenWu);
            root.removeEventListener('click', onRootClick);
            document.removeEventListener('keydown', onKey);
            container.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

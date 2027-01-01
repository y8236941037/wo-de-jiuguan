/**
 * 我的酒馆 · 服务端插件（SillyTavern server plugin）
 * 位置：wo-de-jiuguan/服务端插件/wo-de-jiuguan/index.mjs
 * 安装：双击插件目录里的「安装服务端插件.bat」（建 <酒馆>/plugins/wo-de-jiuguan 联接 + 打开 enableServerPlugins）
 *
 * 浏览器里的扩展不能直接写插件目录，方案档案要存在插件文件夹里就得靠它：
 *   GET  /api/plugins/wo-de-jiuguan/ping
 *        → { ok, banBen, kuoZhanMuLu, keYong }
 *   GET  /api/plugins/wo-de-jiuguan/plans?ku=yuyan|huitu
 *        → { ok, ku, muLu, items:[{ xuHao, mingCheng, wenJian, xiuGai, neiRong }] }
 *   POST /api/plugins/wo-de-jiuguan/plans/save   { ku, mingCheng, neiRong }
 *        → { ok, xuHao, wenJian, fuGai }
 *   POST /api/plugins/wo-de-jiuguan/plans/delete { ku, xuHao }
 *        → { ok, yiShan }
 *   物品面板（WuPin.mjs，接口说明见该文件头部）：
 *   GET  /api/plugins/wo-de-jiuguan/items/state | items/list?签页=…
 *   POST /api/plugins/wo-de-jiuguan/items/save | items/delete | items/tab/create | items/tab/delete
 *   世界图鉴（TuJian.mjs，接口说明见该文件头部）：
 *   GET  /api/plugins/wo-de-jiuguan/tujian/state | tujian/list?种类=…
 *   POST /api/plugins/wo-de-jiuguan/tujian/save | tujian/delete | tujian/vanish
 *   万界仓库（WanJieCangKu.mjs，接口说明见该文件头部）：
 *   GET  /api/plugins/wo-de-jiuguan/warehouse/state | list | catalog | summary?种类= | read?编号=
 *   POST /api/plugins/wo-de-jiuguan/warehouse/parse | upsert | ingest | take | vanish | extract | delete | rebuild
 *   当前世界存档（CangKuCunDang.mjs，接口说明见该文件头部）：
 *   GET  /api/plugins/wo-de-jiuguan/savedata/state?存档=… | savedata/list
 *   POST /api/plugins/wo-de-jiuguan/savedata/sync | savedata/save | savedata/remove
 *   自定义世界书 + 开局状态（ZiDingShiJieShu.mjs，接口说明见该文件头部）：
 *   GET  /api/plugins/wo-de-jiuguan/ziDing/list?种类= | ziDing/get?id= | ziDing/hits?文本= | ziDing/history?存档= | ziDing/init?存档=
 *   POST /api/plugins/wo-de-jiuguan/ziDing/hits { 文本, 上限 }（聊天文本长，前端走 POST）
 *   POST /api/plugins/wo-de-jiuguan/ziDing/save | ziDing/delete | ziDing/sync | ziDing/history | ziDing/apply
 *
 *   双智能体（ZhiNengTi-Shuang.mjs + ZhiNengTi-Qiao.mjs）：
 *     GET  /api/plugins/wo-de-jiuguan/agent2/state?存档=…       → 配置 / 当前任务 / 进度 / 历史 / 日志 / 故事会话 / 提示词状态
 *     POST /api/plugins/wo-de-jiuguan/agent2/config             { 角色, 配置 }
 *     POST /api/plugins/wo-de-jiuguan/agent2/story              { 存档, 存档名, 玩家说 } → 故事回复；有任务自动跑总控并回传总结
 *     POST /api/plugins/wo-de-jiuguan/agent2/chat               { 存档, 玩家说 } → 直接和总控对话
 *     POST /api/plugins/wo-de-jiuguan/agent2/run | continue     { 存档 } → 跑 / 续跑当前任务
 *     POST /api/plugins/wo-de-jiuguan/agent2/clear              { 存档, 目标:'故事'|'总控' }
 *     POST /api/plugins/wo-de-jiuguan/agent2/task/delete        { 存档 }
 *     POST /api/plugins/wo-de-jiuguan/agent2/tools              { 工具 } → 注册工具说明书（浏览器打开面板时）
 *     GET  /api/plugins/wo-de-jiuguan/agent2/tool/next?等待=…    → 长轮询取一条要浏览器执行的工具活儿
 *     POST /api/plugins/wo-de-jiuguan/agent2/tool/result         { id, 内容 } → 交回工具结果
 *
 *   GET  /api/plugins/wo-de-jiuguan/update/check
 *        → { ok, keYong, dangQianBanBen, zuiXinBanBen, youGengXin }   （git fetch 后比较版本）
 *   POST /api/plugins/wo-de-jiuguan/update/apply
 *        → { ok, gengXinLe, jiuBanBen, xinBanBen }   （git merge --ff-only origin/main）
 *
 * 档案目录（都在扩展自己的文件夹里，一个方案一个 JSON）：
 *   yuyan → <扩展目录>/插件本体/主面板/设置面板/API设置面板/语言API设置/储存的语言API/<名称>.json
 *   huitu → <扩展目录>/插件本体/主面板/设置面板/API设置面板/绘图API设置/储存的绘图API/<名称>.json
 * 文件名（去 .json）= 方案名称（= 方案库按钮名）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { qingXiWenJianMing } from './GongJu.mjs';
import { chuLiWuPin } from './WuPin.mjs';
import { chuLiTuJian } from './TuJian.mjs';
import { chuLiZhiNengTi, duiHua } from './ZhiNengTi.mjs';
import { chuLiShuangZhiNengTi } from './ZhiNengTi-Shuang.mjs';
import { zhuCeGongJu, quGongJu, zhiXingDaiLi, dengDaiGongZuo, jiaoHuiJieGuo } from './ZhiNengTi-Qiao.mjs';
import { chuLiYiJian } from './YiJianBen.mjs';
import { chuLiWanJieCangKu } from './WanJieCangKu.mjs';
import { chuLiLianDong, yiShanChu } from './CunDangLianDong.mjs';
import { chuLiCangKuCunDang } from './CangKuCunDang.mjs';
import { chuLiZiDingShiJieShu } from './ZiDingShiJieShu.mjs';
import { chuLiRenWu } from './RenWu.mjs';
import { chuLiTiShiYuShe } from './TiShiYuShe.mjs';

export { qingXiWenJianMing };

const execFileP = promisify(execFile);

export const info = {
    id: 'wo-de-jiuguan',
    name: '我的酒馆',
    description: '「我的酒馆」扩展的本地文件服务：读写插件目录里储存的语言 API / 绘图 API 方案',
};

/** 本文件所在目录（真路径）：…/服务端插件/wo-de-jiuguan */
const ZHE_LU = path.dirname(fileURLToPath(import.meta.url));

/** 扩展里 API 设置这一层的相对路径 */
const API_SHE_ZHI_LU = ['插件本体', '主面板', '设置面板', 'API设置面板'];

/** 两个库的档案目录（相对扩展目录） */
export const KU_MU_LU = {
    yuyan: '语言API设置/储存的语言API',
    huitu: '绘图API设置/储存的绘图API',
};

/**
 * 找扩展目录（里面有 插件本体/主面板/设置面板/API设置面板 的那个文件夹）：
 *   ① 环境变量 WDJG_KUO_ZHAN_MU_LU
 *   ② 开发方式：服务端插件就在仓库的 服务端插件/ 里（上两级 = 仓库根 = 扩展目录）
 *   ③ 酒馆当前目录下 public/scripts/extensions/third-party/wo-de-jiuguan
 *   ④ 服务端插件被拷进 <酒馆>/plugins/wo-de-jiuguan 时：上两级是酒馆根
 * @returns {string} 找到返回路径，找不到返回空串
 */
export function zhaoKuoZhanMuLu() {
    const houXuan = [
        process.env.WDJG_KUO_ZHAN_MU_LU || '',
        path.resolve(ZHE_LU, '..', '..'),
        path.join(process.cwd(), 'public', 'scripts', 'extensions', 'third-party', 'wo-de-jiuguan'),
        path.resolve(ZHE_LU, '..', '..', 'public', 'scripts', 'extensions', 'third-party', 'wo-de-jiuguan'),
    ];
    for (const p of houXuan) {
        if (!p) continue;
        try {
            if (fs.existsSync(path.join(p, ...API_SHE_ZHI_LU))) return p;
        } catch {
            /* 换下一个候选 */
        }
    }
    return '';
}

/** 某个库的档案目录绝对路径（找不到扩展目录返回空串） */
function quKuMuLu(ku, kuoZhan) {
    const zi = KU_MU_LU[ku];
    if (!zi || !kuoZhan) return '';
    return path.join(kuoZhan, ...API_SHE_ZHI_LU, ...zi.split('/'));
}

const okTi = (ti) => ({ zhuangTai: 200, ti: { ok: true, ...ti } });
const cuoTi = (zhuangTai, cuo) => ({ zhuangTai, ti: { ok: false, cuo } });

/**
 * 处理一次请求（纯逻辑：不碰 express，方便单测）
 * @param {object} opts
 * @param {string} opts.fangFa   'GET' | 'POST'
 * @param {string} opts.lu       '/ping' | '/plans' | '/plans/save' | '/plans/delete'
 * @param {object} [opts.canShu] 查询参数（GET /plans?ku=…）
 * @param {object} [opts.shuJu]  POST 的 JSON 体
 * @param {string} [opts.kuoZhan] 扩展目录（不传就自动找）
 * @returns {{ zhuangTai: number, ti: object }}
 */
export function chuLiCaoZuo({ fangFa = 'GET', lu = '/', canShu = {}, shuJu = {}, kuoZhan } = {}) {
    const kuoZhanMuLu = kuoZhan === undefined ? zhaoKuoZhanMuLu() : kuoZhan;
    const fang = String(fangFa || 'GET').toUpperCase();
    const luJing = String(lu || '/');

    try {
        if (luJing === '/ping' && fang === 'GET') {
            return okTi({
                fuWu: 'wo-de-jiuguan',
                banBen: QI_DONG_BAN_BEN,
                keYong: !!kuoZhanMuLu,
                kuoZhanMuLu,
                ku: Object.keys(KU_MU_LU),
            });
        }

        if (luJing === '/plans' && fang === 'GET') {
            const ku = String(canShu?.ku || '');
            if (!KU_MU_LU[ku]) return cuoTi(400, `未知的库：${ku || '（空）'}`);
            if (!kuoZhanMuLu) return cuoTi(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');
            const muLu = quKuMuLu(ku, kuoZhanMuLu);
            if (!fs.existsSync(muLu)) fs.mkdirSync(muLu, { recursive: true });

            const items = [];
            const cuo = [];
            for (const dirent of fs.readdirSync(muLu, { withFileTypes: true })) {
                if (!dirent.isFile()) continue;
                const wenJian = dirent.name;
                if (!/\.json$/i.test(wenJian) || wenJian.startsWith('.')) continue;
                const ming = wenJian.replace(/\.json$/i, '');
                try {
                    const yuan = fs.readFileSync(path.join(muLu, wenJian), 'utf8');
                    const jie = JSON.parse(yuan);
                    const neiRong = jie && typeof jie === 'object' && !Array.isArray(jie) ? jie : {};
                    let xiuGai = 0;
                    try {
                        xiuGai = fs.statSync(path.join(muLu, wenJian)).mtimeMs || 0;
                    } catch {
                        /* 忽略 */
                    }
                    items.push({ xuHao: ming, mingCheng: ming, wenJian, xiuGai, neiRong });
                } catch (err) {
                    cuo.push({ wenJian, cuo: String(err?.message || err) });
                }
            }
            items.sort((a, b) => (a.xiuGai || 0) - (b.xiuGai || 0) || a.mingCheng.localeCompare(b.mingCheng, 'zh'));
            return okTi({ ku, muLu: KU_MU_LU[ku], items, cuo });
        }

        if (luJing === '/plans/save' && fang === 'POST') {
            const ku = String(shuJu?.ku || '');
            if (!KU_MU_LU[ku]) return cuoTi(400, `未知的库：${ku || '（空）'}`);
            if (!kuoZhanMuLu) return cuoTi(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');
            const mingCheng = String(shuJu?.mingCheng ?? '').trim();
            if (!mingCheng) return cuoTi(400, '方案名称不能为空');
            const jiMing = qingXiWenJianMing(mingCheng);
            if (!jiMing) return cuoTi(400, '方案名称里有不能当文件名的内容，换个名字吧');

            const muLu = quKuMuLu(ku, kuoZhanMuLu);
            fs.mkdirSync(muLu, { recursive: true });
            const wenJian = jiMing + '.json';
            const muBiao = path.join(muLu, wenJian);
            if (!muBiao.startsWith(muLu + path.sep)) return cuoTi(400, '方案名称不合法');

            const yuanNei =
                shuJu?.neiRong && typeof shuJu.neiRong === 'object' && !Array.isArray(shuJu.neiRong)
                    ? shuJu.neiRong
                    : {};
            const neiRong = { 名称: mingCheng, ...yuanNei, 名称: mingCheng };
            const fuGai = fs.existsSync(muBiao);
            const lianXuHua = JSON.stringify(neiRong, null, 2) + '\n';
            const linShi = muBiao + '.tmp-' + process.pid + '-' + Date.now();
            fs.writeFileSync(linShi, lianXuHua, 'utf8');
            fs.renameSync(linShi, muBiao);
            return okTi({ xuHao: jiMing, mingCheng, wenJian, fuGai });
        }

        if (luJing === '/plans/delete' && fang === 'POST') {
            const ku = String(shuJu?.ku || '');
            if (!KU_MU_LU[ku]) return cuoTi(400, `未知的库：${ku || '（空）'}`);
            if (!kuoZhanMuLu) return cuoTi(500, '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下');
            const yuanMing = String(shuJu?.xuHao ?? '').trim().replace(/\.json$/i, '');
            const jiMing = qingXiWenJianMing(yuanMing);
            if (!jiMing) return cuoTi(400, '要删除的方案名称不能为空');
            if (jiMing !== yuanMing) return cuoTi(400, '方案名称不合法');
            const muLu = quKuMuLu(ku, kuoZhanMuLu);
            const muBiao = path.join(muLu, jiMing + '.json');
            if (!muBiao.startsWith(muLu + path.sep)) return cuoTi(400, '方案名称不合法');
            if (!fs.existsSync(muBiao)) return okTi({ yiShan: false, xuHao: jiMing });
            fs.unlinkSync(muBiao);
            return okTi({ yiShan: true, xuHao: jiMing });
        }

        return cuoTi(404, `未知接口：${fang} ${luJing}`);
    } catch (err) {
        return cuoTi(500, '操作失败：' + String(err?.message || err));
    }
}

/* ---------------- 版本升级（基于 git，只允许快进） ---------------- */

/** 允许自动升级的远端：官方仓库（https / ssh 两种写法都认） */
const YUAN_CHENG_GUI_ZE = /github\.com[:/]y8236941037\/wo-de-jiuguan(\.git)?\/?$/i;
const SHENG_JI_FEN_ZHI = 'main';
let zhengZaiShengJi = false;

function jiexiBanBen(s) {
    const m = /^\s*v?(\d+)\.(\d+)\.(\d+)/.exec(String(s ?? ''));
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** 比较版本号：a 比 b 新返回正数，相同返回 0，更旧返回负数；解析失败按 0 处理 */
export function bijiaoBanBen(a, b) {
    const pa = jiexiBanBen(a);
    const pb = jiexiBanBen(b);
    if (!pa || !pb) return 0;
    for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
    return 0;
}

/** 读取扩展目录里当前的 manifest.json 版本号 */
function duQuBanBen(kuoZhan) {
    try {
        const j = JSON.parse(fs.readFileSync(path.join(kuoZhan, 'manifest.json'), 'utf8'));
        return String(j?.version ?? '');
    } catch {
        return '';
    }
}

async function git(cwd, args, timeout = 60000) {
    const { stdout } = await execFileP('git', ['-C', cwd, ...args], {
        timeout,
        windowsHide: true,
        maxBuffer: 8 * 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
    return String(stdout).trim();
}

function gitCuo(err) {
    if (err?.code === 'ENOENT') return '服务器上找不到 git 命令，请先安装 Git 并重启酒馆';
    if (err?.killed) return '连接 GitHub 超时，请稍后再试';
    const hang = String(err?.stderr || err?.message || err)
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean);
    return 'git 操作失败：' + (hang[hang.length - 1] || '未知错误');
}

function tongYiLuJing(p) {
    try {
        return fs.realpathSync(p).replace(/[\\/]+$/, '').toLowerCase();
    } catch {
        return path.resolve(p).toLowerCase();
    }
}

/**
 * 检查远端有没有新版本（会 git fetch，但不改动工作区文件）
 * @param {object} [opts]
 * @param {string} [opts.kuoZhan]          扩展目录（不传就自动找）
 * @param {RegExp} [opts.yuanChengGuiZe]   允许的远端地址
 */
export async function jianChaGengXin(opts = {}) {
    const dir = opts.kuoZhan === undefined ? zhaoKuoZhanMuLu() : opts.kuoZhan;
    const guiZe = opts.yuanChengGuiZe || YUAN_CHENG_GUI_ZE;
    if (!dir) {
        return { ok: false, keYong: false, cuo: '找不到插件目录，请确认「我的酒馆」扩展已装在酒馆的 third-party 目录下' };
    }
    const feiGit = {
        ok: false,
        keYong: false,
        cuo: '插件目录不是独立的 git 仓库（像是下载的压缩包），无法自动升级；请改用 git clone 安装',
    };
    let top = '';
    try {
        top = await git(dir, ['rev-parse', '--show-toplevel']);
    } catch (err) {
        if (err?.code === 'ENOENT') return { ok: false, keYong: false, cuo: gitCuo(err) };
        return feiGit;
    }
    try {
        if (tongYiLuJing(top) !== tongYiLuJing(dir)) return feiGit;
        const origin = await git(dir, ['remote', 'get-url', 'origin']);
        if (!guiZe.test(origin)) {
            return { ok: false, keYong: false, cuo: `远端不是官方仓库（${origin}），为安全起见不自动升级` };
        }
        await git(dir, ['fetch', '--quiet', 'origin', SHENG_JI_FEN_ZHI], 90000);

        const dangQianBanBen = duQuBanBen(dir);
        let zuiXinBanBen = '';
        try {
            const yuan = await git(dir, ['show', `origin/${SHENG_JI_FEN_ZHI}:manifest.json`]);
            zuiXinBanBen = String(JSON.parse(yuan)?.version ?? '');
        } catch {
            /* 远端 manifest 读不到就当没有更新 */
        }
        const dangQianFenZhi = await git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']);
        return {
            ok: true,
            keYong: true,
            dangQianBanBen,
            zuiXinBanBen,
            youGengXin: bijiaoBanBen(zuiXinBanBen, dangQianBanBen) > 0,
            dangQianFenZhi,
        };
    } catch (err) {
        return { ok: false, keYong: true, cuo: gitCuo(err) };
    }
}

/**
 * 有新版本就自动升级（git merge --ff-only origin/main）
 * 本地有冲突 / 分支已分叉 / 不在 main 分支时拒绝，并给出中文原因，不会硬覆盖本地改动。
 */
export async function zhiXingShengJi(opts = {}) {
    if (zhengZaiShengJi) return { ok: false, cuo: '正在升级中，请稍等' };
    zhengZaiShengJi = true;
    try {
        const dir = opts.kuoZhan === undefined ? zhaoKuoZhanMuLu() : opts.kuoZhan;
        const jian = await jianChaGengXin({ ...opts, kuoZhan: dir });
        if (!jian.ok) return jian;
        if (!jian.youGengXin) return { ok: true, gengXinLe: false, dangQianBanBen: jian.dangQianBanBen };
        if (jian.dangQianFenZhi !== SHENG_JI_FEN_ZHI) {
            return {
                ok: false,
                cuo: `当前在「${jian.dangQianFenZhi}」分支，不是 ${SHENG_JI_FEN_ZHI}，无法自动升级；请手动更新`,
            };
        }
        try {
            await git(dir, ['merge', '--ff-only', `origin/${SHENG_JI_FEN_ZHI}`]);
        } catch (err) {
            return {
                ok: false,
                cuo: '自动升级失败：本地有未提交的改动与新版本冲突，或本地有未同步的提交。请先备份或提交改动，再手动更新',
            };
        }
        return { ok: true, gengXinLe: true, jiuBanBen: jian.dangQianBanBen, xinBanBen: duQuBanBen(dir) };
    } finally {
        zhengZaiShengJi = false;
    }
}

/**
 * 服务端插件「启动时」的版本号（模块加载时读一次）。
 * 升级只会改磁盘上的文件，酒馆不重启，内存里仍是旧代码；前端用 /ping 的 banBen 比对，发现旧版就提示重启酒馆。
 */
const QI_DONG_BAN_BEN = (() => {
    try {
        return duQuBanBen(zhaoKuoZhanMuLu());
    } catch {
        return '';
    }
})();

/**
 * 酒馆服务端插件入口：注册路由（挂载在 /api/plugins/wo-de-jiuguan 下）
 * @param {import('express').Router} router
 */
export function init(router) {
    // 避免已删除的存档被延迟到达的自动扫描、人物写入或只读初始化重新创建。
    router.use?.((req, res, next) => {
        const key = req.body?.存档 || req.query?.存档;
        if (key && !['/savedata/remove', '/savedata/sync'].includes(req.path) && yiShanChu(zhaoKuoZhanMuLu(), key)) {
            return res.status(410).json({ ok: false, cuo: '这份聊天已删除' });
        }
        next();
    });
    const jie = (fn) => (req, res) => {
        try {
            const r = fn(req || {});
            res.status(r.zhuangTai).json(r.ti);
        } catch (err) {
            res.status(500).json({ ok: false, cuo: '服务端插件异常：' + String(err?.message || err) });
        }
    };

    router.get(
        '/ping',
        jie(() => chuLiCaoZuo({ fangFa: 'GET', lu: '/ping' }))
    );
    router.get(
        '/plans',
        jie((req) => chuLiCaoZuo({ fangFa: 'GET', lu: '/plans', canShu: req.query || {} }))
    );
    router.post(
        '/plans/save',
        jie((req) => chuLiCaoZuo({ fangFa: 'POST', lu: '/plans/save', shuJu: req.body || {} }))
    );
    router.post(
        '/plans/delete',
        jie((req) => chuLiCaoZuo({ fangFa: 'POST', lu: '/plans/delete', shuJu: req.body || {} }))
    );

    const jieYiBu = (fn) => async (req, res) => {
        try {
            res.json(await fn(req || {}));
        } catch (err) {
            res.status(500).json({ ok: false, cuo: '服务端插件异常：' + String(err?.message || err) });
        }
    };
    router.get('/update/check', jieYiBu(() => jianChaGengXin()));
    router.post('/update/apply', jieYiBu(() => zhiXingShengJi()));

    /* 物品面板（WuPin.mjs）：签页 = 内容里的文件夹，物品 = 文件夹里的一个 JSON */
    const wuPin = (fangFa, lu) =>
        jie((req) =>
            chuLiWuPin({
                fangFa,
                lu,
                canShu: req.query || {},
                shuJu: req.body || {},
                kuoZhan: zhaoKuoZhanMuLu(),
            })
        );
    router.get('/items/state', wuPin('GET', '/items/state'));
    router.get('/items/list', wuPin('GET', '/items/list'));
    router.post('/items/save', wuPin('POST', '/items/save'));
    router.post('/items/delete', wuPin('POST', '/items/delete'));
    router.post('/items/tab/create', wuPin('POST', '/items/tab/create'));
    router.post('/items/tab/delete', wuPin('POST', '/items/tab/delete'));

    /* 世界图鉴（TuJian.mjs）：按存档分开，每个种类一个文件夹，每条记录一个 JSON */
    const tuJian = (fangFa, lu) =>
        jie((req) =>
            chuLiTuJian({
                fangFa,
                lu,
                canShu: req.query || {},
                shuJu: req.body || {},
                kuoZhan: zhaoKuoZhanMuLu(),
            })
        );
    router.get('/tujian/state', tuJian('GET', '/state'));
    router.get('/tujian/list', tuJian('GET', '/list'));
    router.post('/tujian/journal', tuJian('POST', '/journal'));
    router.post('/tujian/deploy', tuJian('POST', '/deploy'));
    router.post('/tujian/save', tuJian('POST', '/save'));
    router.post('/tujian/delete', tuJian('POST', '/delete'));
    router.post('/tujian/vanish', tuJian('POST', '/vanish'));
    router.get('/tujian/world', tuJian('GET', '/world'));
    router.post('/tujian/world/save', tuJian('POST', '/world/save'));

    /* 插件集成智能体（ZhiNengTi.mjs）：大模型 / 生图都走现成的方案库，服务端代发请求、生图落盘 */
    const zhiNengTi = (fangFa, lu) => async (req, res) => {
        try {
            const r = await chuLiZhiNengTi({
                fangFa,
                lu,
                canShu: req.query || {},
                shuJu: req.body || {},
                kuoZhan: zhaoKuoZhanMuLu(),
            });
            res.status(r.zhuangTai).json(r.ti);
        } catch (err) {
            res.status(500).json({ ok: false, cuo: '服务端插件异常：' + String(err?.message || err) });
        }
    };
    router.get('/agent/plans', zhiNengTi('GET', '/plans'));
    router.post('/agent/chat', zhiNengTi('POST', '/chat'));
    router.post('/agent/image', zhiNengTi('POST', '/image'));
    router.get('/agent/images', zhiNengTi('GET', '/images'));
    router.get('/agent/source', zhiNengTi('GET', '/source'));

    /* 双智能体（ZhiNengTi-Shuang.mjs）：故事智能体 / 总控智能体 各自独立配置与会话，任务落盘、断点续跑、总结回传。
     * 模型调用走 duiHua（方案库）；工具在浏览器端执行——服务端经 ZhiNengTi-Qiao.mjs 的队列把活儿交给
     * 浏览器长轮询取走（/agent2/tool/next）、执行后交回（/agent2/tool/result），服务端只负责编排。 */
    const shuangZhiNengTi = (fangFa, lu) => async (req, res) => {
        try {
            const r = await chuLiShuangZhiNengTi({
                fangFa,
                lu,
                canShu: req.query || {},
                shuJu: req.body || {},
                kuoZhan: zhaoKuoZhanMuLu(),
                duiHua: duiHua,
                // 选项.signal = 玩家点「停止」时中止等待（撤回待取的工具活儿）
                zhiXing: (ming, can, xuanXiang) => zhiXingDaiLi(ming, can || {}, undefined, xuanXiang?.signal || null),
                工具: quGongJu(),
            });
            res.status(r.zhuangTai).json(r.ti);
        } catch (err) {
            res.status(500).json({ ok: false, cuo: '服务端插件异常：' + String(err?.message || err) });
        }
    };
    router.get('/agent2/state', shuangZhiNengTi('GET', '/state'));
    router.post('/agent2/config', shuangZhiNengTi('POST', '/config'));
    router.post('/agent2/story', shuangZhiNengTi('POST', '/story'));
    router.post('/agent2/chat', shuangZhiNengTi('POST', '/chat'));
    router.post('/agent2/run', shuangZhiNengTi('POST', '/run'));
    router.post('/agent2/continue', shuangZhiNengTi('POST', '/continue'));
    router.post('/agent2/clear', shuangZhiNengTi('POST', '/clear'));
    router.post('/agent2/task/delete', shuangZhiNengTi('POST', '/task/delete'));
    router.post('/agent2/cancel', shuangZhiNengTi('POST', '/cancel'));
    router.post('/agent2/inject', shuangZhiNengTi('POST', '/inject'));
    router.get('/agent2/preset-books', shuangZhiNengTi('GET', '/preset-books'));
    /* 工具执行桥：面板挂载时注册工具说明书；运行期间长轮询取活儿 → 浏览器执行 → 交回结果 */
    router.post(
        '/agent2/tools',
        jieYiBu(async (req) => ({ ok: true, 已注册: zhuCeGongJu(req.body?.工具) }))
    );
    router.get('/agent2/tool/next', async (req, res) => {
        try {
            // 浏览器那边中止了这次长轮询（面板关了 / 任务结束）：从等活队列里摘掉，别抢走下一件活儿
            const 控 = new AbortController();
            res.on?.('close', () => {
                if (!res.writableEnded) 控.abort();
            });
            const 活儿 = await dengDaiGongZuo(Number(req.query?.等待) || 20000, 控.signal);
            res.json({ ok: true, 活儿 });
        } catch (err) {
            res.status(500).json({ ok: false, cuo: '服务端插件异常：' + String(err?.message || err) });
        }
    });
    router.post(
        '/agent2/tool/result',
        jieYiBu(async (req) => ({ ok: true, ...jiaoHuiJieGuo(req.body?.id, req.body?.内容) }))
    );

    /* 万界背包 · 意见本（YiJianBen.mjs）：每条意见存一个 JSON 文件，按存档分开 */
    const yiJian = (fangFa, lu) =>
        jie((req) =>
            chuLiYiJian({
                fangFa,
                lu,
                canShu: req.query || {},
                shuJu: req.body || {},
                kuoZhan: zhaoKuoZhanMuLu(),
            })
        );
    router.get('/opinion/list', yiJian('GET', '/list'));
    router.post('/opinion/add', yiJian('POST', '/add'));

    /* 万界仓库（WanJieCangKu.mjs）：万界背包下的文件仓库，一条 = 一个文件夹（元数据.json + 物品档案.md + 索引.md） */
    const cangKu = (fangFa, lu) =>
        jie((req) =>
            chuLiWanJieCangKu({
                fangFa,
                lu,
                canShu: req.query || {},
                shuJu: req.body || {},
                kuoZhan: zhaoKuoZhanMuLu(),
            })
        );
    router.get('/warehouse/state', cangKu('GET', '/state'));
    router.get('/warehouse/list', cangKu('GET', '/list'));
    router.get('/warehouse/catalog', cangKu('GET', '/catalog'));
    router.get('/warehouse/read', cangKu('GET', '/read'));
    router.get('/warehouse/summary', cangKu('GET', '/summary'));
    router.post('/warehouse/parse', cangKu('POST', '/parse'));
    router.post('/warehouse/upsert', cangKu('POST', '/upsert'));
    router.post('/warehouse/extract', cangKu('POST', '/extract'));
    router.post('/warehouse/ingest', cangKu('POST', '/ingest'));
    router.post('/warehouse/take', cangKu('POST', '/take'));
    router.post('/warehouse/vanish', cangKu('POST', '/vanish'));
    router.post('/warehouse/delete', cangKu('POST', '/delete'));
    router.post('/warehouse/rebuild', cangKu('POST', '/rebuild'));

    /* 当前世界存档（CangKuCunDang.mjs）：按酒馆聊天存档同名 +「数据信息」建文件夹，存档转移 / 重新加载同步 / 删除同步 */
    const cunDang = (fangFa, lu) =>
        jie((req) =>
            chuLiCangKuCunDang({
                fangFa,
                lu,
                canShu: req.query || {},
                shuJu: req.body || {},
                kuoZhan: zhaoKuoZhanMuLu(),
            })
        );
    router.get('/savedata/state', cunDang('GET', '/state'));
    router.get('/savedata/list', cunDang('GET', '/list'));
    for (const action of ['sync', 'checkpoint', 'remove']) {
        router.post('/savedata/' + action, jie(req => chuLiLianDong(zhaoKuoZhanMuLu(), action, req.body)));
    }
    router.post('/savedata/save', cunDang('POST', '/save'));

    // 每个故事人物有独立目录，不混入旧版全局人物条目。
    router.get('/renwu/list', jie((req) => chuLiRenWu(zhaoKuoZhanMuLu(), req.query, false)));
    router.post('/renwu/sync', jie((req) => chuLiRenWu(zhaoKuoZhanMuLu(), req.body, true)));

    // 提示词预设文本：一个预设一个 Markdown 文件，文件与面板双向同步。
    router.get('/tiShiYuShe/list', jie((req) => chuLiTiShiYuShe(zhaoKuoZhanMuLu(), req.query, 'list')));
    router.post('/tiShiYuShe/save', jie((req) => chuLiTiShiYuShe(zhaoKuoZhanMuLu(), req.body, 'save')));
    router.post('/tiShiYuShe/delete', jie((req) => chuLiTiShiYuShe(zhaoKuoZhanMuLu(), req.body, 'delete')));

    /* 自定义世界书（ZiDingShiJieShu.mjs）：插件随时可读的 NPC / 物品 / 其他资料，
     * 按当前存档筛选；开局状态会话（/history）与写入（/apply）也在这一组路由里 */
    const ziDing = (fangFa, lu) =>
        jie((req) =>
            chuLiZiDingShiJieShu({
                fangFa,
                lu,
                canShu: req.query || {},
                shuJu: req.body || {},
                kuoZhan: zhaoKuoZhanMuLu(),
            })
        );
    router.get('/ziDing/list', ziDing('GET', '/list'));
    router.get('/ziDing/get', ziDing('GET', '/get'));
    router.get('/ziDing/hits', ziDing('GET', '/hits'));
    router.post('/ziDing/hits', ziDing('POST', '/hits'));
    router.get('/ziDing/history', ziDing('GET', '/history'));
    router.get('/ziDing/init', ziDing('GET', '/init'));
    router.post('/ziDing/save', ziDing('POST', '/save'));
    router.post('/ziDing/delete', ziDing('POST', '/delete'));
    router.post('/ziDing/sync', ziDing('POST', '/sync'));
    router.post('/ziDing/history', ziDing('POST', '/history'));
    router.post('/ziDing/apply', ziDing('POST', '/apply'));
}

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
 *
 * 档案目录（都在扩展自己的文件夹里，一个方案一个 JSON）：
 *   yuyan → <扩展目录>/插件本体/主面板/设置面板/API设置面板/语言API设置/储存的语言API/<名称>.json
 *   huitu → <扩展目录>/插件本体/主面板/设置面板/API设置面板/绘图API设置/储存的绘图API/<名称>.json
 * 文件名（去 .json）= 方案名称（= 方案库按钮名）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

const BAO_LIU_MING = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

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

/** 方案名称 → 能当文件名的名字（去掉 Windows 不允许的字符；不能当文件名的返回空串） */
export function qingXiWenJianMing(ming) {
    let s = String(ming ?? '')
        .normalize('NFC')
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .trim();
    s = s.replace(/[\\/:*?"<>|]/g, '_');
    s = s.replace(/^\.+/, '').replace(/[. ]+$/g, '');
    if (s.length > 60) s = s.slice(0, 60).trim().replace(/[. ]+$/g, '');
    if (!s) return '';
    if (BAO_LIU_MING.test(s)) s = '_' + s;
    return s;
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

/**
 * 酒馆服务端插件入口：注册路由（挂载在 /api/plugins/wo-de-jiuguan 下）
 * @param {import('express').Router} router
 */
export function init(router) {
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
}

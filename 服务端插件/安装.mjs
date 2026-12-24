/**
 * 安装 / 卸载「我的酒馆」服务端插件
 * 位置：wo-de-jiuguan/服务端插件/安装.mjs
 *
 * 用法：
 *   node 服务端插件/安装.mjs [扩展目录或酒馆目录]     安装
 *   node 服务端插件/安装.mjs --remove                  卸载
 *
 * 做的事：
 *   ① 在 <酒馆>/plugins/wo-de-jiuguan 建目录联接，指向本插件的 服务端插件/wo-de-jiuguan
 *   ② 把 <酒馆>/config.yaml 的 enableServerPlugins 改成 true（改前备份为 config.yaml.bak-wo-de-jiuguan）
 *   之后重启酒馆生效：/api/plugins/wo-de-jiuguan/* 才可用（方案库读写 储存的语言API / 储存的绘图API 靠它）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ZHE_LU = path.dirname(fileURLToPath(import.meta.url)); // …/服务端插件
const KUO_ZHAN_MU_LU = path.resolve(ZHE_LU, '..'); // 仓库根 = 扩展目录
const FU_WU_DUAN_MU_LU = path.join(ZHE_LU, 'wo-de-jiuguan');
const CHA_JIAN_ID = 'wo-de-jiuguan';

const canShu = process.argv.slice(2);
const xieZai = canShu.includes('--remove') || canShu.includes('-r');
const tiShiLuJing = canShu.find((a) => !a.startsWith('-')) || '';

function zhaoJiuGuanMuLu(tiShi) {
    const houXuan = [];
    if (tiShi) {
        houXuan.push(path.resolve(tiShi));
        for (let i = 1; i <= 8; i++) houXuan.push(path.resolve(tiShi, ...Array(i).fill('..')));
    }
    for (let i = 1; i <= 8; i++) houXuan.push(path.resolve(KUO_ZHAN_MU_LU, ...Array(i).fill('..')));
    for (const p of houXuan) {
        try {
            if (
                fs.existsSync(path.join(p, 'config.yaml')) &&
                fs.existsSync(path.join(p, 'server.js')) &&
                fs.existsSync(path.join(p, 'public', 'scripts', 'extensions'))
            ) {
                return p;
            }
        } catch {
            /* 换下一个候选 */
        }
    }
    return '';
}

function guiYiLuJing(p) {
    return String(p || '')
        .replace(/^\\\\\?\\/, '')
        .replace(/[\\/]+$/, '')
        .toLowerCase();
}

function anZhuangLianJie(lianJieLuJing, muBiao) {
    const muBiaoZhen = path.resolve(muBiao);
    let zhuangTai = null;
    try {
        zhuangTai = fs.lstatSync(lianJieLuJing);
    } catch {
        zhuangTai = null;
    }
    if (zhuangTai) {
        if (zhuangTai.isSymbolicLink()) {
            let dangQian = '';
            try {
                dangQian = fs.readlinkSync(lianJieLuJing);
            } catch {
                dangQian = '';
            }
            if (guiYiLuJing(dangQian) === guiYiLuJing(muBiaoZhen)) {
                return '已存在（指向本插件）';
            }
            fs.unlinkSync(lianJieLuJing);
        } else {
            throw new Error(`酒馆 plugins 目录里已经有一个真实的 ${CHA_JIAN_ID} 文件夹（${lianJieLuJing}），请先移走它再安装`);
        }
    }
    fs.symlinkSync(muBiaoZhen, lianJieLuJing, 'junction');
    return '已建立目录联接';
}

function cheXiaoLianJie(lianJieLuJing) {
    let zhuangTai = null;
    try {
        zhuangTai = fs.lstatSync(lianJieLuJing);
    } catch {
        return '本来就没有';
    }
    if (!zhuangTai.isSymbolicLink()) {
        return `是真实文件夹，没动它（${lianJieLuJing}）`;
    }
    fs.unlinkSync(lianJieLuJing);
    return '已移除目录联接';
}

function sheZhiKaiGuan(jiuGuanMuLu, kai) {
    const p = path.join(jiuGuanMuLu, 'config.yaml');
    if (!fs.existsSync(p)) return '找不到 config.yaml，跳过';
    let s = fs.readFileSync(p, 'utf8');
    const re = /^(\s*enableServerPlugins:\s*)(true|false)\b(.*)$/m;
    const m = s.match(re);
    if (!m) return 'config.yaml 里没找到 enableServerPlugins 这一项，跳过';
    const dangQian = m[2] === 'true';
    if (dangQian === kai) return kai ? '本来就是开启的' : '本来就是关闭的';
    const beiFen = p + '.bak-wo-de-jiuguan';
    if (!fs.existsSync(beiFen)) fs.copyFileSync(p, beiFen);
    s = s.replace(re, (_, a, _b, c) => `${a}${kai ? 'true' : 'false'}${c}`);
    fs.writeFileSync(p, s, 'utf8');
    return kai ? '已开启 enableServerPlugins: true' : '已关闭 enableServerPlugins: false';
}

function zhu() {
    console.log('==============================================');
    console.log(' 我的酒馆 · 服务端插件 ' + (xieZai ? '卸载' : '安装'));
    console.log('==============================================');
    console.log('扩展目录：' + KUO_ZHAN_MU_LU);

    if (!fs.existsSync(path.join(FU_WU_DUAN_MU_LU, 'index.mjs'))) {
        console.error('找不到 服务端插件/wo-de-jiuguan/index.mjs，仓库不完整？');
        process.exitCode = 1;
        return;
    }

    const jiuGuan = zhaoJiuGuanMuLu(tiShiLuJing);
    if (!jiuGuan) {
        console.error('没找到酒馆目录（要有 config.yaml、server.js、public/scripts/extensions）。');
        console.error('请把酒馆目录作为参数传进来，例如：');
        console.error('  node 服务端插件/安装.mjs "F:\\酒馆AI\\SillyTavern"');
        process.exitCode = 1;
        return;
    }
    console.log('酒馆目录：' + jiuGuan);

    const lianJie = path.join(jiuGuan, 'plugins', CHA_JIAN_ID);
    const peiZhi = path.join(jiuGuan, 'config.yaml');

    try {
        if (xieZai) {
            console.log('目录联接：' + cheXiaoLianJie(lianJie));
            console.log('配置开关：' + sheZhiKaiGuan(jiuGuan, false));
            console.log('');
            console.log('卸载完成（存档 JSON 没动，还在 储存的语言API / 储存的绘图API 里）。重启酒馆后生效。');
            return;
        }
        fs.mkdirSync(path.join(jiuGuan, 'plugins'), { recursive: true });
        console.log('目录联接：' + anZhuangLianJie(lianJie, FU_WU_DUAN_MU_LU) + ' → ' + FU_WU_DUAN_MU_LU);
        console.log('配置开关：' + sheZhiKaiGuan(jiuGuan, true) + '（' + peiZhi + '）');
        console.log('');
        console.log('安装完成！请关掉酒馆再重新启动，方案库（语言 API 库 / 绘图 API 库）就能读写');
        console.log('插件目录里的「储存的语言API」「储存的绘图API」文件夹了。');
    } catch (err) {
        console.error('出错了：' + (err?.message || err));
        process.exitCode = 1;
    }
}

zhu();

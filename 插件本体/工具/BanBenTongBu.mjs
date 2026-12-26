/**
 * BanBenTongBu.mjs — 版本号统一管理（位置：插件本体/工具/）
 *
 * 唯一来源：根目录 manifest.json 的 "version"。
 * 本脚本负责把版本号同步到：
 *   · manifest.json            "version"
 *   · 插件本体/ZhuRuKou.js      const VERSION = '…'
 * 并检查 README.md 最新一条版本记录（### 00NN · vX.Y.Z）是否与之一致。
 *
 * 用法（在仓库根目录执行）：
 *   node 插件本体/工具/BanBenTongBu.mjs              查看当前版本与一致性（不改文件）
 *   node 插件本体/工具/BanBenTongBu.mjs patch       0.4.19 → 0.4.20（修复、小改动）
 *   node 插件本体/工具/BanBenTongBu.mjs minor       0.4.19 → 0.5.0 （新增面板 / 功能）
 *   node 插件本体/工具/BanBenTongBu.mjs major       0.4.19 → 1.0.0 （不兼容的大改）
 *   node 插件本体/工具/BanBenTongBu.mjs 0.5.2       直接指定版本号
 *   node 插件本体/工具/BanBenTongBu.mjs --check     只检查一致性，不一致则退出码为 1
 *
 * 注意：本脚本只改版本号，不替你写 README 的更新说明；发版前请在 README 顶部补上新的一条记录。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GEN_MU_LU = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MANIFEST = path.join(GEN_MU_LU, 'manifest.json');
const ZHU_RU_KOU = path.join(GEN_MU_LU, '插件本体', 'ZhuRuKou.js');
const README = path.join(GEN_MU_LU, 'README.md');

const BAN_BEN_ZHENG_ZE = /^\d+\.\d+\.\d+$/;
const ZHU_RU_KOU_ZHENG_ZE = /const VERSION = '([^']+)';/;
const README_ZUI_XIN_ZHENG_ZE = /^### \d{4} · v(\d+\.\d+\.\d+)/m;

function duWenBen(p) {
    return fs.readFileSync(p, 'utf8');
}

function xieWenBen(p, s) {
    fs.writeFileSync(p, s, 'utf8');
}

function jiBan(ban, leiXing) {
    const [x, y, z] = ban.split('.').map((n) => parseInt(n, 10));
    if (leiXing === 'major') return `${x + 1}.0.0`;
    if (leiXing === 'minor') return `${x}.${y + 1}.0`;
    if (leiXing === 'patch') return `${x}.${y}.${z + 1}`;
    throw new Error(`未知的升级类型：${leiXing}`);
}

function duDangQian() {
    const manifest = JSON.parse(duWenBen(MANIFEST));
    const manifestBan = String(manifest.version || '');
    const zhuRuKouMatch = duWenBen(ZHU_RU_KOU).match(ZHU_RU_KOU_ZHENG_ZE);
    const zhuRuKouBan = zhuRuKouMatch ? zhuRuKouMatch[1] : '';
    const readmeMatch = duWenBen(README).match(README_ZUI_XIN_ZHENG_ZE);
    const readmeBan = readmeMatch ? readmeMatch[1] : '';
    return { manifestBan, zhuRuKouBan, readmeBan };
}

function jianCha(ban) {
    const { manifestBan, zhuRuKouBan, readmeBan } = duDangQian();
    const wenTi = [];
    if (!BAN_BEN_ZHENG_ZE.test(manifestBan)) wenTi.push(`manifest.json 版本号格式不对：${manifestBan || '（空）'}`);
    if (zhuRuKouBan !== manifestBan) wenTi.push(`ZhuRuKou.js 的 VERSION 是 ${zhuRuKouBan || '（没找到）'}，应为 ${manifestBan}`);
    if (readmeBan !== manifestBan) wenTi.push(`README.md 最新一条记录是 v${readmeBan || '（没找到）'}，应为 v${manifestBan}`);
    return { ban: manifestBan, wenTi };
}

function main() {
    const canShu = process.argv.slice(2);
    const jiaCha = canShu.includes('--check');
    const mubiao = canShu.find((a) => !a.startsWith('-'));

    if (!mubiao || jiaCha) {
        const { wenTi } = jianCha();
        const { manifestBan: ban, zhuRuKouBan, readmeBan } = duDangQian();
        if (wenTi.length) {
            console.log(`版本号不一致（manifest.json 为 v${ban}）：`);
            wenTi.forEach((t) => console.log('  · ' + t));
            if (zhuRuKouBan !== ban) console.log('修复：node 插件本体/工具/BanBenTongBu.mjs ' + ban + '   （同步 manifest.json 与 ZhuRuKou.js）');
            if (readmeBan !== ban) console.log('README.md 请在顶部补上 v' + ban + ' 的更新说明（脚本不会自动写）。');
            process.exit(1);
        }
        console.log(`版本号一致：v${ban}`);
        return;
    }

    const { manifestBan } = duDangQian();
    const xinBan = ['patch', 'minor', 'major'].includes(mubiao) ? jiBan(manifestBan, mubiao) : mubiao;
    if (!BAN_BEN_ZHENG_ZE.test(xinBan)) {
        console.error(`版本号格式错误：${mubiao}（需要 x.y.z，或 patch / minor / major）`);
        process.exit(2);
    }

    const manifest = JSON.parse(duWenBen(MANIFEST));
    manifest.version = xinBan;
    xieWenBen(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');

    const zhuRuKou = duWenBen(ZHU_RU_KOU);
    if (!ZHU_RU_KOU_ZHENG_ZE.test(zhuRuKou)) {
        console.error('ZhuRuKou.js 里找不到 const VERSION = \'…\';，请手动检查');
        process.exit(3);
    }
    xieWenBen(ZHU_RU_KOU, zhuRuKou.replace(ZHU_RU_KOU_ZHENG_ZE, `const VERSION = '${xinBan}';`));

    console.log(`已升级：v${manifestBan} → v${xinBan}`);
    console.log('  · manifest.json');
    console.log('  · 插件本体/ZhuRuKou.js');
    const { readmeBan } = duDangQian();
    if (readmeBan !== xinBan) {
        console.log(`提醒：README.md 最新一条记录还是 v${readmeBan}，请在 README 顶部补上 v${xinBan} 的更新说明。`);
    }
}

main();

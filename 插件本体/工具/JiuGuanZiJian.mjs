/**
 * JiuGuanZiJian.mjs — 「酒馆代码 & 内部状态」自检（位置：插件本体/工具/）
 *
 * 规则见 开发规则.md 总原则 6 与 §十一：不读、不抄、不改酒馆源码；只用官方公开接口，
 * 要 AI 交数据就在提示词里约定格式、按标记读回。这个脚本按同一张清单扫一遍仓库，
 * 把「碰酒馆内部」的位置列出来，和登记在 开发规则.md §十一「历史灰名单」里的条数对比：
 *   · 灰名单里有的（历史遗留）→ 只提示「只减不增」
 *   · 灰名单里没有的新命中 → 算违规，退出码 1，必须清掉或先写进灰名单并说明怎么拆
 *
 * 用法（在仓库根目录执行）：
 *   node 插件本体/工具/JiuGuanZiJian.mjs            打印报告
 *   node 插件本体/工具/JiuGuanZiJian.mjs --check    只看有没有新增违规（退出码 1 = 有）
 *   node 插件本体/工具/JiuGuanZiJian.mjs --json     机器可读
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GEN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GUI_ZE = path.join(GEN, '开发规则.md');

/** 扫描范围（相对仓库根）与跳过的目录（资源 / 用户数据） */
const SAO_MIAO = ['插件本体', '插件功能区', '服务端插件'];
const TIAO_GUO_MU = new Set([
    '素材', '资源', '工具', '参考图', '用户数据', 'node_modules', '.git',
    '数据信息', '万界仓库', '储存的配置', '储存的会话', '储存的任务', '意见本', '思考面板',
]);
const KUO_ZHAN = new Set(['.js', '.mjs', '.css', '.html']);

/**
 * 检查项：
 *   jiuGuo   = 碰了酒馆内部（灰色，只减不增；灰名单登记后允许）
 *   guiFan   = 明确违规（一律不允许，不设灰名单）
 */
const JIAN_CHA = [
    {
        id: 'import-src',
        lei: 'jiuGuo',
        ming: '静态 import 酒馆主脚本 / 扩展运行时（extensions.js / script.js）',
        re: /from\s+['"](?:\.\.\/)+(?:extensions\.js|script\.js|scripts\/[^'"]+)['"]/g,
    },
    {
        id: 'import-src-dyn',
        lei: 'jiuGuo',
        ming: '动态 import 酒馆内部模块（script.js / extensions.js / scripts/world-info|openai|power-user.js）',
        re: /new URL\(\s*['"][^'"]*(?:script\.js|extensions\.js|scripts\/[a-z-]+\.js)['"]|import\(\s*JIU_GUAN_\w+\s*\)/g,
    },
    {
        id: 'internal-var',
        lei: 'jiuGuo',
        ming: '读/改酒馆内部模块变量（wi.selected_world_info / wi.world_info / wi.world_names / sc.chat_metadata / sc.characters / pu.power_user / oai_settings）',
        re: /\b(?:wi\.selected_world_info|wi\.world_info|wi\.world_names|wi\.METADATA_KEY|sc\.chat_metadata|sc\.characters|sc\.this_chid|pu\.power_user|m\?\.oai_settings|m\.oai_settings)/g,
    },
    {
        id: 'touch-st-ui',
        lei: 'jiuGuo',
        ming: '操作酒馆界面 / 改酒馆设置（点酒馆 DOM、改 chatCompletionSettings、斜杠命令、saveSettingsDebounced）',
        re: /document\.getElementById\(\s*['"](?!wdjg-|top-settings-holder)[a-z][a-z_]+['"]|globalThis\.jQuery|oai\.(?:custom_url|chat_completion_source|custom_model)\s*=|executeSlashCommandsWithOptions|\.saveSettingsDebounced\s*\(/g,
    },
    {
        id: 'write-jiuGuan-dir',
        lei: 'guiFan',
        ming: '往酒馆目录写文件 / 改酒馆配置（public·scripts·plugins·config.yaml）',
        re: /fs\.(?:writeFileSync|copyFileSync|symlinkSync)\s*\([^)]*(?:public|plugins|config\.yaml)/g,
    },
    {
        id: 'copy-src',
        lei: 'guiFan',
        ming: '疑似复制酒馆源码（出现酒馆源码特征注释 / 路径）',
        re: /public\/scripts\/(?:st-context|openai|world-info|power-user)\.js|照抄\s*public\/scripts\/events\.js/g,
    },
];

/** 注释行不算（规则文件里写的是说明，不是代码） */
function shiZhuShi(t) {
    return /^(\*|\/\/|\/\*|<!--)/.test(t) || /^\s*\*/.test(t);
}

function lieWenJian(gen) {
    const out = [];
    const walk = (d) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            if (TIAO_GUO_MU.has(e.name)) continue;
            const p = path.join(d, e.name);
            if (e.isDirectory()) walk(p);
            else if (KUO_ZHAN.has(path.extname(e.name).toLowerCase())) out.push(p);
        }
    };
    for (const r of SAO_MIAO) {
        const p = path.join(gen, r);
        if (fs.existsSync(p)) walk(p);
    }
    return out;
}

/** 读 开发规则.md §十一「历史灰名单」表里登记的文件 → 允许的命中次数 */
function duHuiMingDan() {
    const out = {};
    let s = '';
    try {
        s = fs.readFileSync(GUI_ZE, 'utf8');
    } catch {
        return out;
    }
    // 只读「历史灰名单」这一小节（到下一个 ### 标题为止），别把 §十一 正文里的表格也算进来
    const qi = s.indexOf('**历史灰名单');
    if (qi < 0) return out;
    const jie = s.slice(qi);
    const xia = jie.slice(3).search(/\n#{2,3} /);
    const kuai = xia >= 0 ? jie.slice(0, xia + 3) : jie;
    for (const ln of kuai.split(/\r?\n/)) {
        if (!ln.startsWith('|')) continue;
        const cells = ln.split('|').map((x) => x.trim());
        const wei = cells.slice(1);
        if (wei.length < 3) continue;
        const loc = wei[1].match(/[\w.-]+\.(?:js|mjs)/); // 第一处文件名即主文件
        const ge = wei[2].match(/(\d+)\s*处/);
        if (!loc || !ge) continue;
        const n = Number(ge[1]);
        out[loc[0]] = (out[loc[0]] || 0) + n;
    }
    return out;
}

export function saoYiBian(gen = GEN) {
    const files = lieWenJian(gen);
    const mingDan = duHuiMingDan();
    const hits = [];
    for (const f of files) {
        const rel = path.relative(gen, f).replace(/\\/g, '/');
        const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
        const counts = {};
        for (const c of JIAN_CHA) {
            let n = 0;
            lines.forEach((ln, i) => {
                const t = ln.trim();
                if (!t || shiZhuShi(t)) return;
                c.re.lastIndex = 0;
                let m;
                while ((m = c.re.exec(ln))) {
                    n++;
                    if (m.index === c.re.lastIndex) c.re.lastIndex++;
                }
            });
            if (n) counts[c.id] = n;
        }
        if (!counts) continue;
        const guiFan = Object.keys(counts).some((id) => JIAN_CHA.find((c) => c.id === id)?.lei === 'guiFan');
        const jiuGuo = Object.keys(counts).some((id) => JIAN_CHA.find((c) => c.id === id)?.lei === 'jiuGuo');
        hits.push({ rel, counts, guiFan, jiuGuo });
    }
    // 只把「碰到酒馆内部」的（非空 counts）算进报告
    const youMingZhong = hits.filter((h) => Object.keys(h.counts).length > 0);
    const jiuHits = youMingZhong.filter((h) => h.jiuGuo);
    const guiHits = youMingZhong.filter((h) => h.guiFan);
    // 新增违规：不在灰名单里的文件（或超出登记次数的）碰到了酒馆内部 / 一律违规
    const xinZeng = [];
    for (const h of jiuHits) {
        const yunXu = MingDanOf(h.rel, mingDan);
        const zong = Object.values(h.counts).reduce((a, b) => a + b, 0);
        if (yunXu === null) {
            xinZeng.push({ rel: h.rel, wen: `新文件碰了酒馆内部（${Object.keys(h.counts).join(', ')}），灰名单里没登记`, zong });
        } else if (zong > yunXu) {
            xinZeng.push({ rel: h.rel, wen: `命中 ${zong} 处，超过灰名单登记的 ${yunXu} 处`, zong });
        }
    }
    for (const h of guiHits) xinZeng.push({ rel: h.rel, wen: '明确违规项：碰酒馆目录 / 疑似复制酒馆源码' });
    return { files: files.length, hits: youMingZhong, jiuHits, guiHits, mingDan, xinZeng };
}

/** 灰名单按文件名登记；一个文件有别的文件同名的可能时用相对路径里包含判断 */
function MingDanOf(rel, mingDan) {
    const base = path.basename(rel);
    if (Object.prototype.hasOwnProperty.call(mingDan, base)) return mingDan[base];
    return null;
}

function zhu() {
    const args = process.argv.slice(2);
    const r = saoYiBian();
    if (args.includes('--json')) {
        console.log(JSON.stringify(r, null, 1));
    } else {
        console.log(`扫描 ${r.files} 个文件（跳过资源 / 用户数据目录）`);
        console.log(`\n历史灰色（只减不增）共 ${r.jiuHits.length} 个文件、${r.jiuHits.reduce((a, h) => a + Object.values(h.counts).reduce((x, y) => x + y, 0), 0)} 处：`);
        for (const h of r.jiuHits) {
            const zong = Object.values(h.counts).reduce((a, b) => a + b, 0);
            const yunXu = MingDanOf(h.rel, r.mingDan);
            const biao = yunXu === null ? '未登记' : `${zong}/${yunXu}${zong > yunXu ? ' 超' : ' 合'}`;
            console.log(`  ${String(zong).padStart(3)} 处（${biao}）  ${h.rel}   [${Object.keys(h.counts).join(', ')}]`);
        }
        console.log(`\n明确违规 ${r.guiHits.length} 个文件`);
        for (const h of r.guiHits) console.log(`  ${h.rel}   [${Object.keys(h.counts).join(', ')}]`);
        if (!r.xinZeng.length) {
            console.log('\n结论：没有新增违规（灰名单内的是历史遗留，只减不增；没动酒馆源码）');
        } else {
            console.log('\n新增违规（必须清掉，或先把文件写进 开发规则.md §十一 历史灰名单并写清怎么拆）：');
            for (const x of r.xinZeng) console.log(`  ✗ ${x.rel}：${x.wen}`);
        }
    }
    if (args.includes('--check') && r.xinZeng.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) zhu();

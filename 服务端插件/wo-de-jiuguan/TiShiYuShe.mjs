/** 提示词预设文本：一个预设一个 Markdown 文本，文内用二级标题分成多条。文件是唯一数据源。 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const 相对目录 = ['插件本体', '主面板', '设置面板', '提示词', '预设文本'];
const 默认元数据 = () => ({
    id: '', 启用: true, 只第一次: false, 优先级: '普通', 顺序: 100,
    说明: '', 触发词: '', 开始: '', 结束: '', 示例: '',
});
const 失败 = (zhuangTai, cuo) => ({ zhuangTai, ti: { ok: false, cuo } });
const 键安全 = (s) => typeof s === 'string' && s.trim().length > 0 && s.trim().length <= 60 && !/[\\/:*?"<>|\x00-\x1f]/.test(s) && s.trim() !== '.' && s.trim() !== '..';

function 预设目录(kuoZhan, 创建 = false) {
    let p = kuoZhan;
    for (const seg of 相对目录) {
        p = path.join(p, seg);
        if (!fs.existsSync(p)) {
            if (!创建) return null;
            fs.mkdirSync(p, { recursive: true });
        }
        const st = fs.lstatSync(p);
        if (st.isSymbolicLink() || !st.isDirectory()) throw new Error('预设目录异常');
    }
    return p;
}

function 清理元数据(m = {}) {
    const out = { ...默认元数据(), ...(m && typeof m === 'object' ? m : {}) };
    for (const k of ['id', '优先级', '说明', '触发词', '开始', '结束', '示例']) out[k] = String(out[k] ?? '').slice(0, 4000);
    out.启用 = out.启用 !== false;
    out.只第一次 = !!out.只第一次;
    out.顺序 = Number.isFinite(Number(out.顺序)) ? Number(out.顺序) : 100;
    return out;
}

/** 解析 Markdown 文本；不认识格式的内容仍保留为一条，避免外部编辑丢资料。 */
export function jieXiYuSheWenBen(名称, 文本) {
    let rest = String(文本 ?? '').replace(/\r\n/g, '\n');
    let 元数据 = 默认元数据();
    const m = /^\s*<!--\s*wdjg-preset:\s*(\{[\s\S]*?\})\s*-->\s*/.exec(rest);
    if (m) {
        try { 元数据 = 清理元数据(JSON.parse(m[1])); } catch { /* 保留默认 */ }
        rest = rest.slice(m[0].length);
    }
    rest = rest.replace(/^\s*#\s+[^\n]*\n?/, '').trim();
    const 条目 = [];
    const 标题们 = [...rest.matchAll(/^##\s+(.+?)\s*$/gm)];
    if (!标题们.length) {
        if (rest.trim()) 条目.push({ 名称: '正文', 内容: rest.trim() });
    } else {
        for (let i = 0; i < 标题们.length; i++) {
            const a = 标题们[i].index + 标题们[i][0].length;
            const b = i + 1 < 标题们.length ? 标题们[i + 1].index : rest.length;
            const 内容 = rest.slice(a, b).replace(/^\n+|\n+$/g, '').trim();
            条目.push({ 名称: 标题们[i][1].trim().slice(0, 120), 内容 });
        }
    }
    return { 名称, 元数据, 条目 };
}

/** 把一条预设保存为同名 Markdown；条目标题可重复但必须非空。 */
export function zuYuSheWenBen(记录) {
    const 元数据 = 清理元数据(记录?.元数据);
    const 条目 = Array.isArray(记录?.条目) ? 记录.条目 : [];
    const lines = ['<!-- wdjg-preset: ' + JSON.stringify(元数据) + ' -->', '# ' + 记录.名称, ''];
    for (const e of 条目) {
        lines.push('## ' + String(e?.名称 || '条目').replace(/\n/g, ' ').trim(), '', String(e?.内容 || '').trim(), '');
    }
    return lines.join('\n').replace(/\n+$/, '\n');
}

function 校验记录(记录) {
    if (!记录 || !键安全(记录.名称)) return null;
    const 条目 = Array.isArray(记录.条目) ? 记录.条目 : [];
    if (条目.length > 100) return null;
    const 清 = [];
    for (const e of 条目) {
        if (!e || typeof e.名称 !== 'string' || !e.名称.trim() || typeof e.内容 !== 'string' || e.内容.length > 80000) return null;
        if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(e.名称 + e.内容)) return null;
        清.push({ 名称: e.名称.trim().slice(0, 120), 内容: e.内容 });
    }
    return { 名称: 记录.名称.trim(), 元数据: 清理元数据(记录.元数据), 条目: 清 };
}

function 原子写(p, 内容) {
    const tmp = `${p}.${randomUUID()}.tmp`;
    try { fs.writeFileSync(tmp, 内容, 'utf8'); fs.renameSync(tmp, p); } finally { fs.rmSync(tmp, { force: true }); }
}

function 列预设(dir) {
    const out = [];
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return out; }
    for (const name of names) {
        if (!/\.(md|txt)$/i.test(name)) continue;
        const p = path.join(dir, name);
        try {
            const st = fs.lstatSync(p);
            if (!st.isFile() || st.isSymbolicLink()) continue;
            const 名称 = name.replace(/\.(md|txt)$/i, '');
            if (!键安全(名称)) continue;
            out.push(jieXiYuSheWenBen(名称, fs.readFileSync(p, 'utf8')));
        } catch { /* 单个坏文件不影响其它预设 */ }
    }
    return out.sort((a, b) => (a.元数据.顺序 - b.元数据.顺序) || a.名称.localeCompare(b.名称, 'zh'));
}

export function chuLiTiShiYuShe(kuoZhan, 参数 = {}, 动作 = 'list') {
    if (!kuoZhan) return 失败(503, '找不到扩展目录，请检查插件安装');
    try {
        if (动作 === 'list') {
            const dir = 预设目录(kuoZhan, false);
            return { zhuangTai: 200, ti: { ok: true, 预设: dir ? 列预设(dir) : [], 目录: '插件本体/主面板/设置面板/提示词/预设文本/' } };
        }
        if (动作 === 'save') {
            const 记录 = 校验记录(参数);
            if (!记录) return 失败(400, '预设名称或条目格式不对（名称不能含路径字符）');
            const dir = 预设目录(kuoZhan, true);
            原子写(path.join(dir, 记录.名称 + '.md'), zuYuSheWenBen(记录));
            return { zhuangTai: 200, ti: { ok: true, 预设: 记录 } };
        }
        if (动作 === 'delete') {
            const 名称 = String(参数?.名称 || '').trim();
            if (!键安全(名称)) return 失败(400, '预设名称不对');
            const dir = 预设目录(kuoZhan, false);
            if (!dir) return { zhuangTai: 200, ti: { ok: true, 删除: false } };
            const p = path.join(dir, 名称 + '.md');
            if (!fs.existsSync(p)) return { zhuangTai: 200, ti: { ok: true, 删除: false } };
            fs.unlinkSync(p);
            return { zhuangTai: 200, ti: { ok: true, 删除: true } };
        }
        return 失败(400, '未知的预设操作');
    } catch (e) {
        return 失败(500, '提示词预设读写失败：' + String(e?.message || e));
    }
}

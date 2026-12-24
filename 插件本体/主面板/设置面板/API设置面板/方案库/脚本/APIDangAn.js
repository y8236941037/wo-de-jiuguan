/**
 * APIDangAn.js — API 方案档案工具（纯逻辑，不碰界面）
 * 位置：插件本体/主面板/设置面板/API设置面板/方案库/脚本/
 *
 * 档案就是酒馆用户文件目录里的 md 文件，按前缀分两类：
 *   · 语言 API：YuYanAPI001.md / YuYanAPI002.md …
 *   · 绘图 API：HuiTuAPI001.md / HuiTuAPI002.md …（多「类型:」「后端:」「工作流:」等行）
 * 一个文件最多存 100 条，存满自动开下一个文件。
 * 格式（和 Godot 版一致）：
 *   ## 001
 *   名称: xxx
 *   类型: 本地绘图        ← 只有绘图方案才有这一行（本地绘图 / 中转站 / 官方）
 *   后端: ComfyUI         ← 仅本地绘图才有（ComfyUI / SD WebUI / 其他）
 *   网址: xxx
 *   密钥: xxx
 *   模型: xxx
 *   工作流: {"3":{...}}   ← 仅 ComfyUI 且导入了工作流才有（单行 JSON）
 *   （下面可以随便写备注行，删除重写时原样保留）
 *
 * 条目编号 001、002 … 每个前缀各自全库递增；删中间的条目，其余编号不变。
 */
import { listFiles, readFile, uploadFile, deleteFile } from '../../../../../公共/脚本/JiuGuanJieKou.js';

export const WEN_JIAN_QIAN_ZHUI = 'YuYanAPI';
export const HUI_TU_QIAN_ZHUI = 'HuiTuAPI';
export const MEI_WEN_JIAN_TIAO_SHU = 100; // 每个档案最多存的条数，满了开下一个文件

/** 扫出指定前缀的全部条目：[{ xuHao, mingCheng, leiXing, wangZhi, miYao, moXing, beiZhu, wenJian }] */
export async function saoTiaoMu(qianZhui = WEN_JIAN_QIAN_ZHUI) {
    const names = (await listFiles(qianZhui))
        .filter((n) => n.startsWith(qianZhui) && n.endsWith('.md'))
        .sort();

    const lieBiao = [];
    for (const wenJian of names) {
        try {
            const wenBen = await readFile(wenJian);
            lieBiao.push(...jieXiWenJian(wenBen, wenJian));
        } catch (err) {
            console.warn('[我的酒馆] 读取 API 档案失败:', wenJian, err);
        }
    }
    return lieBiao;
}

/** 按条目编号找一条（找不到返回 null） */
export async function zhaoTiaoMu(xuHao, qianZhui = WEN_JIAN_QIAN_ZHUI) {
    const quanBu = await saoTiaoMu(qianZhui);
    return quanBu.find((t) => t.xuHao === xuHao) || null;
}

/**
 * 加一条：写到最后一个没存满 100 条的档案里；全满了就开下一个编号的文件。
 * 返回新条目编号（失败抛错）。
 * 可选字段：leiXing 类型 / houDuan 本地后端 / gongZuoLiu ComfyUI 工作流（对象或单行 JSON 字符串）
 */
export async function tianJiaTiaoMu(
    { mingCheng, leiXing, houDuan, wangZhi, miYao, moXing, gongZuoLiu },
    qianZhui = WEN_JIAN_QIAN_ZHUI
) {
    const quanBu = await saoTiaoMu(qianZhui);

    // 全库递增编号：取现有最大号 + 1（删过中间的也不会撞号）
    const zuiDaHao = quanBu.reduce((max, t) => Math.max(max, parseInt(t.xuHao, 10) || 0), 0);
    const xuHao = String(zuiDaHao + 1).padStart(3, '0');

    const wenJianLieBiao = [...new Set(quanBu.map((t) => t.wenJian))].sort();
    let muBiao;
    if (wenJianLieBiao.length === 0) {
        muBiao = `${qianZhui}001.md`;
    } else {
        const zuiHou = wenJianLieBiao[wenJianLieBiao.length - 1];
        const tiaoShu = quanBu.filter((t) => t.wenJian === zuiHou).length;
        if (tiaoShu < MEI_WEN_JIAN_TIAO_SHU) {
            muBiao = zuiHou;
        } else {
            const hao = parseInt(zuiHou.replace(qianZhui, '').replace('.md', ''), 10) || 0;
            muBiao = `${qianZhui}${String(hao + 1).padStart(3, '0')}.md`;
        }
    }

    let yuanWen = '';
    try {
        yuanWen = await readFile(muBiao);
    } catch {
        yuanWen = ''; // 文件还不存在
    }
    if (yuanWen && !yuanWen.endsWith('\n')) yuanWen += '\n';

    const kuai = xuLieHuaTiaoMu({ xuHao, mingCheng, leiXing, houDuan, wangZhi, miYao, moXing, gongZuoLiu, beiZhu: '' });
    await uploadFile(muBiao, yuanWen + kuai);
    return xuHao;
}

/**
 * 删一条：把它所在的档案重写成「没有这一条」的样子；
 * 如果这个档案删空了，直接把文件删掉（文件没了按钮自然也没了）。
 */
export async function shanChuTiaoMu(xuHao, qianZhui = WEN_JIAN_QIAN_ZHUI) {
    const quanBu = await saoTiaoMu(qianZhui);
    const muBiao = quanBu.find((t) => t.xuHao === xuHao);
    if (!muBiao) return false; // 文件已经被外部删了，本身就等于删掉了

    const shengYu = quanBu.filter((t) => t.wenJian === muBiao.wenJian && t.xuHao !== xuHao);
    if (shengYu.length === 0) {
        await deleteFile(muBiao.wenJian);
    } else {
        const wenBen = shengYu.map(xuLieHuaTiaoMu).join('');
        await uploadFile(muBiao.wenJian, wenBen);
    }
    return true;
}

/* ---------------- 内部零件 ---------------- */

/** 解析一份档案文本 → 条目列表 */
export function jieXiWenJian(wenBen, wenJianMing) {
    const lieBiao = [];
    let dangQian = null;
    let beiZhuHang = [];

    const shouCun = () => {
        if (!dangQian) return;
        dangQian.beiZhu = beiZhuHang.join('\n');
        lieBiao.push(dangQian);
    };

    for (const raw of wenBen.split(/\r?\n/)) {
        const hang = raw.trim();
        if (hang.startsWith('## ')) {
            shouCun();
            dangQian = { xuHao: hang.slice(3).trim(), wenJian: wenJianMing };
            beiZhuHang = [];
        } else if (!dangQian) {
            continue;
        } else if (hang.startsWith('名称:') || hang.startsWith('名称：')) {
            dangQian.mingCheng = hang.slice(3).trim();
        } else if (hang.startsWith('类型:') || hang.startsWith('类型：')) {
            dangQian.leiXing = hang.slice(3).trim();
        } else if (hang.startsWith('后端:') || hang.startsWith('后端：')) {
            dangQian.houDuan = hang.slice(3).trim();
        } else if (hang.startsWith('网址:') || hang.startsWith('网址：')) {
            dangQian.wangZhi = hang.slice(3).trim();
        } else if (hang.startsWith('密钥:') || hang.startsWith('密钥：')) {
            dangQian.miYao = hang.slice(3).trim();
        } else if (hang.startsWith('模型:') || hang.startsWith('模型：')) {
            dangQian.moXing = hang.slice(3).trim();
        } else if (hang.startsWith('工作流:') || hang.startsWith('工作流：')) {
            dangQian.gongZuoLiu = hang.slice(4).trim();
        } else if (hang !== '') {
            beiZhuHang.push(hang); // 其余行当备注存着，删除重写时不丢内容
        }
    }
    shouCun();
    return lieBiao;
}

/** 条目 → md 文本块（新增追加、删除重写共用，保证格式永远一致） */
export function xuLieHuaTiaoMu(tiao) {
    let kuai = `## ${tiao.xuHao || ''}\n`;
    kuai += `名称: ${tiao.mingCheng || ''}\n`;
    if (tiao.leiXing) kuai += `类型: ${tiao.leiXing}\n`; // 语言 API 方案没有这行，保持旧格式
    if (tiao.houDuan) kuai += `后端: ${tiao.houDuan}\n`; // 只有本地绘图才写后端
    kuai += `网址: ${tiao.wangZhi || ''}\n`;
    kuai += `密钥: ${tiao.miYao || ''}\n`;
    kuai += `模型: ${tiao.moXing || ''}\n`;
    if (tiao.gongZuoLiu) {
        const gzl = typeof tiao.gongZuoLiu === 'string' ? tiao.gongZuoLiu.replace(/\s*\r?\n\s*/g, ' ') : JSON.stringify(tiao.gongZuoLiu);
        kuai += `工作流: ${gzl}\n`; // 单行 JSON
    }
    if (tiao.beiZhu) kuai += tiao.beiZhu + '\n';
    return kuai;
}

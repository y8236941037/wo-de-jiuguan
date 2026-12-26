/**
 * KuanShi.js — 主面板界面款式注册表（位置：插件本体/主面板/款式/脚本/）
 *
 * 每个款式一个文件夹（款式/<款式名>/）：外观/ 放样式，参考图/ 放效果图。
 * 本模块只负责：列出款式、把选中的款式套到主面板上、卸载别的款式的样式。
 *
 * 导出：
 *   KUAN_SHI_LIST                     款式列表（id / 名称 / 状态 / 样式地址 / 参考图）
 *   huoQuKuanShi(id)                  按 id 取款式，取不到返回默认款式
 *   yingYongKuanShi(win, id)          把款式套到主窗口上：主面板加 className，窗口外壳加 shellClass；
 *                                     win 为 null 时只卸载样式（关闭主窗口时用）
 *
 * className：加在 #wdjg-view-main 上（主面板）；shellClass：加在主窗口外壳上（边框 / 标题栏 / 底栏）。
 * status：ready = 已实现，可以切换；todo = 只保存了参考图，还没做，不能切换。
 */
import { loadCss, xieZaiCss } from '../../../公共/脚本/YangShiJiaZai.js';

const NUAN_SE_CSS = new URL('../暖色纸质/外观/NuanSeZhiZhi.css', import.meta.url).href;

export const KUAN_SHI_LIST = [
    {
        id: 'default',
        name: '经典金棕',
        desc: '原来的深棕金边风格',
        status: 'ready',
        css: '',
        className: '',
        shellClass: '',
        preview: '',
    },
    {
        id: 'nuanse',
        name: '暖色纸质',
        desc: '米黄纸张 · 墨色边框 · 手绘风图标',
        status: 'ready',
        css: NUAN_SE_CSS,
        className: 'wdjg-skin-nuanse',
        shellClass: 'wdjg-skin-nuanse-shell',
        preview: new URL('../暖色纸质/参考图/风格二-暖色纸质.png', import.meta.url).href,
    },
    {
        id: 'rouhe',
        name: '柔和玻璃',
        desc: '毛玻璃卡片 · 柔和阴影（待做，目前只保存了参考图）',
        status: 'todo',
        css: '',
        className: '',
        shellClass: '',
        preview: new URL('../柔和玻璃/参考图/风格一-柔和玻璃.png', import.meta.url).href,
    },
];

const MOREN_KUAN_SHI = KUAN_SHI_LIST[0];

/** 按 id 取款式；没有或未实现时返回默认款式 */
export function huoQuKuanShi(id) {
    return KUAN_SHI_LIST.find((k) => k.id === id && k.status === 'ready') || MOREN_KUAN_SHI;
}

/**
 * 把款式套到主窗口上：先卸载所有款式的样式和类名，再加载选中款式的样式，
 * 并给主面板（#wdjg-view-main）与窗口外壳加上它的类名。win 为 null 时只卸载。返回实际生效的款式 id。
 */
export function yingYongKuanShi(win, id) {
    for (const k of KUAN_SHI_LIST) {
        if (k.css) xieZaiCss(k.css);
    }
    const main = win?.querySelector('#wdjg-view-main') || null;
    const mainNames = KUAN_SHI_LIST.map((k) => k.className).filter(Boolean);
    const shellNames = KUAN_SHI_LIST.map((k) => k.shellClass).filter(Boolean);
    if (main) main.classList.remove(...mainNames);
    if (win) win.classList.remove(...shellNames);
    if (!win) return '';

    const hit = huoQuKuanShi(id);
    if (hit.css) loadCss(hit.css);
    if (hit.className && main) main.classList.add(hit.className);
    if (hit.shellClass) win.classList.add(hit.shellClass);
    return hit.id;
}

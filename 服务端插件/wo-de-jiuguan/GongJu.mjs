/**
 * GongJu.mjs — 服务端插件共用的小工具（位置：服务端插件/wo-de-jiuguan/）
 *
 * 放在这里是为了让 index.mjs（方案库）和 WuPin.mjs（物品面板）共用同一套文件名清洗规则，
 * 避免两边各写一份、以后只改了一边。
 */

const BAO_LIU_MING = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** 名称 → 能当文件 / 文件夹名的名字（去掉 Windows 不允许的字符；不能当文件名的返回空串） */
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

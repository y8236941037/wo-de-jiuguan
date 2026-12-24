/**
 * JiuGuanJieKou.js — 酒馆后端文件接口封装（位置：插件本体/公共/脚本/）
 *
 * 已保存的 API 方案 = 酒馆「用户文件目录」里的 YuYanAPI001.md、YuYanAPI002.md …
 * 文件夹是唯一数据源：文件在 → 方案在；文件删了 → 方案没了。
 * 走酒馆自带的文件接口：
 *   POST /api/files/list    { prefix }     扫描文件夹，列出文件名
 *   GET  /user/files/<name>                读取文件内容
 *   POST /api/files/upload  { name, data } 写入 / 覆盖文件（data 为 base64）
 *   POST /api/files/delete  { path }       删除文件
 */
import { getRequestHeaders } from '../../../../../../../script.js';

/** 列出用户文件目录里指定前缀的文件名 */
export async function listFiles(prefix = '') {
    const res = await fetch('/api/files/list', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ prefix }),
    });
    if (!res.ok) throw new Error(`扫描文件失败（${res.status}）`);
    return await res.json();
}

/** 读取用户文件目录里的一个文件（纯文本） */
export async function readFile(name) {
    const res = await fetch('/user/files/' + encodeURIComponent(name), { cache: 'no-store' });
    if (!res.ok) throw new Error(`读取文件失败（${res.status}）`);
    return await res.text();
}

/** 写入 / 覆盖用户文件目录里的一个文件（文本内容，内部转 base64） */
export async function uploadFile(name, text) {
    const res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ name, data: utf8ToBase64(text) }),
    });
    if (!res.ok) throw new Error(`保存文件失败（${res.status}）`);
    return await res.json();
}

/** 删除用户文件目录里的一个文件 */
export async function deleteFile(name) {
    const res = await fetch('/api/files/delete', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ path: 'user/files/' + name }),
    });
    if (!res.ok) throw new Error(`删除文件失败（${res.status}）`);
}

/** UTF-8 文本 → base64（btoa 只吃 Latin-1，中文要先转字节） */
function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
}

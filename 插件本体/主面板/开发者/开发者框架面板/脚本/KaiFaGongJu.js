/**
 * KaiFaGongJu.js — 开发者面板的公共小工具（位置：插件本体/主面板/开发者/开发者框架面板/脚本/）
 *
 * 各签页都用得到的东西：转义、时间格式、复制到剪贴板、键值表、弹出详情框。
 * 只做显示用的工具，不读写记录。
 */

export function esc(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function shiJian(t) {
    if (!t) return '';
    return new Date(t).toLocaleTimeString('zh-CN', { hour12: false });
}

/** 一段标题加一段等宽文字（没有内容时显示「（空）」） */
export function jieKou(title, text) {
    return `<div class="wdjg-dev-sec">${esc(title)}</div><pre class="wdjg-dev-pre">${esc(text || '（空）')}</pre>`;
}

/** 键值表：rows = [[名称, 值], ...]；值会转义 */
export function kvBiao(rows) {
    const hang = rows
        .filter((r) => r && r.length >= 2)
        .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v ?? '')}</td></tr>`)
        .join('');
    return `<table class="wdjg-dev-kv"><tbody>${hang}</tbody></table>`;
}

/** 复制文字：优先用剪贴板接口，没有权限就退回选中文本复制 */
export async function fuZhi(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        let ok = false;
        try {
            ok = document.execCommand('copy');
        } catch {
            ok = false;
        }
        ta.remove();
        return ok;
    }
}

/**
 * 在 host（开发者面板的根元素，需要 position: relative）里弹出一个详情框。
 * 点遮罩或关闭按钮即关闭。返回 { close, dialog }。
 * @param {HTMLElement} host
 * @param {{title:string, sub?:string, html:string, onRender?:(dialog:HTMLElement, close:Function)=>void}} opt
 */
export function daKaiDanChuang(host, opt) {
    if (!host) return { close() {}, dialog: null };
    host.querySelectorAll('.wdjg-dev-mask').forEach((el) => el.remove());

    const mask = document.createElement('div');
    mask.className = 'wdjg-dev-mask';
    mask.innerHTML = `
        <div class="wdjg-dev-dialog" role="dialog" aria-label="${esc(opt.title)}">
            <div class="wdjg-dev-dialog-head">
                <div class="wdjg-dev-dialog-titles">
                    <div class="wdjg-dev-dialog-title">${esc(opt.title)}</div>
                    ${opt.sub ? `<div class="wdjg-dev-dialog-sub">${esc(opt.sub)}</div>` : ''}
                </div>
                <button type="button" class="wdjg-dev-btn wdjg-dev-btn-icon" data-dlg="close" title="关闭"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <div class="wdjg-dev-dialog-body">${opt.html}</div>
        </div>`;
    host.appendChild(mask);

    const dialog = mask.querySelector('.wdjg-dev-dialog');
    const close = () => mask.remove();
    mask.addEventListener('click', (e) => {
        if (e.target === mask) close();
    });
    mask.querySelector('[data-dlg="close"]').addEventListener('click', close);
    opt.onRender?.(dialog, close);
    return { close, dialog };
}

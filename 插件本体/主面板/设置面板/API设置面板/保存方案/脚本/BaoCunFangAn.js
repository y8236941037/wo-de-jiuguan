/**
 * BaoCunFangAn.js — 「保存为方案」子面板
 * 位置：插件本体/主面板/设置面板/API设置面板/保存方案/脚本/
 * 样式：保存方案/外观/BaoCunFangAn.css
 * 对应 Godot：bao_cun_api_xin_xi_gen_jie_dian.tscn
 *
 * 用法：const dlg = mountSaveDialog(host, { onConfirm: async (名称) => {...} });
 *       dlg.open() / dlg.close() / dlg.destroy()
 * 本模块由「语言 API 设置」在点「保存方案」时才动态 import。
 */
import { loadCss, xieZaiCss } from '../../../../../公共/脚本/YangShiJiaZai.js';

const CSS_URL = new URL('../外观/BaoCunFangAn.css', import.meta.url).href;

export function mountSaveDialog(host, options = {}) {
    loadCss(CSS_URL);

    const mask = document.createElement('div');
    mask.className = 'wdjg-api-save-mask';
    mask.innerHTML = `
        <div class="wdjg-api-save-panel">
            <div class="wdjg-api-save-title">保存为方案</div>
            <div class="wdjg-api-save-line"></div>
            <input type="text" class="wdjg-api-save-input" placeholder="输入名称" maxlength="40" spellcheck="false" autocomplete="off">
            <div class="wdjg-api-save-err"></div>
            <div class="wdjg-api-save-actions">
                <button type="button" class="wdjg-api-save-btn" data-act="ok">确定</button>
                <button type="button" class="wdjg-api-save-btn" data-act="cancel">取消</button>
            </div>
        </div>
    `;
    host.appendChild(mask);

    const input = mask.querySelector('.wdjg-api-save-input');
    const errEl = mask.querySelector('.wdjg-api-save-err');
    const okBtn = mask.querySelector('[data-act="ok"]');
    const cancelBtn = mask.querySelector('[data-act="cancel"]');

    let busy = false;

    function open() {
        errEl.textContent = '';
        input.value = '';
        mask.classList.add('show');
        setTimeout(() => input.focus(), 30);
    }

    function close() {
        mask.classList.remove('show');
        busy = false;
        okBtn.disabled = false;
        cancelBtn.disabled = false;
        okBtn.textContent = '确定';
    }

    /** 销毁：移除 DOM 并卸载本子面板样式 */
    function destroy() {
        mask.remove();
        xieZaiCss(CSS_URL);
    }

    async function confirm() {
        if (busy) return;
        const mingCheng = input.value.trim();
        if (!mingCheng) {
            errEl.textContent = '名称不能为空';
            input.focus();
            return;
        }
        busy = true;
        okBtn.disabled = true;
        cancelBtn.disabled = true;
        okBtn.textContent = '保存中…';
        try {
            await options.onConfirm?.(mingCheng);
            close();
        } catch (err) {
            errEl.textContent = '保存失败：' + (err?.message || err);
            busy = false;
            okBtn.disabled = false;
            cancelBtn.disabled = false;
            okBtn.textContent = '确定';
        }
    }

    okBtn.addEventListener('click', confirm);
    cancelBtn.addEventListener('click', close);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            confirm();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            close();
        }
    });
    mask.addEventListener('click', (e) => {
        if (e.target === mask) close();
    });

    return { open, close, destroy };
}

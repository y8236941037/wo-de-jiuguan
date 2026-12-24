/**
 * ChuangKou.js — 可拖动 / 可等比缩放的浮动窗口（位置：插件本体/公共/脚本/）
 *
 * 行为参考 Godot 那边的「可拖动面板」：
 *   - 按住标题栏拖动：移动位置
 *   - 拖 8 条边 / 4 个角：整体等比缩放（内容跟着一起放大缩小，横竖共用一个倍数）
 *   - 松开鼠标记住位置和比例，下次打开恢复
 *   - 位置限制：至少留一块在屏幕里，不会被拖丢
 *
 * 防模糊要点：
 *   缩放用 CSS zoom（重新排版 + 按新字号渲染文字），
 *   不用 transform: scale（那是位图放大，越大越糊）。
 *   窗口外壳的 width / height 同步变化，但内部内容用 zoom 等比放大。
 */

const HANDLES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

export function initFloatingWindow(el, options = {}) {
    const {
        storageKey = 'main',
        baseWidth = 560,
        baseHeight = 540,
        minScale = 0.55,
        maxScale = 2.4,
        dragHandleSelector = '[data-window-drag]',
        shouldSave = () => true,
    } = options;

    const STORE_KEY = `wdjg.window.${storageKey}`;
    const zoomEl = el.querySelector('.wdjg-zoom');

    /** 当前状态：left / top（视觉 px）+ scale（整体缩放倍数，1 = 基准尺寸） */
    let state = null;
    /** 正在进行的拖动 / 缩放操作 */
    let drag = null;

    /* ---------------- 位置与比例 ---------------- */

    function maxScaleForViewport() {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        return Math.min(maxScale, (vw - 16) / baseWidth, (vh - 16) / baseHeight);
    }

    function clamp(s) {
        const maxS = Math.max(minScale, maxScaleForViewport());
        const scale = Math.min(Math.max(s.scale, minScale), maxS);
        const w = baseWidth * scale;
        const vw = window.innerWidth;
        const vh = window.innerHeight;

        // 至少留 120px 宽、48px 高在屏幕里
        const left = Math.min(Math.max(s.left, 120 - w), Math.max(0, vw - 120));
        const top = Math.min(Math.max(s.top, 0), Math.max(0, vh - 48));

        return { left, top, scale };
    }

    function defaultState() {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const maxS = Math.max(minScale, maxScaleForViewport());
        const scale = Math.min(1, maxS);
        const w = baseWidth * scale;
        const h = baseHeight * scale;
        return clamp({
            left: Math.round((vw - w) / 2),
            top: Math.max(48, Math.round((vh - h) / 3)),
            scale,
        });
    }

    function readStored() {
        try {
            const raw = localStorage.getItem(STORE_KEY);
            if (!raw) return null;
            const s = JSON.parse(raw);
            if (!s || typeof s !== 'object') return null;
            if (typeof s.left !== 'number' || typeof s.top !== 'number') return null;
            // 兼容旧格式：{left, top, width, height} → 换算成 scale
            if (typeof s.scale !== 'number') {
                if (typeof s.width === 'number' && s.width > 0) {
                    s.scale = s.width / baseWidth;
                } else {
                    return null;
                }
            }
            if (!(s.scale > 0)) return null;
            return s;
        } catch {
            return null;
        }
    }

    function writeStored() {
        if (!shouldSave()) return;
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify(state));
        } catch {
            /* 隐私模式等情况下写不进去，忽略 */
        }
    }

    function apply() {
        const w = baseWidth * state.scale;
        const h = baseHeight * state.scale;

        el.style.left = `${Math.round(state.left)}px`;
        el.style.top = `${Math.round(state.top)}px`;
        el.style.width = `${Math.round(w)}px`;
        el.style.height = `${Math.round(h)}px`;

        // 内容层：固定基准尺寸，用 zoom 等比放大（清晰，不是位图拉伸）
        if (zoomEl) {
            zoomEl.style.zoom = String(state.scale);
        }
    }

    /* ---------------- 拖动 / 缩放交互 ---------------- */

    function onPointerDown(e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;

        // 1) 抓到边缘 / 角落：进入等比缩放
        const resizeEl = e.target.closest('.wdjg-resize');
        if (resizeEl) {
            e.preventDefault();
            e.stopPropagation();
            drag = {
                mode: 'resize',
                dir: resizeEl.dataset.dir,
                startX: e.clientX,
                startY: e.clientY,
                start: { ...state },
            };
            resizeEl.setPointerCapture?.(e.pointerId);
            document.body.classList.add('wdjg-resizing');
            return;
        }

        // 2) 抓到标题栏空白处：进入拖动
        const handle = e.target.closest(dragHandleSelector);
        if (!handle) return;
        if (e.target.closest('button, a, input, select, textarea, [data-no-drag]')) return;

        e.preventDefault();
        drag = {
            mode: 'move',
            startX: e.clientX,
            startY: e.clientY,
            start: { ...state },
        };
        handle.setPointerCapture?.(e.pointerId);
        document.body.classList.add('wdjg-dragging');
    }

    function onPointerMove(e) {
        if (!drag) return;

        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;

        if (drag.mode === 'move') {
            state = clamp({
                ...drag.start,
                left: drag.start.left + dx,
                top: drag.start.top + dy,
            });
        } else {
            const s = drag.start;
            const dir = drag.dir;
            const startW = baseWidth * s.scale;
            const startH = baseHeight * s.scale;

            const horiz = dir.includes('e') || dir.includes('w');
            const vert = dir.includes('n') || dir.includes('s');

            // 各方向的比例变化
            const rx = dir.includes('e') ? (startW + dx) / startW : dir.includes('w') ? (startW - dx) / startW : null;
            const ry = dir.includes('s') ? (startH + dy) / startH : dir.includes('n') ? (startH - dy) / startH : null;

            let ratio = 1;
            if (horiz && vert) {
                // 拖角：横竖共用一个倍数，取变化更明显的那个方向（斜着拖不抖）
                ratio = Math.abs(rx - 1) >= Math.abs(ry - 1) ? rx : ry;
            } else if (horiz) {
                ratio = rx;
            } else {
                ratio = ry;
            }

            const maxS = Math.max(minScale, maxScaleForViewport());
            const scale = Math.min(Math.max(s.scale * ratio, minScale), maxS);
            const newW = baseWidth * scale;
            const newH = baseHeight * scale;

            let left = s.left;
            let top = s.top;
            // 拖左边 / 上边时，让右 / 下边保持不动
            if (dir.includes('w')) left = s.left + (startW - newW);
            if (dir.includes('n')) top = s.top + (startH - newH);

            state = clamp({ left, top, scale });
        }

        apply();
    }

    function onPointerUp() {
        if (!drag) return;
        drag = null;
        document.body.classList.remove('wdjg-dragging', 'wdjg-resizing');
        writeStored();
    }

    /* ---------------- 边缘把手 ---------------- */

    function ensureHandles() {
        for (const dir of HANDLES) {
            if (el.querySelector(`.wdjg-resize-${dir}`)) continue;
            const h = document.createElement('div');
            h.className = `wdjg-resize wdjg-resize-${dir}`;
            h.dataset.dir = dir;
            el.appendChild(h);
        }
    }

    /* ---------------- 初始化 ---------------- */

    ensureHandles();

    // 内容层固定基准尺寸，zoom 后正好铺满窗口
    if (zoomEl) {
        zoomEl.style.width = `${baseWidth}px`;
        zoomEl.style.height = `${baseHeight}px`;
    }

    state = clamp(readStored() || defaultState());
    apply();

    function onResize() {
        if (!state) return;
        state = clamp(state);
        apply();
    }

    el.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('resize', onResize);

    return {
        getState: () => ({ ...state }),
        /** 回到默认位置和大小 */
        reset() {
            state = defaultState();
            apply();
            writeStored();
        },
        /** 显示 / 视口变化后重新钳制一次，防止跑到屏幕外 */
        refresh() {
            state = clamp(state);
            apply();
        },
        /** 销毁：解绑所有全局监听（窗口 DOM 由调用方移除） */
        destroy() {
            drag = null;
            el.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('pointermove', onPointerMove);
            document.removeEventListener('pointerup', onPointerUp);
            document.removeEventListener('pointercancel', onPointerUp);
            window.removeEventListener('resize', onResize);
            document.body.classList.remove('wdjg-dragging', 'wdjg-resizing');
        },
    };
}

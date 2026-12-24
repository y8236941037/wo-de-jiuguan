/**
 * core/window.js — 可拖动 / 可调整大小的浮动窗口
 *
 * 行为参考 Godot 那边的「可拖动面板」：
 *   - 按住标题栏拖动：移动位置（光标变 grab / grabbing）
 *   - 鼠标放到 8 条边 / 4 个角：调整大小（光标变对应箭头）
 *   - 松开鼠标自动记住位置和大小，下次打开恢复
 *   - 位置限制：至少留一块在屏幕里，不会被拖丢
 *
 * 防模糊要点：
 *   调整大小只改 width / height，让浏览器重新排版文字和图标；
 *   全程不用 transform: scale 放大窗口 —— 那样内容会被当图片拉伸，越大越糊。
 */

const HANDLES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

export function initFloatingWindow(el, options = {}) {
    const {
        storageKey = 'main',
        minWidth = 340,
        minHeight = 220,
        defaultWidth = 560,
        defaultHeight = 540,
        dragHandleSelector = '[data-window-drag]',
        shouldSave = () => true,
    } = options;

    const STORE_KEY = `wdjg.window.${storageKey}`;

    /** 当前窗口矩形（left/top/width/height，单位 px，相对视口） */
    let rect = null;
    /** 正在进行的拖动 / 缩放操作 */
    let drag = null;

    /* ---------------- 位置与尺寸 ---------------- */

    function clamp(r) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;

        const width = Math.min(Math.max(r.width, minWidth), Math.max(vw - 16, minWidth));
        const height = Math.min(Math.max(r.height, minHeight), Math.max(vh - 16, minHeight));

        // 至少留 120px 宽、48px 高在屏幕里
        const left = Math.min(Math.max(r.left, 120 - width), Math.max(0, vw - 120));
        const top = Math.min(Math.max(r.top, 0), Math.max(0, vh - 48));

        return { left, top, width, height };
    }

    function defaultRect() {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const width = Math.min(defaultWidth, Math.max(minWidth, vw - 24));
        const height = Math.min(defaultHeight, Math.max(minHeight, vh - 24));
        return clamp({
            left: Math.round((vw - width) / 2),
            top: Math.max(48, Math.round((vh - height) / 3)),
            width,
            height,
        });
    }

    function readStored() {
        try {
            const raw = localStorage.getItem(STORE_KEY);
            if (!raw) return null;
            const r = JSON.parse(raw);
            if (!r || typeof r !== 'object') return null;
            if (typeof r.left !== 'number' || typeof r.top !== 'number') return null;
            if (typeof r.width !== 'number' || typeof r.height !== 'number') return null;
            return r;
        } catch {
            return null;
        }
    }

    function writeStored() {
        if (!shouldSave()) return;
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify(rect));
        } catch {
            /* 隐私模式等情况下写不进去，忽略 */
        }
    }

    function apply() {
        el.style.left = `${Math.round(rect.left)}px`;
        el.style.top = `${Math.round(rect.top)}px`;
        el.style.width = `${Math.round(rect.width)}px`;
        el.style.height = `${Math.round(rect.height)}px`;
    }

    /* ---------------- 拖动 / 缩放交互 ---------------- */

    function onPointerDown(e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;

        // 1) 抓到边缘 / 角落：进入缩放
        const resizeEl = e.target.closest('.wdjg-resize');
        if (resizeEl) {
            e.preventDefault();
            e.stopPropagation();
            drag = {
                mode: 'resize',
                dir: resizeEl.dataset.dir,
                startX: e.clientX,
                startY: e.clientY,
                start: { ...rect },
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
            start: { ...rect },
        };
        handle.setPointerCapture?.(e.pointerId);
        document.body.classList.add('wdjg-dragging');
    }

    function onPointerMove(e) {
        if (!drag) return;

        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;

        if (drag.mode === 'move') {
            rect = clamp({
                ...drag.start,
                left: drag.start.left + dx,
                top: drag.start.top + dy,
            });
        } else {
            const s = drag.start;
            const dir = drag.dir;
            let { left, top, width, height } = s;

            if (dir.includes('e')) width = s.width + dx;
            if (dir.includes('w')) {
                width = s.width - dx;
                left = s.left + dx;
            }
            if (dir.includes('s')) height = s.height + dy;
            if (dir.includes('n')) {
                height = s.height - dy;
                top = s.top + dy;
            }

            // 不能缩得比最小尺寸还小；拖左边 / 上边时补偿位置，让右 / 下边保持不动
            if (width < minWidth) {
                if (dir.includes('w')) left = s.left + (s.width - minWidth);
                width = minWidth;
            }
            if (height < minHeight) {
                if (dir.includes('n')) top = s.top + (s.height - minHeight);
                height = minHeight;
            }

            rect = clamp({ left, top, width, height });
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

    rect = clamp(readStored() || defaultRect());
    apply();

    el.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerUp);

    window.addEventListener('resize', () => {
        if (!rect) return;
        rect = clamp(rect);
        apply();
    });

    return {
        getRect: () => ({ ...rect }),
        /** 回到默认位置和大小 */
        reset() {
            rect = defaultRect();
            apply();
            writeStored();
        },
        /** 显示 / 视口变化后重新钳制一次，防止跑到屏幕外 */
        refresh() {
            rect = clamp(rect);
            apply();
        },
    };
}

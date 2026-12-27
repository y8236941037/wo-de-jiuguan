/**
 * ZhiNengTi.js — 插件集成智能体面板 · 入口（位置：插件本体/主面板/智能体/脚本/）
 * 样式：外观/ZhiNengTi.css    素材：素材/（图标、背景）
 *
 * 双签页（v0.14.0 起）：
 *   故事智能体  面向玩家：聊故事 / 整理长文本；回复里附「任务列表」→ 服务端自动激活总控 → 总结回传 → 反馈
 *   总控智能体  干活：按任务列表逐条调工具（图鉴、意见本、生图、找源码……），每步落盘，没做完可「继续」续跑
 * 两个智能体各自独立的配置（语言方案 / 响应模式 json·tools / 温度 / 思考 / 人设 / 提前注入）与会话。
 *
 * 文件分工（同目录）：
 *   本文件                壳：标题、签页切换、方案加载、状态拉取、忙标记、工具执行桥
 *   ZhiNengTi-故事.js     故事签页
 *   ZhiNengTi-总控.js     总控签页（任务卡、进度、执行日志、总控对话）
 *   ZhiNengTi-GongYong.js 公共小件：工具桥、配置表单、转义
 *   ZhiNengTi-GongJu.js   工具说明书与浏览器端分发（8 个工具）
 * 后端：服务端插件 wo-de-jiuguan/ZhiNengTi-Shuang.mjs + ZhiNengTi-Qiao.mjs（接口 /agent2/*，见文件头注释）。
 *
 * 由主面板「智能体」卡片打开（ZhuTi.js 动态加载）。
 * 导出：mountZhiNengTi(container, ctx) → { reload, destroy }；shouJiYuanMa()
 *   ctx.toast(text)
 *   ctx.getContext?()                 酒馆 getContext
 *   ctx.getSettings()/persist()       扩展设置（本面板的会话/配置在服务端落盘，这里只留接口）
 *   ctx.gotoOpinion?()                打开「万界背包 → 意见本」
 *   ctx.gotoTuJian?()                 打开「世界图鉴」
 *   ctx.resetRect?()                  抽屉里的「恢复默认大小」
 */
import { loadCss, xieZaiCss } from '../../../公共/脚本/YangShiJiaZai.js';
import { huoQuDangQianCunDang } from '../../../公共/脚本/CunDang.js';
import { qingQiuChaJian } from '../../../公共/脚本/JiuGuanShuJu.js';
import { 挂载故事签页 } from './ZhiNengTi-故事.js';
import { 挂载总控签页 } from './ZhiNengTi-总控.js';
import { chuangJianQiao } from './ZhiNengTi-GongYong.js';

const CSS_URL = new URL('../外观/ZhiNengTi.css', import.meta.url).href;
const TU_BIAO = new URL('../素材/图标-智能体.png', import.meta.url).href;
const 状态轮询间隔 = 2500; // 忙时拉任务进度：≥2 秒，页面在后台就跳过

/**
 * 收集「找源码」能搜的文件（[{ 路径, 内容 }]，相对扩展目录）。
 * 走服务端 /agent/source（Node 读目录），读不到返回 []（找源码工具会提示找不到）。
 */
export async function shouJiYuanMa() {
    try {
        const r = await qingQiuChaJian('/agent/source', undefined, 'GET');
        const list = Array.isArray(r.文件) ? r.文件 : [];
        return list.filter((x) => x && x.路径);
    } catch {
        return [];
    }
}

export function mountZhiNengTi(container, ctx = {}) {
    loadCss(CSS_URL);

    let destroyed = false;
    let 当前签 = '故事';
    let 忙 = false;
    let 轮询 = null;
    let 拉状态中 = false;
    let 源码 = [];
    let viewKey = '';

    container.innerHTML = `
        <div class="wdjg-znt">
            <div class="wdjg-znt-head">
                <div class="wdjg-znt-title"><img src="${TU_BIAO}" alt="">智能体</div>
                <div class="wdjg-znt-tabs" role="tablist">
                    <button type="button" class="wdjg-znt-tab active" data-tab="故事" role="tab" aria-selected="true">故事智能体</button>
                    <button type="button" class="wdjg-znt-tab" data-tab="总控" role="tab" aria-selected="false">总控智能体<span class="wdjg-znt-dot" data-role="zongNum" hidden></span></button>
                </div>
                <div class="wdjg-znt-badges"><span class="wdjg-znt-badge" data-role="cun"></span></div>
            </div>
            <div class="wdjg-znt-pane" data-pane="故事" role="tabpanel"></div>
            <div class="wdjg-znt-pane" data-pane="总控" role="tabpanel" hidden></div>
        </div>`;

    const root = container.querySelector('.wdjg-znt');
    const cunEl = root.querySelector('[data-role="cun"]');
    const zongNum = root.querySelector('[data-role="zongNum"]');
    const pane故事 = root.querySelector('[data-pane="故事"]');
    const pane总控 = root.querySelector('[data-pane="总控"]');

    function curCun() {
        return huoQuDangQianCunDang(ctx.getContext);
    }
    function curKey() {
        return curCun()?.jian || '__公共__';
    }

    function 渲染壳() {
        const cun = curCun();
        cunEl.textContent = (cun ? `存档：${cun.ming}` : '未打开聊天') + (忙 ? ' · 执行中…' : '');
        const 位 = 共享.状态?.进度;
        const 剩 = 位 ? Number(位.待办 || 0) + Number(位.进行中 || 0) : 0;
        const 有任务 = !!共享.状态?.任务 && 剩 > 0;
        zongNum.hidden = !有任务;
        zongNum.textContent = 有任务 ? String(剩) : '';
        zongNum.title = 有任务 ? `总控还有 ${剩} 条任务` : '';
    }

    function 停轮询() {
        if (轮询) clearInterval(轮询);
        轮询 = null;
    }

    function 起轮询() {
        停轮询();
        轮询 = setInterval(async () => {
            if (destroyed || 拉状态中) return;
            // 页面在后台不刷（省请求）
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            拉状态中 = true;
            try {
                await 共享.拉状态();
                if (!destroyed) {
                    渲染壳();
                    总控.刷新();
                }
            } catch {
                /* 轮询失败不打扰，下一轮再试 */
            } finally {
                拉状态中 = false;
            }
        }, 状态轮询间隔);
    }

    /** 工具桥交给 zhiXingGongJu 的上下文（动态取：源码索引 + 方案提示） */
    const qiao = chuangJianQiao(() => ({
        getContext: ctx.getContext,
        sourceFiles: 源码,
        agentCtx: {
            sourceFiles: 源码,
            planHint: {
                yuyan: 共享.状态?.总控配置?.语言方案 || '',
                huitu: 共享.状态?.总控配置?.绘图方案 || '',
            },
        },
    }));

    const 共享 = {
        ctx,
        qiao,
        toast: (t) => ctx.toast?.(t),
        方案: { yuyan: [], huitu: [] },
        状态: null,
        存档: () => curKey(),
        存档名: () => curCun()?.ming || '',
        忙着: () => 忙,
        开始忙() {
            if (忙 || destroyed) return false;
            忙 = true;
            起轮询();
            同步忙();
            return true;
        },
        结束忙() {
            忙 = false;
            停轮询();
            同步忙();
        },
        请求: (lu, ti, fa = 'POST', 选) => qingQiuChaJian(lu, ti, fa, 选),
        async 拉状态() {
            const st = await qingQiuChaJian(`/agent2/state?存档=${encodeURIComponent(curKey())}`, undefined, 'GET');
            if (destroyed) return null;
            共享.状态 = st;
            return st;
        },
        async 保存配置(角色, 补丁) {
            const r = await qingQiuChaJian('/agent2/config', { 角色, 配置: 补丁 }, 'POST');
            if (destroyed || !共享.状态) return r;
            if (r?.配置) {
                if (角色 === '故事') 共享.状态.故事配置 = r.配置;
                else 共享.状态.总控配置 = r.配置;
            }
            return r;
        },
        刷新界面() {
            if (destroyed) return;
            渲染壳();
            故事.刷新();
            总控.刷新();
        },
    };

    const 故事 = 挂载故事签页(pane故事, 共享);
    const 总控 = 挂载总控签页(pane总控, 共享);

    function 同步忙() {
        if (destroyed) return;
        故事.同步忙();
        总控.同步忙();
        渲染壳();
    }

    function 切签(名) {
        if (名 !== '故事' && 名 !== '总控') return;
        当前签 = 名;
        for (const b of root.querySelectorAll('.wdjg-znt-tab')) {
            const 活 = b.dataset.tab === 名;
            b.classList.toggle('active', 活);
            b.setAttribute('aria-selected', 活 ? 'true' : 'false');
        }
        for (const p of root.querySelectorAll('.wdjg-znt-pane')) {
            p.hidden = p.dataset.pane !== 名;
        }
    }

    function onRootClick(e) {
        const tab = e.target.closest?.('.wdjg-znt-tab');
        if (tab && root.contains(tab)) 切签(tab.dataset.tab);
    }

    async function 拉方案() {
        try {
            const r = await qingQiuChaJian('/agent/plans', undefined, 'GET');
            if (destroyed) return;
            共享.方案.yuyan = Array.isArray(r.yuyan) ? r.yuyan : [];
            共享.方案.huitu = Array.isArray(r.huitu) ? r.huitu : [];
        } catch {
            /* 方案库读不到不致命：配置下拉显示空，提示去 API 设置里添加 */
        }
    }

    async function 首次加载() {
        // 注册工具说明书（服务端总控工具表要用）+ 源码索引（找源码工具用），都不阻塞首屏
        qiao.注册工具();
        shouJiYuanMa()
            .then((list) => {
                源码 = list;
            })
            .catch(() => {});
        try {
            await Promise.all([共享.拉状态(), 拉方案()]);
        } catch (err) {
            if (!destroyed) 共享.toast('读取智能体数据失败：' + (err?.message || err));
        }
        if (destroyed) return;
        共享.刷新界面();
    }

    root.addEventListener('click', onRootClick);

    viewKey = curKey();
    渲染壳();
    切签(当前签);
    首次加载();

    return {
        reload() {
            if (destroyed) return;
            viewKey = curKey();
            拉方案()
                .then(() => {
                    if (!destroyed) 共享.刷新界面();
                })
                .catch(() => {});
            共享
                .拉状态()
                .then(() => {
                    if (!destroyed) 共享.刷新界面();
                })
                .catch((err) => {
                    if (!destroyed) 共享.toast('读取智能体数据失败：' + (err?.message || err));
                });
        },
        destroy() {
            if (destroyed) return;
            destroyed = true;
            停轮询();
            qiao.清空();
            故事.销毁();
            总控.销毁();
            root.removeEventListener('click', onRootClick);
            container.innerHTML = '';
            xieZaiCss(CSS_URL);
        },
    };
}

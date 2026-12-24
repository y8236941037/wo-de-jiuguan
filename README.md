# 我的酒馆 (wo-de-jiuguan)

SillyTavern 扩展插件。

![界面预览](插件本体/YuLan.png)

## 版本

### 0001 · v0.2.0

- **文件分类**：所有代码收进 `插件本体/`，文件名用拼音（首字母大写，多词用 `-` 隔开）
- **设置按钮**：窗口右上角新增齿轮按钮，点开设置页（可重置窗口位置 / 开关「记住窗口位置」）
- **窗口可拖动、可调整大小**：按住标题栏拖动；鼠标放到 8 条边 / 4 个角拖拽，内容跟着**整体等比放大缩小**（横竖共用一个倍数）
- **不再是全屏遮罩**：面板变成浮动窗口，可以边看聊天边开着
- **位置大小记忆**：松手自动保存，下次打开还在原地
- **防模糊**：缩放用 CSS `zoom`（重新排版 + 按新字号渲染文字），不用 `transform: scale`（位图拉伸会糊）
- 卡片网格自适应：窗口拉宽自动变多列

### 初始版

- 酒馆顶栏圆形图标按钮
- 「我的酒馆」面板 + 功能卡片

## 安装

### 方式一：酒馆内安装（推荐）

酒馆 → 顶部「扩展」图标 → Manage Extensions → Install Extension → 填入：

```
https://github.com/y8236941037/wo-de-jiuguan
```

### 方式二：手动放目录

把本仓库整个文件夹放到：

```
SillyTavern/public/scripts/extensions/third-party/wo-de-jiuguan
```

然后刷新酒馆页面（Ctrl + F5）。

## 文件结构

全部代码都在 `插件本体/` 里，文件名用拼音（首字母大写，多词用 `-` 隔开）：

```
wo-de-jiuguan/
├── manifest.json              扩展清单（酒馆固定要这个文件名，不能改）
├── README.md                  本说明（GitHub 固定要这个名）
└── 插件本体/
    ├── ZhuRuKou.js            入口：顶栏按钮 + 窗口壳 + 视图切换
    ├── ChuangKou.js           浮动窗口：拖动 / 等比缩放 / 位置记忆
    ├── YangShiJiaZai.js       样式按需加载
    ├── GongGongYangShi.css    公共样式（窗口壳 / 头部 / 底栏 / 缩放手柄）
    ├── Zhu-ChuangKou.js       主窗口
    ├── Zhu-ChuangKou.css      主窗口样式
    ├── SheZhi-ChuangKou.js    设置窗口
    ├── SheZhi-ChuangKou.css   设置窗口样式
    ├── TuBiao.png             图标
    ├── YuLan.png              效果预览图
    ├── ShengTu.py             生图小脚本（图标就是它生成的）
    └── YuLan.html             纯静态预览页（改完界面可以无头浏览器截图验收）
```

文件名对照：

| 拼音 | 中文 |
| --- | --- |
| ZhuRuKou | 主入口 |
| ChuangKou | 窗口（拖动 / 缩放逻辑） |
| YangShiJiaZai | 样式加载 |
| GongGongYangShi | 公共样式 |
| Zhu-ChuangKou | 主窗口 |
| SheZhi-ChuangKou | 设置窗口 |
| TuBiao | 图标 |
| YuLan | 预览 |
| ShengTu | 生图 |

## 加新界面 / 新功能

- **加界面**：在 `插件本体/` 下新建 `Xxx-ChuangKou.js` + `Xxx-ChuangKou.css`，在 `ZhuRuKou.js` 的 `buildWindow()` 里加一个 `<div class="wdjg-view" id="wdjg-view-xxx">` 并 `mount` 即可
- **加卡片**：改 `插件本体/Zhu-ChuangKou.js` 里的 `SECTIONS` 数组，加一项就多一张卡片
- **加设置项**：改 `插件本体/SheZhi-ChuangKou.js` 的模板 + `ZhuRuKou.js` 的 `getSettings()`

## 开发说明

- 纯原生 JS + CSS，无需打包构建，改完刷新酒馆即可看到
- 图标由 `插件本体/ShengTu.py` 调用生图 API 生成（key 走环境变量 `IMG_API_KEY`，不要提交进仓库）
- 窗口位置存在浏览器 localStorage（`wdjg.window.main`），设置存在 `extension_settings['wo-de-jiuguan']`

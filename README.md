# 我的酒馆 (wo-de-jiuguan)

SillyTavern 扩展插件。

![界面预览](assets/preview.png)

## 版本

### 0001 · v0.2.0

- **文件按界面分类**：`ui/` 下按界面分文件夹（`main/` 主面板、`settings/` 设置），公共逻辑放 `core/`
- **设置按钮**：窗口右上角新增齿轮按钮，点开设置页（可重置窗口位置 / 开关「记住窗口位置」）
- **窗口可拖动、可调整大小**：按住标题栏拖动；鼠标放到 8 条边 / 4 个角拖拽，内容跟着**整体等比放大缩小**（横竖共用一个倍数）
- **不再是全屏遮罩**：面板变成浮动窗口，可以边看聊天边开着
- **位置大小记忆**：松手自动保存，下次打开还在原地
- **防模糊**：缩放用 CSS `zoom`（重新排版 + 按新字号渲染文字），不用 `transform: scale`（位图拉伸会糊）
- 卡片网格自适应：窗口拉宽自动变多列

### 0001 之前的初始版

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

```
wo-de-jiuguan/
├── manifest.json          扩展清单（名称、版本、入口）
├── index.js               入口：顶栏按钮 + 窗口壳 + 视图切换
├── core/                  公共逻辑
│   ├── css.js             按需加载样式表
│   └── window.js          可拖动 / 可缩放的浮动窗口
├── ui/                    界面（按界面分文件夹）
│   ├── ui.css             窗口壳 / 头部 / 底栏 / 缩放手柄等公共样式
│   ├── main/              主面板
│   │   ├── main.js
│   │   └── main.css
│   └── settings/          设置页
│       ├── settings.js
│       └── settings.css
├── assets/
│   ├── icon.png           按钮 / 面板图标
│   └── preview.png        效果预览图
└── tools/
    ├── genimg.py          生图小脚本（图标就是它生成的）
    └── preview.html       纯静态预览页（改完界面可以无头浏览器截图验收）
```

## 加新界面 / 新功能

- **加界面**：在 `ui/` 下建个文件夹（如 `ui/xxx/xxx.js` + `xxx.css`），在 `index.js` 的 `buildWindow()` 里加一个 `<div class="wdjg-view" id="wdjg-view-xxx">` 并 `mount` 即可
- **加卡片**：改 `ui/main/main.js` 里的 `SECTIONS` 数组，加一项就多一张卡片
- **加设置项**：改 `ui/settings/settings.js` 的模板 + `index.js` 的 `getSettings()`

## 开发说明

- 纯原生 JS + CSS，无需打包构建，改完刷新酒馆即可看到
- 图标由 `tools/genimg.py` 调用生图 API 生成（key 走环境变量 `IMG_API_KEY`，不要提交进仓库）
- 窗口位置存在浏览器 localStorage（`wdjg.window.main`），设置存在 `extension_settings['wo-de-jiuguan']`

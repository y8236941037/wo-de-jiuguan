# 我的酒馆 (wo-de-jiuguan)

SillyTavern 扩展插件。

## 现在有什么

- 酒馆顶栏新增一个圆形图标按钮（深咖底 + 琥珀金描边）
- 点击打开「我的酒馆」面板：功能卡片网格 + 毛玻璃遮罩 + 开场动效
- 支持 Esc / 点遮罩 / 右上角 × 关闭
- 移动端自适应（卡片自动变单列）

![面板预览](assets/preview.png)

## 安装

### 方式一：酒馆内安装（推荐）

酒馆 → 顶部「扩展」(Extensions) → 安装扩展 → 填入：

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
├── manifest.json     扩展清单（名称、版本、入口）
├── index.js          入口：顶栏按钮 + 面板逻辑
├── style.css         全部样式
├── assets/
│   ├── icon.png      按钮/面板图标
│   └── preview.png   效果预览图
└── tools/
    ├── genimg.py     生图小脚本（图标就是它生成的）
    └── preview.html  纯静态预览页
```

## 后续可以加的功能

`index.js` 里的 `SECTIONS` 数组就是功能卡片列表，往里面加一项就会多一张卡片：

```js
{ id: 'xxx', icon: 'fa-solid fa-star', title: '标题', desc: '一句话说明' }
```

## 开发说明

- 纯原生 JS + CSS，无需打包构建，改完刷新酒馆即可看到
- 图标由 `tools/genimg.py` 调用生图 API 生成（key 走环境变量 `IMG_API_KEY`，不要提交进仓库）

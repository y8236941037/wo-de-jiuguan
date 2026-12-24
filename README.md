# 我的酒馆 (wo-de-jiuguan)

SillyTavern 扩展插件。

![界面预览](插件本体/工具/YuLan.png)

## 版本

### 0001 · v0.2.0

- **目录细分**：每个界面一个文件夹，文件夹里再分 `脚本/`（js）和 `外观/`（css），改哪个界面就进哪个文件夹
- **设置按钮**：窗口右上角的齿轮按钮归主面板（`主面板/脚本/Zhu-ChuangKou.js` + `主面板/外观/Zhu-ChuangKou.css`），点开设置面板（`主面板/设置面板/`）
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

全部代码都在 `插件本体/` 里；文件夹用中文标明界面，文件名用拼音（首字母大写，多词用 `-` 隔开）：

```
wo-de-jiuguan/
├── manifest.json                       扩展清单（酒馆固定要这个文件名，不能改）
├── README.md                           本说明（GitHub 固定要这个名）
└── 插件本体/
    ├── ZhuRuKou.js                     总入口：装配按钮 + 窗口壳 + 视图切换
    ├── 公共/
    │   ├── 脚本/
    │   │   ├── ChuangKou.js            浮动窗口：拖动 / 等比缩放 / 位置记忆
    │   │   └── YangShiJiaZai.js        样式按需加载
    │   ├── 外观/
    │   │   └── GongGongYangShi.css     公共样式（窗口壳 / 头部 / 底栏 / 缩放手柄 / 提示）
    │   └── 资源/
    │       └── TuBiao.png              图标
    ├── 按钮样式/                        酒馆顶栏的圆形启动按钮
    │   ├── 脚本/QiDongAnNiu.js
    │   └── 外观/QiDongAnNiu.css
    ├── 主面板/                          打开后看到的主界面
    │   ├── 脚本/Zhu-ChuangKou.js       主面板卡片 + 设置按钮（齿轮）
    │   ├── 外观/Zhu-ChuangKou.css      主面板样式 + 齿轮/关闭按钮样式
    │   └── 设置面板/
    │       ├── 脚本/SheZhi-ChuangKou.js
    │       └── 外观/SheZhi-ChuangKou.css
    ├── API设置面板/                     预留（目前只有 说明.txt）
    └── 工具/                            开发用，不参与运行
        ├── YuLan.html                  纯静态预览页（改完界面可无头浏览器截图验收）
        ├── YuLan.png                   效果预览图
        └── ShengTu.py                  生图小脚本（图标就是它生成的）
```

文件名对照：

| 拼音 | 中文 |
| --- | --- |
| ZhuRuKou | 主入口 |
| ChuangKou | 窗口（拖动 / 缩放逻辑） |
| YangShiJiaZai | 样式加载 |
| GongGongYangShi | 公共样式 |
| QiDongAnNiu | 启动按钮 |
| Zhu-ChuangKou | 主面板（开始面板） |
| SheZhi-ChuangKou | 设置面板 |
| TuBiao | 图标 |
| YuLan | 预览 |
| ShengTu | 生图 |

## 加新界面 / 新功能

- **加界面**：在 `插件本体/` 下新建文件夹（如 `API设置面板/脚本/Xxx.js` + `API设置面板/外观/Xxx.css`），在 `ZhuRuKou.js` 的 `buildWindow()` 里加一个 `<div class="wdjg-view" id="wdjg-view-xxx">` 并 `mount` 即可
- **加卡片**：改 `主面板/脚本/Zhu-ChuangKou.js` 里的 `SECTIONS` 数组，加一项就多一张卡片
- **加设置项**：改 `主面板/设置面板/脚本/SheZhi-ChuangKou.js` 的模板 + `ZhuRuKou.js` 的 `getSettings()`
- **改启动按钮**：`按钮样式/脚本/QiDongAnNiu.js` + `按钮样式/外观/QiDongAnNiu.css`

## 开发说明

- 纯原生 JS + CSS，无需打包构建，改完刷新酒馆即可看到
- 图标由 `插件本体/工具/ShengTu.py` 调用生图 API 生成（key 走环境变量 `IMG_API_KEY`，不要提交进仓库）
- 窗口位置存在浏览器 localStorage（`wdjg.window.main`），设置存在 `extension_settings['wo-de-jiuguan']`

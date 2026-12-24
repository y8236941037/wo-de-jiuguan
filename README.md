# 我的酒馆 (wo-de-jiuguan)

SillyTavern 扩展插件。

![界面预览](插件本体/工具/YuLan.png)

## 版本

### 0002 · API 系统

- **语言 API 设置面板**（对应 Godot 的 `yu_yan_api_she_zhi.tscn`）
  - 字段：网址 / 密钥 / 模型列表（下拉）/ 模型名称
  - 按钮：获取模型信息 / 测试模型 / 应用模型 / 保存方案 / 方案库
  - 获取模型信息：请求 `{网址}/models`，把模型 id 填进下拉框并写入模型名称
  - 测试模型：向 `{网址}/chat/completions` 发一句「你好」，弹窗显示模型回复
  - 应用模型：把当前配置存进 `extension_settings['wo-de-jiuguan'].api`，下次打开自动回填
- **方案库面板**（对应 `yu_yan_api_ku_gen_jie_dian.tscn`）
  - 方案按钮不是记在配置里，而是**扫描档案文件夹**生成的：`YuYanAPI001.md`、`YuYanAPI002.md` …
  - 点方案按钮（普通模式）→ 回填到「语言 API 设置」面板
  - 点「删除」→ 进入删除模式（按钮变红变「取消」）→ 再点方案按钮 → 连档案一起删掉；文件删空自动删文件
  - 「添加方案」→ 打开「语言 API 设置」面板，填完点「保存方案」
  - 每次打开面板 / 保存方案后自动重新扫描；手动删掉档案文件，刷新后按钮自动消失
- **保存为方案子面板**（对应 `bao_cun_api_xin_xi_gen_jie_dian.tscn`）：输入名称 → 确定 → 写进档案文件夹
- **入口**：主面板 → 设置（齿轮）→ 「语言 API 设置」→ 打开方案库
- 每个面板都是独立可拖动 / 可等比缩放的浮动小窗，位置大小各自记忆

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

## API 方案存在哪

在 SillyTavern 里扩展运行在浏览器中，不能直接往插件自己的文件夹写文件。
所以 API 档案放在酒馆的**用户文件目录**（`/api/files/*` 接口）：

```
SillyTavern/data/<用户名>/files/YuYanAPI001.md
SillyTavern/data/<用户名>/files/YuYanAPI002.md
...
```

- 网页上通过 `/user/files/YuYanAPI001.md` 访问
- 每个文件最多 100 条，存满自动开下一个文件；条目编号全库递增
- 格式（和 Godot 版一致）：

```
## 001
名称: deepseek-v4-pro
网址: https://api.deepseek.com/v1
密钥: sk-xxx
模型: deepseek-v4-pro
```

- 方案库的按钮 = 扫描这个文件夹生成的；在方案库删除 / 手动删文件 → 按钮自动消失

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
    │   │   ├── YangShiJiaZai.js        样式按需加载
    │   │   └── JiuGuanJieKou.js        酒馆文件接口（扫描 / 读 / 写 / 删 API 档案）
    │   ├── 外观/GongGongYangShi.css    公共样式（窗口壳 / 头部 / 底栏 / 缩放手柄 / 提示）
    │   └── 资源/TuBiao.png             图标
    ├── 按钮样式/                        酒馆顶栏的圆形启动按钮
    │   ├── 脚本/QiDongAnNiu.js
    │   └── 外观/QiDongAnNiu.css
    ├── 主面板/                          打开后看到的主界面
    │   ├── 脚本/Zhu-ChuangKou.js       主面板卡片 + 设置按钮（齿轮）
    │   ├── 外观/Zhu-ChuangKou.css      主面板样式 + 齿轮/关闭按钮样式
    │   └── 设置面板/
    │       ├── 脚本/SheZhi-ChuangKou.js
    │       ├── 外观/SheZhi-ChuangKou.css
    │       └── API设置面板/
    │           ├── 语言API设置/
    │           │   ├── 脚本/YuYanAPISheZhi.js
    │           │   └── 外观/YuYanAPISheZhi.css
    │           ├── 方案库/
    │           │   ├── 脚本/YuYanAPIKu.js
    │           │   ├── 脚本/APIDangAn.js     档案扫描 / 解析 / 增删（纯逻辑）
    │           │   ├── 外观/YuYanAPIKu.css
    │           │   └── ChuCunDeAPI/说明.txt  档案存放位置说明
    │           └── 保存方案/
    │               ├── 脚本/BaoCunFangAn.js
    │               └── 外观/BaoCunFangAn.css
    └── 工具/                            开发用，不参与运行
        ├── YuLan.html / YuLan.png      主界面 + 设置面板预览
        ├── APIMianBanYuLan.html        API 三个面板预览
        └── ShengTu.py                  生图小脚本
```

文件名对照：

| 拼音 | 中文 |
| --- | --- |
| ZhuRuKou | 主入口 |
| ChuangKou | 窗口（拖动 / 缩放逻辑） |
| YangShiJiaZai | 样式加载 |
| JiuGuanJieKou | 酒馆接口 |
| GongGongYangShi | 公共样式 |
| QiDongAnNiu | 启动按钮 |
| Zhu-ChuangKou | 主面板（开始面板） |
| SheZhi-ChuangKou | 设置面板 |
| YuYanAPISheZhi | 语言 API 设置 |
| YuYanAPIKu | 语言 API 库（方案库） |
| APIDangAn | API 档案 |
| BaoCunFangAn | 保存方案 |
| TuBiao | 图标 |
| YuLan | 预览 |
| ShengTu | 生图 |

## 加新界面 / 新功能

- **加界面**：在 `插件本体/` 下新建文件夹（如 `Xxx/脚本/Xxx.js` + `Xxx/外观/Xxx.css`），在 `ZhuRuKou.js` 的 `buildWindow()` 里加一个 `<div class="wdjg-view" id="wdjg-view-xxx">` 并 `mount` 即可
- **加卡片**：改 `主面板/脚本/Zhu-ChuangKou.js` 里的 `SECTIONS` 数组，加一项就多一张卡片
- **加设置项**：改 `主面板/设置面板/脚本/SheZhi-ChuangKou.js` 的模板 + `ZhuRuKou.js` 的 `getSettings()`
- **改启动按钮**：`按钮样式/脚本/QiDongAnNiu.js` + `按钮样式/外观/QiDongAnNiu.css`
- **改 API 面板**：`主面板/设置面板/API设置面板/` 下三个文件夹，各自 `脚本/` + `外观/`

## 开发说明

- 纯原生 JS + CSS，无需打包构建，改完刷新酒馆即可看到
- 图标由 `插件本体/工具/ShengTu.py` 调用生图 API 生成（key 走环境变量 `IMG_API_KEY`，不要提交进仓库）
- 窗口位置存在浏览器 localStorage（`wdjg.window.main` / `wdjg.window.api-settings` / `wdjg.window.api-lib`），设置存在 `extension_settings['wo-de-jiuguan']`

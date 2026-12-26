# 我的酒馆 (wo-de-jiuguan)

SillyTavern 扩展插件。

![界面预览](插件本体/工具/YuLan.png)

## 版本

### 0025 · v0.4.19 手动检查更新：先询问，再显示更新中

- **问题**：版本号一直没改（仍是 0.4.18），远端没有比它更新的版本，所以手动检查怎么点都是「已是最新」，更新系统看起来像没反应。这一版把版本号升到 `0.4.19`（`manifest.json` 与 `ZhuRuKou.js`）。
- **手动检查流程改了**（设置 → 检查更新）：
  - 点「检查」：按钮变成「正在检查…」，并弹出「正在检查新版本…」。
  - 发现新版本：弹出确认框「v新版本 已发布，当前为 v旧版本，是否现在更新？」，可选「以后再说」或「立即更新」。**只检查、不会直接升级。**
  - 点「立即更新」：确认框变成「正在更新…」并转圈，更新期间不能关掉；成功后提示重启酒馆并刷新，失败则显示原因。
  - 已是最新：只弹一条「已是最新版本」小提示。
- **代码**：`GengXin.js` 新增 `zhiJianJianCha`（只检查）和 `shengJiDao`（只执行升级）的手动流程用法；启动时的自动检查行为不变。

### 0024 · v0.4.18 「即将发送的内容」显示真内容：预演

上一版（0023）加的是「当前状态」条，把预设名、连接、模型复述了一遍 —— 那些是用户在酒馆里自己刚选的东西，摆在这儿等于做个样子，面板该显示的是**即将发出去的内容本身**。这一版改回来，并且让内容真的会更新。

- **版面回到 0.4.16 的样子**：选记录 + 左边六块导航（聊天内容 / 激活的世界书 / 预设 / 上下文 / 请求参数 / 原始请求）。顶部那条「当前状态」chip 条删掉，相关样式一并清掉。
- **新增「预演」**：`ZhuJiuGuanFaSong.js` 的 `yuYanFaSong(getContext)` 调 `getContext().generate('normal', {}, true)` —— 这是酒馆自己的 dryRun：把提示词完整拼一遍（跑世界书扫描、扩展注入、预设排版），**但不发请求、不出消息、不动聊天**，然后照原有事件把拼好的内容收下来，记成一条 `预演: true` 的记录。
  - 于是「聊天内容」里能看到的就是此刻真发会发的消息列表：预设的系统提示正文、聊天正文、注入的段落，不是预设名。
  - 预演单独占一格，排在下拉框最前面并标 `【预演】`；每次真实生成记的还是实际发出去的内容，两者不互相覆盖。
- **实时更新**：`自动预演`（默认开）——BianHuaJianCe 检测到预设/模型/连接/聊天变了，就隔一会儿重跑一次预演，内容自己跟上；不用重开面板、不用点刷新。
  - 两次预演最少隔 2.5 秒（预演要走一遍世界书扫描，别刷屏）；**落在间隔里的改动会排队补跑**，不会像一开始那样被直接丢掉。
  - 酒馆正在生成时不插队；关掉开关后改成提示「之后设置又变了，这点重新预演」。
- 修一个隐患：`anZhuangFaSongJianCe` 以前在 `getContext()` 还没就绪时**直接 return 且永不重试**（监测就 permanently 挂不上，面板永远是空的）；现在会重试最多 20 次，事件名也加了照抄 `events.js` 的字符串兜底。
- 验证：jsdom 端到端 18 项全过 —— 换预设后断言「聊天内容」里的系统提示**换成新预设拼出来的正文**、旧内容不再出现、真实记录与预演并存、关掉自动后确实不跑但提示过期、手动按钮能跑、`destroy()` 后不写 DOM。
- 版本号 `0.4.18`（`manifest.json` 与 `ZhuRuKou.js`）。
- 已知取舍：预演会走酒馆的生成前置流程，个别第三方扩展在 `generation_started` 里不判断 dryRun 也可能跟着动一下；介意就关「自动预演」，只在看的时候手动点一次。

### 0023 · v0.4.17 「即将发送的内容」改成实时更新

- **问题**：发送记录只在酒馆生成那一刻记一条，之后在酒馆里换了预设、换了模型、换了连接，面板一概不知道 —— 看着就是「打开后不刷新」，换了预设也不提示。
- **新增常驻监测** `插件本体/公共/开发者监测/脚本/`：
  - `DangQianZhuangTai.js`：不看生成，直接从 `getContext()` 读酒馆**此刻**的预设、连接来源、模型、角色、人设、聊天条数、世界书数，外加一个「预设内容摘要」（换预设、改预设里的系统提示、改采样参数都会让它变）。纯计算，不碰 DOM。
  - `BianHuaJianCe.js`：听酒馆事件（`preset_changed`、`chatcompletion_source_changed`、`chatcompletion_model_changed`、`main_api_changed`、`worldinfo_updated`、`persona_changed`、`chatLoaded`…）+ 2 秒轮询兜底（不是所有改动都发事件），变了就记一条变更（时间、变了哪几项、前后值），最多留 30 条。由 `ChuanRuJianCe.js` 在酒馆加载时挂上，**面板没打开也在记**，所以「几点几分从 Default 换成 Greycat」事后查得到。
- **「主酒馆 · 即将发送的内容」顶部加「当前状态」条**：预设 / 连接 / 模型 / 角色 / 用户人设 / 聊天条数 / 世界书，带呼吸点表示监测在跑；下面可展开「设置变更记录」。
- **点出记录与当前的差异**：所选记录用的预设（或模型、连接）和现在不一样时，明确提示「这条记录用的是 X，现在已经是 Y；记录是当时实际发出去的内容，不会跟着改，重新生成一次才会带上新预设」——不把历史记录偷换成新数据。
- **发送记录的下拉框带上预设名**，一眼看出哪条是新预设发的。
- **「本插件 · 发送内容」也自动跟上**：酒馆那边换来源/模型会重扫；本插件设置里改了 API 地址、模型、密钥（酒馆不发事件）由面板自己比指纹，2 秒一轮。工具条显示上一次扫描时间。
- **顺手修一个误显示**：连着 Kobold / NovelAI 时，`qiuYuShe()` 原先会兜底去读聊天补全的预设名，导致显示的根本不是当前 API 的预设。现在只读当前 API 自己的字段；kobold / novel 的预设名 `getContext` 不暴露，改由 `PRESET_CHANGED` 事件带上（面板会标注「来自事件」）。
- 事件名一律照抄酒馆 `public/scripts/events.js` 的实际字符串做兜底，不能拿常量名去听（听错等于没挂）。
- 验证：单元 27 项（假 ctx 驱动状态读取、事件合并、轮询兜底、kobold 事件补名、密钥不外泄）+ jsdom 端到端 19 项（真的挂载面板，换预设后不调用任何手动刷新，断言当前状态条、差异提示、变更记录、自动重扫、`destroy()` 后不再写 DOM）全过。测试脚本在临时目录，未入库。
- 版本号 `0.4.17`（`manifest.json` 与 `ZhuRuKou.js`）。

### 0022 · v0.4.16 修复开发者日志把请求头名字一起藏了

- **现象**：「原始请求」里 `headers: [{ key: 'Authorization', value: '...' }, { key: 'Content-Type', value: 'application/json' }]` 这种数组，`key` 和 `value` 全变成了「（已隐藏）」——看不出这次到底发了哪些请求头，非密钥的值（`application/json`、`User-Agent`）也一并没了。
- **原因**：`公共/脚本/KaiFaRiZhi.js` 的 `tuoMinNeiRong()` 用字段名命中敏感词就隐藏，而字段名 `key` 本身就在敏感词表里；`{ key, value }` 又额外规定 value 一律隐藏。
- **改法**：识别出「形如 `{ key: 头名, value: 头值 }`」的对象后单独处理。
  - 头名字一律保留（前提：形状像头名，且本身不像密钥串，例如 `key: 'sk-abc…'` 仍藏）。
  - 头值只在**头名字敏感**（命中 `key|token|secret|authorization|password|cookie|csrf`）**或值本身是常见密钥形状**（`sk-` / `ghp_` / `xoxb-` / `AIza` 等前缀）时隐藏；其余照常显示，`Bearer xxx` 仍按原规则替换。
- **不放宽的地方**：普通对象里字段名直接叫 `key`/`token`/`api_key` 的（不是 `{key,value}` 结构）照旧隐藏；聊天正文、数字参数（`max_tokens` 等）不受影响。
- 附 16 条脱敏单测（放在 `/tmp`，未入库；需要的话可以收到仓库里做回归）。
- 版本号 `0.4.16`（`manifest.json` 与 `ZhuRuKou.js`）。升级后需关掉酒馆重新打开，面板顶部才会显示一致。

### 0021 · v0.4.15 开发者面板改版：本插件 / 主酒馆 / 其他插件

- **面板改为三个顶层签页**（每页两个二级签页）：
  - **本插件**：「日志」「发送内容」。「发送内容」扫描本插件正在用、连接的 API（语言 API、绘图 API、语音 API、服务端插件、酒馆聊天连接），按「地址:端口」标出同一地址被多个 API 占用的冲突，便于以后多 API 端口调用时发现错误。每个 API 是一张按钮卡片，点开弹出详情，可用「打开对应位置面板」直接跳到对应设置。
  - **主酒馆**：「日志」「即将发送的内容」。后者记录酒馆每次生成真正发给 API 的内容，最近 10 次可选，内容分六块：聊天内容（消息列表，可展开）、激活的世界书（这次被触发的条目）、预设、上下文（角色、人设、聊天长度、扩展注入）、请求参数、原始请求（完整请求体，已脱敏）。
  - **其他插件**：「日志」「发送内容」，按插件分组，记录其他扩展脚本发出的请求（靠调用栈判断归属）。
- **常驻监测**：`插件本体/公共/开发者监测/` 在酒馆加载时就挂上（只记录，不加载界面），面板打开前发生的报错和发送内容也能看到。
- **脱敏修复**：请求地址里的 `key=` 等查询参数记录时一律替换成「（已隐藏）」。
- **文件按功能分开放**，每个功能文件夹各含 `脚本/` 与 `外观/`：
  - `插件本体/公共/脚本/KaiFaRiZhi.js`（记录、脱敏、接口）
  - `插件本体/公共/开发者监测/脚本/`（`ShiBie.js` 来源判断、`QuanJuJianCe.js` 全局监测、`ZhuJiuGuanFaSong.js` 主酒馆快照、`ChuanRuJianCe.js` 统一挂载）
  - `插件本体/主面板/开发者/`：`开发者框架面板/`（顶部版本与服务端检查、三个顶层签页）、`开发者界面本体脚本/`（二级签页切换 `ZiTab.js`，三个 `脚本/` 页面）、`日志/`（日志列表）、`即将发送的全部内容/`（三个发送内容模块）
- 删除旧的 `开发者/脚本/KaiFaZhe-ChuangKou.js` 与 `外观/KaiFaZhe-ChuangKou.css`，以及各文件夹里的空占位文件。
- 版本号 `0.4.15`（`manifest.json` 与 `ZhuRuKou.js`）。服务端插件的版本号也随 `manifest.json` 更新，升级后需关掉酒馆重新打开，面板顶部才会显示一致。

### 0020 · v0.4.14 开发者面板；修复「升级后物品面板提示服务端没装好」

- **主面板新增「开发者」卡片**（最后一张），打开开发者面板，分两个区域：
  - **发给 API 的内容**：每次请求发出前记下的完整内容（地址、请求头、请求体），加上返回状态、返回的前一段和耗时。覆盖语言 API 测试、绘图 API、方案库、服务端插件、自动升级。密钥、令牌、Cookie 等在记录时就替换成「（已隐藏）」
  - **错误日志**：请求失败（非 2xx、网络错误）、页面未捕获的错误、模块加载失败。点开看细节，可以复制
  - 顶部「检查服务端」：显示服务端正在运行的版本，并与面板版本比对
- 文件：`插件本体/公共/脚本/KaiFaRiZhi.js`（记录与脱敏，所有 API 请求改走 `faSong`）、`插件本体/主面板/开发者/脚本/KaiFaZhe-ChuangKou.js`、`插件本体/主面板/开发者/外观/KaiFaZhe-ChuangKou.css`
- **排查到的原因**：自动升级只更新文件，酒馆没有重启，内存里仍是旧的服务端代码，没有 `/items/*` 接口，于是物品面板的请求 404，却提示「服务端插件没有装好」。升级成功的提示还写着「刷新页面即可」，所以用户只刷新了页面
- **修复**：
  - 服务端 `/ping` 返回启动时的版本号 `banBen`（旧服务端没有这个字段）
  - 前端遇到 404 时先请求 `/ping`：能通，说明是旧版没重启，提示「关掉酒馆再重新打开」；不通，才是真的没装
  - 升级成功的提示改为「先关掉酒馆再重新打开，然后刷新页面」
- 版本号 `0.4.14`（`manifest.json` 与 `ZhuRuKou.js`）

### 0019 · v0.4.13 修复自动升级失败（清理带空格的错误目录）

- **现象**：设置里提示「发现新版本 v0.4.12，但升级失败：自动升级失败：本地有未提交的改动与新版本冲突，或本地有未同步的提交」
- **原因**：仓库里混入了 7 个误建的占位文件（一行空白、内容为空），它们位于目录名带空格的路径下：`插件功能区/故事区/ 物品/`（前导空格），以及 `…/面板数据样式/内容 /`（尾随空格）。目录名末尾带空格在 Windows 上是非法路径，自动升级执行的 `git merge --ff-only` 在检出这些文件时会失败，于是统一报成上面的提示
- **修复**：删除这 7 个占位文件，`内容/` 与 `物品/` 下的正式目录不受影响（`内容/说明.txt` 等保留）
- **说明**：这个报错也可能是本地安装目录里有未提交的改动或未同步的提交造成的，需要自己检查（见下）。在安装目录里运行 `git status` 与 `git log origin/main..HEAD` 查看；如有需要保留的改动，先备份，再处理后重新升级
- 版本号 `0.4.13`（`manifest.json` 与 `ZhuRuKou.js`）

### 0018 · v0.4.12 主面板新增「物品」面板

- **主面板新增「物品」卡片**：位于「世界书」之后，点击打开物品面板（按需加载，关闭主窗口时自动清理）
- **物品面板**：按签页分类存放物品，列表可展开看描述与属性，可新建、编辑、删除物品；签页可新建、删除（只能删空签页）。数据直接读写磁盘，关掉面板再打开仍在
- **签页 = 物品种类**：签页名就是 `内容/` 下的文件夹名（如 `食物/`）。新建物品时填写的签页不存在，就自动建一个
  - 当前签页名需要在表单里手填；「从故事或世界书内容自动识别物品种类」尚未实现
- **框架与内容分开存放**（`插件功能区/故事区/物品/`）：
  - `框架面板/物品面板.css`：面板样式，颜色与圆角用 CSS 变量，由下面的样式文件注入
  - `框架面板/面板数据样式/面板样式.json`：背板颜色、卡片颜色、边框颜色、强调颜色、文字颜色、圆角（0–40）。改完重新打开面板即生效
  - `框架面板/面板数据样式/签页分类.json`：签页的排序与图标
  - `框架面板/面板数据样式/内容/<签页名>/<id>.json`：每件物品一个 JSON 文件
- **脚本**：`插件功能区/故事区/物品/脚本/WuPin.js`（导出 `mountItemPanel`）
- **服务端**：新增 `服务端插件/wo-de-jiuguan/WuPin.mjs`（物品读写）与 `GongJu.mjs`（共用的文件名与路径检查）。新接口挂在 `/api/plugins/wo-de-jiuguan/items/` 下：`state`、`list`、`save`、`delete`、`tab/create`、`tab/delete`
  - 名字做了安全校验：签页名最多 20 字，物品名最多 60 字，不允许 Windows 非法字符、路径穿越，保留名（如 `CON`）自动加前缀 `_`
- 版本号 `0.4.12`（`manifest.json` 与 `ZhuRuKou.js`）

### 0017 · v0.4.11 修复世界书扫描「扫描失败」

- **现象**：「酒馆加载的世界书」标签页显示「扫描失败：Failed to fetch dynamically imported module: …/scripts/extensions/world-info.js」，角色库「玩家」的世界书类别扫描也失败
- **原因 1：模块路径少算一层**。`ZhuTi.js` 位于 `插件本体/公共/脚本/`，要往上 7 层才到酒馆 `public/` 根；原来写的 5 层把 `world-info.js` / `script.js` / `power-user.js` 指到了 `extensions/` 下面（404）。顺带导致取 CSRF 头失败，后续 POST 会 403
- **原因 2：接口路径写错**。酒馆的世界书接口是 `/api/worldinfo/list` 与 `/api/worldinfo/get`（中间没有横线），插件写成了 `/api/world-info/*`（404）
- **修复**：`ZhuTi.js` 的模块地址统一按酒馆 `public/` 根解析（`JIU_GUAN_GEN`），接口改为 `/api/worldinfo/*`；`GengXin.js`、`APIDangAn.js` 的层数本来就是对的，没有改动
- **测试用酒馆**：仓库根下的 `测试用酒馆/SillyTavern/` 是本地复现用的 SillyTavern（整个目录已写进 `.gitignore`，拉取、提交、推送都不会包含它）。扩展目录与服务端插件通过链接接入，用于复现和验证
- 版本号 `0.4.11`（`manifest.json` 与 `ZhuRuKou.js`）

### 0016 · v0.4.10 世界书「酒馆加载的世界书」扫描当前在用的世界书

- **扫描当前正在使用的世界书**：「酒馆加载的世界书」标签页打开时自动扫描，顶部「重新扫描」可手动刷新，按酒馆组装提示词的来源收集：
  - 全局选中的世界书（酒馆「世界信息」里全局勾选的）
  - 当前聊天绑定的世界书
  - 当前角色的主世界书与额外世界书
  - 玩家人设绑定的世界书
  - 同一本书来自多处时，会标注「来源：全局 · 当前聊天」等；已被删除的引用自动忽略
- **一列一列选择**：每本世界书一行，左侧带勾选框，可单选、可「全选 / 全不选」，顶部显示「已扫描到 N 本，已选 M 本」；勾选状态在面板打开期间保留
- 每本世界书仍可「查看条目」「打开」，与原来的界面一致
- 数据来源：`ZhuTi.js` 的 `saoMiaoJiuGuanShiJieShu()`，读取酒馆的 `world-info.js` / `script.js` / `power-user.js` 当前状态，再经 `/api/worldinfo/get` 取条目
- 版本号 `0.4.10`（`manifest.json` 与 `ZhuRuKou.js`）

### 0015 · v0.4.9 升级检查改直连 GitHub

- **检查更新不再依赖服务端插件**：设置面板「检查更新」和启动时的自动检查，都改为**浏览器直接连官方 GitHub 仓库**拉取 `main` 分支的 `manifest.json` 对比版本号（先试 raw 地址，失败再走 GitHub API 兜底），不依赖酒馆、不需要 git，酒馆没装服务端插件也能检查到新版本
- **升级仍走服务端插件**：发现新版本后，实际升级（`git fetch` + 快进合并）由服务端插件执行，需要本机有 git、插件目录是 git clone；如果没装服务端插件，会明确提示「发现新版本 vX，但升级失败：…」并给出原因
- `GengXin.js` 新增导出 `zhiJianJianCha(dangQianBanBen)`（只直接检查不升级）；`jianChaBingShengJi(dangQianBanBen)` / `zidongJianCha(settings, persist, dangQianBanBen)` 接收当前版本号用于对比

### 0014 · v0.4.8 角色库「玩家」属性界面 + 脚本目录归位

- **目录归位**：人物界面脚本挪到 `插件功能区/故事区/人物/界面的脚本/`，样式挪到 `人物/界面的外观/`（角色库.js / 角色库.css），`人物/界面框架/` 不再使用
- **角色库「玩家」标签页 = 玩家属性界面**：
  - 打开时自动**扫描玩家信息**（酒馆角色卡列表，优先挑玩家 / 主角 / 自设向角色），生成玩家卡片（头像 / 名称 / 简介），支持「重新扫描」
  - **属性类别不写死**：类别、属性名、属性值都能按故事自行**添加 / 改名 / 删除 / 改值**，改动自动保存
  - **先扫世界书分类**：点「扫描世界书类别」会逐本读取世界书内容，命中内置关键词表（灵气 / 真气 / 内力 / 修为…）的类别合并进来作为初始分类
  - 类别按**故事分开保存**（扩展设置 `youXiaLeiBie`，按故事名分键，没有该故事的用「默认」那套）
  - 从角色卡描述里扫出的属性（含数值，如「灵气：120」）自动归入对应类别
- **世界书接口**：`POST /api/worldinfo/list` 取列表、`POST /api/worldinfo/get` 取单本内容（带 CSRF 头，失败给中文提示）

### 0013 · v0.4.7 角色库 + 自动检查更新

- **主面板「角色收藏」改为「角色库」**：点击进入独立视图（标题栏左侧出现返回按钮），两个标签页「玩家」/「非玩家」
  - 新文件 `插件功能区/故事区/人物/界面框架/角色库.js` + `角色库.css`：导出 `mountCharacterLibrary(container, ctx)`，`ctx.loadCharacters(kind)` 提供数据时列出头像 / 名称 / 简介，没提供时显示「还没有玩家角色 / 还没有非玩家角色」空状态
  - `公共/脚本/ZhuTi.js` 增加 `#wdjg-view-characters` 视图与 `#wdjg-btn-back` 返回按钮；关闭主窗口时角色库一起销毁
- **自动检查并升级**（基于服务端插件 + git，只允许官方仓库）：
  - 新文件 `插件本体/公共/脚本/GengXin.js`：`jianChaBingShengJi()`（检查 + 有新版本就升级）、`zidongJianCha(settings, persist)`（启动 6 秒后静默检查，12 小时最多一次，可在设置里关）、`tiXingShuaXin(banBen)`（弹出「点此刷新页面」提示）
  - 服务端插件新增 `GET /api/plugins/wo-de-jiuguan/update/check`（`git fetch origin main` 后对比 `manifest.json` 版本）和 `POST /api/plugins/wo-de-jiuguan/update/apply`（`git merge --ff-only origin/main`，只允许快进，不覆盖本地改动；远端必须是 `github.com/y8236941037/wo-de-jiuguan` 且当前在 `main` 分支，否则拒绝并给出中文原因）
  - 设置面板「关于」新增「自动检查并升级」开关和「检查更新」按钮；开关状态存在扩展设置的 `autoUpdate`，上次检查时间存 `lastCheckAt`
  - 自动升级要求：插件目录是 `git clone`（压缩包装的无法自动升级）、本机装有 git、酒馆服务端插件已装好并重启过；升级完成后刷新页面生效

### 0012 · v0.4.6 API 方案改存插件目录里的 JSON 文件（一个方案一个文件）

- **方案存储改版**：不再用酒馆用户文件目录里的 md 档案（`YuYanAPI001.md` / `HuiTuAPI001.md`），改成插件自己文件夹里的 JSON 文件，一个方案一个文件，**文件名（去 `.json）= 方案名 = 方案库按钮名**：
  - 语言 API → `插件本体/主面板/设置面板/API设置面板/语言API设置/储存的语言API/<名称>.json`
  - 绘图 API → `插件本体/主面板/设置面板/API设置面板/绘图API设置/储存的绘图API/<名称>.json`
  - 保存方案 → 新建 `<名称>.json`（同名再保存 = 覆盖旧文件，提示「已覆盖同名…」，文件名里不能用的字符 `\/:*?"<>|` 换成 `_`；空名 / 全点拒绝）
  - 删除方案 → 删掉按钮的同时把文件夹里对应的 `<名称>.json` 同步删掉
  - 方案库每次打开都重新扫描文件夹：文件在按钮在，手动放进去的合法 JSON 也会变按钮，坏 JSON 跳过不拖垮其它方案
  - JSON 用中文键：`名称` / `类型` / `后端` / `网址` / `密钥` / `模型` / `工作流`（存成嵌套对象，方便打开看）/ `备注`
- **新增酒馆服务端插件** `服务端插件/wo-de-jiuguan/index.mjs`（浏览器不能直接写插件目录，靠它）：在 `/api/plugins/wo-de-jiuguan` 下提供 `GET /ping`、`GET /plans?ku=yuyan|huitu`、`POST /plans/save`、`POST /plans/delete`；只读写这两个文件夹，名称做文件名清洗与路径校验（拒绝 `..` / 路径分隔符）
- **安装 / 卸载脚本**：`安装服务端插件.bat`（`服务端插件/安装.mjs`）在 `<酒馆>/plugins/wo-de-jiuguan` 建目录联接指向本插件的服务端插件，并把 `<酒馆>/config.yaml` 的 `enableServerPlugins` 改成 `true`（改前备份 `config.yaml.bak-wo-de-jiuguan`）；`卸载服务端插件.bat` 还原。改完要**重启酒馆**才生效
- **`APIDangAn.js` 重写**：不再读 md、不再依赖 `JiuGuanJieKou.js`（该文件删除）；导出 `saoTiaoMu(ku)` / `tianJiaTiaoMu(tiao, ku)`（返回 `{ xuHao, wenJian, fuGai }`）/ `shanChuTiaoMu(xuHao, ku)` / `daoFangAn` / `zuFangAnNeiRong` / `quMuLuMing`；请求带酒馆 CSRF 头；没装服务端插件时提示「请先运行 安装服务端插件.bat 并重启酒馆」
- 方案库按钮提示里显示对应文件（`文件：储存的绘图API/ComfyD.json`）；保存成功提示带文件名；状态记录 key 的首段由编号改成文件名（旧状态小字不沿用）
- 旧的 `YuYanAPI*.md` / `HuiTuAPI*.md` 档案不再读取（`方案库/ChuCunDeAPI/说明.txt` 改成指向新位置）

### 0011 · v0.4.5 节点卡片合并 + ComfyUI 网址「检测」

- **工作流参数按节点合并成一张卡片**：同一个节点的多个参数（如 `UNetLoader` 的 `unet_name` 模型 + `weight_dtype` 权重类型、`CLIPLoader` 的 `clip_name` + `type`）放进同一个卡片框，标题显示「#节点id 节点名 类型」，卡片内每个参数一行、标签在上输入框在下；分组按「提示词 > 采样参数 > 模型 > 尺寸/批量 > 其他」整卡归类，不再把同一节点的参数拆到不同组里找半天
- **网址上方新增「检测」按钮**（仅本地绘图 · ComfyUI 标签显示）：
  - 自动识别正在运行的 ComfyUI：先测输入框里的网址（没写协议自动补 `http://`），没填就并行探测常见本机地址（`127.0.0.1:8188` / `localhost:8188` / `8189`~`8191`），校验 `/system_stats`
  - 识别成功后自动填网址并读取当前工作流候选：**最近执行**（`/history?max_items=30`，API 格式，跨域可读，按时间倒序去重）+ **已保存工作流**（`/userdata?dir=workflows`，按修改时间倒序，只列 `.json`）
  - 1 个工作流直接导入；多个时弹出**选择工作流**浮层（场景选择界面）：列出名称、来源（最近执行 / 已保存）、时间、节点数、提示词摘要，点一个即导入
  - 已保存的界面格式工作流（ComfyUI 里直接「保存」出来的 JSON）会自动拉 `/object_info` 转成 API 格式再导入；手动「导入工作流」选到界面格式文件时同样自动转换
  - 多用户模式提示：ComfyUI 开 `--multi-user` 时浏览器跨域读不到 `/userdata`，会提示只列出最近执行的工作流
- 新增 `GongZuoLiu.js` 导出：`shiJieMianGongZuoLiu`（判断界面格式）、`zhuanHuanJieMianGongZuoLiu`（界面格式 → API 格式，按 `/object_info` 控件顺序对齐 `widgets_values`，跳过 Note / Reroute / PrimitiveNode / 静音与绕过节点、种子后的 fixed/randomize 控制值，连线转成 `[节点id, 槽位]`）
- 新增 `HuiTuQingQiu.js` 导出：`jianCeComfyUi`、`lieChuComfyUiGongZuoLiu`、`duQuComfyUiGongZuoLiuWenJian`、`huoQuComfyUiObjectInfo`、`shiJianWen`
- 补充中文标签与可选值：`weight_dtype` / `type` / `device` / `precision` / `dtype` / `shift` / `sampling` / `strength` / `upscale_method` / `crop` / `resize_mode` / `interpolation` / `mode` / `image` / `vae_name` 等

### 0010 · v0.4.4 ComfyUI 工作流参数全识别（提示词 / 采样器 / 模型 / 其他）

- **「工作流节点」升级为「工作流参数」**：不再只认模型节点，工作流里所有字面值参数都识别出来，分组显示
  - **提示词**：`CLIPTextEncode` 等节点的 `text`，多行文本框；按采样器的 `positive` / `negative` 连线反查（隔着 `ControlNetApply` 这类条件节点也能沿 `conditioning` 追溯），自动标出「正向提示词 / 负向提示词」
  - **采样参数**：`KSampler` / `KSamplerAdvanced` / `SamplerCustom` 的 `seed`、`noise_seed`、`steps`、`cfg`、`denoise`、`start_at_step`、`end_at_step` 等数字框；`sampler_name`、`scheduler`、`add_noise`、`return_with_leftover_noise` 为下拉（内置常见候选 + ComfyUI 读到的选项）
  - **尺寸 / 批量**：`EmptyLatentImage` 的 `batch_size`（宽高仍由上方尺寸区管，不重复列）
  - **模型**：`ckpt_name`、`vae_name`、`clip_name`、`lora_name`、`unet_name`、`control_net_name` 等，下拉选择
  - **其他参数**：其余节点（ControlNet 强度、LoadImage 的 image、CLIPLoader 的 type 等）的字符串 / 数字 / 布尔值，文本或数字框；`SaveImage.filename_prefix` 不列
- **「读取节点选项」**：一次向 ComfyUI 读取所有模型类 / 枚举类节点的可选值（`/object_info/<节点类型>`，404 退整份），采样器、调度器也能下拉选
- 节点调整 `jieDianTiaoZheng` 保留值类型（数字 / 布尔 / 字符串），写入工作流时不再强制转字符串；`0` 和 `false` 也是有效调整
- 参数区吃掉窗口剩余高度并内部滚动，网址 / 工作流 / 尺寸 / 底部按钮固定可见
- 新增 `GongZuoLiu.js` 导出：`zhaoKeTiaoJieCanShu`（全参数识别）、`CAN_SHU_FEN_ZU`、`CAN_SHU_SHU_RU`、`MEI_JU_SHU_RU`；`zhaoKeTiaoJieDian` 保留为只取模型类的兼容接口

### 0009 · v0.4.3 ComfyUI 面板重做（尺寸 + 工作流节点）

- **ComfyUI 去掉「模型列表 / 模型名称」**，改成两个区域：
  - **尺寸**：宽 × 高两个数字输入（默认 512×512，范围 64~4096），生图时写进工作流的 `EmptyLatentImage`；工作流没有该节点时会红字提示尺寸不生效
  - **工作流节点**：读取当前工作流（没导入就用内置默认工作流），自动识别里面的模型节点并逐行列出
    - 识别节点名（`#节点id` + 节点类型，有 `_meta.title` 时优先显示标题）与中文标签（检查点 / VAE / CLIP / LoRA / UNet / ControlNet / 模型 / 风格模型 / GLIGEN / 超网络 / IPAdapter）
    - 只认字符串值的输入（`ckpt_name`、`vae_name`、`clip_name`、`clip_name1/2/3`、`lora_name`、`unet_name`、`control_net_name` 等），像 `VAEDecode.vae` 这种连线不算
    - 「读取节点模型」从 ComfyUI 拉各节点可选模型（先 `/object_info/<节点类型>`，404 退到整份 `/object_info`，兼容 `[[…]]` 与 `COMBO` 两种格式），下拉选择即可；网址填完离开输入框、导入工作流、打开已保存方案时会自动读一次
  - 节点调整、尺寸在保存 / 应用时写进工作流 JSON（保留 `{{prompt}}` 占位符），档案格式不变；`settings.huiTuApi` 额外带上 `chiCun`
  - 旧本地方案只有模型名没有工作流时，双击回填会自动填进默认工作流的 Checkpoint 节点
- **SD WebUI / 其他**两个标签仍用「模型列表 / 模型名称」
- 新增 `GongZuoLiu.js` 导出：`MO_XING_SHU_RU`、`zhaoKeTiaoJieDian`、`quChiCun`、`quMoXing`；`tianChongGongZuoLiu` 支持 `jieDianTiaoZheng`，且 `tiShiCi` 为空时不再抹掉 `{{prompt}}`、`chiCun` 为空时不再覆盖原尺寸
- `HuiTuQingQiu.js` 新增 `huoQuComfyUiJieDianKeXuan`；`shengTu` / `ceShiHuiTu` 支持 `jieDianTiaoZheng` 与 `chiCun`（ComfyUI 留空 = 用工作流原尺寸）
- 窗口基准 480×720；字段不压缩，内容多了由主体区域滚动

### 0008 · v0.4.2 本地绘图重做（ComfyUI / SD WebUI / 其他）

- **窗口标题随类型变**：本地绘图显示「本地绘图」、中转站「中转站」、官方「官方」（不再统一叫「绘图 API 设置」）
- **本地绘图顶部三个标签页**：`ComfyUI` ｜ `SD WebUI` ｜ `其他`
  - 本地不再需要密钥：本地绘图的密钥输入框直接隐藏（保存 / 应用时密钥为空）
  - **ComfyUI**：多一行「工作流」——点「导入工作流」选 ComfyUI「Save (API Format)」导出的 JSON；
    不导入也能用内置默认工作流；生图走 `/prompt` → 轮询 `/history/{id}` → `/view` 取图；
    自动把「模型名称」填进 CheckpointLoader 节点、把提示词填进 `{{prompt}}` 占位符（没有占位符就填第一个 CLIPTextEncode）、尺寸填进 EmptyLatentImage
  - **SD WebUI**：走 `/sdapi/v1/txt2img`；选了模型时先 POST `/sdapi/v1/options` 切 checkpoint
  - **其他**：本地 OpenAI 兼容网关，只走 `/v1/images/generations`
  - 模型列表按后端分别拉取：ComfyUI 读 `/object_info/CheckpointLoaderSimple`、SD WebUI 读 `/sdapi/v1/sd-models`、其他读 `/v1/models`
- **新增 `GongZuoLiu.js`**（纯逻辑）：工作流解析 / 校验（界面格式会提示改用 API Format）/ 填充 / 压缩单行
- **档案格式**：绘图方案多两行可选字段 `后端: ComfyUI / SD WebUI / 其他` 与 `工作流: {单行 JSON}`；旧方案没有后端字段时回填归到 SD WebUI
- 应用选择写入 `settings.huiTuApi` 也带上 `houDuan`、`gongZuoLiu`；窗口基准高度 480×560

### 0007 · v0.4.1 界面纠正（API 库拆分）

- **设置面板**：原来「语言 API」「绘图 API」两栏合并成一栏「API 设置」，里面放「语言 API 设置」「绘图 API 设置」两行
- **标题改名**：窗口标题按库显示 —— 语言库叫「语言 API 库」，绘图库叫「绘图 API 库」（不再叫「方案库」）
- **标签页拆分**：
  - 语言 API 库只有「语言 API」一个标签（不显示绘图标签）
  - 绘图 API 库只有「本地绘图 / 中转站 / 官方」三个标签（不显示语言 API 标签）
  - 入口不变：设置面板「语言 API 设置」→ 语言库，「绘图 API 设置」→ 绘图库；各设置面板里的按钮也改叫「语言 API 库」「绘图 API 库」

### 0006 · v0.4.0 绘图 API（本地绘图 / 中转站 / 官方）

- **方案库顶部加标签页**：`语言 API` / `本地绘图` / `中转站` / `官方`
  - 「语言 API」标签还是原来的 `YuYanAPI001.md …` 档案
  - 三个绘图标签扫 `HuiTuAPI001.md …`，按档案里的 `类型:` 字段分到对应标签
  - 切标签 = 换一个档案库；添加 / 删除 / 双击编辑 / 应用选择 都作用于当前标签
- **绘图 API 设置面板**（比照语言 API 设置，放在 `绘图API设置/`）
  - 字段：网址 / 密钥 / 模型列表（点开自动拉取 + 可筛选）/ 模型名称
  - 三种类型的占位提示和拉取方式不同（本地：SD WebUI / OpenAI 兼容；中转站：`/v1`；官方：留空网址默认 `api.openai.com`）
  - 按钮：测试绘图 / 应用选择 / 保存方案 / 方案库
  - 测试绘图：真发一张测试图，弹窗里显示图片预览
  - 应用选择：仅用于插件 → 存 `settings.huiTuApi`，卡片显示小字「已应用」
  - 保存方案：复用「保存方案」弹窗，写进 `HuiTuAPI001.md …`（多一行 `类型: 本地绘图 / 中转站 / 官方`）
- **绘图请求逻辑单独放** `HuiTuQingQiu.js`（纯逻辑）：`shengTu` / `ceShiHuiTu` / `huoQuHuiTuMoXing`，以后聊天里真正要生图直接调它，不依赖面板界面
- **设置面板**加「绘图 API」组：「绘图 API 设置 → 打开」直接打开方案库的「本地绘图」标签
- 绘图方案状态小字：`已应用`（绿）

### 0005 · v0.3.0 按需加载（哪里使用哪里启动）

- **酒馆加载时只挂顶栏按钮**：入口 `ZhuRuKou.js` 只加载 `QiDongAnNiu.js` + 按钮样式，不建窗口、不加载任何面板模块和面板样式
- **点按钮才启动面板**：`公共/脚本/ZhuTi.js` 动态 `import`，建主窗口 + 主面板
- **后续面板也是用到才加载**：
  - 点齿轮 → 才加载设置面板（`SheZhi-ChuangKou.js` + 样式）
  - 点「语言 API 设置 → 打开」→ 才加载方案库（`YuYanAPIKu.js` + 样式）
  - 点「添加方案」/ 双击方案 → 才加载语言 API 设置面板
  - 点「保存方案」/「应用选择」→ 才加载对应子面板和样式
- **关闭 = 退出**：关闭主窗口（或再点顶栏按钮）时，子面板、主窗口、document / window 全局监听、面板样式、提示条全部销毁，只留顶栏按钮；下次点按钮重新启动
- 公共层新增：`公共/脚本/AnXuJiaZai.js`（动态 import 缓存）、`公共/脚本/ZhuTiQingLi.js`（面板清理登记表）、`公共/脚本/ZhuTi.js`（面板运行时）；`YangShiJiaZai.js` 加了 `xieZaiCss()` 卸载样式；`ChuangKou.js` 加了 `destroy()`

### 0004 · 应用全局改为「新建连接档案」

- **应用全局不再改写原有设置**：在酒馆「API 连接配置」（connection-manager 扩展）里**新建一份连接档案并启用**
  - 档案名：`我的酒馆·<方案名>`；重复应用同一方案时只保留最新一份（旧的那份插件建的会被替换），用户自己的档案一律不动
  - 新档案里插件界面没有的设置（预设 / 指令模板 / 上下文模板 / 停止词 / 正则 / 推理模板…）**照抄酒馆当前正在用的设置**（由酒馆自己的 `/profile-create` 从当前设置快照生成）
  - 启用由酒馆自己的 `/profile` 完成，会按档案恢复自定义连接并重新连接一次
  - 实现顺序：主 API 切到「聊天补全」→ 当前运行时切到自定义并填网址/密钥/模型 → 点酒馆「连接」写密钥+拉模型 → `/profile-create` 新建档案 → `/profile` 启用 → 拉不到模型列表视为连接失败
  - 酒馆没启用「API 连接配置」扩展时，退回旧做法：只改当前自定义连接
- **方案卡片状态小字**：应用选择后，卡片第一行右侧显示小字
  - `应用全局`（金）：已新建并启用连接档案
  - `仅用于插件`（蓝）：只存给插件用
  - `连接失败`（红）：新建 / 启用 / 连接任一步失败，鼠标悬停卡片可看具体原因
  - 状态按「编号 + 名称 + 网址 + 模型」记录在插件设置里，方案内容变了不沿用旧状态

### 0003 · API 系统修正

- **模型列表自己拉取**：删掉「获取模型信息」按钮，点「模型列表」输入框就自动请求 `{网址}/models`（右侧 ↻ 可重新拉取），拉回来的模型可直接输入筛选、点选；下方一行小字显示「正在拉取 / 已获取 N 个模型 / 失败原因」
- **拉取更稳**：网址自动换算成 `/v1/models`、`/models` 等候选地址逐个试；报错分得清：密钥无效(401/403)、路径不对(404)、返回不是 JSON、网络/跨域被拦
- **方案库底部**：改成「添加方案 / 删除方案 / 应用选择」（去掉和「添加方案」重复的「语言 API 设置」按钮，删除从头部移到下面）
- **方案库选中**：单击方案 = 选中（金边高亮），双击 = 回填到「语言 API 设置」编辑
- **应用选择**：弹窗二选一
  - 仅应用到插件：只存给「我的酒馆」用，不动酒馆本身设置
  - 替换 SillyTavern 整体 API：改写酒馆「聊天补全」的自定义相关项 —— 来源=自定义（兼容 OpenAI）、自定义端点（基础 URL）、自定义 API 密钥（走酒馆自己的「连接」存进密钥库）、输入模型名、可用模型；其余设置不动
- 语言 API 设置面板里的按钮也换成「应用选择」，两个入口一致

### 0002 · API 系统

- **语言 API 设置面板**（对应 Godot 的 `yu_yan_api_she_zhi.tscn`）
  - 字段：网址 / 密钥 / 模型列表（点开自动拉取 + 可筛选）/ 模型名称
  - 按钮：测试模型 / 应用选择 / 保存方案 / 方案库
  - 模型列表：点一下自动请求 `{网址}/models`，点选后写进模型名称
  - 测试模型：向 `{网址}/chat/completions` 发一句「你好」，弹窗显示模型回复
  - 应用选择：弹窗选「仅应用到插件」或「替换 SillyTavern 整体 API」；插件那份存在 `extension_settings['wo-de-jiuguan'].api`，下次打开自动回填
- **方案库面板**（对应 `yu_yan_api_ku_gen_jie_dian.tscn`）
  - 方案按钮不是记在配置里，而是**扫描档案文件夹**生成的：`YuYanAPI001.md`、`YuYanAPI002.md` …
  - 单击方案按钮 → 选中（金边高亮）；双击 → 回填到「语言 API 设置」面板编辑
  - 底部按钮：添加方案 / 删除方案 / 应用选择
  - 点「删除方案」→ 进入删除模式（按钮变红变「取消删除」）→ 再点方案按钮 → 连档案一起删掉；文件删空自动删文件
  - 「添加方案」→ 打开「语言 API 设置」面板，填完点「保存方案」
  - 「应用选择」→ 仅应用到插件 / 替换 SillyTavern 整体 API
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

### 装服务端插件（方案库要用）

API 方案存在插件自己的文件夹里，浏览器不能直接写插件目录，要靠自带的服务端插件：

1. 双击插件目录里的 `安装服务端插件.bat`（也可以 `node 服务端插件/安装.mjs "酒馆目录"`）
   - 在 `<酒馆>/plugins/wo-de-jiuguan` 建目录联接，指向本插件的 `服务端插件/wo-de-jiuguan`
   - 把 `<酒馆>/config.yaml` 的 `enableServerPlugins` 改成 `true`（改前自动备份 `config.yaml.bak-wo-de-jiuguan`）
2. **重启酒馆**（关掉再重新启动）

不想用了双击 `卸载服务端插件.bat`（去掉目录联接、关掉开关，方案 JSON 不动）。

然后刷新酒馆页面（Ctrl + F5）。

### 自动更新

v0.4.7 起启动酒馆后会自动检查 GitHub 上的新版本，有新版本就自动升级（设置面板「关于」里可以关掉，也可以点「检查更新」手动检查）。

- **检查新版本 = 直接连 GitHub**：浏览器直接从官方仓库 `github.com/y8236941037/wo-de-jiuguan` 的 `main` 分支拉取 `manifest.json` 对比版本号（v0.4.9 起），不依赖酒馆服务端插件、不需要 git；酒馆没装服务端插件也能检查到新版本
- **升级需要**：服务端插件已装好并重启过（上一节）、本机装有 git、插件目录是 `git clone` 出来的（直接下载压缩包解压的装法无法自动升级，会提示改用 git clone）
- 只认官方仓库 `github.com/y8236941037/wo-de-jiuguan` 的 `main` 分支，并且只做快进合并：本地有未提交改动或分叉时不会硬覆盖，会提示手动更新
- 升级完成会弹出提示，点一下刷新页面即生效；直接检查到新版本但升级没成功时，会提示具体原因

## API 方案存在哪

方案就是插件自己文件夹里的 JSON 文件，**一个方案一个文件，文件名（去 `.json`）= 方案库按钮名**：

```
插件本体/主面板/设置面板/API设置面板/语言API设置/储存的语言API/<名称>.json
插件本体/主面板/设置面板/API设置面板/绘图API设置/储存的绘图API/<名称>.json
```

- 语言 API 方案、绘图 API 方案分开两个文件夹；绘图方案按 JSON 里的 `类型` 归到「本地绘图 / 中转站 / 官方」标签页
- 在方案库保存方案 → 新建 `<名称>.json`；同名再保存 = 覆盖；文件名里不能用的字符换成 `_`
- 在方案库删除方案 → 点按钮 → 对应 `<名称>.json` 同步删掉
- 方案库每次打开都重新扫这个文件夹：文件在 → 按钮在；手动放进来的合法 JSON 也会变按钮
- 语言方案 JSON（中文键，缺的字段当空）：

```json
{
  "名称": "deepseek-v4-pro",
  "网址": "https://api.deepseek.com/v1",
  "密钥": "sk-xxx",
  "模型": "deepseek-v4-pro"
}
```

绘图方案多 `类型` / `后端` / `工作流`（`工作流` 就是 API 格式工作流对象）：

```json
{
  "名称": "本地Comfy",
  "类型": "本地绘图",
  "后端": "ComfyUI",
  "网址": "http://127.0.0.1:8188",
  "密钥": "",
  "模型": "sd15.ckpt",
  "工作流": { "1": { "class_type": "CLIPTextEncode", "inputs": { "text": "{{prompt}}" } } }
}
```

- 读写由自带的**服务端插件** `服务端插件/wo-de-jiuguan/index.mjs` 负责（酒馆接口 `/api/plugins/wo-de-jiuguan/*`）；没装时方案库会提示先运行 `安装服务端插件.bat` 并重启酒馆
- 0011 及更早版本存在酒馆用户文件目录（`data/<用户名>/files/YuYanAPI*.md`、`HuiTuAPI*.md`），0012 起不再读取旧 md 档案

## 文件结构

全部代码都在 `插件本体/` 里；文件夹用中文标明界面，文件名用拼音（首字母大写，多词用 `-` 隔开）：

```
wo-de-jiuguan/
├── manifest.json                       扩展清单（酒馆固定要这个文件名，不能改）
├── README.md                           本说明（GitHub 固定要这个名）
├── 安装服务端插件.bat                  建插件联接 + 打开 enableServerPlugins（装完重启酒馆）
├── 卸载服务端插件.bat
├── 服务端插件/
│   ├── 安装.mjs                        安装 / 卸载逻辑（node 跑，bat 只是双击入口）
│   └── wo-de-jiuguan/index.mjs         酒馆服务端插件：读写方案 JSON + 版本检查 / 升级（git 快进）
├── 插件本体/
    ├── ZhuRuKou.js                     总入口：酒馆加载时只挂顶栏按钮；点按钮才动态加载面板
    ├── 公共/
    │   ├── 脚本/
    │   │   ├── ZhuTi.js                面板运行时：主窗口 / 视图切换 / 关闭时整体销毁（点按钮才加载）
    │   │   ├── AnXuJiaZai.js           按需加载模块（动态 import + 缓存）
    │   │   ├── ZhuTiQingLi.js          面板清理登记表（主窗口关闭时统一销毁子面板）
    │   │   ├── ChuangKou.js            浮动窗口：拖动 / 等比缩放 / 位置记忆 / destroy
    │   │   ├── YangShiJiaZai.js        样式按需加载与卸载（loadCss / xieZaiCss）
    │   │   └── GengXin.js              自动检查更新（启动静默检查 / 手动检查 / 升级后提醒刷新）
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
    │           │   ├── 外观/YuYanAPISheZhi.css
    │           │   └── 储存的语言API/     方案 JSON（<名称>.json = 语言 API 库按钮）
    │           ├── 绘图API设置/
    │           │   ├── 脚本/HuiTuAPISheZhi.js   绘图设置面板（本地绘图三标签 / 中转站 / 官方；ComfyUI 检测 + 尺寸 + 工作流参数）
    │           │   ├── 脚本/HuiTuQingQiu.js     绘图请求：拉模型 / 拉节点可选模型 / 检测 ComfyUI 与工作流 / 生图 / 测试（纯逻辑）
    │           │   ├── 脚本/GongZuoLiu.js       ComfyUI 工作流解析 / 界面格式转换 / 全参数识别 / 尺寸读取 / 填充（纯逻辑）
    │           │   ├── 脚本/HuiTuYingYong.js    绘图「应用选择」弹窗 + 应用到插件
    │           │   ├── 外观/HuiTuAPISheZhi.css
    │           │   ├── 外观/HuiTuYingYong.css
    │           │   └── 储存的绘图API/     方案 JSON（<名称>.json = 绘图 API 库按钮）
    │           ├── 方案库/
    │           │   ├── 脚本/YuYanAPIKu.js
    │           │   ├── 脚本/APIDangAn.js     方案 JSON 扫描 / 保存 / 删除（调服务端插件）
    │           │   ├── 外观/YuYanAPIKu.css
    │           │   └── ChuCunDeAPI/说明.txt  旧版说明（指到新的储存位置）
    │           ├── 应用选择/
    │           │   ├── 脚本/YingYongXuanZe.js  仅用于插件 / 应用全局（新建连接档案并启用）
    │           │   └── 外观/YingYongXuanZe.css
    │           └── 保存方案/
    │               ├── 脚本/BaoCunFangAn.js
    │               └── 外观/BaoCunFangAn.css
    └── 工具/                            开发用，不参与运行
        ├── YuLan.html / YuLan.png      主界面 + 设置面板预览
        ├── APIMianBanYuLan.html        API 三个面板预览
        └── ShengTu.py                  生图小脚本
└── 插件功能区/                          后续功能（故事区 / 人物 / 界面框架）
    ├── 故事区/人物/界面的脚本/角色库.js     角色库面板脚本（玩家属性界面 / 非玩家列表）
    │   └── 界面的外观/角色库.css            角色库面板样式
    └── 故事区/世界书/界面框架/世界书.js + 世界书.css  世界书面板（酒馆加载的世界书 / 自定义世界书 两个标签页）
```

文件名对照：

| 拼音 | 中文 |
| --- | --- |
| ZhuRuKou | 主入口（只挂启动按钮） |
| ZhuTi | 面板运行时（主窗口） |
| AnXuJiaZai | 按需加载模块 |
| ZhuTiQingLi | 面板清理登记 |
| ChuangKou | 窗口（拖动 / 缩放逻辑） |
| YangShiJiaZai | 样式加载 / 卸载 |
| GengXin | 自动检查并升级（基于服务端插件 + git） |
| 角色库 | 角色库面板（玩家属性界面 / 非玩家列表） |
| 世界书 | 世界书面板（酒馆加载的世界书 / 自定义世界书） |
| 物品 | 物品面板（按签页存放的物品，数据在 `插件功能区/故事区/物品/框架面板/面板数据样式/内容/`；脚本 `物品/脚本/WuPin.js`） |
| 开发者 | 开发者面板（本插件 / 主酒馆 / 其他插件，各含日志与发送内容；入口 `主面板/开发者/`，记录 `公共/脚本/KaiFaRiZhi.js`，常驻监测 `公共/开发者监测/`，实时更新的状态与变更监测 `DangQianZhuangTai.js` + `BianHuaJianCe.js`） |
| GongGongYangShi | 公共样式 |
| QiDongAnNiu | 启动按钮 |
| Zhu-ChuangKou | 主面板（开始面板） |
| SheZhi-ChuangKou | 设置面板 |
| YuYanAPISheZhi | 语言 API 设置 |
| HuiTuAPISheZhi | 绘图设置（本地绘图三标签 / 中转站 / 官方；ComfyUI 检测 + 尺寸 + 工作流参数） |
| HuiTuQingQiu | 绘图请求（拉模型 / 拉节点可选模型 / 检测 ComfyUI 与工作流 / 生图 / 测试） |
| GongZuoLiu | ComfyUI 工作流（解析 / 界面格式转换 / 全参数识别 / 尺寸读取 / 填充 / 默认工作流） |
| HuiTuYingYong | 绘图应用选择 |
| YuYanAPIKu | API 库（语言 API 库 1 个标签页 / 绘图 API 库 3 个标签页） |
| APIDangAn | API 方案存档（JSON 文件，走服务端插件） |
| 服务端插件 | 酒馆服务端插件（读写插件目录里的方案 JSON）+ 安装脚本 |
| BaoCunFangAn | 保存方案 |
| YingYongXuanZe | 应用选择 |
| TuBiao | 图标 |
| YuLan | 预览 |
| ShengTu | 生图 |

## 加新界面 / 新功能

- **加界面**：在 `插件本体/` 下新建文件夹（如 `Xxx/脚本/Xxx.js` + `Xxx/外观/Xxx.css`），在 `ZhuTi.js` 的 `buildWindow()` 里加一个 `<div class="wdjg-view" id="wdjg-view-xxx">`，再在用到它的地方用 `jiaZaiMoKuai(new URL('./xxx.js', import.meta.url).href)` 动态 import 后 `mount`；面板模块构建时用 `zhuCeQingLi(fn)` 登记销毁函数（移除 DOM、解绑监听、`xieZaiCss`），这样关主窗口时会自动清干净
- **加卡片**：改 `主面板/脚本/Zhu-ChuangKou.js` 里的 `SECTIONS` 数组，加一项就多一张卡片
- **加设置项**：改 `主面板/设置面板/脚本/SheZhi-ChuangKou.js` 的模板 + `ZhuRuKou.js` 的 `getSettings()`
- **改启动按钮**：`按钮样式/脚本/QiDongAnNiu.js` + `按钮样式/外观/QiDongAnNiu.css`
- **改 API 面板**：`主面板/设置面板/API设置面板/` 下五个文件夹（语言API设置 / 绘图API设置 / 方案库 / 应用选择 / 保存方案），各自 `脚本/` + `外观/`

## 开发说明

- 纯原生 JS + CSS，无需打包构建，改完刷新酒馆即可看到
- 图标由 `插件本体/工具/ShengTu.py` 调用生图 API 生成（key 走环境变量 `IMG_API_KEY`，不要提交进仓库）
- 窗口位置存在浏览器 localStorage（`wdjg.window.main` / `wdjg.window.api-settings` / `wdjg.window.huitu-settings` / `wdjg.window.api-lib`），设置存在 `extension_settings['wo-de-jiuguan']`

# dsh-bili-recap

**给 DeepSeek Harness（DSH）用的 B 站视频回顾插件。** 在聊天里发一条 B 站视频链接（或说“总结一下这个视频”），它会自动委派子代理，把视频变成带时间戳、带关键画面的中文 Markdown，并自动导出可分享的单文件 HTML。

默认一次完成分析。聊天先讲清一个值得知道的细节，想多看时再展开章节、截图和原片时间链接。看到讲解时，完整资料已经生成，收起页面不会减少本次费用。[设计取舍](docs/adr/0010-reading-and-analysis.md)

![摘要 HTML 预览](docs/preview-summary.png)

> 非官方社区插件，与哔哩哔哩、DeepSeek 官方无关联。开发和实测版本：DSH **0.3.0-rc.2**（Windows 桌面版）。

## 它做什么

- **纯链接自动开始**：只发 `bilibili.com/video/BV…`、`b23.tv/…` 短链或 `av` 号也可以。不需要斜杠命令，不需要在链接后面再说“总结”。
- **字幕优先**：先尝试 B 站站方字幕；没有可用字幕或未登录读不到字幕时，自动用 DSH 内置 `deepseek-asr`（DeepSeek `/v1/tools/asr`）转写音轨。
- **主代理只委派**：摘要由独立上下文的子代理完成；长转写稿和很多张图片不会塞进主会话。
- **按需看图**：子代理读完转写稿后，只在“理解必需”或“值得图文并茂地展示”的时间点抽帧，让 `deepseek-flash` 看图并写入摘要；没有默认的每视频帧数上限。
- **同源双产物**：每个视频得到一个本地文件夹，里面是 `summary.md`、`images/` 和从同一份 Markdown 自动生成的单文件 `summary.html`（图片内嵌，离线可开）。
- **用当前 DeepSeek 账号**：不另存 DeepSeek API Key，也不需要单独配置视觉模型。
- **可选的 B 站账号**：可在插件详情页粘贴 `SESSDATA` 的值，以访问登录可见、更高清晰度或账号有权观看的投稿；不填时按公开访问处理。
- **FFmpeg 自动管理**：优先使用手动路径或系统 PATH 中已有的 FFmpeg；缺失时自动下载到 DSH 缓存目录并做 SHA-256 校验。不依赖 `yt-dlp`。
- **对 B 站客气**：请求串行、默认至少间隔 1.5 秒、复用本地缓存，遇到限流/风控会暂停；只取当前这个视频需要的数据，不批量爬取。

## 环境要求

| 项目 | 要求 |
|---|---|
| DeepSeek Harness | `^0.3.0-rc.2`（实测 `0.3.0-rc.2`） |
| Node.js（DSH 内置） | ≥ 24 |
| DeepSeek 账号 | DSH 中已登录当前 DeepSeek 账号，且可用 `deepseek-flash`；无字幕视频还需要可用的内置 `deepseek-asr`（语音输入所需的 DeepSeek 账号或 API Key 已配置） |
| FFmpeg | 可选。没有会自动托管下载；当前自动下载仅支持 Windows x64，其他平台请手动安装并在设置里填写路径 |
| 可选：B 站 Cookie | 设置页只有一个输入框：`SESSDATA`（必填），粘贴它的 Cookie 值即可。不需要 `bili_jct` 或其它 Cookie。不配置也能总结公开视频 |

> 字幕和 `playurl` 的匿名策略会随 B 站调整。当前匿名环境通常拿不到字幕正文，因此实际会走 DeepSeek ASR；登录 Cookie 可能改善字幕与清晰度。

## 安装

### 通过 DSH 插件管理（推荐）

1. 打开 DSH 的 **插件** 页面 → **添加插件**。
2. 粘贴 GitHub Release 的预构建 `.tgz` 地址（或本仓库地址）：

   ```text
   https://github.com/Ann5t/dsh-bili-recap/releases/download/v0.3.2/dsh-bili-recap-0.3.2.tgz
   ```

3. 启用插件，打开「插件 → B站视频回顾」，确认版本为 0.3.2 且状态为运行中。升级后重启 Harness。已用本地源码安装的用户请更新原目录，避免重复安装。
4. 确认 Harness 已登录 DeepSeek 且能使用 Flash。没有可用字幕时需要启用语音输入并配置 DeepSeek ASR。公开视频可先不填 B 站 Cookie。若需要登录权限，只在本地设置页填写 SESSDATA，切勿在聊天或问题报告中粘贴。
5. 在插件设置里检查 FFmpeg。Windows x64 可留空，首次需要时会自动下载并校验。已有 FFmpeg 的用户可在第一次分析前直接填可执行文件的完整路径，例如 `C:\Tools\ffmpeg\bin\ffmpeg.exe`。保存后重新打开设置，核对路径与版本。清空路径并保存可恢复自动检测。

### 第一次使用与排错

新建会话，直接发送 [TextFold 示例视频](https://www.bilibili.com/video/BV1JHJD6fEU8) 的链接。首次分析会产生模型费用。收到讲解后，点击「查看完整图文」展开章节，再打开 summary.html 检查离线图片。再次发送相同链接，若片源未变且完整成品可用，应提示复用。

- 手动路径无法识别时，请确认填写的是可运行的程序文件，且当前用户有执行权限。自动下载失败时可改用本机 FFmpeg。
- 提示转写不可用时，先在 Harness 检查语音输入和账号授权。配置 B 站 Cookie 无法替代 DeepSeek 授权。
- 旧版首次保存路径出现 ENOENT 时，升级至 0.3.2 并重新保存即可，无需预先分析视频。

### 从源码或本地目录

```powershell
git clone https://github.com/Ann5t/dsh-bili-recap.git
cd dsh-bili-recap
npm install --ignore-scripts
```

然后在 DSH 会话里用 `plugin_manager` 的 `install_bundle` 指向这个本地目录，或在 **插件 → 添加插件** 里填目录绝对路径；仓库源码本身也是可安装的 bundle。

## 使用

直接发 B 站链接。新生成的完整回顾会先用自然语言讲清视频中值得知道的事，提供回看时间入口。想深入时再打开完整图文，展开各章演示与原始材料。旧记录仍可打开，要求重新分析可生成新版讲解。插件先核对片源和成品。普通链接默认直接分析。计划工具会在单次预计新增费用超过 1 元时等待确认。估算基于上次用量或短视频样本按时长外推，可能低估静音、密集画面或多次重试的开销，不能限制最终账单。带有明确要求时直接处理，例如“只给总览”“按章节列出时间”“解释 02:55 的导出窗口”。历史引用可在另一个会话中提出，例如“参考我之前看过的 TextFold 演示，说明折叠交互”。没有历史记录时请提供视频链接。

聊天里先看简述，选择「查看完整图文」打开右侧连续阅读页。按章展开、放大截图或引用选文到当前草稿。画面引用包含定位信息。左侧「B站视频」可按标题、主题、UP 主和 BV 号找回资料。单文件 HTML 支持离线阅读、打印时展开章节，阅读位置恢复依赖本地存储。

## 产物

`<DSH_HOME>/data/dsh-bili-recap/work/<BV>-p<页码>/versions/<CID>-<时长毫秒>/` 下包含元数据、转写、图片、检查点、结构化阅读数据、各层级 Markdown 以及 `summary.md` 和 `summary.html`。图片内嵌在 HTML 中。分享 Markdown 时请保留目录结构。旧版笔记原样保留，首次命中相同 CID 与时长后复制到版本目录。旧版 L4 仅供查阅，不作为新版核验通过的成品。

## 插件设置

- **B 站账号（可选）**：首次使用时给出获取 `SESSDATA` 值的简明步骤。设置页只有一个密文输入框，下面直接说明用途：`SESSDATA` 是 B 站的登录会话凭证，用于代表你的账号读取登录可见内容。只粘贴它在浏览器 Cookie 里的“值”即可，不用写 `SESSDATA=`，也不用带分号。`bili_jct` 是 B 站的防 CSRF 校验值，只用于点赞、评论等写操作；本插件只读视频，不需要它，也不在设置页提供。Cookie 只提交给 Host，经 DSH 凭据服务存为插件自有凭据记录（`dsh-bili-recap/cookie`），不写入 `cordis.patch.yml`、不显示在页面/日志中，也不会发送给 B 站 CDN。可以点“暂不配置”，按公开访问继续；不做扫码登录。过期后重新粘贴。
- **FFmpeg 运行时**：显示来源（手动 / PATH / 插件托管）、版本、路径。可手动填路径、重新检测。若没有可用 FFmpeg：
  - 在此页或首次使用时自动下载；
  - 下载源是 [gyan.dev 的 FFmpeg release essentials](https://www.gyan.dev/ffmpeg/builds/)（Windows x64，约 119 MB），同时下载 `.sha256` 并在解压前校验；
  - 托管版本放在 `<DSH_HOME>/cache/dsh-bili-recap/bin/ffmpeg.exe`。
- **输出与数据**：显示摘要与转写所在的本地数据目录。

## 工作流程

主代理用 `bili_recap_plan` 决定是否复用，子代理按用户目标调用准备、转写分页、逐张抽帧和保存工具。无音轨、全静音或无可识别语音时改为画面探索。转写故障只保存草稿。常规探索优先 480P，核验可选 720P 或 1080P 和局部裁剪，取决于账号实际可用画质。切换清晰度可能额外取流。已成功的转写分片、转写覆盖记录、图片和显式保存的章节草稿可复用，未保存的模型内部推理无法恢复。

聊天摘要下方可展开用量。仅在能关联任务时合并主代理与子代理的记录。图像输入包含在模型请求中，不重复计费。按 [公开价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) 估算区间，未计入套餐折扣。没有足够数据时显示未知。复用时省去重复分析，当前对话仍可能产生模型费用。

## 隐私与边界

- 下载、音频预处理和抽帧在本机进行，ASR 和模型分析由远程服务完成；用于 ASR 的音频分片和用于核验的图片会经 DSH 当前 DeepSeek 账号发送到 DeepSeek 模型服务。请按自己账号的隐私要求使用。
- B 站 Cookie（如果提供）只保存在本机 DSH 的凭据库，只发送到 `api.bilibili.com`；不会写进插件配置、摘要文件或日志，也不会发给任何 CDN。
- 只支持 B 站普通投稿视频。**不绕过**付费、DRM、会员或权限控制。账号本身有权观看的内容才可能成功；番剧、电影、付费课程、直播回放等不在 v0.1 范围；首映、互动视频会明确拒绝；充电专属无观看权限时会拒绝，不会拿试看片段冒充全片。
- B 站接口是社区逆向资料，不是稳定官方契约；如果 B 站改字段或收紧风控，可能需要更新插件。
- 自动下载 FFmpeg 仅支持 Windows x64。其他系统请在设置中填 FFmpeg 绝对路径，或确保 `ffmpeg` 在 PATH 中。FFmpeg 是独立第三方软件，其许可证由它自己决定（下载的 gyan.dev 构建为 GPL 版）；本仓库不打包也不再分发 FFmpeg。
- 自行配置较高的并发/过短请求间隔不在支持范围；默认行为是串行 + 1.5 秒间隔，风控时冷却 60 秒并停止重试。

## 已知限制

- CID 与时长是版本标识，无法检测二者均不变的替换。跨 BV 的补档需要人工确认。覆盖记录只能证明工具提供过材料，无法证明模型理解了全部细节。

- 匿名模式下 B 站往往不返回字幕正文，所以无 Cookie 的公开视频基本都会使用 ASR；有字幕时才会跳过 ASR 费用。
- ASR 是分片级时间定位，不是逐句时间戳；同音字与专名可能出错，摘要会在“不确定或未覆盖项”中提示。
- 不设默认帧数上限意味着极长或极其信息密集的视频可能抽很多帧；子代理会按需控制。每次工具调用建议少量多批。
- 默认使用当前 DSH 的 DeepSeek 路由，不提供其他模型/提供商切换。
- B 站 Cookie 的有效期由 B 站决定；过期后需要重新复制。

## 开发

```powershell
npm install --ignore-scripts
npm run build  # 修改 ui/ 后重建 client.js
npm test
```

测试：Node 内置测试运行器，覆盖链接解析、时间/字幕处理、单飞限速队列、播放轨选择、WAV 重封装、触发器、同源 Markdown→HTML 导出（包含图片内嵌与危险 HTML 处理）。

目录：

- `index.js` — DSH Host 入口：工具、技能、触发、HTTP 路由；
- `src/` — B 站客户端、ASR/抽帧引擎、FFmpeg 管理、导出、提示词；
- `client.js` — 预构建客户端（修改 ui/ 后运行 npm run build）；
- `test/` — Node 测试；
- `docs/adr/` — 架构决策记录；
- `GLOSSARY.md` — 项目术语。

行为与设计背景见 [docs/adr](docs/adr)。贡献前请先读 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 致谢与许可

本仓库以 [MIT License](LICENSE) 开源。运行时依赖 [marked](https://github.com/markedjs/marked)（MIT）与 [fflate](https://github.com/101arrowz/fflate)（MIT）。

B 站接口资料参考了社区维护的 [bilibili-API-collect](https://github.com/SocialSisterYi/bilibili-API-collect)。本项目不代表或受雇于哔哩哔哩或 DeepSeek；B 站、DeepSeek、DeepSeek Harness 的名称归各自权利人所有。

如果这个插件对你有用，欢迎在 GitHub 上 Star、提 Issue/PR，或在 Awesome DSH Plugin 目录里注意到它。

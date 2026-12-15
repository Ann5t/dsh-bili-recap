# dsh-bili-recap

**给 DeepSeek Harness（DSH）用的 B 站视频回顾插件。** 在聊天里发一条 B 站视频链接（或说“总结一下这个视频”），它会自动委派子代理，把视频变成带时间戳、带关键画面的中文 Markdown，并自动导出可分享的单文件 HTML。

![摘要 HTML 预览](docs/preview-summary.png)

> 非官方社区插件，与哔哩哔哩、DeepSeek 官方无关联。开发和实测版本：DSH **0.3.0-rc.2**（Windows 桌面版）。

## 它做什么

- **纯链接自动开始**：只发 `bilibili.com/video/BV…`、`b23.tv/…` 短链或 `av` 号也可以。不需要斜杠命令，不需要在链接后面再说“总结”。
- **字幕优先**：先尝试 B 站站方字幕；没有可用字幕或未登录读不到字幕时，自动用 DSH 内置 `deepseek-asr`（DeepSeek `/v1/tools/asr`）转写音轨。
- **主代理只委派**：摘要由独立上下文的子代理完成；长转写稿和很多张图片不会塞进主会话。
- **按需看图**：子代理读完转写稿后，只在“理解必需”或“值得图文并茂地展示”的时间点抽帧，让 `deepseek-flash` 看图并写入摘要；没有默认的每视频帧数上限。
- **同源双产物**：每个视频得到一个本地文件夹，里面是 `summary.md`、`images/` 和从同一份 Markdown 自动生成的单文件 `summary.html`（图片内嵌，离线可开）。
- **用当前 DeepSeek 账号**：不另存 DeepSeek API Key，也不需要单独配置视觉模型。
- **可选的 B 站账号**：可在侧边栏“B站视频设置”粘贴 `SESSDATA` 的值，以访问登录可见、更高清晰度或账号有权观看的投稿；不填时按公开访问处理。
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
   https://github.com/Ann5t/dsh-bili-recap/releases/download/v0.1.6/dsh-bili-recap-0.1.6.tgz
   ```

3. 启用插件，打开左侧栏的 **“B站视频设置”** 面板：
   - B 站账号：可选，按页面步骤粘贴 SESSDATA 的值；
   - FFmpeg 运行时：显示自动检测结果、版本与路径，可填手动路径，也可下载便携版。
4. 首次真正需要 ASR 或抽帧时，如果 FFmpeg 仍不可用，插件会自动尝试下载；设置页也会显示下载进度。

### 从源码或本地目录

```powershell
git clone https://github.com/Ann5t/dsh-bili-recap.git
cd dsh-bili-recap
npm install --ignore-scripts
```

然后在 DSH 会话里用 `plugin_manager` 的 `install_bundle` 指向这个本地目录，或在 **插件 → 添加插件** 里填目录绝对路径；仓库源码本身也是可安装的 bundle。

## 使用

1. 在聊天框发送：

   ```text
   https://www.bilibili.com/video/BV1GJ411x7h7
   ```

   也可以带问题：`总结一下这个视频，重点讲它的结构和画面`。
2. 主代理会把任务交给一个独立的 `bili-recap` 子代理。子代理会自己：
   - 解析链接与视频信息；
   - 读取字幕或调用 DeepSeek ASR；
   - 分页读完整转写稿；
   - 按需抽帧并看图核验；
   - 调用保存工具写出两个摘要文件。
3. 等子代理完成后，主代理会回传摘要，并在回复最末尾用可点击的 Markdown 链接附上 `summary.html`（图文版）和 `summary.md`（原稿），可直接点开。

不需要 `/什么命令`，本插件也没有斜杠命令。只处理 B 站普通投稿；其他网站不会触发。

## 产物

所有文件都在 DSH 数据目录下（设置页会显示实际路径），默认形如：

```text
<DSH_HOME>/data/dsh-bili-recap/work/<BV号>-p<页码>/
├── meta.json
├── transcript.json
├── transcript.txt
├── frames.json
├── images/
│   ├── frame-001-00m15s.jpg
│   └── frame-002-02m05s.jpg
├── summary.md
└── summary.html
```

- **`summary.md`** 是主稿，适合继续加工、改写成别的形式。导出工具自动加上视频标题、UP 主、时长、原视频链接、转写来源与生成时间；正文默认包含：
  - `## 一句话结论`
  - `## 分章要点`（含可跳回原视频的 `[mm:ss]` 时间链接）
  - `## 视觉核验记录`
  - `## 不确定或未覆盖项`
- **`summary.html`** 是从同一份 `summary.md` 自动生成的单文件分享版：样式内嵌、本地图片以 data URL 内嵌，离线可开，不需要手工排版。你只改 Markdown，再导出即可。
- **聊天里的图片**：保存工具还会返回 `chatMarkdown`，其中本地图片已改成 DSH 聊天可直接加载的绝对路径，并在末尾自动附上 `summary.html`（图文版）和 `summary.md`（Markdown 原稿）的可点击文件链接。`summary.md` / `summary.html` 继续使用 `images/...` 相对路径；回到聊天时用 `chatMarkdown`，不要直接把相对路径贴进对话（DSH 会相对会话工作目录解析，显示“图片无法预览”）。
- **`transcript.txt`** 是完整可读转写稿；`transcript.json` 是工具读稿用的逐行结构化数据。它们不会进入主对话上下文，只有子代理读取的内容才会出现在子代理的上下文里。
- **`images/`** 保存实际抽看的帧；每帧在 `frames.json` 中记录时间点、文件与用途。

## “B站视频设置”侧边栏

- **B 站账号（可选）**：首次使用时给出获取 `SESSDATA` 值的简明步骤。设置页只有一个密文输入框，下面直接说明用途：`SESSDATA` 是 B 站的登录会话凭证，用于代表你的账号读取登录可见内容。只粘贴它在浏览器 Cookie 里的“值”即可，不用写 `SESSDATA=`，也不用带分号。`bili_jct` 是 B 站的防 CSRF 校验值，只用于点赞、评论等写操作；本插件只读视频，不需要它，也不在设置页提供。Cookie 只提交给 Host，经 DSH 凭据服务存为插件自有凭据记录（`dsh-bili-recap/cookie`），不写入 `cordis.patch.yml`、不显示在页面/日志中，也不会发送给 B 站 CDN。可以点“暂不配置”，按公开访问继续；不做扫码登录。过期后重新粘贴。
- **FFmpeg 运行时**：显示来源（手动 / PATH / 插件托管）、版本、路径。可手动填路径、重新检测。若没有可用 FFmpeg：
  - 在此页或首次使用时自动下载；
  - 下载源是 [gyan.dev 的 FFmpeg release essentials](https://www.gyan.dev/ffmpeg/builds/)（Windows x64，约 119 MB），同时下载 `.sha256` 并在解压前校验；
  - 托管版本放在 `<DSH_HOME>/cache/dsh-bili-recap/bin/ffmpeg.exe`。
- **输出与数据**：显示摘要与转写所在的本地数据目录。

## 工作流程（技术细节）

```text
用户发 B 站链接
  └─ Host `agent/pre-step` 发现真实用户消息中的 B 站链接
       └─ 主代理调用内置 subagent（独立上下文）
            ├─ skill: bili-recap
            ├─ bili_recap_prepare → 元数据 + 字幕或 DeepSeek ASR 转写
            ├─ bili_recap_read_transcript（分页）→ 读完带时间的稿
            ├─ bili_recap_capture_frames（按需）→ deepseek-flash 看画面
            ├─ bili_recap_save_summary → summary.md + summary.html
            └─ 返回摘要与产物路径给主代理
```

- **字幕优先**：`player/wbi/v2` 的字幕轨按「人工中文 > AI 中文 > 其他中文 > 英文」选择，必须拿到非空 `body` 才认为成功；空字幕会如实说明“未获取到可用字幕”，然后走 ASR。
- **DeepSeek ASR 兜底**：音轨用 `player/playurl` 取得（匿名尝试 `try_look=1` 等参数以获取更高画质；不信任 `data.quality`，按 `dash.video[].height/codecid` 选轨）；用 FFmpeg 转成 16 kHz 单声道 PCM16 WAV，按约 60 秒（可配置）切片，逐片交给 DSH `speechToText` 的 `deepseek-asr`。每片必须 ≤120 秒、≤8 MiB；已完成的片会缓存，重试不会重复计费。
- **ASR 时间戳限制**：DeepSeek ASR 不返回句级时间戳；插件只记录每片起止秒。因此无字幕视频的时间链接是粗粒度的（约 60 秒一片）。字幕来源则具有字幕自身的时间戳。
- **按需抽帧**：根据需求选择“理解所必需”或“图文并茂值得展示”的时刻。不设默认帧数硬上限；同一次请求中重复的时间点会去重复用已有图片。帧优先选 ≤1080p 的 AVC 视频轨；`-ss` 在输入前快速定位。图片通过 DSH 图片附件服务进入子代理上下文。
- **上下文隔离**：主代理只收到子代理最后的文本摘要与文件路径；转写稿与帧图仍保存在本地，不在主会话中。
- **同源导出**：`summary.html` 的正文来自 `summary.md` 的 Markdown 渲染；本地相对图片嵌入 data URL；原始 HTML 被转义、危险链接协议不生成可点击链接；页面带禁止脚本的 CSP。
- **聊天显示**：DSH 聊天 Markdown 的图片是相对于会话工作目录解析的，而不是相对于 `summary.md`。保存工具返回的 `chatMarkdown` 会把本地图片换成 DSH 可加载的绝对文件路径，避免摘要文字在聊天里出现坏图。

## 隐私与边界

- 视频下载、转写、抽帧都在本机进行；用于 ASR 的音频分片和用于核验的图片会经 DSH 当前 DeepSeek 账号发送到 DeepSeek 模型服务。请按自己账号的隐私要求使用。
- B 站 Cookie（如果提供）只保存在本机 DSH 的凭据库，只发送到 `api.bilibili.com`；不会写进插件配置、摘要文件或日志，也不会发给任何 CDN。
- 只支持 B 站普通投稿视频。**不绕过**付费、DRM、会员或权限控制。账号本身有权观看的内容才可能成功；番剧、电影、付费课程、直播回放等不在 v0.1 范围；首映、互动视频会明确拒绝；充电专属无观看权限时会拒绝，不会拿试看片段冒充全片。
- B 站接口是社区逆向资料，不是稳定官方契约；如果 B 站改字段或收紧风控，可能需要更新插件。
- 自动下载 FFmpeg 仅支持 Windows x64。其他系统请在设置中填 FFmpeg 绝对路径，或确保 `ffmpeg` 在 PATH 中。FFmpeg 是独立第三方软件，其许可证由它自己决定（下载的 gyan.dev 构建为 GPL 版）；本仓库不打包也不再分发 FFmpeg。
- 自行配置较高的并发/过短请求间隔不在支持范围；默认行为是串行 + 1.5 秒间隔，风控时冷却 60 秒并停止重试。

## 已知限制

- 匿名模式下 B 站往往不返回字幕正文，所以无 Cookie 的公开视频基本都会使用 ASR；有字幕时才会跳过 ASR 费用。
- ASR 是分片级时间定位，不是逐句时间戳；同音字与专名可能出错，摘要会在“不确定或未覆盖项”中提示。
- 不设默认帧数上限意味着极长或极其信息密集的视频可能抽很多帧；子代理会按需控制。每次工具调用建议少量多批。
- 默认使用当前 DSH 的 DeepSeek 路由，不提供其他模型/提供商切换。
- B 站 Cookie 的有效期由 B 站决定；过期后需要重新复制。

## 开发

```powershell
npm install --ignore-scripts
npm test
```

测试：Node 内置测试运行器，覆盖链接解析、时间/字幕处理、单飞限速队列、播放轨选择、WAV 重封装、触发器、同源 Markdown→HTML 导出（包含图片内嵌与危险 HTML 处理）。

目录：

- `index.js` — DSH Host 入口：工具、技能、触发、HTTP 路由；
- `src/` — B 站客户端、ASR/抽帧引擎、FFmpeg 管理、导出、提示词；
- `client.js` — “B站视频设置”侧边栏页面（手写 React，无需构建）；
- `test/` — Node 测试；
- `docs/adr/` — 架构决策记录；
- `GLOSSARY.md` — 项目术语。

行为与设计背景见 [docs/adr](docs/adr)。贡献前请先读 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 致谢与许可

本仓库以 [MIT License](LICENSE) 开源。运行时依赖 [marked](https://github.com/markedjs/marked)（MIT）与 [fflate](https://github.com/101arrowz/fflate)（MIT）。

B 站接口资料参考了社区维护的 [bilibili-API-collect](https://github.com/SocialSisterYi/bilibili-API-collect)。本项目不代表或受雇于哔哩哔哩或 DeepSeek；B 站、DeepSeek、DeepSeek Harness 的名称归各自权利人所有。

如果这个插件对你有用，欢迎在 GitHub 上 Star、提 Issue/PR，或在 Awesome DSH Plugin 目录里注意到它。

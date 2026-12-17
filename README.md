# B 站视频回顾 · dsh-bili-recap

在 DeepSeek Harness 里发一条 B 站普通视频链接，先读一段半分钟能看懂的讲解。想看原片画面、具体步骤或跳回关键瞬间，再展开对应章节或点时间链接。

[安装](#安装) · [使用与排错](docs/guide.md) · [更新记录](CHANGELOG.md) · [English](README.en.md)

## 发一条链接会发生什么

拿 Chatchan 这条接近五分钟的 [TextFold 演示](https://www.bilibili.com/video/BV1JHJD6fEU8) 来说：如果你只想先弄清它值不值得点开，直接把链接发到聊天里就行。

插件会先检查本地是否已有同一片源版本的成品（命中会直接复用，不重新分析）。未命中时主会话告知视频正在后台分析，完成后在聊天里返回一张回顾卡片：先给一小段日常话讲解，再附一个直达关键画面的时间链接（比如 [00:35](https://www.bilibili.com/video/BV1JHJD6fEU8?t=35)）和 **查看完整图文 ↗** 入口，以及可点击打开的 `summary.html` 和 `summary.md` 文件链接。

对于上面这条演示，简述会交代作者拿自己做的 TextFold 演示了什么——例如拖滑杆把整篇论文折成不同密度的章节卡片、对照原文展开追问，以及展示标注和原文的打包选项（此处为内容示例，不是固定逐字输出）。想看滑杆怎么变化或核对原话，直接点时间链接跳回原片，或展开右侧图文查看截图。

下面是同一条视频导出的一份离线阅读页截图，已展开第一节：

<img src="docs/preview-summary.png" alt="TextFold 离线图文回顾截图，含简述、00:35 原片时间链接与展开后的第一节五级折叠演示截图" width="720">

### 费用与处理边界

- **默认完整生成，按需展开**：只发链接会默认完成全部分析（一次准备好五个阅读层级），收起章节或直接关页不会退还已产生的费用。想缩小范围，可以把具体问题和链接放在同一条消息里（如「只看导出设置，给我原片时间」），或明确指定只要某个阅读层级。
- **超过 ¥1 先确认**：单次预计新增费用超过 ¥1 时，插件不会直接启动分析。支持提问服务的 Harness 会优先弹出原生选项框（**继续分析** / **取消**）；不支持时在原会话回复「继续」即可，跳过或取消均不授权。重新报价上涨时，较低报价的确认不会沿用。估价基于 DeepSeek Flash 公开价区间和 ASR 费率，**不是扣费上限**，实际账单以服务端为准。[查看费用确认与用量说明](docs/guide.md#费用确认与用量)
- **哪些留在本地，哪些交给宿主模型**：FFmpeg 音频切分、按需抽帧、画面变化检测、临时媒体缓存、Windows 本地 OCR 辅助线索、历史资料保存在本机。可选的 `SESSDATA` 存在本地凭据库中，仅随需要登录的 B 站 API 请求发往 `api.bilibili.com`。没有可用站方字幕时，音频分片会发往 DeepSeek ASR；转写文本、抽取的截图、视频元信息及抽样的评论/弹幕会通过你登录的 DeepSeek 账号交由宿主模型（DeepSeek Flash）处理。

## 安装

要求 DeepSeek Harness `^0.3.0-rc.2` 与 Node.js 24 及以上版本。开发与日常实测环境为 Windows 桌面版 Harness `0.3.0-rc.2`；自动测试和打包检查在 Windows 与 Linux CI 上运行。本项目为社区插件，需通过下方地址、本地安装包或源码目录手动添加。

### 已发布稳定版（v0.4.0）

在 DeepSeek Harness 的 **插件 → 添加插件** 中粘贴以下地址：

```text
https://github.com/Ann5t/dsh-bili-recap/releases/download/v0.4.0/dsh-bili-recap-0.4.0.tgz
```

### 从本地源码安装

- **本地安装包**：运行 `npm pack --ignore-scripts` 生成本地 `.tgz` 文件后安装。
- **源码目录**：运行 `npm ci --ignore-scripts` 和 `npm run build`，再在 **插件 → 添加插件** 中填入本地仓库的绝对路径。

### 启用与首次试跑

1. 启用 **B站视频回顾**。升级已有安装后请重启 Harness；源码安装用户请更新原目录，避免装出两份。打开插件设置里的 **B站视频设置**，确认底部版本号与本地数据目录正常显示。
2. 确认 Harness 已登录 DeepSeek 且 Flash 可用。视频缺少站方字幕时会使用 DeepSeek ASR，可在 Harness 的语音输入设置中检查。看公开视频无需配置 B 站账号；需要登录可见内容或更高画质时，再在 **B站视频设置** 里粘贴浏览器中的 `SESSDATA` 值。
3. 新建会话发送 `https://www.bilibili.com/video/BV1JHJD6fEU8` 测试。Windows x64 首次需要 FFmpeg 时会自动从 [gyan.dev](https://www.gyan.dev/ffmpeg/builds/) 下载并做 SHA-256 校验；macOS、Linux 或非 x64 平台请先自行安装 FFmpeg，加入 `PATH` 或在 **B站视频设置** 中填写可执行文件完整路径。

详细的升级、Cookie 获取、FFmpeg 配置与排障步骤见 [使用指南](docs/guide.md)。

## 深入阅读、历史与离线文件

- **原图、时间链接与聊天内引用**：点卡片里的 **查看完整图文 ↗**，会在 Harness 右侧打开 **视频阅读** 面板（不支持右侧栏时在消息内展开）。点击图片可放大查看，点时间可跳回原片对应秒数。在 Harness 内嵌阅读页中，可以通过 **引用本节**、**引用画面**（附该帧原片时间链接）或划词 **引用选文**，把内容带回聊天输入框继续追问。
- **跨会话找回历史**：左侧栏 **B站视频** 面板列出所有本地记录，可按标题、主题、UP 主或 BV 号搜索、点击 **在当前会话阅读 ↗** 重新打开，或清理当前版本未被文档引用的探索截图。也可以在新会话直接说「参考之前看过的 TextFold 演示，解释它怎么对照原文」，主代理会从本地历史查出记录并附原片时间链接。
- **离线 HTML 与 Markdown**：每个片源版本会导出单文件 `summary.html` 和可编辑的 `summary.md`。`summary.html` 内嵌图片、不含用量和费用明细、打印时自动展开全部章节，且**独立在浏览器打开时不显示发送到会话的引用按钮**，只发这一个文件即可离线看图（点击原片链接仍需联网）。`summary.md` 需连同 `images/` 目录一起保留；手动修改 Markdown 不会同步改写 `summary.html` 或内置阅读器。

## 使用边界与需要核对的地方

- **支持范围**：仅处理当前账号有权观看的 B 站普通投稿（支持 BV/av、`b23.tv` / `bili2233.cn` 短链和 `?p=N` 分 P）。不支持番剧、影视、首映/预约、直播、专栏和互动视频，也不会绕过付费、充电专属或试看限制。
- **语音处理失败时的视觉版**：优先读站方字幕，无可用字幕时切分音频走 DeepSeek ASR。静音或无音轨视频会正常按画面分析；若视频原本有声但音频获取或转写失败，有可用截图时仍会交付明确标注 **「仅据画面整理」** 的视觉版，且不会作为完整语音结果命中缓存。想补上语音，排除网络或语音服务问题后重发链接即可（可能产生新费用）。详见 [为什么只拿到了视觉版](docs/guide.md#为什么只拿到了视觉版)。
- **画面细节与评论仍需人工核对**：首轮抽帧设有资源控制，本地变化检测与 Windows 本地 OCR 也只提供辅助线索。插件没有自动纠错或零误报机制，小字、小数、图表和一闪而过的画面仍可能看错；热评和弹幕抽样只帮助理解语境，不能作为事实依据。关键结论和读数请点时间链接回看原片。
- **凭据与隐私**：`SESSDATA` 仅保存在本机 DSH 凭据库，只向 `api.bilibili.com` 发送，不发给 CDN 或写入明文配置。请勿把 Cookie、整个本地数据目录或带签名的媒体链接粘贴到聊天或 Issue 中。

## 开发者入口

```sh
npm ci --ignore-scripts
npm run build
npm run check
```

`npm run check` 会依次执行 ESLint、Prettier 格式校验、`client.js` 语法检查、81 项单元测试与打包白名单校验。需要本地构建安装包时运行 `npm pack --ignore-scripts`。

[贡献指南](CONTRIBUTING.md) · [术语表](GLOSSARY.md) · [设计记录](docs/adr) · [反馈问题](https://github.com/Ann5t/dsh-bili-recap/issues)

---

独立社区项目，与哔哩哔哩及 DeepSeek 官方无关联。采用 [MIT 许可](LICENSE)。感谢 [bilibili-API-collect](https://github.com/SocialSisterYi/bilibili-API-collect)、[marked](https://github.com/markedjs/marked) 与 [fflate](https://github.com/101arrowz/fflate)。

# Changelog

## [0.4.5](https://www.npmjs.com/package/dsh-bili-recap/v/0.4.5)

- npm 包内的中英文说明、使用指南和示例截图改用 Rick Astley 的《Never Gonna Give You Up》。跟着示例可以找到 [00:43 的副歌](https://www.bilibili.com/video/BV1GJ411x7h7?p=1&t=43)，再引用 [00:46 的独唱镜头](https://www.bilibili.com/video/BV1GJ411x7h7?p=1&t=46)。
- 在 Harness 的 **插件** 页刷新后即可更新。此次只更新示例，已有回顾无需重新分析。

## [0.4.4](https://www.npmjs.com/package/dsh-bili-recap/v/0.4.4)

- 在 **B站视频 → B站账号** 可核验登录状态。凭据过期时会提示更换，网络出错时可以重试。
- 下载音频遇到不受信任的跳转时，插件会尝试同一音轨的备用地址，仍会检查每次跳转的目标。
- 修正总览中缺少原片依据的「朋友发来」等开场白。视觉版在列表和聊天卡片中保留语音未核验提示，去掉多余的 `>`。
- 同一片源重新分章后，资料库和阅读器按原片时间恢复阅读位置。升级前保存的章节序号也能沿用。

## [0.4.3](https://www.npmjs.com/package/dsh-bili-recap/v/0.4.3)

- 同一视频在多个会话中分析时，草稿和费用按任务区分。旧任务不能覆盖新成稿。只提问题会保留已交付状态，单独更新章节结构后仍可展开原有精读。
- 重新分析前会备份已有笔记。保存中途失败时，插件会恢复上一版 Markdown 和 HTML。缺失的探索截图不再阻止保存，引用的证据仍须有效。
- 完整转写保存后才清理语音分片。遇到试看、明显截短的音频或暂不支持的分段媒体会停止分析。
- 单层分析的低价记录不会用于完整回顾的费用确认。用量缺失时显示「费用未知」。
- 无效分 P 会提示修正。分享短链交给子代理前会移除跟踪参数。B 站限流时，已排队的请求也会遵守冷却时间。

## [0.4.2](https://www.npmjs.com/package/dsh-bili-recap/v/0.4.2)

- 通过 npm 安装后，在 **插件 → 刷新** 查看兼容的新正式版。插件改动通过双平台验收后会自动发布，你可以在 DSH 中核对版本并确认安装。
- 补充安装时的费用提示和[更新排查步骤](https://github.com/Ann5t/dsh-bili-recap/blob/main/SUPPORT.md)。如果从本地包迁移后启用失败，先检查组件是否运行，再排查旧路径。原有回顾无需重新分析。

## [0.4.1](https://www.npmjs.com/package/dsh-bili-recap/v/0.4.1)

- 在 Harness 的 **插件 → 添加插件** 中输入 `dsh-bili-recap` 安装。以后可以在插件页刷新、检查更新并确认升级。
- 使用旧压缩包或本地目录的用户请先保留原插件、数据目录和回顾。先确认安装源能查到目标版本，再按[迁移步骤](docs/guide.md#从旧版本升级)更换安装来源。
- 包含下方 0.4.1-preview.1 的聊天卡片、章节搜索和阅读器改进。分析费用规则不变。

## [0.4.1-preview.1](https://github.com/Ann5t/dsh-bili-recap/releases/tag/v0.4.1-preview.1) - 2026-12-19

这是基于 v0.4.0 的预览版。已有回顾可以继续使用。请按[升级说明](docs/guide.md#从旧版本升级)更换插件并重启 Harness。

### 从回顾找到原片

- 聊天卡片显示标题、作者和本地截图。点「阅读图文」看章节画面，点时间看原片。简述读取失败可以重试，刷新用量失败时保留已显示的简述。
- 在「视频资料库」按分 P 名称或章节标题查找。命中章节可以直接跳转，返回时保留筛选和列表位置。同一分 P 的不同版本按收录时间区分。未生成可读文档时显示进度。
- 点「引用本节」「引用画面」或「引用选文」加入会话草稿。快速连点同一按钮只加入一条。点「去追问」回到输入框继续编辑。
- 阅读器支持章节跳转、放大截图、恢复阅读位置和展开状态。缺少分章讲解和配图时可展开「阅读完整图文」。新生成的离线 HTML 也支持这些操作，旧文件保持原样。

### 设置、费用与本地资料

- 公开访问默认收起 B 站登录表单。已保存的凭据仍可用。手动指定的 FFmpeg 路径无效时可以清除，缓存目录创建失败时会提示错误。Windows x64 在下载站临时不可用时会尝试同一发布者的 GitHub 镜像并校验 SHA-256。
- 费用确认显示分 P 编号和名称。点「放弃整组问题」会正常取消。选中「继续分析」后需点击「提交」才会授权。
- 已有完整转写数据时可重建丢失或空白的转写文本。重发同一片源链接时，如果本地成稿、转写和引用截图完整，会补回缺失的 HTML 和 Markdown，保留已有非空 Markdown 的手工修改。
- 清理未引用截图的入口移到视频记录右侧的「…」。执行前仍需确认。

## [0.4.0] - 2026-12-17

相对 `v0.3.4` 的主要变化：

- **费用确认改用优先原生选项框，降级只需回复「继续」**：单次预计新增费用超过 ¥1 时，优先请求 Harness 原生选项框（「继续分析」/「取消」）；当宿主无可用提问服务时，在原会话直接回复「继续」或「取消」即可，不再要求复制随机确认码。跳过选项框不会授权；片源变化或重新报价上涨时（例如进入高峰时段），较低报价的授权不可沿用。见[费用确认与用量](docs/guide.md#费用确认与用量)。
- **清理交给子代理的分享链接跟踪参数**：自动剥离 B 站视频链接中的 `spm_id_from`、`vd_source`、`share_*`、`buvid` 等跟踪参数（保留分 P 与时间参数），仅作用于交给分析子代理的副本；原聊天气泡仍由宿主按原样显示。
- **复用本地媒体副本与 Windows 本地 OCR 线索**：新增进程内媒体池，时长 ≤ 30 分钟且估算体积 ≤ 128 MiB 的视频在画面变化扫描与多次抽帧间复用同一片源版本和清晰度的本地临时副本，任务结束、暂停或空闲 5 分钟后自动清理；Windows 平台抽帧时可调用系统内置 WinRT OCR 提供辅助文字线索（仅作不可信辅助数据，非云端服务，其他平台自动跳过）。
- **精简数字线索与保存校验**：转写中的带单位数值线索只保留原始数值、单位、行号与时间，密集出现时不丢弃候选，也不自动逐个抽帧或强制写入正文；移除成稿后额外的模型复核、自动重送图片、风险日志及实验性盲核/多轮纠错模块。保留不存在证据、转写未读完、漏缺必要层级、简述与 `limits` 矛盾及区间排他断言等检查；同一轮反复校验失败（连续 3 次相同问题或累计 6 次）会暂停该视频的工具调用并保留草稿，下一轮可继续修改。
- **阶段耗时与阅读器边界**：拆分为排队、下载、转写、视觉与模型耗时；独立打开的离线 `summary.html` 隐藏「引用本节 / 引用画面 / 引用选文」等发送到会话按钮，仅在 Harness 嵌入阅读时提供引用。

升级与兼容性：

- 仍要求 DeepSeek Harness `^0.3.0-rc.2` 与 Node.js 24+，沿用 `<DSH_HOME>/data/dsh-bili-recap/` 片源版本目录，兼容 `v0.3.x` 成品、`v0.3.4` 视觉版记录、历史 `v0.1` 迁移目录，以及旧版仅因语音失败被拦下的结构化草稿恢复。
- 升级后请重启 Harness，确保宿主与前端运行同一版本。

已知限制：

- Windows 桌面版 Harness 已实测原生费用确认的继续和取消。没有可用提问服务时，在原会话回复「继续」。
- 主轮委派结束与后台分析完成可能不同步，卡片在合并主会话用量前可能短暂显示「子代理小计」。
- 费用估算基于公开价区间与 ASR 费率，不构成账单上限；首轮抽帧仍有资源控制；不提供自动纠错或零误报保证，画面小字、图表与数字仍可能看错。
- 已通过 81 项自动化测试和空目录安装检查。桌面费用验收只执行报价，未启动整片分析。

## [0.3.4] - 2026-12-16

- 音频主地址不受信任或遇到临时网络故障时，最多再尝试一次。优先使用同一音轨的可信备用地址，不向媒体服务器发送登录凭据。
- 语音处理故障与静音分开记录。保留阶段、可用的错误码和重试情况，省略签名链接。
- 有可用截图时可交付明确标注的视觉版。旧版仅因语音失败被拦下的完整草稿会重新校验。视觉版不会作为完整语音版复用。见[恢复说明](docs/guide.md#为什么只拿到了视觉版)。
- 修复转写成功后仍记录「无可识别语音」的问题，补记恢复旧草稿时的任务用量。

## [0.3.3] - 2026-12-16

- 聊天里先讲视频最值得看的地方，精读保留图表数字、比较条件和来源。结合作者说明、热评与弹幕理解语境，区分观众看法与原片内容。
- 对不超过六分钟的视频，在本机检查局部画面变化，补看一闪而过的面板。引用截图时链接指向该帧。
- 主会话漏掉卡片标记时尝试从本轮完成记录找回入口。兼容完整的旧版平铺保存参数，减少格式重试。
- 同一任务重复读取相同转写页时省略正文，允许说明理由后复核。改进费用确认、等待时间扣除及主会话用量补记。

[使用与排错](docs/guide.md)

## [0.3.2] - 2026-12-16

- 修复首次使用时手动保存 FFmpeg 路径可能出现的 ENOENT 错误。现在可以先配置再分析视频。
- 设置接口从安装包读取版本号，避免更新后仍显示旧版本。
- 补充中英文安装、首次使用和排错说明。

升级后请重启 DeepSeek Harness。此前保存失败的用户请重新填写路径并保存。

## [0.3.1] - 2026-12-16

- 聊天用一个具体例子讲清重点，提供原片回看入口。完整章节、截图和原始材料可按需展开。
- 离线 HTML 保留完整图文，支持展开打印并恢复阅读状态。Markdown 保留可编辑的完整内容。
- 普通链接默认完成全部分析后交付。预计新增费用超过 1 元时等待确认，实际费用可能与估算不同。

更新后请重启 DeepSeek Harness。旧记录仍可查看，主动要求重新分析才会生成新版讲解，可能产生费用。

## [0.3.0] - 2026-12-16

- 在聊天里先读简述，右侧按章展开图文、放大画面、引用到会话。离线 HTML 支持展开打印，分享件不显示用量。
- 左侧 B站视频可按主题找回材料，账号与 FFmpeg 移到插件设置。相同片源可复用历史结果。
- 减少重复生成的正文，支持按章修订。合并可关联的主会话与子代理用量，费用明细可展开。
- 移除五秒选择框。计划工具对预计超过 1 元的单次分析等待确认，实际费用可能超过估算。

画面引用提供定位信息。完整讲解仍需等待分析完成。后台改变正在执行的分析重点尚未实现。更新后请重启 Harness，让前后端使用同一版本。

## [0.2.0] - 2026-12-15

- 新增五级阅读、聊天卡片、离线阅读器和本地历史。
- 支持限时选择、指定粒度、片源版本隔离和旧笔记兼容。
- 无语音时转为画面探索，支持多分辨率与局部裁剪。
- 记录转写覆盖、证据及草稿，显示可用的耗时与用量估算。
- CID 和时长相同的替换可能无法识别。费用是估算，缺失的计数显示未知。

## [0.1.6] - 2026-12-15

Changed:

- The child-agent, main-agent and skill prompts now require the reply to end with clickable Markdown file links for `summary.html` (illustrated version) and `summary.md` (Markdown source). Backticked paths or bare paths alone are no longer acceptable.
- `chatMarkdown` now appends those two clickable file links itself, so using it verbatim structurally includes the file links at the end.
- Added a prompt regression test so the file-link requirement stays in all three instruction paths.

## [0.1.5] - 2026-12-15

Changed:

- Removed the optional `bili_jct` field from the settings page. This plugin only reads videos and never uses it, so the form now keeps a single masked `SESSDATA` field and still explains that it is the login-session credential.
- The save endpoint now builds the Cookie header from `SESSDATA` alone for the settings-page path. Legacy callers that submit a full Cookie string are still accepted by the old API shape.

## [0.1.4] - 2026-12-15

Changed:

- The settings page now explains each credential field directly: `SESSDATA` is the login-session cookie used to read content as the signed-in account; `bili_jct` is Bilibili's anti-CSRF token for write actions such as liking or commenting.
- `bili_jct` is now labelled optional (not “recommended”): this plugin only reads videos and never uses it for writes, so leaving it blank is fine.

## [0.1.3] - 2026-12-15

Changed:

- The “B站视频设置” account form now has two separate masked fields: `SESSDATA` (required) and `bili_jct` (optional). Paste each cookie's value directly; no cookie names, semicolons, or whole-Cookie-header parsing required.
- The saved value is assembled as `SESSDATA=...; bili_jct=...` on the Host. The old full-Cookie input API remains accepted for compatibility.

## [0.1.2] - 2026-12-15

Fixed:

- Cookie settings now accept a bare SESSDATA value (common when copied from the browser's Cookie table) and add the `SESSDATA=` name automatically. Also tolerate `sessdata` in any case, whitespace around `=`, a `Cookie:` / `Cookie：` prefix, and surrounding quotes.
- Empty SESSDATA values and unrecognized cookie text now get a clearer actionable error. Cookie values are still never echoed back or logged.

## [0.1.1] - 2026-12-15

Fixed:

- Chat replies no longer show “图片无法预览”. `bili_recap_save_summary` now returns `chatMarkdown` with local images rewritten to absolute paths that DSH chat can load; the child-agent and delegation prompts require using it and forbid pasting relative `images/...` links into chat. `summary.md` and `summary.html` keep their relative image links.
- A BV id embedded in an artifact path or work-directory name (for example `…/work/BV1GJ411x7h7-p1/summary.md`) no longer triggers a new summary automatically.

## [0.1.0] - 2026-12-15

Initial release.

- Automatic Bilibili link detection and subagent delegation.
- Subtitle-first transcript pipeline with chunked DeepSeek ASR fallback.
- Demand-driven frame capture with image attachments to the child agent.
- Per-video Markdown summary with timestamps plus self-contained HTML export.
- Sidebar **Bilibili video settings** page for the optional Bilibili Cookie and FFmpeg runtime.
- Managed Windows x64 FFmpeg download with SHA-256 verification; PATH and manual path support.
- Serialized Bilibili request queue, caching, and rate-limit cooldown.

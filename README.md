# B 站视频回顾

在 **DeepSeek Harness** 里发一条 B 站普通投稿链接，先读简述，再点时间回看原片或展开图文。

[安装](#安装) · [预览版](#预览版) · [升级](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#从旧版本升级) · [使用指南](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md) · [更新记录](https://github.com/Ann5t/dsh-bili-recap/blob/main/CHANGELOG.md) · [English](https://github.com/Ann5t/dsh-bili-recap/blob/main/README.en.md)

> **[00:10](https://www.bilibili.com/video/BV1JHJD6fEU8?t=10) · 一篇论文怎么折成几张卡片？**
>
> 拖动滑杆，论文从全文逐步缩成章节卡片。点开感兴趣的一段，就能对照原文细读。
>
> Chatchan 的 [TextFold 演示](https://www.bilibili.com/video/BV1JHJD6fEU8) · [回顾全图](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/preview-summary.png)

<a href="https://www.bilibili.com/video/BV1JHJD6fEU8?t=10"><img src="docs/preview-frame.png" width="530" alt="TextFold 演示第 10 秒的画面，展示同一篇文章的五种阅读深度。点击回看原片。"></a>

## 安装

**先了解费用。** 只发链接默认分析整条视频。DeepSeek 会处理字幕或转写、截图、视频信息及抽样评论和弹幕。无可用字幕时，音频可能会发给 DeepSeek ASR。费用计入你的账号，**预计新增费用超过 ¥1 才会先询问**，实际扣费可能更高。[费用与数据去向](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#费用确认与用量)

1. 在 DeepSeek Harness 中登录 DeepSeek，确认可以使用 Flash。需要 Harness `^0.3.0-rc.2` 和 Node.js 24 或更高版本。Windows x64 缺少 FFmpeg 时插件会自动下载，其他平台请[先安装 FFmpeg](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#ffmpeg)。
2. 打开 **插件 → 添加插件**，粘贴下面的稳定版地址，点 **安装**，再点 **立即启用**。如果已关闭提示，在插件列表里打开 **B站视频回顾** 的开关。

```text
https://github.com/Ann5t/dsh-bili-recap/releases/download/v0.4.0/dsh-bili-recap-0.4.0.tgz
```

### 发第一条链接

新建会话，发送下面这条公开视频链接。无需登录 B 站。发送后 DeepSeek 会处理视频材料并按账号计费，预计新增费用超过 ¥1 才会先询问。

```text
https://www.bilibili.com/video/BV1JHJD6fEU8
```

分析完成后，原会话里会出现**回顾卡片**。点时间看原片，点 **查看完整图文 ↗** 看章节和截图。预览版的按钮叫 **阅读图文**。若只关心一步，把问题和链接一起发，例如「只看导出设置，给我原片时间」。

## 看完以后

- **继续追问**　在内嵌阅读器点 **引用本节**、**引用画面**，或划词后点 **引用选文**。关键数字、小字和图表请对照原片核实。
- **找回旧视频**　打开左侧 **B站视频**，搜标题、UP 主或 BV 号。预览版还能搜分 P 名称。命中同一片源的完整记录时，重发链接会复用回顾。[历史与复用条件](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#片源版本复用与边界)
- **离线分享**　只发 `summary.html` 就能离线看图文。要改文字，保留 `summary.md` 和同目录的 `images/`。修改 Markdown 不会同步到阅读器。[文件与隐私](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#阅读引用与离线分享)

仅支持有权观看的普通投稿，包括分 P 和短链。番剧、直播、互动视频等[不在支持范围内](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#支持范围与能力限制)。若看到 **仅据画面整理**，口述内容未经核验。[如何补回语音](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#为什么只拿到了视觉版)

## 预览版

打开左侧 **B站视频**，搜「文献库」。在这份 TextFold 回顾中，点结果会直接跳到 **04:14**。点 **引用本节**，再点 **去追问**，就能接着写问题。插件只添加引用，消息由你发送。

![Harness 左侧显示视频简述和已加入草稿的引用，右侧显示 04:14 的讲解与截图](docs/reader-preview.png)

要试用新版界面，在 **插件 → 添加插件** 中粘贴下面的地址。已装旧版请先按[升级说明](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#从旧版本升级)操作。预览版和稳定版的[费用规则](#安装)相同。

```text
https://github.com/Ann5t/dsh-bili-recap/releases/download/v0.4.1-preview.1/dsh-bili-recap-0.4.1-preview.1.tgz
```

## 从源码运行

在仓库根目录执行以下命令。

```sh
npm ci --ignore-scripts
npm run build
npm run check
```

将仓库的绝对路径填入 **插件 → 添加插件**，或运行 `npm pack --ignore-scripts` 后用命令输出的 `.tgz` 文件安装。只保留一种安装方式。[源码安装说明](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#从源码安装)

[贡献指南](CONTRIBUTING.md) · [术语表](GLOSSARY.md) · [设计记录](docs/adr) · [反馈问题](https://github.com/Ann5t/dsh-bili-recap/issues)

---

独立社区项目，与哔哩哔哩及 DeepSeek 官方无关联。采用 [MIT 许可](LICENSE)。感谢 [bilibili-API-collect](https://github.com/SocialSisterYi/bilibili-API-collect)、[marked](https://github.com/markedjs/marked) 与 [fflate](https://github.com/101arrowz/fflate)。

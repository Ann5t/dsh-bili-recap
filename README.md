<h1 align="center"><img src="https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/icon.svg" width="36" align="top" alt=""> Bili Recap</h1>

<div align="center">

**DeepSeek Harness 的 B 站插件**\
把视频变成可搜索、可引用的图文笔记。

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-bili-recap"><img src="https://img.shields.io/npm/v/dsh-bili-recap?color=d5537a" alt="npm 版本"></a>
  <a href="https://github.com/Ann5t/dsh-bili-recap/actions/workflows/ci.yml"><img src="https://github.com/Ann5t/dsh-bili-recap/actions/workflows/ci.yml/badge.svg?branch=main" alt="构建与测试"></a>
</p>

**[安装](#安装)** · [使用指南](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md) · [更新](#更新与排查) · [English](https://github.com/Ann5t/dsh-bili-recap/blob/main/README.en.md)

</div>

<a href="https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/reader-preview.png">
<picture>
  <source media="(max-width: 1099px) and (prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/.github/images/chorus-dark.png">
  <source media="(max-width: 1099px)" srcset="https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/.github/images/chorus-light.png">
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/.github/images/rick-astley-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/.github/images/rick-astley-light.png">
  <img src="https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/docs/reader-preview.png" alt="《Never Gonna Give You Up》回顾。第一段副歌里，00:43 是花窗大厅的三人舞，00:46 切到 Rick Astley 在话筒前独唱。">
</picture>
</a>

**《Never Gonna Give You Up》的第一段副歌在哪？**

[这份回顾](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/reader-preview.png)来自索尼音乐中国发布的[官方 MV](https://www.bilibili.com/video/BV1GJ411x7h7)。在侧栏 **B站视频** 搜「双人伴舞」，点 [00:43](https://www.bilibili.com/video/BV1GJ411x7h7?p=1&t=43) 跳到花窗大厅。在 [00:46 的独唱镜头](https://www.bilibili.com/video/BV1GJ411x7h7?p=1&t=46)下点 **引用画面**，会话草稿里就有了直达这一秒的原片链接。

## 安装

在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 中登录 DeepSeek，确认能使用 Flash。需要 Harness `^0.3.0-rc.2` 和 Node.js 24 或更高版本（桌面版自带）。Windows x64 会按需下载 FFmpeg，其他平台请[先安装 FFmpeg](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#ffmpeg)。

> **新分析会产生 DeepSeek 费用。** 只发链接时默认分析整条视频。预计新增费用超过 ¥1 才会先询问，实际扣费可能更高。DeepSeek 会处理视频信息、字幕或转写、截图及抽样评论和弹幕。没有可用字幕时，音频可能发给 DeepSeek ASR。[费用与数据去向](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#费用确认与用量)

1. 打开 **插件 → 添加插件**，输入下面的 [npm 包名](https://www.npmjs.com/package/dsh-bili-recap)，核对安装源后点 **安装**。

```text
dsh-bili-recap
```

2. 看到 **已安装** 后，核对版本并点 **立即启用**。确认侧栏出现 **B站视频**。
3. 新建会话，发送一条 B 站普通投稿链接。可以用上面的官方 MV 试试。

```text
https://www.bilibili.com/video/BV1GJ411x7h7
```

分析完成后，你会在原会话看到**回顾卡片**。点 **阅读图文** 看章节和截图，点时间回看原片。

## 怎么用

- **只找一个镜头**　把问题和链接一起发，例如「第一段副歌里，什么时候切回了话筒前的独唱？」
- **引用后追问**　在 Harness 右侧阅读器点 **引用本节**、**引用画面** 或 **引用选文**。加入草稿后点 **去追问** 继续写。若提示复制，请手动粘贴到会话。消息由你发送。
- **找回旧视频**　在侧栏按章节标题、分 P 名称、UP 主或 BV 号搜索。重发链接时，片源和请求范围匹配且资料完整，就能[复用已有回顾](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#片源版本复用与边界)。
- **继续阅读**　同一片源重新分章后，打开回顾会按上次所读章节的原片时间定位。
- **核验登录**　需要账号字幕时，打开 **B站视频 → B站账号** 查看登录状态。若暂时无法核验，点 **重新核验** 即可重试。
- **离线分享**　单独发送 `summary.html`，对方断网也能看图文。要编辑 `summary.md`，请保留同级的 `images/`。手动修改不会同步到阅读器或 HTML。[文件与隐私](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#阅读引用与离线分享)

支持短链和分 P 链接。多 P 视频每次只分析指定的一集，默认 P1。仅处理你有权观看的普通投稿，番剧、直播和互动视频等[暂不支持](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#支持范围与能力限制)。重要数字请对照原片。若提示 **仅据画面整理**，口述内容未经核验。[如何补回语音](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#为什么只拿到了视觉版)

## 更新与排查

- **按包名安装**　点 **插件 → 刷新**，或到 **B站视频回顾 → 版本** 点 **重新检查**。有兼容的新正式版时，核对版本后确认更新。
- **用压缩包或源码安装**　这两种方式需要手动更新。想在 Harness 内升级，请先[保留回顾并迁移到 npm](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#从旧版本升级)。

[更新记录](https://github.com/Ann5t/dsh-bili-recap/blob/main/CHANGELOG.md) · [安装与更新排查](https://github.com/Ann5t/dsh-bili-recap/blob/main/SUPPORT.md) · [历史安装包](https://github.com/Ann5t/dsh-bili-recap/releases)

## 参与开发

在仓库根目录运行以下命令。构建完成后，在 **插件 → 添加插件** 填入仓库的绝对路径。请勿同时加载多份插件。

```sh
npm ci --ignore-scripts
npm run build
npm run check
```

[贡献指南](https://github.com/Ann5t/dsh-bili-recap/blob/main/CONTRIBUTING.md) · [源码安装](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#从源码安装) · [设计记录](https://github.com/Ann5t/dsh-bili-recap/tree/main/docs/adr) · [术语表](https://github.com/Ann5t/dsh-bili-recap/blob/main/GLOSSARY.md) · [反馈问题](https://github.com/Ann5t/dsh-bili-recap/issues)

---

独立社区项目，与哔哩哔哩及 DeepSeek 官方无关联。采用 [MIT 许可](https://github.com/Ann5t/dsh-bili-recap/blob/main/LICENSE)。感谢 [bilibili-API-collect](https://github.com/SocialSisterYi/bilibili-API-collect)、[marked](https://github.com/markedjs/marked) 和 [fflate](https://github.com/101arrowz/fflate)。

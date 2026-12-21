<h1 align="center"><img src="https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/icon.svg" width="36" align="top" alt=""> Bili Recap</h1>

<div align="center">

**A DeepSeek Harness plugin**\
Turn Bilibili videos into searchable Chinese notes with screenshots and timestamps.

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-bili-recap"><img src="https://img.shields.io/npm/v/dsh-bili-recap?color=d5537a" alt="npm version"></a>
  <a href="https://github.com/Ann5t/dsh-bili-recap/actions/workflows/ci.yml"><img src="https://github.com/Ann5t/dsh-bili-recap/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build and tests"></a>
</p>

**[Install](#install)** · [Guide](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md) · [Updates](#updates-and-troubleshooting) · [中文](https://github.com/Ann5t/dsh-bili-recap/blob/main/README.md)

</div>

<a href="https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/reader-preview.png">
<picture>
  <source media="(max-width: 1099px) and (prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/.github/images/chorus-dark.png">
  <source media="(max-width: 1099px)" srcset="https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/.github/images/chorus-light.png">
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/.github/images/rick-astley-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/.github/images/rick-astley-light.png">
  <img src="https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/docs/reader-preview.png" alt="Never Gonna Give You Up recap showing Rick Astley with two dancers at 00:43 and at the microphone at 00:46.">
</picture>
</a>

**Where’s the first chorus in “Never Gonna Give You Up”?**

[This recap](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/reader-preview.png) uses [Sony Music China’s official video](https://www.bilibili.com/video/BV1GJ411x7h7). Search **Bilibili videos** for **双人伴舞** (two dancers) to jump to [the dance hall at 00:43](https://www.bilibili.com/video/BV1GJ411x7h7?p=1&t=43). Select **引用画面** under the [microphone shot at 00:46](https://www.bilibili.com/video/BV1GJ411x7h7?p=1&t=46) to add a timestamped link to your draft.

## Install

Sign in to [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) with a DeepSeek account that can use Flash. You need Harness `^0.3.0-rc.2` and Node.js 24 or later. The desktop app includes Node.js. On Windows x64 the plugin downloads FFmpeg if needed. On other platforms, [install FFmpeg](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#ffmpeg) first.

> **New analyses are billed to your DeepSeek account.** A link on its own requests a full recap. Only estimates above ¥1 prompt for approval. The actual charge may be higher. DeepSeek processes video metadata, subtitles or transcripts, screenshots, and samples of comments and on-screen chat. Without usable subtitles, audio may go to DeepSeek ASR. [Billing and data use (中文)](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#费用确认与用量)

1. Open **Plugins → Add plugin**, enter the [npm package name](https://www.npmjs.com/package/dsh-bili-recap) below, check the source and select **Install**.

```text
dsh-bili-recap
```

2. When you see **Installed**, check the version and select **Enable now**. Look for **Bilibili videos** in the sidebar.
3. Start a new chat and send a regular Bilibili video link. Try the official music video above.

```text
https://www.bilibili.com/video/BV1GJ411x7h7
```

When the analysis finishes, a **recap card** appears in the same chat. Choose **阅读图文** to browse chapters and screenshots, or select a timestamp to open the video.

## Using Bili Recap

- **Find a shot.** Send a question with the link, such as “When does the first chorus cut back to Rick at the microphone?”
- **Find a moment again.** Search saved recaps by chapter, part title, creator or BV ID. Sending the same link [reuses a complete recap](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#片源版本复用与边界) when the source version and requested scope match.
- **Resume reading.** If a new recap changes the chapters for the same recording, the reader uses your previous chapter’s timestamp to find the corresponding passage.
- **Check your Bilibili login.** For subtitles that require an account, open **B站视频 → B站账号**. If the check fails, select **重新核验** to retry.
- **Ask a follow-up.** In the Harness side panel, quote a chapter (**引用本节**), a frame (**引用画面**) or selected text (**引用选文**). Select **去追问** to continue writing in your draft. If prompted, copy and paste the reference into chat. You decide when to send it.
- **Share offline.** Send `summary.html` on its own. It includes the screenshots. To edit the Markdown, keep `summary.md` next to `images/`. Your edits stay separate from the reader and HTML. [Files and privacy (中文)](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#阅读引用与离线分享)

Bili Recap supports regular uploads you can access, including short links. For multi-part videos it processes one part per link, defaulting to P1. Series, livestreams and interactive videos are out of scope. Check important numbers and small print against the video. **仅据画面整理** indicates a visual-only recap with unverified speech. [Recover speech (中文)](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#为什么只拿到了视觉版) · [Limitations (中文)](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#支持范围与能力限制)

## Updates and troubleshooting

- **npm installs.** Choose **Plugins → Refresh**. To recheck just this plugin, open **Bili Recap → Versions → Check again**. Review the proposed version before updating.
- **Tarballs and local directories.** Update manually or [keep your recaps when switching to npm (中文)](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#从旧版本升级).

[Changelog](https://github.com/Ann5t/dsh-bili-recap/blob/main/CHANGELOG.md) · [Troubleshooting (中文)](https://github.com/Ann5t/dsh-bili-recap/blob/main/SUPPORT.md) · [Older packages](https://github.com/Ann5t/dsh-bili-recap/releases)

## Contributing

Run these commands in the repository root. After building, enter the absolute path to the checkout in **Plugins → Add plugin**. Use one installation method at a time.

```sh
npm ci --ignore-scripts
npm run build
npm run check
```

[Contributing guide](https://github.com/Ann5t/dsh-bili-recap/blob/main/CONTRIBUTING.md) · [Install from source (中文)](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#从源码安装) · [Design decisions](https://github.com/Ann5t/dsh-bili-recap/tree/main/docs/adr) · [Glossary](https://github.com/Ann5t/dsh-bili-recap/blob/main/GLOSSARY.md) · [Report an issue](https://github.com/Ann5t/dsh-bili-recap/issues)

---

Independent community project, unaffiliated with Bilibili or DeepSeek. Released under the [MIT License](https://github.com/Ann5t/dsh-bili-recap/blob/main/LICENSE). Thanks to [bilibili-API-collect](https://github.com/SocialSisterYi/bilibili-API-collect), [marked](https://github.com/markedjs/marked) and [fflate](https://github.com/101arrowz/fflate).

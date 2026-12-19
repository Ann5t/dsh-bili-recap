# dsh-bili-recap

A DeepSeek Harness plugin for Bilibili videos. Paste an ordinary Bilibili video link in chat to read a brief Chinese summary in half a minute, then open the illustrated reader when you want screenshots, chapter notes, or timestamp links back to the original clip.

[Install](#install) · [中文 README](README.md) · [Changelog](CHANGELOG.md) · [Guide (Chinese)](docs/guide.md)

## What happens when you send a link

Take Chatchan's ~5-minute [TextFold demo](https://www.bilibili.com/video/BV1JHJD6fEU8). If you only want to know whether it is worth five minutes of your time, paste the URL straight into a Harness chat.

The plugin first checks whether that exact video source has already been summarized locally—if so, it reuses the cached recap immediately with no new analysis. Otherwise, the main session lets you know analysis is running in the background and posts a recap card once ready: a short takeaway in Chinese, a jump link to a key moment (such as [00:35](https://www.bilibili.com/video/BV1JHJD6fEU8?t=35)), a **查看完整图文 ↗** button to open the full illustrated reader, and clickable file links to `summary.html` and `summary.md`.

For the TextFold video above, the lead gives you the gist right away—for example, showing how a slider folds a full paper into chapter cards, expands back to the source text for Q&A, and presents export options for notes and original text (illustrative paraphrase, not fixed verbatim model output). Follow the timestamp link to verify the original clip, or open the reader to inspect screenshots section by section.

Here is an exported offline HTML recap of the same video with the first section expanded:

<img src="docs/preview-summary.png" alt="Exported offline HTML recap of the TextFold demo with the first section expanded" width="720">

### Cost and data boundaries

- **Full generation by default, read on demand.** Sending a bare link runs a full five-level analysis so every chapter and screenshot is ready to expand locally. Collapsing sections or closing the reader does not refund charges already incurred. To narrow the work, include your specific question in the same message or ask for a single reading level.
- **Confirmation above ¥1.** When estimated incremental charges exceed ¥1, the plugin pauses for approval before delegating. Clients with a native question provider show a choice prompt (**继续分析** / **取消**); otherwise, reply **继续** in the same chat. Skipping or cancelling starts nothing, and an approval for a lower estimate does not carry over if a re-quote is higher. Estimates are calculated from public DeepSeek Flash price ranges and ASR rates and are **not a spending cap**—actual server billing may differ.
- **What stays local vs. what goes to the host model.** FFmpeg audio splitting, frame extraction, local change detection, temporary media caching, optional Windows-only WinRT OCR hints, and stored recaps are local. If configured, `SESSDATA` is stored locally and sent only to `api.bilibili.com`. Not everything runs offline: when usable captions are unavailable, audio chunks are sent to DeepSeek ASR, and transcripts, captured frames, video metadata, and sampled comments/danmaku are processed by the host model (DeepSeek Flash) under your signed-in DeepSeek account.

## Install

Requires DeepSeek Harness `^0.3.0-rc.2` with Node.js 24 or later. Developed and tested on Windows desktop Harness `0.3.0-rc.2`; automated tests and packaging checks run on Windows and Linux in CI. This is a community plugin—add it manually using one of the methods below.

### Published stable release (`v0.4.0`)

In DeepSeek Harness, open **Plugins → Add plugin** and paste:

```text
https://github.com/Ann5t/dsh-bili-recap/releases/download/v0.4.0/dsh-bili-recap-0.4.0.tgz
```

### Install from a local checkout

- **Local tarball:** run `npm pack --ignore-scripts` and install the generated `.tgz` file.
- **Source directory:** run `npm ci --ignore-scripts` and `npm run build`, then enter the repository's absolute path in **Plugins → Add plugin**.

### Setup and first run

1. Enable **Bili Recap** (**B站视频回顾**). Restart Harness after upgrading. If you installed from source, update the original directory rather than adding a second copy. Open **Bilibili video settings** (**B站视频设置**) in the plugin's settings page to confirm the running version and data directory.
2. Sign in to DeepSeek in Harness and check Flash access. Videos without usable captions fall back to DeepSeek ASR, which you can check in Harness's voice input settings. Try public videos without a Bilibili cookie first; add your browser's `SESSDATA` value in **Bilibili video settings** only when you need login-only uploads, higher quality, or account-accessible content.
3. Start a new chat and send `https://www.bilibili.com/video/BV1JHJD6fEU8`. On Windows x64, FFmpeg is downloaded automatically from [gyan.dev](https://www.gyan.dev/ffmpeg/builds/) and SHA-256 verified on first need. On macOS, Linux, or non-x64 systems, install FFmpeg on `PATH` or enter its executable path in **Bilibili video settings**.

For upgrade details, credential steps, and troubleshooting, see [docs/guide.md](docs/guide.md) (in Chinese).

## Deeper reading, history, and offline sharing

- **Original frames and in-chat quoting.** Click **查看完整图文 ↗** to open the **视频阅读** pane beside your chat (or expand inline when the right sidebar is unavailable). Click any frame to zoom, or follow timestamps back to Bilibili. Inside Harness's embedded reader, you can quote a section (**引用本节**), a specific frame with its timestamp URL (**引用画面**), or highlighted text (**引用选文**) directly into the chat input for follow-up questions.
- **Cross-session library.** Open **Bilibili videos** (**B站视频**) in the left sidebar to search past recaps by title, topic, creator, or BV ID, reopen one in the current chat, or clean up unused exploration frames. You can also mention a previously analyzed video in any new chat and the main agent will look up timestamped references from local history.
- **Standalone offline HTML vs. Markdown.** Each video version exports a self-contained `summary.html` and an editable `summary.md`. `summary.html` embeds all images as data URLs, omits usage and cost metrics, expands all sections automatically for printing, and **hides send-to-chat quote buttons when opened outside Harness**, so you can share that single file for offline viewing (opening Bilibili timestamps still requires network access). Keep `summary.md` together with its `images/` folder; editing Markdown manually does not update `summary.html` or the built-in reader.

## Scope and what still needs checking

- **Supported videos.** Only ordinary Bilibili uploads accessible to your public or signed-in session (BV/av links or IDs, `b23.tv` / `bili2233.cn` short links, and `?p=N` multi-part pages). Bangumi, movies, premieres, livestreams, articles, and interactive videos are unsupported, and paywalls, charge-exclusive gates, or preview-only streams are never bypassed.
- **Visual-only recaps (`仅据画面整理`).** Subtitles are used first, with DeepSeek ASR as fallback. Truly silent or audio-less videos are analyzed visually as normal. If audio download or transcription fails on a video that has speech, the plugin can still deliver a clearly labelled visual-only recap when screenshots are available; it is never cached as a complete audio-verified recap. Resend the link after fixing network or ASR issues to retry speech processing (new charges may apply).
- **Verify numbers, small text, and comments.** First-pass frame capture has resource controls, and local change detection plus Windows-only local OCR provide auxiliary clues only. There is no automatic error-correction or zero-misread guarantee—fleeting text, decimals, and charts can still be misread even across repeated looks. Sampled comments and danmaku add viewer context, not verified facts. Always check key conclusions against the linked timestamps.
- **Credentials.** `SESSDATA` is stored only in the local DSH credential store and sent only to `api.bilibili.com`, never to CDNs or logs. Never paste cookies, entire data directories, or signed media URLs into chats or issues.

## Development

```sh
npm ci --ignore-scripts
npm run build
npm run check
```

`npm run check` runs ESLint, Prettier checks, a syntax check on `client.js`, the full test suite, and the tarball pack check. Use `npm pack --ignore-scripts` to create a local `.tgz` package.

[Contributing](CONTRIBUTING.md) · [Glossary](GLOSSARY.md) · [Design decisions](docs/adr) · [Issues](https://github.com/Ann5t/dsh-bili-recap/issues)

---

Independent community project, unaffiliated with Bilibili or DeepSeek. Released under the [MIT License](LICENSE). Built with [bilibili-API-collect](https://github.com/SocialSisterYi/bilibili-API-collect), [marked](https://github.com/markedjs/marked), and [fflate](https://github.com/101arrowz/fflate).

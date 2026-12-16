# dsh-bili-recap

Paste a Bilibili link into DeepSeek Harness to get a short explanation in Chinese. Open the illustrated recap for screenshots, timestamps and links back to the video.

[中文](README.md) · [Release notes](CHANGELOG.md) · [Contributing](CONTRIBUTING.md)

## Example

In Chatchan’s [TextFold demo](https://www.bilibili.com/video/BV1JHJD6fEU8), a slider folds a paper into chapter cards. Skip to [00:35](https://www.bilibili.com/video/BV1JHJD6fEU8?t=35) to see the transition, or open the first section of the offline recap.

<img src="docs/preview-summary.png" alt="TextFold recap with the first section expanded" width="720">

## Install

In **Plugins → Add plugin**, paste the package URL.

```text
https://github.com/Ann5t/dsh-bili-recap/releases/download/v0.3.4/dsh-bili-recap-0.3.4.tgz
```

1. Enable version 0.3.4. Restart Harness after upgrading. For a source installation, update the original directory.
2. Sign in to DeepSeek and check Flash access. Enable DeepSeek ASR in voice input settings if captions are unavailable. Public videos can work without a Bilibili cookie.
3. Send the example link in a new chat. Windows x64 can download and verify FFmpeg automatically. On other platforms, install FFmpeg and put it on PATH or select the executable in settings.

Tested on Windows with DSH 0.3.0-rc.2. Requires DSH `^0.3.0-rc.2` with Node.js 24 or later.

**Costs.** A bare link starts a full analysis by default. Collapsing sections does not reduce the bill. Estimates above ¥1 require confirmation. The estimate is not a spending cap.

## Read, verify and share

Click **查看完整图文** to open the reader beside the chat. Quote a passage or screenshot to ask a follow-up. Find previous recaps under **B站视频**. Share the self-contained `summary.html` or edit `summary.md` alongside its images. Editing Markdown does not update the HTML.

If the recap says **仅据画面整理**, audio processing failed. You can still review screenshots and follow timestamps. Send the link again to retry audio processing. New charges may apply. Silent videos are handled separately.

Short clips, numbers and charts can be misread. Sampled comments and timed reactions provide context and may contain inaccurate claims. Check important details against the linked timestamps.

Only ordinary Bilibili uploads that you can access are supported. Audio preparation and frame extraction run locally. DeepSeek receives audio for transcription and text and images for analysis. Enter optional SESSDATA only in local settings. Never paste credentials into chats or issues.

[Setup and troubleshooting (Chinese)](docs/guide.md) · [Design decisions](docs/adr) · [MIT](LICENSE)

Independent community project, unaffiliated with Bilibili or DeepSeek.

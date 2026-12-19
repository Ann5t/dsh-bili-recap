# Bili Recap

Send a Bilibili link to **DeepSeek Harness** for a Chinese recap with screenshots and links back to the exact moments in the video.

[Install](#install) · [Example](#example) · [Upgrade](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#从旧版本升级) · [Guide](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md) · [Changelog](https://github.com/Ann5t/dsh-bili-recap/blob/main/CHANGELOG.md) · [中文](https://github.com/Ann5t/dsh-bili-recap/blob/main/README.md)

> **[00:10](https://www.bilibili.com/video/BV1JHJD6fEU8?t=10) · From a paper to chapter cards**
>
> Drag the slider to condense the paper into chapter cards. Expand a passage to compare it with the original.
>
> From Chatchan’s [TextFold demo](https://www.bilibili.com/video/BV1JHJD6fEU8) · [Full screenshot](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/preview-summary.png)

<a href="https://www.bilibili.com/video/BV1JHJD6fEU8?t=10"><img src="https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/docs/preview-frame.png" width="530" alt="The TextFold demo at 00:10 shows five reading depths. Select the image to jump to this moment in the video."></a>

## Install

> **The first npm release has not been verified.** Keep your current installation. Wait for confirmation in the [project changelog](https://github.com/Ann5t/dsh-bili-recap/blob/main/CHANGELOG.md) before installing by name.

**Sending just a link starts a full analysis.** DeepSeek processes captions or transcripts, screenshots, metadata and sampled comments. Without usable captions, audio may go to DeepSeek ASR. Your account is billed for usage. **Only estimates above ¥1 prompt for approval.** Actual charges may be higher. [Billing and data handling (中文)](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#费用确认与用量)

1. Sign in to DeepSeek in Harness and check that Flash is available. You need Harness `^0.3.0-rc.2` and Node.js 24 or later. The plugin downloads FFmpeg if needed on Windows x64. On other platforms, install FFmpeg on your `PATH` first.
2. Open **Plugins → Add plugin**, paste the stable 0.4.0 URL below, then choose **Install → Enable now**.

```text
https://github.com/Ann5t/dsh-bili-recap/releases/download/v0.4.0/dsh-bili-recap-0.4.0.tgz
```

For chapter search and the reader shown below, use the [0.4.1 preview tarball](https://github.com/Ann5t/dsh-bili-recap/releases/download/v0.4.1-preview.1/dsh-bili-recap-0.4.1-preview.1.tgz) in step 2. GitHub tarballs require manual updates.

**Updating from npm** · Once the project confirms the first npm release, install by name with `dsh-bili-recap`. Refresh the **Plugins** page or recheck versions on the **Bili Recap** details page. When Harness offers a compatible stable release, review the version and confirm the update.

**Installed from a URL, a .tgz file or a local folder?** Follow the [one-time migration steps](https://github.com/Ann5t/dsh-bili-recap/blob/main/docs/guide.md#从旧版本升级) before removing your old copy. Keep your local recaps.

### Try a public video

Start a new chat and send this link. No Bilibili account is needed. DeepSeek processes the video materials and bills your account. Only estimates above ¥1 prompt for approval.

```text
https://www.bilibili.com/video/BV1JHJD6fEU8
```

Look for a **recap card in the same chat**. Select a timestamp to revisit the video or **查看完整图文 ↗** to open the illustrated reader. The preview calls this **阅读图文**. For a narrower request, send a question with the link, such as “Show only the export settings and give me the timestamp.”

## Return to a recap

- **Ask a follow-up.** In the embedded reader, quote a section (**引用本节**), a frame (**引用画面**) or selected text (**引用选文**). Verify small labels, numbers and charts against the original video.
- **Find an earlier video.** Open **Bilibili videos** in the sidebar and search by title, creator or BV ID. On 0.4.0, select **在当前会话阅读 ↗**. The preview also supports part titles. Resending a link reuses a complete recap when the source version and requested coverage match.
- **Share offline.** Send just `summary.html` for a self-contained illustrated copy. To edit the text, keep `summary.md` next to its `images/` directory. Markdown edits stay separate from the reader and HTML.

Only regular uploads you can access are supported, including multi-part videos and short links. Series, livestreams and interactive videos are out of scope. **仅据画面整理** means speech could not be verified. Check the connection and speech service before resending the link. A retry may incur charges.

## Example

In the 0.4.1 preview, open **Bilibili videos** and search for “文献库”. In this TextFold recap, selecting the result takes you to **04:14**. Select **引用本节** to quote the section, then **去追问** to continue writing your question. You decide when to send it.

![The recap and quoted draft on the left, with the chapter at 04:14 and its screenshots on the right](https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/docs/reader-preview.png)

[GitHub tarballs](https://github.com/Ann5t/dsh-bili-recap/releases) are available for manual installation and rollback. Harness skips npm version checks for tarballs.

## Run from source

Run these commands in the repository root.

```sh
npm ci --ignore-scripts
npm run build
npm run check
```

Enter the absolute repository path in **Plugins → Add plugin**, or run `npm pack --ignore-scripts` and install the `.tgz` file named in its output. Use one installation method at a time. Restart Harness after upgrading and check the version in the plugin settings.

[Contributing](https://github.com/Ann5t/dsh-bili-recap/blob/main/CONTRIBUTING.md) · [Glossary](https://github.com/Ann5t/dsh-bili-recap/blob/main/GLOSSARY.md) · [Design decisions](https://github.com/Ann5t/dsh-bili-recap/tree/main/docs/adr) · [Issues](https://github.com/Ann5t/dsh-bili-recap/issues)

---

Independent community project, unaffiliated with Bilibili or DeepSeek. Released under the [MIT License](https://github.com/Ann5t/dsh-bili-recap/blob/main/LICENSE). Built with [bilibili-API-collect](https://github.com/SocialSisterYi/bilibili-API-collect), [marked](https://github.com/markedjs/marked), and [fflate](https://github.com/101arrowz/fflate).

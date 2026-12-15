# dsh-bili-recap

**A Bilibili video-recap plugin for DeepSeek Harness (DSH).** Send a Bilibili video link in chat (or say “summarize this video”); the plugin delegates to a fresh child agent and turns the video into a timestamped Markdown recap with visual evidence, plus a self-contained HTML copy for sharing.

By default, analysis finishes before the first explanation appears. Chat highlights one useful example. Open the full recap for chapters, images and timestamps. Expanding the saved recap costs nothing extra. The plugin asks for confirmation when the estimated additional cost exceeds CNY 1. Actual costs may vary.

![Summary HTML preview](docs/preview-summary.png)

> Independent community plugin, not affiliated with Bilibili or DeepSeek. Developed and verified against DSH **0.3.0-rc.2** on Windows Desktop.

## Features

- **Starts from a bare Bilibili link**: `bilibili.com/video/BV…`, `b23.tv/…` short links and `av` ids work; no slash command required.
- **Subtitles first**: tries Bilibili subtitle tracks; when none are available, uses DSH’s built-in `deepseek-asr` provider (DeepSeek `/v1/tools/asr`).
- **Context-safe orchestration**: the main agent only delegates; a child agent with its own context reads the transcript, selects frames, reviews images and writes the recap.
- **Demand-driven frames**: frames are captured only where they are needed for understanding or for making the recap illustrated. There is no default per-video frame cap.
- **One content source, two artifacts**: `summary.md` + `images/` for editing, and a single-file `summary.html` with embedded images for sharing.
- **Uses the current DeepSeek account**: no separate DeepSeek API key.
- **Optional Bilibili account**: paste the `SESSDATA` value in the plugin settings to access login-only videos, higher quality, or content your account can view. Skipping it keeps public access only.
- **Managed FFmpeg**: prefers a manual path or PATH installation; if absent, downloads a portable build into the DSH cache and verifies its SHA-256.
- **Polite to Bilibili**: serialized requests, default 1.5 s spacing, caching, cooldown on rate limiting; only the requested video is fetched, no batch crawling.

## Requirements

- DSH `^0.3.0-rc.2` (verified on `0.3.0-rc.2`), Node.js ≥ 24 (bundled with DSH).
- A signed-in DeepSeek account in DSH with `deepseek-flash` available. Videos without subtitles also need the built-in `deepseek-asr` provider to be configured.
- FFmpeg is optional: the plugin can download a Windows x64 build (~119 MB from gyan.dev, SHA-256 verified). Other platforms should provide FFmpeg on PATH or via the settings page.
- Optional Bilibili Cookie: the settings page has a single field — `SESSDATA` (required) — and you paste just its cookie value. `bili_jct` and other cookies are not needed.

## Install

In DSH, open **Plugins → Add plugin** and paste the prebuilt release tarball:

```text
https://github.com/Ann5t/dsh-bili-recap/releases/download/v0.3.2/dsh-bili-recap-0.3.2.tgz
```

Enable the plugin and confirm that version 0.3.2 is running. Restart Harness after upgrading. For a source installation, update the existing directory to avoid a duplicate plugin.

1. Sign in to DeepSeek and check that Flash is available. For videos without subtitles, enable voice input and configure DeepSeek ASR. For public videos, leave the Bilibili cookie blank initially. Keep any SESSDATA value private.
2. On Windows x64, leave the FFmpeg path empty for automatic download and verification. To use your own installation, save the full executable path before your first video, then reopen settings to check the detected version. Clear and save to restore automatic detection.
3. Send the [sample video URL](https://www.bilibili.com/video/BV1JHJD6fEU8) in a new chat. Model charges may apply. Open the chapters and check the images in the offline HTML. Sending the same link again should reuse a complete recap if the source is unchanged.

If saving the path gave ENOENT on an older version, upgrade and save again. If detection fails, verify that the path points to an executable file. For transcription failures, check voice input and DeepSeek authorization.

## Use

Send a Bilibili URL for a short answer in chat. Open the side reader to expand chapters, enlarge frames or quote text into your draft. Frame references provide source locations. Find previous notes under Bilibili videos. Print the standalone HTML to expand chapters. The planning tool asks before proceeding when the estimated additional cost exceeds CNY 1. Estimates use prior usage or extrapolate from a short sample and can understate actual charges.

## Output

Versioned output lives in `work/<BV>-p<page>/versions/<cid>-<durationMs>/`. Original legacy files remain intact. The source key cannot detect replacements with unchanged CID and duration. Usage estimates cover available task events only. Image input is included in model usage. Build client.js with `npm run build` after changing ui/.

## Settings

The plugin settings page contains:

- **Bilibili account (optional)**: short instructions for finding the `SESSDATA` value on first use. The page has a single masked field, with a note explaining its role: `SESSDATA` is the login-session credential used to read login-only content as your account. Paste just its cookie value (no `SESSDATA=` name or semicolon needed, and no need to copy a whole Cookie header). `bili_jct` is Bilibili's anti-CSRF token for write actions such as liking or commenting; this read-only plugin does not need it and does not expose a field for it. The plugin assembles and normalizes the Cookie on save. It is stored as a DSH credential record (`dsh-bili-recap/cookie`), never in the plugin config or logs. You may skip it; public access is still available. No QR login.
- **FFmpeg runtime**: detected version/path/source; recheck; manual path; managed download with progress. Managed binary path: `<DSH_HOME>/cache/dsh-bili-recap/bin/ffmpeg.exe`.
- **Output and data**: shows the local data directory.

## Limitations and privacy

- v0.1 handles ordinary Bilibili video posts only. It never bypasses payment, DRM, membership or permission controls. Anime/PGC, paid courses, live replays, premieres and interactive videos are rejected or unsupported. Charge-exclusive videos without viewing entitlement are rejected instead of being summarized from a preview.
- Anonymous Bilibili requests often return no subtitle body. Those videos use DeepSeek ASR; timestamps are per ~60 s chunk, not per sentence. ASR may mishear homophones and proper nouns.
- Frames are selected by the child agent without a default total cap; token usage for images therefore depends on the video.
- Audio chunks and frames are sent to the configured DeepSeek model through the current DSH account. The Bilibili Cookie is only sent to `api.bilibili.com`, never to CDNs.
- The Windows x64 auto-download is the only managed runtime. FFmpeg is third-party software under its own license; this repository does not redistribute it.
- Bilibili APIs are community-reverse-engineered and may change; updates may be needed.

## Development

```powershell
npm install --ignore-scripts
npm test
```

`npm test` uses Node’s built-in test runner. `docs/adr/` contains architecture decisions; `CONTRIBUTING.md` has contribution notes.

## License

[MIT](LICENSE). Runtime dependencies: marked (MIT) and fflate (MIT). Bilibili API research references the community-maintained bilibili-API-collect project.

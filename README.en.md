# dsh-bili-recap

**A Bilibili video-recap plugin for DeepSeek Harness (DSH).** Send a Bilibili video link in chat (or say “summarize this video”); the plugin delegates to a fresh child agent and turns the video into a timestamped Markdown recap with visual evidence, plus a self-contained HTML copy for sharing.

![Summary HTML preview](docs/preview-summary.png)

> Independent community plugin, not affiliated with Bilibili or DeepSeek. Developed and verified against DSH **0.3.0-rc.2** on Windows Desktop.

## Features

- **Starts from a bare Bilibili link**: `bilibili.com/video/BV…`, `b23.tv/…` short links and `av` ids work; no slash command required.
- **Subtitles first**: tries Bilibili subtitle tracks; when none are available, uses DSH’s built-in `deepseek-asr` provider (DeepSeek `/v1/tools/asr`).
- **Context-safe orchestration**: the main agent only delegates; a child agent with its own context reads the transcript, selects frames, reviews images and writes the recap.
- **Demand-driven frames**: frames are captured only where they are needed for understanding or for making the recap illustrated. There is no default per-video frame cap.
- **One content source, two artifacts**: `summary.md` + `images/` for editing, and a single-file `summary.html` with embedded images for sharing.
- **Uses the current DeepSeek account**: no separate DeepSeek API key.
- **Optional Bilibili account**: paste the `SESSDATA` and `bili_jct` values in the sidebar settings page to access login-only videos, higher quality, or content your account can view. Skipping it keeps public access only.
- **Managed FFmpeg**: prefers a manual path or PATH installation; if absent, downloads a portable build into the DSH cache and verifies its SHA-256.
- **Polite to Bilibili**: serialized requests, default 1.5 s spacing, caching, cooldown on rate limiting; only the requested video is fetched, no batch crawling.

## Requirements

- DSH `^0.3.0-rc.2` (verified on `0.3.0-rc.2`), Node.js ≥ 24 (bundled with DSH).
- A signed-in DeepSeek account in DSH with `deepseek-flash` available. Videos without subtitles also need the built-in `deepseek-asr` provider to be configured.
- FFmpeg is optional: the plugin can download a Windows x64 build (~119 MB from gyan.dev, SHA-256 verified). Other platforms should provide FFmpeg on PATH or via the settings page.
- Optional Bilibili Cookie: the settings page has two fields — `SESSDATA` (required) and `bili_jct` (optional) — and you paste just each cookie's value.

## Install

In DSH, open **Plugins → Add plugin** and paste the prebuilt release tarball:

```text
https://github.com/Ann5t/dsh-bili-recap/releases/download/v0.1.4/dsh-bili-recap-0.1.4.tgz
```

Or install from the repository/local directory with plugin manager / Add plugin. Then open **Bilibili video settings** in the left sidebar to optionally configure your Bilibili Cookie and review the FFmpeg runtime.

## Use

Send e.g.:

```text
https://www.bilibili.com/video/BV1GJ411x7h7
```

or ask with extra focus: “summarize this video, especially its structure and visuals.” The main agent delegates to a `bili-recap` child agent, which calls `bili_recap_prepare`, `bili_recap_read_transcript`, `bili_recap_capture_frames` when useful, and `bili_recap_save_summary`. The reply contains the recap and the absolute paths of both artifacts.

## Output

Default data location: `<DSH_HOME>/data/dsh-bili-recap/work/<BV>-p<N>/`.

- `summary.md` — editable source of truth; contains a title/meta block and the four default sections: one-line conclusion, chapter points with `[mm:ss]` links, visual verification record, uncertainties/coverage gaps.
- `summary.html` — generated from the same Markdown; inline CSS, images embedded as data URLs, offline-readable, no scripts.
- `chatMarkdown` — returned by the save tool along with the files. Local image links are rewritten to absolute paths because DSH chat resolves images relative to the session workspace, not relative to `summary.md`. Use this verbatim in chat; never paste the `images/...` links there or the chat shows “image preview unavailable”.
- `transcript.txt` / `transcript.json` — the complete transcript and structured lines. They stay local and out of the main conversation.
- `images/` and `frames.json` — captured frames and their timestamp/purpose records.

## Settings

The sidebar page **Bilibili video settings** contains:

- **Bilibili account (optional)**: short instructions for finding the values on first use. The page has two masked fields, each with a note explaining its role. `SESSDATA` is the login-session credential (required): the plugin uses it to read login-only content as your account. `bili_jct` is the anti-CSRF token Bilibili uses for write actions such as liking or commenting; this plugin only reads videos, never uses it for writes, and you can leave it blank. Paste just each cookie's value (no cookie name or semicolon needed, and no need to copy a whole Cookie header). The plugin assembles and normalizes the Cookie on save. It is stored as a DSH credential record (`dsh-bili-recap/cookie`), never in the plugin config or logs. You may skip it; public access is still available. No QR login.
- **FFmpeg runtime**: detected version/path/source; recheck; manual path; managed download with progress. Managed binary path: `<DSH_HOME>/cache/dsh-bili-recap/bin/ffmpeg.exe`.
- **Output and data**: shows the local data directory.

## Limitations and privacy

- v0.1 handles ordinary Bilibili video posts only. It never bypasses payment, DRM, membership or permission controls. Anime/PGC, paid courses, live replays, premieres and interactive videos are rejected or unsupported. Charge-exclusive videos without viewing entitlement are rejected instead of being summarized from a preview.
- Anonymous Bilibili requests often return no subtitle body. Those videos use DeepSeek ASR; timestamps are per ~60 s chunk, not per sentence. ASR may mishear homophones and proper nouns.
- Frames are selected by the child agent without a default total cap; token usage for images therefore depends on the video.
- Audio chunks and frames are sent to the configured DeepSeek model through the current DSH account. The Bilibili Cookie is only sent to `api.bilibili.com`, never to CDNs.
- The Windows x64 auto-download is the only managed runtime in v0.1. FFmpeg is third-party software under its own license; this repository does not redistribute it.
- Bilibili APIs are community-reverse-engineered and may change; updates may be needed.

## Development

```powershell
npm install --ignore-scripts
npm test
```

`npm test` uses Node’s built-in test runner. `docs/adr/` contains architecture decisions; `CONTRIBUTING.md` has contribution notes.

## License

[MIT](LICENSE). Runtime dependencies: marked (MIT) and fflate (MIT). Bilibili API research references the community-maintained bilibili-API-collect project.

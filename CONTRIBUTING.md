# Contributing

Thanks for taking a look at **dsh-bili-recap**.

## Requirements

- Node.js `>=24`
- DeepSeek Harness `^0.3.0-rc.2`

Use Node.js 24 to match the Windows and Linux CI jobs. The desktop app bundles its own Node.js runtime.

## Local workflow

```sh
npm ci --ignore-scripts
npm run build
npm run check
```

What these commands do:

- `npm run build` bundles `ui/client.js`, `ui/reader.tsx`, and `ui/recap-turn.js` into the committed `client.js` using `ui/build.mjs` (esbuild). Host modules (`index.js` and `src/*.js`) run directly as ESM without a build step.
- `npm run check` runs ESLint, Prettier, `node --check client.js`, the full Node test suite and the package file check. Check the test runner's pass, failure and skip counts.
- `npm run format` reformats JS/TSX source files with Prettier.
- After editing files in `ui/`, run `npm run build` and commit both the source edits and the regenerated `client.js` (CI verifies `git diff --exit-code client.js`).

### Prepare an npm release

Use a fresh checkout of the reviewed commit with Node.js 24 and npm 11. Keep `dsh-bili-recap` as the registry name. Harness checks packages installed by registry name. A GitHub tarball URL stays a manual installation.

1. Check the version in `package.json` and `package-lock.json`. If it needs to change, run `npm version <version> --no-git-tag-version`. Review the changelog, both READMEs and the migration steps in the guide. Keep the bare npm name as the install example. Check package ownership and the intended registry account.
2. Run the local workflow above. Check `git diff --exit-code client.js`, then run `npm run pack:npm`. It checks the file list, version, bundle declaration and digest and writes the archive to `dist/`. Use that same file for all remaining steps.
3. Smoke-test the archive in a fresh consumer as described below. In an isolated Harness profile, switch an old tarball installation to a registry installation. Check an old recap, the version panel, a cancelled update, a confirmed update and a restart. Keep test versions on a private test registry.
4. From an authenticated npm CLI, use the exact filename printed in step 2. For a stable release, run `npm publish ./dist/<filename> --access public --ignore-scripts --dry-run`. Confirm that npm selects `latest` by default. Do not force that tag over a newer stable release. For a prerelease, add `--tag next`. Review the name, version, registry and contents. If authorized, rerun the same command without `--dry-run`. Never put tokens or one-time codes in repository files or command arguments.
5. Run `npm run verify:npm` with the original archive still in `dist/`. It reads the public registry without credentials and checks metadata, the intended tag, integrity and downloaded bytes. If npm still serves `0.0.0-stage` or the verified tarball URL returns HTTP 404, the verifier waits 15 seconds between checks, up to 20 retries per condition. A download that times out after two minutes gets one retry. If verification fails, check the registry and rerun verification without republishing. A published name and version cannot be reused.
6. Install by name in an empty Harness profile from the public registry. Check that the component is running, compare both version labels and recheck updates. On upgrades, reopen a saved recap. See [installation troubleshooting](SUPPORT.md) if Harness still loads an old local path.

Normal pushes run CI only. npm and GitHub Releases have separate publication steps.

### Tarball smoke test

CI verifies installation in a clean directory. To produce the same archive locally, run

```sh
npm run pack:npm
```

Install the generated `.tgz` into a fresh temporary directory with `scripts/check-install.mjs` and run `node check-install.mjs`. On a clean `DSH_HOME`, it verifies that the package activates cleanly, registers 7 model tools and 9 HTTP routes, and serves clean initial state and an empty library.

### Testing inside DeepSeek Harness

Use a separate test profile. Install either the checkout directory or the generated `.tgz` through the plugin manager. When testing a tarball, start Harness **outside this checkout**. Starting it inside the package can load the local code even when the manager lists the installed tarball. Restart after an upgrade and compare the version in the manager with the version at the bottom of the settings page before testing.

Check the public-video path with no Bilibili cookie, then try an invalid FFmpeg path and clear it. Verify that the library is empty on a new profile and that a previous recap reopens after an upgrade. A live analysis sends material to DeepSeek and may incur charges.

## Repository layout

- `index.js`: Host entrypoint (registers the `bili-recap` skill, pre-step auto-trigger, session accounting, delivery guard, 7 tools, and 9 HTTP routes).
- `src/`: Host logic (Bilibili client & polite queue, recap engine, `MediaPool`, ASR/WAV handling, local change scanning & Windows-only WinRT OCR hints, numeric measurement hints, audience sampling, library/validation/composition, reader/Markdown/HTML export, billing/timing/session guards, FFmpeg runtime, settings/work storage).
- `ui/`: Browser client sources (`ui/client.js`, `ui/reader.tsx`, `ui/recap-turn.js`) and `ui/build.mjs`.
- `locale/`: Plugin display metadata (`zh.json`, `en.json`).
- `scripts/`: `check-pack.mjs` (tarball file whitelist; blocks experimental files such as `src/risk.js` and `src/verification.js`) and `check-install.mjs` (clean consumer smoke test).
- `test/`: Node built-in test runner suites (`test/**/*.test.mjs`).
- `docs/adr/`: Historical architecture decision records. Older ADRs are kept as historical context rather than rewritten; verify against current source code and the running DSH version when they diverge.

## Design rules that matter

- **Credential isolation:** Send the Bilibili Cookie (`SESSDATA`) only to `api.bilibili.com` on the first hop. Never send it to CDN or subtitle hosts, never log it, and never store it in plaintext `settings.json`.
- **Context boundary:** Keep full transcripts and raw frames out of the main agent. The main agent handles planning/confirmation (`bili_recap_plan`) and local history lookups (`bili_recap_history`); the child subagent reads transcripts, inspects frames, and writes the structured summary.
- **Bounded first-pass capture:** Keep first-pass visual capture within the duration-scaled `initialFrames` allowance (plus supplemental change checkpoints) and the 3-scan `bili_recap_changes` limit, while allowing targeted `question` follow-ups (up to 4 frames per batch) when unresolved evidence affects the conclusion.
- **Shared structured data & export boundaries:** Generate `summary.md`, level files, embedded reader views, and standalone `summary.html` from structured `book.json` data. Keep usage/cost metrics out of shared offline `summary.html`, and hide send-to-chat quote controls when HTML is opened standalone. See [regression checks](docs/guide.md#回归检查).
- **Strict cost confirmation:** Prefer native `userQuestions` when available and fall back to in-chat confirmation when unavailable; skipping or cancelling must never authorize, and a higher re-quote or video version change must invalidate lower-quote approval.
- **Polite Bilibili access:** Keep outbound Bilibili requests serialized, spaced (`PoliteQueue`), cached, and cooled down on rate limits or risk responses.
- **Respect access boundaries:** Never bypass paywalls, DRM, or account restrictions, and never summarize preview-only or truncated streams as full videos.

## Before opening an issue

- For install or update problems, start with [安装与更新排查](SUPPORT.md).
- Run `npm test` and include the failing test output or error message.
- For Bilibili API or audio failures, include the endpoint or `audioFailure` stage and error code from `transcript.json`—never paste your Cookie, `SESSDATA`, signed media URLs, or your entire local data directory.
- State the plugin version (shown at the bottom of **B站视频设置** / **Bilibili video settings**), DSH version, and OS.

## Pull requests

Small, focused PRs are easiest to review. Please include unit tests for pure logic (URL parsing, subtitle selection, WAV handling, billing/confirmation, media pooling, validation, export, trigger/recovery rules) and a concise verification note for any change touching DSH tools, UI slots, or live Bilibili requests.

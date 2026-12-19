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

### Automatic npm releases

A push to `main` in `Ann5t/dsh-bili-recap` starts the [release workflow](.github/workflows/ci.yml). Pull requests and other branches run tests only. **Run workflow** rehearses version selection and both builds without publishing. GitHub Releases are separate.

1. Describe user-visible changes under `## 未发布` at the top of [CHANGELOG.md](CHANGELOG.md). Run `npm run release:plan` to compare the files npm ships and the plugin metadata against the latest stable package. This command only reports the decision.
2. Run `npm run release:prepare` before committing a plugin change to keep the checkout at the published version. It updates `package.json`, both lockfile version fields and the changelog heading. Review these changes and run the local checks above. A higher stable version set deliberately takes precedence. Keep prereleases off `main`.
3. If a runtime change reaches `main` without a version bump, CI prepares the next patch from npm in the runner checkout. CI never pushes a commit back to the repository. Documentation, tests and development tools alone leave the version unchanged. Use [npm](https://www.npmjs.com/package/dsh-bili-recap) to check the installed release line.
4. Windows and Ubuntu rebuild the committed client, run all checks and install the tarball in clean directories. Both archives must match the planned SHA-512 and each other. The publish job checks that the commit still heads `main` and the registry has not advanced. It publishes the tested file as a public stable release with provenance.
5. A separate job checks the public tag, metadata and downloaded bytes, then installs by name and loads the plugin. In Harness, refresh **插件** and recheck **版本**. Confirm the component is running and reopen a saved recap. See [安装与更新排查](SUPPORT.md) for migration problems.

#### If publishing stops

- In [Actions](https://github.com/Ann5t/dsh-bili-recap/actions/workflows/ci.yml), inspect the failed job. For a network failure, rerun failed jobs on the same push. If the version already exists, the workflow verifies the existing bytes. A new head supersedes an older queued upload.
- A different digest, unexpected owner repository or changed `latest` needs investigation. Compare the package and workflow artifacts before proceeding. Never overwrite a version or force a tag backward. After a registry change, rerun the full workflow on the current `main` push.
- To verify a downloaded artifact locally, check out the corresponding commit, run `npm ci --ignore-scripts`, copy the tested archive into `dist/`, then run `npm run verify:npm`. If CI assigned the patch, first run `npm run release:plan -- --stage <version>` in a disposable checkout to reproduce the release files. A pending registry entry or tarball HTTP 404 is retried up to 20 times at 15-second intervals. A download timeout gets one retry.
- For an authentication error, check the [npm trusted publisher](https://docs.npmjs.com/trusted-publishers/) for `dsh-bili-recap`. It must match `Ann5t/dsh-bili-recap`, workflow file `ci.yml` and environment `npm-production`, with permission for direct publishing. Restrict this environment to the `main` branch. Only the publish job needs `id-token: write`. Keep personal tokens out of CI.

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
- `scripts/`: `check-pack.mjs` (tarball file whitelist; blocks experimental files such as `src/risk.js` and `src/verification.js`), `check-install.mjs` (clean consumer smoke test), `plan-npm.mjs` (release decision and version preparation) and `verify-npm.mjs` (public package verification).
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

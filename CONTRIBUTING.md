# Contributing

Thanks for taking a look at **dsh-bili-recap**.

## Before opening an issue

- Run `npm test` and include the failing test or error text.
- For Bilibili API failures, include the endpoint and response code (never include your Cookie or `SESSDATA`).
- Say which DSH version and OS you use. The plugin is developed against DSH `0.3.0-rc.2` on Windows.

## Development

```powershell
npm install --ignore-scripts
npm test
```

The Host code is zero-build ESM (`index.js` and `src/`). The browser-side `client.js` is a hand-written module for DSH’s `window.__ModuleLoader__` and uses `React.createElement`; there is no bundler.

The plugin is installed into the active DSH profile with the DSH plugin manager. After changing Host files in a linked local checkout, recompose the plugin row (`plugin_manager` `set_plugin` with its entry id, or restart DSH) before testing. Protocol facts and runtime API notes are recorded in `docs/adr/` and in code comments; prefer the running DSH version over assumptions from elsewhere.

## Design rules that matter

- Do not send the Bilibili Cookie to any CDN or subtitle host; it belongs to `api.bilibili.com` only.
- Do not dump full transcripts or every frame into the main agent. The child agent is the only reader.
- Do not add a fixed per-video frame cap; if a safety limit is ever needed it must be explicit and user-driven.
- Keep summary artifacts derived from one Markdown source. Never make hand-maintained HTML the source of truth.
- Treat Bilibili requests as polite clients: serialized, spaced, cached, and cooled down on rate limiting/full risk responses.
- Do not weaken access boundaries to make a video work.

## Pull requests

Small, focused PRs are easiest to review. Please include tests for pure logic (URL parsing, subtitle selection, WAV handling, export, trigger rules) and a short verification note for anything that touches DSH tools, UI slots, or live Bilibili requests.

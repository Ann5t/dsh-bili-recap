(() => {
  // ui/recap-turn.js
  function recapForTurn(snapshot, turn) {
    if (!turn?.end) return "";
    const closing = turn.data?.get?.("turn-tail")?.closing;
    const text = (closing?.blocks || []).filter((b) => b.kind === "text").map((b) => b.text).join("\n");
    const token = "(BV[a-zA-Z0-9]{10}-p\\d+__\\d+-\\d+)\\s+(L[1-5])(?:\\s+(cached))?";
    const fence = new RegExp("^```bili-recap\\s+" + token + "\\s*```", "m");
    if (fence.test(text)) return "";
    const found = /* @__PURE__ */ new Set();
    for (const key of snapshot?.locations?.getTurn?.(turn.turn) || []) {
      const node = snapshot.nodes.get(key);
      if (!["context", "turn-trigger"].includes(node?.kind)) continue;
      const { source, content } = node.data;
      if (source?.kind !== "subagent-settled" || source.stopReason !== "completed") continue;
      for (const block of content || []) {
        const m = block.type === "text" && block.text?.match(fence);
        if (m) found.add(m[1] + " " + m[2] + (m[3] ? " cached" : ""));
      }
    }
    if (found.size) return found.size === 1 ? [...found][0] : "";
    const raw = text.trim().match(new RegExp("^" + token + "[ \\t]*(?:\\r?\\n|$)"));
    if (!raw || !text.includes("summary.html")) return "";
    const [base, version] = raw[1].split("__");
    return text.includes("/" + base + "/versions/" + version + "/summary.html") ? raw[1] + " " + raw[2] + (raw[3] ? " cached" : "") : "";
  }

  // ui/recap.css
  var recap_default = ".br-ui {\n  --ink: var(--dsw-alias-label-primary, #18202d);\n  --muted: color-mix(in srgb, var(--dsw-alias-label-secondary, #707783) 88%, var(--ink));\n  --sheet: var(--dsw-alias-bg-base, #fff);\n  --line: var(--dsw-alias-border-l2, #e2e6ec);\n  --soft: color-mix(in srgb, var(--ink) 5%, var(--sheet));\n  --blue: color-mix(in srgb, #4077fc 72%, var(--ink));\n  --wash: color-mix(in srgb, var(--blue) 10%, var(--sheet));\n  color: var(--ink);\n  box-sizing: border-box;\n  font: inherit;\n  line-height: 1.6;\n  text-align: left;\n  overflow-wrap: anywhere;\n  container-type: inline-size;\n  min-width: 0;\n  width: 100%;\n}\n.br-ui *,\n.br-ui *::before,\n.br-ui *::after {\n  box-sizing: border-box;\n}\n.br-ui ::selection {\n  color: var(--ink);\n  background: color-mix(in srgb, var(--blue) 20%, var(--sheet));\n}\n.br-ui button:where(:not(.bili-recap-btn)),\n.br-ui a.br-link {\n  color: inherit;\n  font: inherit;\n  min-width: 0;\n  cursor: pointer;\n  padding: 0;\n  border: 0;\n  background: none;\n  margin: 0;\n  text-decoration: none;\n  text-align: inherit;\n}\n.br-ui button:disabled {\n  opacity: 0.55;\n  cursor: default;\n}\n.br-ui :is(button, a, textarea, summary):focus-visible {\n  outline: 2px solid var(--blue);\n  outline-offset: 2px;\n}\n.br-ui svg {\n  display: block;\n  flex-shrink: 0;\n}\n.br-ui :is(.br-link, .br-main, .br-square),\n.br-ui a.br-link {\n  display: inline-flex;\n  justify-content: center;\n  align-items: center;\n  gap: 6px;\n  font-size: 13px;\n  line-height: 1.45;\n  font-weight: 500;\n  border-radius: 8px;\n  min-height: 34px;\n  padding: 6px 10px;\n}\n.br-ui .br-square {\n  width: 34px;\n  flex-shrink: 0;\n  color: var(--muted);\n  padding: 0;\n}\n.br-ui :is(.br-square, .br-link):hover,\n.br-ui a.br-link:hover {\n  background: var(--soft);\n  color: var(--ink);\n}\n.br-ui .br-main {\n  color: var(--sheet);\n  background: var(--ink);\n  padding-inline: 14px;\n  font-weight: 600;\n}\n.br-ui .br-main:hover {\n  background: color-mix(in srgb, var(--ink) 84%, var(--sheet));\n}\n.br-ui .br-main:active {\n  transform: translateY(1px);\n}\n.br-ui .br-message,\n.br-ui.br-message {\n  font-size: 14px;\n  color: var(--muted);\n  padding: 14px;\n}\n.br-ui .br-meta,\n.br-ui .br-charge {\n  font-size: 12.5px;\n  line-height: 1.6;\n  color: var(--muted);\n  font-weight: 400;\n}\n.br-ui .br-still {\n  display: block;\n  position: relative;\n  flex: none;\n  align-self: start;\n  width: var(--still-width, 146px);\n  aspect-ratio: 16/9;\n  margin: 0;\n  border-radius: 9px;\n  overflow: hidden;\n  background: var(--soft);\n  color: var(--muted);\n}\n.br-ui .br-still > img {\n  display: block;\n  box-shadow: inset 0 0 0 1px var(--line);\n  margin: 0;\n  width: 100%;\n  height: 100%;\n  object-fit: cover;\n  border: 0;\n  border-radius: 0;\n}\n.br-no-still > svg {\n  position: absolute;\n  inset: 0;\n  margin: auto;\n  opacity: 0.6;\n}\n.br-ui .br-still > span {\n  position: absolute;\n  bottom: 5px;\n  right: 5px;\n  padding: 1px 5px;\n  font-size: 11px;\n  line-height: 17px;\n  font-weight: 550;\n  border-radius: 4px;\n  background: rgb(12 15 22 / 78%);\n  color: #fff;\n  font-variant-numeric: tabular-nums;\n}\n.br-ui .br-copyline {\n  display: flex;\n  flex-direction: column;\n  align-items: start;\n  gap: 5px;\n  flex: 1;\n  min-width: 0;\n}\n.br-ui .br-copyline > strong {\n  display: block;\n  font-weight: 600;\n  font-size: 16px;\n  color: var(--ink);\n  line-height: 1.5;\n  overflow-wrap: anywhere;\n  max-width: 100%;\n}\n.br-ui .br-head,\n.br-ui .br-entry {\n  display: flex;\n  width: 100%;\n  align-items: center;\n  gap: 16px;\n  line-height: 1.5;\n  text-align: left;\n}\n.br-ui button:is(.br-head, .br-entry):hover strong {\n  color: var(--blue);\n}\n.br-ui .br-recap {\n  border: 1px solid var(--line);\n  padding: 18px;\n  border-radius: 14px;\n  background: var(--sheet);\n  margin: 8px 0 10px;\n}\n.br-ui .br-head {\n  border-radius: 7px;\n}\n.br-ui .br-head strong {\n  font-size: 17px;\n  text-wrap: balance;\n}\n.br-ui p.br-brief {\n  font-size: 14.5px;\n  line-height: 1.85;\n  white-space: pre-line;\n  margin: 14px 0 16px;\n  color: var(--ink);\n}\n.br-ui .br-actions {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 8px;\n}\n.br-ui .br-charge {\n  margin: 0 0 0 auto;\n  max-width: 100%;\n  font-variant-numeric: tabular-nums;\n}\n.br-ui .br-charge summary {\n  cursor: pointer;\n  padding: 5px 0;\n}\n.br-ui .br-charge[open] {\n  flex-basis: 100%;\n  padding-top: 5px;\n  border-top: 1px solid var(--line);\n}\n.br-ui .br-charge[open] > div {\n  padding: 4px 0;\n}\n.br-ui.br-library {\n  max-width: 860px;\n  margin: 0 auto;\n  position: relative;\n  padding-top: 6px;\n  --still-width: 158px;\n  /* The host animates the departing reader's width. Do not let native scroll\n     anchoring move the restored list while titles wrap during the transition. */\n  overflow-anchor: none;\n}\n.bili-recap-page:has(.br-library) {\n  scroll-padding-top: 68px;\n}\n.br-library-head {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 12px;\n  margin-bottom: 18px;\n}\n.br-library-head h1 {\n  font-size: 21px;\n  line-height: 1.45;\n  font-weight: 600;\n  margin: 0;\n}\n.br-ui .br-account-toggle {\n  margin-left: auto;\n}\n.br-library .br-account {\n  margin: 0 0 18px;\n  max-width: none;\n}\n.br-search-bar {\n  position: sticky;\n  z-index: 4;\n  top: 0;\n  background: var(--sheet);\n  padding: 10px 0;\n  margin: -10px 0;\n}\n.br-search {\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  border: 1px solid var(--line);\n  background: var(--sheet);\n  border-radius: 10px;\n  color: var(--muted);\n  padding: 0 4px 0 13px;\n}\n.br-search:focus-within {\n  border-color: var(--blue);\n  box-shadow: 0 0 0 2px var(--wash);\n}\n.br-search input {\n  padding: 0;\n  min-width: 0;\n  flex: 1;\n  background: none;\n  color: var(--ink);\n  caret-color: var(--blue);\n  font: inherit;\n  font-size: 14px;\n  border: 0;\n  height: 40px;\n  outline: none;\n}\n.br-search input::-webkit-search-cancel-button {\n  display: none;\n}\n.br-search input::placeholder {\n  color: var(--muted);\n  opacity: 1;\n}\n.br-list {\n  margin: 10px 0;\n  padding: 0;\n  list-style: none;\n}\n.br-row {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) auto;\n  align-items: start;\n  position: relative;\n  gap: 6px;\n}\n.br-row + .br-row {\n  border-top: 1px solid var(--line);\n}\n.br-ui .br-entry {\n  padding: 19px 0;\n  align-items: flex-start;\n  border-radius: 6px;\n}\n.br-entry .br-meta {\n  max-width: 100%;\n}\n.br-owner {\n  display: inline-block;\n  max-width: min(22em, 100%);\n  vertical-align: top;\n  overflow: hidden;\n  white-space: nowrap;\n  text-overflow: ellipsis;\n}\n.br-options {\n  margin-top: 14px;\n  position: relative;\n}\n.br-details {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  padding: 9px;\n  border-radius: 10px;\n  background: var(--sheet);\n  position: absolute;\n  right: 0;\n  top: 100%;\n  width: max-content;\n  max-width: 210px;\n  box-shadow: 0 5px 24px #0002;\n  z-index: 3;\n}\n.br-details span {\n  color: var(--muted);\n  padding: 3px 7px;\n  font-size: 12px;\n}\n.br-details button {\n  padding: 6px 8px;\n  border-radius: 6px;\n}\n.br-details button:hover {\n  background: var(--soft);\n}\n.br-caption {\n  font-size: 13px;\n  line-height: 1.65;\n  color: var(--muted);\n  display: -webkit-box;\n  -webkit-line-clamp: 2;\n  -webkit-box-orient: vertical;\n  max-width: 100%;\n  overflow: hidden;\n}\n.br-ui mark {\n  background: var(--wash);\n  color: var(--blue);\n  font-weight: 600;\n}\n.br-ui .br-hit {\n  display: block;\n  font-size: 14px;\n  line-height: 1.65;\n  color: var(--ink);\n}\n.br-hit time {\n  display: inline-block;\n  font-variant-numeric: tabular-nums;\n  font-weight: 600;\n  margin-right: 8px;\n  color: var(--blue);\n}\n.br-matches {\n  grid-column: 1/-1;\n  padding-left: calc(var(--still-width) + 16px);\n  padding-bottom: 12px;\n  margin-top: -15px;\n}\n.br-row:has(.br-matches) .br-entry {\n  padding-left: calc(var(--still-width) + 16px);\n}\n.br-row:has(.br-matches) .br-still {\n  position: absolute;\n  left: 0;\n}\n.br-matches .br-hit {\n  padding: 6px 0;\n  text-align: left;\n}\n.br-matches .br-hit:hover {\n  text-decoration: underline;\n  text-underline-offset: 3px;\n}\n.br-empty {\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  text-align: center;\n  margin: clamp(34px, 12vh, 124px) auto 0;\n  gap: 12px;\n  max-width: 390px;\n  font-size: 14px;\n}\n.br-empty > svg {\n  color: var(--blue);\n}\n.br-empty h2 {\n  margin: 4px 0 0;\n  font-weight: 600;\n  font-size: 19px;\n  line-height: 1.5;\n}\n.br-empty p {\n  margin: 0;\n  text-wrap: pretty;\n}\n.br-empty p + p {\n  font-size: 13px;\n  color: var(--muted);\n}\n.br-empty .br-main {\n  margin-top: 6px;\n}\n.br-reader {\n  display: flex;\n  flex-direction: column;\n  height: 76vh;\n  min-height: 0;\n  position: relative;\n  overflow: hidden;\n}\n.br-full {\n  height: 100%;\n}\n.br-bar {\n  padding: 2px 10px;\n  display: flex;\n  flex-shrink: 0;\n  justify-content: space-between;\n  align-items: center;\n  color: var(--muted);\n  background: var(--sheet);\n  border-bottom: 1px solid var(--line);\n}\n.br-bar .br-link {\n  font-size: 12.5px;\n}\n.br-reader iframe {\n  display: block;\n  flex: 1;\n  border: 0;\n  min-height: 0;\n  width: 100%;\n}\n.br-notice {\n  position: absolute;\n  bottom: 22px;\n  left: 50%;\n  transform: translateX(-50%);\n  border-radius: 12px;\n  padding: 9px 15px;\n  z-index: 4;\n  display: flex;\n  gap: 8px;\n  align-items: center;\n  background: var(--ink);\n  color: var(--sheet);\n  font-size: 13px;\n  max-width: calc(100% - 20px);\n  width: max-content;\n}\n.br-library > .br-notice {\n  position: fixed;\n  top: 20px;\n  bottom: auto;\n}\n.br-notice button {\n  font-size: 13px;\n  line-height: 20px;\n  color: inherit;\n  font-weight: 600;\n  padding: 3px 5px;\n  text-decoration: underline;\n  text-underline-offset: 4px;\n}\n.br-copy {\n  padding: 10px;\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  font-size: 13px;\n}\n.br-copy label {\n  flex: 1;\n}\n.br-copy textarea {\n  display: block;\n  font: inherit;\n  resize: none;\n  width: 100%;\n  color: inherit;\n  background: var(--soft);\n  border: 1px solid var(--line);\n  padding: 6px;\n}\n@container (max-width:540px) {\n  .br-ui .br-recap {\n    padding: 14px;\n    --still-width: 116px;\n  }\n  .br-ui .br-actions {\n    gap: 5px;\n  }\n  .br-ui .br-head strong,\n  .br-ui .br-copyline > strong {\n    font-size: 15px;\n  }\n  .br-ui .br-entry,\n  .br-ui .br-head {\n    gap: 12px;\n  }\n  .br-entry .br-still {\n    width: 114px;\n  }\n  .br-matches,\n  .br-row:has(.br-matches) .br-entry {\n    padding-left: 126px;\n  }\n  .br-ui .br-charge {\n    margin-left: 0;\n  }\n  .br-ui p.br-brief {\n    font-size: 14px;\n    line-height: 1.75;\n  }\n}\n@container (max-width:380px) {\n  .br-ui .br-entry {\n    padding: 14px 0;\n    gap: 10px;\n  }\n  .br-entry .br-still {\n    width: 90px;\n  }\n  .br-ui .br-still > span {\n    bottom: 3px;\n    right: 3px;\n    font-size: 10px;\n    line-height: 14px;\n    padding: 0 3px;\n  }\n  .br-ui .br-head {\n    gap: 10px;\n    --still-width: 94px;\n  }\n  .br-ui .br-head .br-still {\n    align-self: start;\n  }\n  .br-ui .br-head .br-meta {\n    font-size: 12px;\n  }\n  .br-matches,\n  .br-row:has(.br-matches) .br-entry {\n    padding-left: 100px;\n  }\n  .br-ui .br-copyline > strong {\n    font-size: 14px;\n  }\n  .br-options {\n    margin-top: 9px;\n  }\n  .br-ui .br-square {\n    width: 29px;\n  }\n}\n@media (prefers-reduced-motion: no-preference) {\n  .br-notice {\n    animation: br-confirm 0.18s ease-out;\n  }\n  @keyframes br-confirm {\n    from {\n      opacity: 0;\n      transform: translate(-50%, 6px);\n    }\n  }\n}\n";

  // ui/reading.js
  function matchVideos(items, query) {
    const term = query.trim().toLowerCase();
    const matches = [];
    for (const video of items) {
      const hits = [];
      if (term) {
        video.chapters?.forEach(({ at, title }, index) => {
          if (title.toLowerCase().includes(term)) hits.push({ at, title, index });
        });
        if (!hits.length && ![video.title, video.owner, video.id, video.version, video.topic, video.headings].some(
          (text) => text?.toLowerCase().includes(term)
        ))
          continue;
      }
      matches.push({ video, hits });
    }
    return matches;
  }
  function quoteText(title, id, text) {
    return text.trim() + "\n" + (title || "B\u7AD9\u89C6\u9891\u8D44\u6599") + " [" + id + "]";
  }

  // src/reader-controls.js
  function readingPosition(state, starts, legacyStarts) {
    if (!state || !starts.length) return state;
    const old = state.starts ?? legacyStarts;
    if (!Array.isArray(old) || !old.length) return state;
    if (old.length === starts.length && old.every((at2, i) => at2 === starts[i])) return state;
    const expanded = new Set(old.filter((_, i) => state.open?.[i]));
    const open = starts.map((at2) => expanded.has(at2));
    if (state.anchor === "raw") return { ...state, open };
    const at = old[state.anchor];
    if (!Number.isFinite(at)) return { ...state, open, scroll: 0, anchor: void 0 };
    let anchor = 0;
    for (const [i, time] of starts.entries()) {
      if (starts[anchor] > at ? time < starts[anchor] : time <= at && time > starts[anchor]) anchor = i;
    }
    if (state.open?.[state.anchor]) open[anchor] = true;
    return { ...state, anchor, open, offset: 48, scroll: 0 };
  }

  // src/url.js
  function formatTime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor(total % 3600 / 60);
    const s = total % 60;
    const mm = String(m).padStart(2, "0");
    const ss = String(s).padStart(2, "0");
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  // <stdin>
  window.__ModuleLoader__.load({
    id: "dsh-bili-recap",
    factory(require2) {
      const React = require2("react");
      const h = React.createElement;
      const { useEffect, useRef, useState } = React;
      let side, layout;
      let hostScheme;
      const themeListeners = /* @__PURE__ */ new Set();
      function updateReaderTheme(snapshot) {
        const scheme = snapshot?.active?.colorScheme;
        if (scheme !== "dark" && scheme !== "light") return;
        hostScheme = scheme;
        for (const listener of themeListeners) listener(scheme);
      }
      const libraryView = { query: "", scroll: 0 };
      let navigation = 0;
      const consumedJumps = /* @__PURE__ */ new Map();
      const icons = {
        open: "M4 4h16v16H4zM14 4v16",
        arrow: "M5 12h14m-6-6 6 6-6 6",
        chat: "M6 17H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 4z",
        back: "M19 12H5m6 6-6-6 6-6",
        refresh: "M20 5v5h-5M4 19v-5h5M5 9a7.5 7.5 0 0 1 13-2l2 3M4 14l2 3a7.5 7.5 0 0 0 13-2",
        search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6",
        external: "M6 18 18 6M7 6h11v11",
        close: "M6 6l12 12M6 18 18 6",
        video: "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm6 4 5 3-5 3z",
        check: "M5 12l5 5L20 6",
        more: "M5 12h.1m6.9 0h.1m6.9 0h.1"
      };
      function Icon({ name, size = 16 }) {
        return /* @__PURE__ */ React.createElement(
          "svg",
          {
            "aria-hidden": "true",
            width: size,
            height: size,
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: name === "more" ? 3 : 1.8,
            strokeLinecap: "round",
            strokeLinejoin: "round"
          },
          /* @__PURE__ */ React.createElement("path", { d: icons[name] })
        );
      }
      function Tab({ useTabInfo, inputActions, sessionId }) {
        const { tab } = useTabInfo();
        const k = "bili-tab:" + sessionId + ":" + tab.id;
        const params = tab.navigation.params;
        let id = params?.id;
        if (!id) {
          try {
            id = localStorage.getItem(k);
          } catch {
          }
        }
        useEffect(() => {
          try {
            if (id) localStorage.setItem(k, id);
          } catch {
          }
        }, [id, k]);
        return id ? /* @__PURE__ */ React.createElement(
          Reader,
          {
            key: id + (params?.fromChat ? ":chat" : ""),
            id,
            fromChat: params?.fromChat,
            inputActions,
            full: true,
            tabId: tab.id,
            jump: params?.jump,
            chapter: params?.chapter
          }
        ) : /* @__PURE__ */ React.createElement(History, null);
      }
      function Reader({ id, inputActions, full = false, tabId, jump, chapter, onBack, fromChat }) {
        const [manual, copy] = useState("");
        const [notice, notify] = useState("");
        const [html, set] = useState("");
        const [error, fail] = useState("");
        const [attempt, retry] = useState(0);
        const frame = useRef(null);
        const loaded = useRef(false);
        const composer = useRef(null);
        const slot = tabId || "inline";
        const actions = useRef(inputActions);
        actions.current = inputActions;
        const key = "bili:" + id;
        const insert = !!inputActions?.insertQuote;
        function returnToChat() {
          const editor = composer.current;
          side.hide(tabId);
          if (editor)
            requestAnimationFrame(() => {
              if (editor.isConnected && editor.getClientRects().length) editor.focus({ preventScroll: true });
            });
        }
        function post(data) {
          frame.current?.contentWindow?.postMessage({ key, ...data }, "*");
        }
        function move() {
          if (!loaded.current || !jump || consumedJumps.get(slot) === jump || !Number.isInteger(chapter)) return;
          consumedJumps.set(slot, jump);
          if (consumedJumps.size > 60) consumedJumps.delete(consumedJumps.keys().next().value);
          post({ chapter });
        }
        useEffect(move, [jump, chapter]);
        useEffect(() => {
          let active = true;
          let title = "";
          let timer;
          let last;
          async function fetchReader() {
            try {
              const r = await api("/reader", { id });
              if (!active) return;
              title = r.title || "";
              if (!r.html) throw Error("\u672A\u627E\u5230\u56FE\u6587\u5185\u5BB9");
              set(r.html);
            } catch (e) {
              if (active) fail(e.message);
            }
          }
          fetchReader();
          function showNotice(text) {
            clearTimeout(timer);
            notify(text);
            timer = setTimeout(() => notify(""), 3600);
          }
          const save = async (e) => {
            if (e.source !== frame.current?.contentWindow || e.data?.key !== key) return;
            if (typeof e.data.quote === "string") {
              const text = quoteText(title, id, e.data.quote);
              if (last?.text === text && Date.now() - last.at < 2500) return;
              last = { text, at: Date.now() };
              let added = false;
              try {
                added = !!actions.current?.insertQuote?.(text);
              } catch {
              }
              if (!added) {
                if (actions.current?.insertQuote) {
                  notify("");
                  copy(text);
                  last = null;
                  return;
                }
                try {
                  await navigator.clipboard.writeText(text);
                } catch {
                  if (active) {
                    last = null;
                    notify("");
                    copy(text);
                  }
                  return;
                }
              }
              if (!active) return;
              if (added)
                requestAnimationFrame(() => {
                  if (active && document.activeElement?.isContentEditable) composer.current = document.activeElement;
                });
              copy("");
              const feedback = added ? "\u5DF2\u52A0\u5165\u4F1A\u8BDD\u8349\u7A3F" : "\u5DF2\u590D\u5236\uFF0C\u53EF\u7C98\u8D34\u5230\u4F1A\u8BDD";
              showNotice(feedback);
              post({ done: e.data.token, feedback: added ? "\u5DF2\u5F15\u7528" : "\u5DF2\u590D\u5236" });
            } else if (e.data.state) {
              try {
                localStorage.setItem(key, JSON.stringify(e.data.state));
              } catch {
              }
            }
          };
          window.addEventListener("message", save);
          const setTheme = (scheme) => post({ scheme });
          themeListeners.add(setTheme);
          return () => {
            active = false;
            clearTimeout(timer);
            themeListeners.delete(setTheme);
            window.removeEventListener("message", save);
          };
        }, [id, attempt]);
        function restore() {
          let state;
          try {
            state = JSON.parse(localStorage.getItem(key) || "null");
          } catch {
          }
          post({ state: { more: true, ...state }, insert, fromChat, scheme: hostScheme });
          loaded.current = true;
          move();
        }
        const back = onBack || (full && layout ? () => layout.selectPanel(PANEL_ID) : null);
        return /* @__PURE__ */ React.createElement("div", { className: "br-ui br-reader" + (full ? " br-full" : "") }, back && /* @__PURE__ */ React.createElement("div", { className: "br-bar" }, /* @__PURE__ */ React.createElement("button", { className: "br-link", onClick: back }, /* @__PURE__ */ React.createElement(Icon, { name: "back" }), "\u89C6\u9891\u8D44\u6599\u5E93"), full && side?.hide && /* @__PURE__ */ React.createElement("button", { className: "br-link", onClick: returnToChat }, /* @__PURE__ */ React.createElement(Icon, { name: "chat" }), "\u56DE\u5230\u4F1A\u8BDD")), error ? /* @__PURE__ */ React.createElement("div", { className: "br-message", role: "alert" }, error, " ", /* @__PURE__ */ React.createElement(
          "button",
          {
            className: "br-link",
            onClick: () => {
              fail("");
              retry((n) => n + 1);
            }
          },
          "\u91CD\u65B0\u52A0\u8F7D"
        )) : html ? /* @__PURE__ */ React.createElement(
          "iframe",
          {
            ref: frame,
            title: "\u89C6\u9891\u9605\u8BFB",
            sandbox: "allow-scripts allow-popups allow-popups-to-escape-sandbox",
            onLoad: restore,
            srcDoc: html
          }
        ) : /* @__PURE__ */ React.createElement("p", { className: "br-message", role: "status" }, "\u6B63\u5728\u6253\u5F00\u56FE\u6587\u2026"), manual && /* @__PURE__ */ React.createElement("div", { className: "br-copy" }, /* @__PURE__ */ React.createElement("label", null, insert ? "\u6682\u65F6\u65E0\u6CD5\u52A0\u5165\u8349\u7A3F" : "\u6D4F\u89C8\u5668\u672A\u5141\u8BB8\u590D\u5236", "\uFF0C\u8BF7\u624B\u52A8\u590D\u5236\u5230\u4F1A\u8BDD", /* @__PURE__ */ React.createElement("textarea", { autoFocus: true, readOnly: true, onFocus: (e) => e.target.select(), value: manual })), /* @__PURE__ */ React.createElement("button", { className: "br-link", onClick: () => copy("") }, "\u5173\u95ED")), notice && /* @__PURE__ */ React.createElement("div", { className: "br-notice", role: "status" }, /* @__PURE__ */ React.createElement(Icon, { name: "check" }), notice, full && side?.hide && /* @__PURE__ */ React.createElement("button", { onClick: returnToChat }, "\u53BB\u8FFD\u95EE")));
      }
      function RecapTail({ turn, useChat, inputActions }) {
        const code = useChat((snapshot) => recapForTurn(snapshot, turn));
        return code ? /* @__PURE__ */ React.createElement(Card, { code, streaming: false, inputActions }) : null;
      }
      function Card({ code, streaming, children, inputActions }) {
        const [id, mode, reuse] = String(code).trim().split(/\s+/);
        if (streaming || !/^BV\w+-p\d+__\d+-\d+$/.test(id)) return children;
        return /* @__PURE__ */ React.createElement(Preview, { key: id, id, cached: reuse === "cached", mode, inputActions });
      }
      function Still({ video }) {
        const ref = useRef(null);
        const [url, change] = useState();
        const [broken, hide] = useState(false);
        const src = !broken && (url || video.thumbnail);
        useEffect(() => {
          if (!video.hasPreview || video.thumbnail || url) return;
          let live = true;
          function load() {
            api("/reader", { id: video.id, thumbnailOnly: true }).then((r) => {
              if (live) change(r.thumbnail);
            }).catch(() => {
            });
          }
          let observer;
          if (typeof IntersectionObserver === "function") {
            observer = new IntersectionObserver(
              (entries) => {
                if (entries.some((e) => e.isIntersecting)) {
                  observer.disconnect();
                  load();
                }
              },
              { rootMargin: "140px" }
            );
            observer.observe(ref.current);
          } else load();
          return () => {
            live = false;
            observer?.disconnect();
          };
        }, [video.id, video.hasPreview, video.thumbnail, url]);
        return /* @__PURE__ */ React.createElement("span", { ref, className: "br-still" + (src ? "" : " br-no-still") }, src ? /* @__PURE__ */ React.createElement("img", { src, decoding: "async", alt: "", onError: () => hide(true) }) : /* @__PURE__ */ React.createElement(Icon, { name: "video", size: 28 }), video.duration > 0 && /* @__PURE__ */ React.createElement("span", null, formatTime(video.duration)));
      }
      function Preview({ id, cached, mode, inputActions }) {
        const [info, set] = useState(null), [inline, show] = useState(false);
        const [attempt, retry] = useState(0);
        useEffect(() => {
          let stop = false, timer;
          async function load(n = 0) {
            try {
              const r = await api("/reader", { id, preview: true, skipThumbnail: n > 0 });
              if (stop) return;
              set((prev) => n === 0 ? r : { ...r, thumbnail: prev?.thumbnail });
              if (cached || !r.waiting) return;
            } catch {
              if (stop) return;
              if (n === 0) {
                set({});
                return;
              }
            }
            if (n < 12) timer = setTimeout(() => load(n + 1), 2500);
          }
          load();
          return () => {
            stop = true;
            clearTimeout(timer);
          };
        }, [id, cached, attempt]);
        function open() {
          try {
            if (side) {
              side.openTab("biliReading", { params: { id, fromChat: true } });
              return;
            }
          } catch {
          }
          show(!inline);
        }
        const intro = mode !== "L1" ? info?.intro : null;
        const brief = intro?.text || info?.lead || info?.summary || info?.briefs?.[0];
        const s = info?.stats;
        if (!info)
          return /* @__PURE__ */ React.createElement("div", { className: "br-ui br-message", role: "status" }, "\u6B63\u5728\u8BFB\u53D6\u89C6\u9891\u8D44\u6599\u2026");
        return /* @__PURE__ */ React.createElement("div", { className: "br-ui br-result" }, /* @__PURE__ */ React.createElement("div", { className: "br-recap" }, info.title && /* @__PURE__ */ React.createElement("button", { className: "br-head", onClick: open }, info.thumbnail && /* @__PURE__ */ React.createElement(Still, { video: info }), /* @__PURE__ */ React.createElement("span", { className: "br-copyline" }, /* @__PURE__ */ React.createElement("strong", null, info.title), /* @__PURE__ */ React.createElement("span", { className: "br-meta" }, [info.owner, info.count && info.count + " \u4E2A\u7AE0\u8282", info.visualOnly && "\u4EC5\u753B\u9762\uFF0C\u8BED\u97F3\u672A\u6838\u9A8C"].filter(Boolean).join(" \xB7 ")))), /* @__PURE__ */ React.createElement("p", { className: "br-brief" }, brief || "\u6682\u65F6\u65E0\u6CD5\u8BFB\u53D6\u7B80\u8FF0\u3002"), /* @__PURE__ */ React.createElement("div", { className: "br-actions" }, !brief && /* @__PURE__ */ React.createElement(
          "button",
          {
            className: "br-link",
            onClick: () => {
              set(null);
              retry((n) => n + 1);
            }
          },
          "\u91CD\u65B0\u8BFB\u53D6\u7B80\u8FF0"
        ), /* @__PURE__ */ React.createElement("button", { type: "button", className: "br-main", onClick: open }, /* @__PURE__ */ React.createElement(Icon, { name: "open" }), inline ? "\u6536\u8D77\u56FE\u6587" : "\u9605\u8BFB\u56FE\u6587"), intro?.url && /* @__PURE__ */ React.createElement("a", { href: intro.url, target: "_blank", rel: "noreferrer", className: "br-link" }, intro.label.replace(" \u2197", ""), /* @__PURE__ */ React.createElement(Icon, { name: "external", size: 14 })), cached ? /* @__PURE__ */ React.createElement("span", { className: "br-charge" }, "\u5DF2\u590D\u7528\u5386\u53F2\u8D44\u6599 \xB7 \u672A\u91CD\u65B0\u5206\u6790\u89C6\u9891") : s && /* @__PURE__ */ React.createElement("details", { className: "br-charge" }, /* @__PURE__ */ React.createElement("summary", null, s.combined ? "" : "\u5B50\u4EE3\u7406\u5C0F\u8BA1 \xB7 ", s.seconds, " \u79D2 \xB7 ", s.price || "\u8D39\u7528\u672A\u77E5"), /* @__PURE__ */ React.createElement("div", null, s.tokens ?? "\u672A\u77E5", " Token \xB7 \u4E3B\u4F1A\u8BDD ", s.main?.tokens ?? "\u2014", " \xB7 \u5B50\u4EE3\u7406", " ", s.worker?.tokens ?? "\u2014", /* @__PURE__ */ React.createElement("br", null), "ASR ", s.audio ?? "\u2014", " \u79D2 \xB7 ", s.asrPrice, "\u3000\u6A21\u578B ", s.modelPrice, "\uFF08\u542B\u753B\u9762\uFF09", /* @__PURE__ */ React.createElement("br", null), s.basis)))), inline && /* @__PURE__ */ React.createElement(Reader, { id, fromChat: true, inputActions }));
      }
      function Highlight({ text, term }) {
        const i = term ? text.toLowerCase().indexOf(term) : -1;
        if (i < 0) return text;
        return /* @__PURE__ */ React.createElement(React.Fragment, null, text.slice(0, i), /* @__PURE__ */ React.createElement("mark", null, text.slice(i, i + term.length)), text.slice(i + term.length));
      }
      function readingPoint(video) {
        try {
          const spot = JSON.parse(localStorage.getItem("bili:" + video.id));
          if (Number.isInteger(spot?.anchor) && video.chapters?.length) {
            const { anchor } = readingPosition(
              spot,
              video.chapters.map((c) => c.at),
              video.legacyStarts
            );
            return video.chapters[anchor];
          }
        } catch {
        }
      }
      function History({ inputActions, t } = {}) {
        const [items, set] = useState(null);
        const [accountOpen, setAccountOpen] = useState(false);
        const [query, search] = useState(libraryView.query);
        const [selected, show] = useState(null);
        const [err, fail] = useState("");
        const [notice, notify] = useState("");
        const [busy, loading] = useState(false);
        const request = useRef(0), root = useRef(null), field = useRef(null);
        const [more, options] = useState("");
        const scroll = useRef(libraryView.scroll);
        const reload = async (manual = false) => {
          const seq = ++request.current;
          loading(true);
          try {
            const r = await api("/history");
            if (seq !== request.current) return;
            set(r.items.map((r2) => ({ ...r2, resume: readingPoint(r2) })));
            fail("");
            if (manual) notify("\u5DF2\u66F4\u65B0\u89C6\u9891\u8D44\u6599");
          } catch (e) {
            if (seq === request.current) fail("\u5237\u65B0\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002" + e.message);
          } finally {
            if (seq === request.current) loading(false);
          }
        };
        useEffect(() => {
          reload();
          const refresh = () => {
            if (!document.hidden) reload();
          };
          document.addEventListener("visibilitychange", refresh);
          return () => {
            request.current++;
            document.removeEventListener("visibilitychange", refresh);
          };
        }, []);
        useEffect(() => {
          if (!notice) return;
          const timer = setTimeout(() => notify(""), 3e3);
          return () => clearTimeout(timer);
        }, [notice]);
        React.useLayoutEffect(() => {
          if (!items || selected) return;
          const page = root.current?.closest(".bili-recap-page");
          if (!page) return;
          page.scrollTop = scroll.current;
          const remember = () => {
            scroll.current = libraryView.scroll = page.scrollTop;
          };
          page.addEventListener("scroll", remember);
          return () => page.removeEventListener("scroll", remember);
        }, [!!items, selected]);
        function change(value) {
          libraryView.query = value;
          scroll.current = libraryView.scroll = 0;
          const page = root.current?.closest(".bili-recap-page");
          if (page) page.scrollTop = 0;
          options("");
          search(value);
        }
        async function cleanup(r) {
          options("");
          if (!window.confirm("\u4EC5\u6E05\u7406\u5F53\u524D\u7248\u672C\u672A\u88AB\u6587\u6863\u6216\u8BC1\u636E\u5F15\u7528\u7684\u63A2\u7D22\u622A\u56FE\uFF1F")) return;
          try {
            const result = await api("/cleanup", { id: r.id, confirm: "unused-frames" });
            notify("\u5DF2\u6E05\u7406 " + result.count + " \u5F20\u672A\u5F15\u7528\u622A\u56FE");
            await reload();
          } catch (e) {
            fail("\u65E0\u6CD5\u6E05\u7406\u622A\u56FE\u3002" + e.message);
          }
        }
        function open(r, chapter) {
          if (!r.readable) return;
          const params = { id: r.id, ...Number.isInteger(chapter) && { chapter, jump: ++navigation } };
          if (!side || !layout || r.legacy) {
            show(params);
            return;
          }
          try {
            layout.selectPanel(null);
            const openWhenMounted = (remaining) => {
              try {
                if (!side) throw Error();
                side.openTab("biliReading", { params });
              } catch {
                if (remaining > 0) requestAnimationFrame(() => openWhenMounted(remaining - 1));
                else {
                  libraryView.fallback = params;
                  layout?.selectPanel(PANEL_ID);
                }
              }
            };
            requestAnimationFrame(() => openWhenMounted(12));
          } catch {
            show(params);
          }
        }
        useEffect(() => {
          if (libraryView.fallback) {
            show(libraryView.fallback);
            delete libraryView.fallback;
          }
        }, []);
        if (selected) return /* @__PURE__ */ React.createElement(Reader, { ...selected, inputActions, onBack: () => show(null) });
        const term = query.trim().toLowerCase();
        const results = matchVideos(items || [], query);
        const clear = () => {
          change("");
          field.current?.focus();
        };
        return /* @__PURE__ */ React.createElement(
          "section",
          {
            ref: root,
            className: "br-ui br-library",
            onKeyDown: (e) => {
              if (e.key === "Escape") options("");
            }
          },
          /* @__PURE__ */ React.createElement("div", { className: "br-library-head" }, /* @__PURE__ */ React.createElement("h1", null, "\u89C6\u9891\u8D44\u6599\u5E93"), !!items?.length && /* @__PURE__ */ React.createElement("span", { className: "br-meta", role: "status" }, term ? "\u627E\u5230 " + results.length + " \u6761" : items.length + " \u6761\u8BB0\u5F55"), /* @__PURE__ */ React.createElement(
            "button",
            {
              className: "br-link br-account-toggle",
              "aria-expanded": accountOpen,
              onClick: () => setAccountOpen((open2) => !open2)
            },
            "B\u7AD9\u8D26\u53F7"
          ), /* @__PURE__ */ React.createElement(
            "button",
            {
              className: "br-square",
              "aria-label": "\u5237\u65B0\u8FDB\u5EA6",
              title: "\u5237\u65B0\u8FDB\u5EA6",
              disabled: busy,
              onClick: () => reload(true)
            },
            /* @__PURE__ */ React.createElement(Icon, { name: "refresh", size: 18 })
          )),
          accountOpen && /* @__PURE__ */ React.createElement(BiliRecapPage, { t, accountOnly: true }),
          (!!items?.length || query) && /* @__PURE__ */ React.createElement("div", { className: "br-search-bar" }, /* @__PURE__ */ React.createElement("div", { className: "br-search" }, /* @__PURE__ */ React.createElement(Icon, { name: "search", size: 18 }), /* @__PURE__ */ React.createElement(
            "input",
            {
              ref: field,
              type: "search",
              "aria-label": "\u641C\u7D22\u89C6\u9891\u8D44\u6599",
              "aria-keyshortcuts": "Enter Escape",
              placeholder: "\u641C\u7D22\u89C6\u9891\u3001\u7AE0\u8282\u3001\u5206 P\u3001UP \u4E3B\u6216 BV \u53F7",
              value: query,
              onChange: (e) => change(e.target.value),
              onKeyDown: (e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Escape") {
                  e.preventDefault();
                  clear();
                }
                if (e.key === "Enter" && term && results[0]?.video.readable)
                  open(results[0].video, results[0].hits[0]?.index);
              }
            }
          ), query && /* @__PURE__ */ React.createElement("button", { className: "br-square", "aria-label": "\u6E05\u7A7A\u641C\u7D22", title: "\u6E05\u7A7A\u641C\u7D22", onClick: clear }, /* @__PURE__ */ React.createElement(Icon, { name: "close" })))),
          err && /* @__PURE__ */ React.createElement("div", { className: "br-message", role: "alert" }, err, " ", /* @__PURE__ */ React.createElement("button", { className: "br-link", onClick: () => reload() }, "\u91CD\u8BD5")),
          !err && notice && /* @__PURE__ */ React.createElement("div", { className: "br-notice", role: "status" }, /* @__PURE__ */ React.createElement(Icon, { name: "check" }), notice),
          !err && !results.length && /* @__PURE__ */ React.createElement("div", { role: "status", className: "br-empty" }, !items ? "\u6B63\u5728\u8BFB\u53D6\u8D44\u6599\u2026" : !items.length ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Icon, { name: "video", size: 38 }), /* @__PURE__ */ React.createElement("h2", null, "\u8FD8\u6CA1\u6709\u89C6\u9891\u56DE\u987E"), /* @__PURE__ */ React.createElement("p", null, "\u5728\u4F1A\u8BDD\u4E2D\u53D1\u4E00\u6761 B \u7AD9\u666E\u901A\u6295\u7A3F\u94FE\u63A5\uFF0C\u751F\u6210\u7684\u56FE\u6587\u4F1A\u4FDD\u5B58\u5728\u8FD9\u91CC\u3002\u516C\u5F00\u89C6\u9891\u65E0\u9700\u767B\u5F55 B \u7AD9\u3002"), /* @__PURE__ */ React.createElement("p", null, "DeepSeek \u4F1A\u5904\u7406\u5B57\u5E55\u3001\u622A\u56FE\u7B49\u8D44\u6599\uFF0C\u7F3A\u5C11\u5B57\u5E55\u65F6\u53EF\u80FD\u53D1\u9001\u97F3\u9891\u3002\u6309\u8D26\u53F7\u8BA1\u8D39\uFF0C\u9884\u8BA1\u65B0\u589E\u8D39\u7528\u8D85\u8FC7 \xA51 \u624D\u4F1A\u5148\u8BE2\u95EE\uFF0C\u5B9E\u9645\u8D39\u7528\u53EF\u80FD\u66F4\u9AD8\u3002"), layout && /* @__PURE__ */ React.createElement("button", { className: "br-main", onClick: () => layout.selectPanel(null) }, "\u53BB\u4F1A\u8BDD\u53D1\u94FE\u63A5", /* @__PURE__ */ React.createElement(Icon, { name: "arrow" }))) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("h2", null, "\u6CA1\u6709\u5339\u914D\u7684\u89C6\u9891"), /* @__PURE__ */ React.createElement("p", null, "\u8BD5\u8BD5\u7AE0\u8282\u91CC\u7684\u5173\u952E\u8BCD\u3001UP \u4E3B\u6216 BV \u53F7\u3002"), /* @__PURE__ */ React.createElement("button", { className: "br-link", onClick: clear }, "\u67E5\u770B\u5168\u90E8\u89C6\u9891"))),
          /* @__PURE__ */ React.createElement("ul", { className: "br-list" }, results.map(({ video: r, hits }) => {
            const primary = hits[0];
            const title = r.title || r.id.split("__")[0];
            const meta = [
              r.version,
              r.legacy ? "\u5386\u53F2\u8BB0\u5F55" : r.chapters?.length ? r.chapters.length + " \u4E2A\u7AE0\u8282" : "",
              r.status === "\u5B8C\u6210" && r.readable ? "" : r.status || (!r.readable ? "\u6682\u65E0\u6210\u7A3F" : "")
            ].filter(Boolean);
            const caption = r.topic || "";
            const contents = /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Still, { video: r }), /* @__PURE__ */ React.createElement("span", { className: "br-copyline" }, /* @__PURE__ */ React.createElement("strong", null, /* @__PURE__ */ React.createElement(Highlight, { text: title, term })), (r.owner || meta.length > 0) && /* @__PURE__ */ React.createElement("span", { className: "br-meta" }, r.owner && /* @__PURE__ */ React.createElement("span", { className: "br-owner", title: r.owner }, r.owner), r.owner && meta.length > 0 && " \xB7 ", meta.join(" \xB7 ")), primary ? /* @__PURE__ */ React.createElement("span", { className: "br-hit" }, /* @__PURE__ */ React.createElement("time", null, formatTime(primary.at)), /* @__PURE__ */ React.createElement(Highlight, { text: primary.title, term })) : !term && r.resume ? /* @__PURE__ */ React.createElement("span", { className: "br-hit" }, "\u4E0A\u6B21\u8BFB\u5230 ", /* @__PURE__ */ React.createElement("time", null, formatTime(r.resume.at)), r.resume.title) : caption && /* @__PURE__ */ React.createElement("span", { className: "br-caption" }, /* @__PURE__ */ React.createElement(Highlight, { text: caption, term }))));
            return /* @__PURE__ */ React.createElement("li", { key: r.id, className: "br-row" }, r.readable ? /* @__PURE__ */ React.createElement("button", { type: "button", className: "br-entry", onClick: () => open(r, primary?.index) }, contents) : /* @__PURE__ */ React.createElement("div", { className: "br-entry" }, contents), /* @__PURE__ */ React.createElement(
              "div",
              {
                className: "br-options",
                onBlur: (e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) options("");
                }
              },
              /* @__PURE__ */ React.createElement(
                "button",
                {
                  className: "br-square",
                  title: "\u8D44\u6599\u8BE6\u60C5",
                  "aria-label": "\u8D44\u6599\u8BE6\u60C5 \xB7 " + title,
                  "aria-expanded": more === r.id,
                  onClick: () => options(more === r.id ? "" : r.id)
                },
                /* @__PURE__ */ React.createElement(Icon, { name: "more", size: 18 })
              ),
              more === r.id && /* @__PURE__ */ React.createElement("div", { className: "br-details" }, /* @__PURE__ */ React.createElement("span", null, r.status || "\u672C\u5730\u8D44\u6599", " \xB7 ", formatBytes(r.bytes)), r.canClean && /* @__PURE__ */ React.createElement("button", { onClick: () => cleanup(r) }, "\u6E05\u7406\u672A\u5F15\u7528\u622A\u56FE"))
            ), hits.length > 1 && /* @__PURE__ */ React.createElement("div", { className: "br-matches" }, hits.slice(1).map((hit) => /* @__PURE__ */ React.createElement("button", { key: hit.index, className: "br-hit", onClick: () => open(r, hit.index) }, /* @__PURE__ */ React.createElement("time", null, formatTime(hit.at)), /* @__PURE__ */ React.createElement(Highlight, { text: hit.title, term })))));
          }))
        );
      }
      const NS = "bili-recap";
      const PANEL_ID = "bili-recap-settings";
      const API_BASE = "/api/bili-recap";
      const zh = {
        nav: "B\u7AD9\u89C6\u9891",
        title: "B\u7AD9\u89C6\u9891\u8BBE\u7F6E",
        subtitle: "\u5728\u4F1A\u8BDD\u91CC\u53D1\u9001\u4E00\u6761 B \u7AD9\u666E\u901A\u6295\u7A3F\u94FE\u63A5\uFF0C\u56DE\u987E\u5361\u7247\u4F1A\u663E\u793A\u5728\u539F\u4F1A\u8BDD\u3002\u770B\u516C\u5F00\u89C6\u9891\u53EF\u4EE5\u5148\u4E0D\u767B\u5F55 B \u7AD9\u3002",
        billing: "\u9ED8\u8BA4\u5206\u6790\u6574\u6761\u89C6\u9891\u3002\u5B57\u5E55\u3001\u622A\u56FE\u7B49\u6750\u6599\u4F1A\u4EA4\u7ED9 DeepSeek\uFF0C\u7F3A\u5C11\u5B57\u5E55\u65F6\u8FD8\u53EF\u80FD\u53D1\u9001\u97F3\u9891\u3002\u6309\u8D26\u53F7\u7528\u91CF\u8BA1\u8D39\uFF0C\u9884\u8BA1\u65B0\u589E\u8D39\u7528\u8D85\u8FC7 \xA51 \u624D\u4F1A\u5148\u8BE2\u95EE\uFF0C\u5B9E\u9645\u6263\u8D39\u53EF\u80FD\u66F4\u9AD8\u3002",
        loading: "\u6B63\u5728\u8BFB\u53D6\u63D2\u4EF6\u72B6\u6001\u2026",
        loadFailed: "\u65E0\u6CD5\u8BFB\u53D6\u63D2\u4EF6\u72B6\u6001\u3002",
        retryLoad: "\u91CD\u65B0\u8BFB\u53D6",
        cookieTitle: "B \u7AD9\u8D26\u53F7\uFF08\u53EF\u9009\uFF09",
        cookieDesc: "\u5982\u9700\u89C2\u770B\u767B\u5F55\u53EF\u89C1\u7684\u6295\u7A3F\uFF0C\u6216\u83B7\u53D6\u66F4\u9AD8\u753B\u8D28\u548C\u8D26\u53F7\u53EF\u7528\u7684\u5B57\u5E55\uFF0C\u518D\u914D\u7F6E B \u7AD9\u8D26\u53F7\u3002",
        loginChecking: "\u6B63\u5728\u6838\u9A8C",
        loginValid: "\u5DF2\u767B\u5F55",
        loginExpired: "\u767B\u5F55\u5DF2\u5931\u6548",
        loginUnknown: "\u6682\u65F6\u65E0\u6CD5\u6838\u9A8C",
        loginRetry: "\u91CD\u65B0\u6838\u9A8C",
        loginExpiredDesc: "B \u7AD9\u672A\u8BC6\u522B\u5DF2\u4FDD\u5B58\u7684\u767B\u5F55\u51ED\u636E\u3002\u8BF7\u5728\u6D4F\u89C8\u5668\u91CD\u65B0\u767B\u5F55\uFF0C\u518D\u70B9\u201C\u66F4\u6362 Cookie\u201D\u3002",
        loginUnknownDesc: "\u672A\u80FD\u786E\u8BA4 B \u7AD9\u767B\u5F55\u72B6\u6001\u3002\u8BF7\u7A0D\u540E\u91CD\u65B0\u6838\u9A8C\uFF0C\u6682\u65F6\u65E0\u9700\u66F4\u6362 Cookie\u3002",
        notConfigured: "\u672A\u914D\u7F6E",
        cookieConfiguredDesc: "\u5DF2\u914D\u7F6E B \u7AD9 Cookie\u3002\u63D2\u4EF6\u4F1A\u7528\u5B83\u8BBF\u95EE\u4F60\u6709\u6743\u9650\u7684\u5185\u5BB9\uFF0C\u5DF2\u4FDD\u5B58\u7684\u503C\u4E0D\u4F1A\u663E\u793A\u5728\u754C\u9762\u4E0A\u3002",
        cookieGuideIntro: "\u53EA\u9700 SESSDATA \u7684\u503C\uFF0C\u63D2\u4EF6\u4F1A\u5C06\u5B83\u4FDD\u5B58\u5728\u672C\u673A Harness \u51ED\u636E\u5E93\u4E2D\u3002",
        cookieStep1: "\u5728\u6D4F\u89C8\u5668\u6253\u5F00 bilibili.com \u5E76\u767B\u5F55\u3002",
        cookieStep2: "\u6309 F12 \u6253\u5F00\u5F00\u53D1\u8005\u5DE5\u5177\uFF0C\u5207\u5230\u201C\u5E94\u7528\u201D\uFF08Application\uFF09\u2192 Cookies \u2192 https://www.bilibili.com\u3002",
        cookieStep3: "\u627E\u5230 SESSDATA\uFF0C\u590D\u5236\u5B83\u7684\u201C\u503C\u201D\uFF08Value\uFF09\u3002",
        cookieStep4: "\u628A\u503C\u7C98\u8D34\u5230\u4E0B\u9762\u8FD9\u4E00\u884C\uFF1A\u4E0D\u7528\u5199 SESSDATA=\uFF0C\u4E5F\u4E0D\u7528\u5E26\u5206\u53F7\u3002",
        cookieSessdataLabel: "SESSDATA\uFF08B \u7AD9\u767B\u5F55\u51ED\u8BC1\uFF09",
        cookieSessdataDesc: "\u8BF7\u52FF\u628A\u767B\u5F55\u51ED\u8BC1\u53D1\u5230\u804A\u5929\u6216\u53CD\u9988\u91CC\u3002\u4FDD\u5B58\u540E\u4E0D\u4F1A\u5728\u8FD9\u91CC\u663E\u793A\u3002",
        cookieSessdataPlaceholder: "\u7C98\u8D34 SESSDATA \u7684\u503C",
        cookieSave: "\u4FDD\u5B58 Cookie",
        cookieReplace: "\u66F4\u6362 Cookie",
        cookieCancel: "\u53D6\u6D88",
        cookieClear: "\u6E05\u9664 Cookie",
        cookieSkip: "\u6682\u4E0D\u914D\u7F6E\uFF0C\u4EC5\u4F7F\u7528\u516C\u5F00\u8BBF\u95EE",
        cookieSetup: "\u914D\u7F6E B \u7AD9\u8D26\u53F7",
        cookieEmptyError: "\u8BF7\u5148\u586B\u5199 SESSDATA \u7684\u503C\u3002",
        cookieSaved: "B \u7AD9 Cookie \u5DF2\u4FDD\u5B58\u3002",
        cookieCleared: "B \u7AD9 Cookie \u5DF2\u6E05\u9664\u3002",
        cookieClearConfirm: "\u6E05\u9664\u5DF2\u4FDD\u5B58\u7684 B \u7AD9 Cookie\uFF1F\u6E05\u9664\u540E\u5C06\u6309\u516C\u5F00\u8BBF\u95EE\u5904\u7406\u3002",
        ffmpegTitle: "FFmpeg \u8FD0\u884C\u65F6",
        ffmpegDesc: "\u7528\u4E8E\u63D0\u53D6\u97F3\u9891\u548C\u622A\u56FE\u3002\u663E\u793A\u201C\u53EF\u7528\u201D\u540E\uFF0C\u65E0\u9700\u518D\u586B\u8DEF\u5F84\u3002",
        ffmpegManualHelp: "\u8BF7\u5148\u5B89\u88C5 FFmpeg\uFF0C\u52A0\u5165\u7CFB\u7EDF PATH \u540E\u91CD\u65B0\u68C0\u6D4B\uFF0C\u6216\u5728\u4E0B\u65B9\u586B\u5199\u53EF\u6267\u884C\u6587\u4EF6\u7684\u5B8C\u6574\u8DEF\u5F84\u3002",
        ffmpegManualFix: "\u8BF7\u4FEE\u6539\u8DEF\u5F84\u5E76\u4FDD\u5B58\uFF0C\u6216\u6E05\u9664\u624B\u52A8\u8DEF\u5F84\u4EE5\u6062\u590D\u81EA\u52A8\u68C0\u6D4B\u3002",
        ffmpegChangePath: "\u66F4\u6539 FFmpeg \u8DEF\u5F84",
        ffmpegStatusOk: "\u53EF\u7528",
        ffmpegStatusMissing: "\u672A\u627E\u5230",
        ffmpegStatusDownloading: "\u4E0B\u8F7D\u4E2D",
        ffmpegStatusExtracting: "\u6821\u9A8C\u5E76\u89E3\u538B\u4E2D",
        ffmpegStatusError: "\u4E0D\u53EF\u7528",
        ffmpegStatusUnchecked: "\u672A\u68C0\u6D4B",
        ffmpegVersion: "\u7248\u672C",
        ffmpegPathLabel: "\u8DEF\u5F84",
        ffmpegSourceLabel: "\u6765\u6E90",
        ffmpegSourceManual: "\u624B\u52A8\u8BBE\u7F6E",
        ffmpegSourcePath: "\u7CFB\u7EDF PATH",
        ffmpegSourceManaged: "\u63D2\u4EF6\u6258\u7BA1",
        ffmpegDownloadingText: "\u6B63\u5728\u4E0B\u8F7D FFmpeg\uFF08\u7EA6 119 MB\uFF0C\u6765\u81EA gyan.dev \u6216\u5176 GitHub \u955C\u50CF\uFF09\u2026",
        ffmpegExtractingText: "\u4E0B\u8F7D\u5B8C\u6210\uFF0C\u6B63\u5728\u6821\u9A8C SHA-256 \u5E76\u89E3\u538B\u2026",
        ffmpegMissingText: "\u672A\u627E\u5230 FFmpeg\u3002\u4F1A\u81EA\u52A8\u4E0B\u8F7D\u7EA6 119 MB \u7684\u4FBF\u643A\u7248\uFF0C\u6821\u9A8C\u540E\u653E\u8FDB DSH \u7F13\u5B58\u76EE\u5F55\u3002",
        ffmpegRetryDownload: "\u91CD\u8BD5\u4E0B\u8F7D",
        ffmpegDownload: "\u4E0B\u8F7D FFmpeg",
        ffmpegRedetect: "\u91CD\u65B0\u68C0\u6D4B",
        ffmpegManualLabel: "\u624B\u52A8\u6307\u5B9A ffmpeg \u8DEF\u5F84\uFF08\u53EF\u9009\uFF09",
        ffmpegManualPlaceholder: "\u4F8B\u5982 C:\\ffmpeg\\bin\\ffmpeg.exe",
        ffmpegSavePath: "\u4FDD\u5B58\u8DEF\u5F84",
        ffmpegClearPath: "\u6E05\u9664\u624B\u52A8\u8DEF\u5F84",
        ffmpegPathSaved: "\u5DF2\u4FDD\u5B58 FFmpeg \u8DEF\u5F84\u5E76\u91CD\u65B0\u68C0\u6D4B\u3002",
        ffmpegPathCleared: "\u5DF2\u6E05\u9664\u624B\u52A8\u8DEF\u5F84\u3002",
        ffmpegRedetected: "\u5DF2\u91CD\u65B0\u68C0\u6D4B FFmpeg\u3002",
        ffmpegPathEmptyError: "\u8BF7\u5148\u586B\u5199 ffmpeg \u6267\u884C\u6587\u4EF6\u8DEF\u5F84\u3002",
        ffmpegManualNotUsed: "\u5DF2\u4FDD\u5B58\u7684\u624B\u52A8\u8DEF\u5F84\u5F53\u524D\u672A\u88AB\u4F7F\u7528\uFF0C\u6B63\u5728\u4F7F\u7528\u81EA\u52A8\u68C0\u6D4B\u5230\u7684\u7248\u672C\u3002",
        dataTitle: "\u8F93\u51FA\u4E0E\u6570\u636E",
        dataDesc: "\u6BCF\u4E2A\u89C6\u9891\u4F1A\u751F\u6210\u4E00\u4E2A\u672C\u5730\u6587\u4EF6\u5939\uFF1Asummary.md\u3001images/ \u548C\u81EA\u52A8\u5BFC\u51FA\u7684\u5355\u6587\u4EF6 summary.html\u3002\u5B8C\u6574\u8F6C\u5199\u4E5F\u4F1A\u4FDD\u5B58\u5728\u540C\u76EE\u5F55\u7684 transcript.txt\uFF0C\u4E0D\u8FDB\u5165\u4E3B\u5BF9\u8BDD\u4E0A\u4E0B\u6587\u3002",
        dataDirLabel: "\u6570\u636E\u76EE\u5F55",
        versionLabel: "\u7248\u672C"
      };
      const en = {
        nav: "Bilibili videos",
        title: "Bilibili video settings",
        subtitle: "Send a regular Bilibili video link in a chat. The recap appears in the same chat. Try public videos without signing in to Bilibili.",
        billing: "By default the plugin analyzes the full video. DeepSeek processes captions, screenshots and, when captions are missing, audio. Usage is billed to your account. Only estimates above \xA51 prompt for approval. Actual charges may be higher.",
        loading: "Reading plugin state\u2026",
        loadFailed: "Could not read plugin state.",
        retryLoad: "Try again",
        cookieTitle: "Bilibili account (optional)",
        cookieDesc: "Configure it to access login-only videos, higher quality, or uploads your account can view. Public videos work without it.",
        loginChecking: "Checking sign-in",
        loginValid: "Signed in",
        loginExpired: "Sign-in expired",
        loginUnknown: "Unable to verify",
        loginRetry: "Check again",
        loginExpiredDesc: "Bilibili did not accept the saved session. Sign in again in your browser, then select Replace Cookie.",
        loginUnknownDesc: "Sign-in could not be verified. Check again later before replacing the Cookie.",
        notConfigured: "Not configured",
        cookieConfiguredDesc: "A Bilibili Cookie is stored. The plugin uses it for content your account can access; the saved value is never shown here.",
        cookieGuideIntro: "Only the SESSDATA value is needed. Harness stores it locally in its credential store.",
        cookieStep1: "Open bilibili.com in your browser and sign in.",
        cookieStep2: "Press F12 to open DevTools, then choose Application \u2192 Cookies \u2192 https://www.bilibili.com.",
        cookieStep3: "Find SESSDATA and copy its Value.",
        cookieStep4: "Paste the value into the single field below. No cookie name or semicolon is needed.",
        cookieSessdataLabel: "SESSDATA (Bilibili session credential)",
        cookieSessdataDesc: "Keep this value out of chats and issue reports. It stays hidden after you save it.",
        cookieSessdataPlaceholder: "Paste the SESSDATA Value",
        cookieSave: "Save Cookie",
        cookieReplace: "Replace Cookie",
        cookieCancel: "Cancel",
        cookieClear: "Clear Cookie",
        cookieSkip: "Use public access",
        cookieSetup: "Set up Bilibili account",
        cookieEmptyError: "Enter the SESSDATA value first.",
        cookieSaved: "Bilibili Cookie saved.",
        cookieCleared: "Bilibili Cookie cleared.",
        cookieClearConfirm: "Clear the saved Bilibili Cookie? Public access will be used afterwards.",
        ffmpegTitle: "FFmpeg runtime",
        ffmpegDesc: "Extracts audio and video frames. If the status is Available, no setup is needed.",
        ffmpegManualHelp: "Install FFmpeg, add it to PATH and check again, or enter the full path to the executable below.",
        ffmpegManualFix: "Correct the path and save it, or clear the manual path to resume automatic detection.",
        ffmpegChangePath: "Change FFmpeg path",
        ffmpegStatusOk: "Available",
        ffmpegStatusMissing: "Not found",
        ffmpegStatusDownloading: "Downloading",
        ffmpegStatusExtracting: "Verifying and extracting",
        ffmpegStatusError: "Unavailable",
        ffmpegStatusUnchecked: "Not checked",
        ffmpegVersion: "Version",
        ffmpegPathLabel: "Path",
        ffmpegSourceLabel: "Source",
        ffmpegSourceManual: "Manual path",
        ffmpegSourcePath: "System PATH",
        ffmpegSourceManaged: "Managed by plugin",
        ffmpegDownloadingText: "Downloading FFmpeg from gyan.dev or its GitHub mirror (about 119 MB)\u2026",
        ffmpegExtractingText: "Download finished. Verifying SHA-256 and extracting\u2026",
        ffmpegMissingText: "FFmpeg was not found. The plugin will download the portable build (about 119 MB), verify it, and place it in the DSH cache.",
        ffmpegRetryDownload: "Retry download",
        ffmpegDownload: "Download FFmpeg",
        ffmpegRedetect: "Check again",
        ffmpegManualLabel: "Manual ffmpeg path (optional)",
        ffmpegManualPlaceholder: "for example C:\\ffmpeg\\bin\\ffmpeg.exe",
        ffmpegSavePath: "Save path",
        ffmpegClearPath: "Clear manual path",
        ffmpegPathSaved: "FFmpeg path saved and checked.",
        ffmpegPathCleared: "Manual path cleared.",
        ffmpegRedetected: "FFmpeg checked again.",
        ffmpegPathEmptyError: "Enter the ffmpeg executable path first.",
        ffmpegManualNotUsed: "The saved manual path is not currently used; the automatically detected version is active.",
        dataTitle: "Output and data",
        dataDesc: "Each video gets a local folder with summary.md, images/, and an automatically exported single-file summary.html. The full transcript is saved next to them as transcript.txt and stays out of the main conversation context.",
        dataDirLabel: "Data directory",
        versionLabel: "Version"
      };
      const CSS = `
.bili-recap-page{
  --bili-success:color-mix(in srgb,var(--dsw-alias-state-success-primary) 46%,var(--dsw-alias-label-primary));
  --bili-warn:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 46%,var(--dsw-alias-label-primary));
  --bili-error:color-mix(in srgb,var(--dsw-alias-state-error-primary) 56%,var(--dsw-alias-label-primary));
  box-sizing:border-box;height:100%;overflow-y:auto;padding:24px 28px 44px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;line-height:20px}
.bili-recap-inner{max-width:780px;margin:0 auto;display:flex;flex-direction:column;gap:16px}
.bili-recap-title{margin:4px 0 0;font-size:20px;line-height:28px;font-weight:600}
.bili-recap-subtitle{margin:6px 0 0;color:var(--dsw-alias-label-secondary)}
.bili-recap-card{box-sizing:border-box;padding:16px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:10px}
.bili-recap-card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.bili-recap-h2{margin:0;font-size:15px;line-height:22px;font-weight:600}
.bili-recap-desc{margin:0;color:var(--dsw-alias-label-secondary)}
.bili-recap-muted{color:var(--dsw-alias-label-secondary);margin:0}
.bili-recap-card,.bili-recap-subtitle{overflow-wrap:anywhere}
.bili-recap-card summary{cursor:pointer;color:var(--dsw-alias-label-primary);padding:4px 0}
.bili-recap-card details[open] summary{margin-bottom:8px}
.bili-recap-card summary:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.bili-recap-warn{color:var(--bili-warn)}
.bili-recap-error{color:var(--bili-error)}
.bili-recap-badge{display:inline-flex;align-items:center;box-sizing:border-box;padding:2px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);font-size:12px;line-height:16px;white-space:nowrap;color:var(--dsw-alias-label-secondary)}
.bili-recap-badge--ok{color:var(--bili-success);border-color:var(--bili-success)}
.bili-recap-badge--warn{color:var(--bili-warn);border-color:var(--bili-warn)}
.bili-recap-badge--error{color:var(--bili-error);border-color:var(--bili-error)}
.bili-recap-badge--idle{color:var(--dsw-alias-label-secondary)}
.bili-recap-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.bili-recap-btn{box-sizing:border-box;padding:5px 11px;border-radius:8px;cursor:pointer;font:inherit;line-height:20px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2)}
.bili-recap-btn:hover{border-color:var(--dsw-alias-brand-primary)}
.bili-recap-btn--primary{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);font-weight:600}
.bili-recap-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.bili-recap-btn:disabled{color:var(--dsw-alias-state-idle-primary);border-color:var(--dsw-alias-border-l1);cursor:default;font-weight:400}
.bili-recap-steps{margin:0;padding-left:22px;color:var(--dsw-alias-label-secondary)}
.bili-recap-steps li{margin:3px 0}
.bili-recap-label{display:block;font-weight:600;margin:2px 0 0}
.bili-recap-cookie-field{margin-top:10px}
.bili-recap-cookie-hint{margin:4px 0 0;font-size:12px}
.bili-recap-field{display:flex;flex-direction:column;gap:6px}
.bili-recap-field-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.bili-recap-input{box-sizing:border-box;min-width:0;flex:none;width:100%;padding:7px 9px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;resize:vertical}
.bili-recap-field-row .bili-recap-input{flex:1 1 320px}
.bili-recap-input::placeholder{color:var(--dsw-alias-label-secondary);opacity:1}
.bili-recap-input:focus{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.bili-recap-kv{margin:0;display:flex;flex-direction:column;gap:4px}
.bili-recap-kv-row{display:flex;gap:10px;align-items:flex-start}
.bili-recap-kv dt{flex:0 0 48px;color:var(--dsw-alias-label-secondary)}
.bili-recap-kv dd{margin:0;min-width:0;word-break:break-word}
.bili-recap-path{font-family:Consolas,"SFMono-Regular",Menlo,monospace;font-size:12px;word-break:break-all}
.bili-recap-progress{height:8px;border-radius:4px;overflow:hidden;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1)}
.bili-recap-progress-bar{height:100%;background:var(--dsw-alias-brand-primary);transition:width .3s ease}
.bili-recap-progress-bar--indeterminate{width:35%;animation:bili-recap-indeterminate 1.4s ease-in-out infinite}
@keyframes bili-recap-indeterminate{0%{transform:translateX(-120%)}100%{transform:translateX(320%)}}
@media (prefers-reduced-motion:reduce){.bili-recap-progress-bar--indeterminate{animation:none;width:100%}}
.bili-recap-notice{border:1px solid var(--dsw-alias-state-success-primary);border-radius:10px;padding:8px 12px;color:var(--bili-success);background:var(--dsw-alias-bg-layer-1)}
.bili-recap-error-box{border:1px solid var(--dsw-alias-state-error-primary);border-radius:10px;padding:8px 12px;color:var(--bili-error);background:var(--dsw-alias-bg-layer-1);white-space:pre-wrap;word-break:break-word}
.bili-recap-footer{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;color:var(--dsw-alias-label-secondary);font-size:12px;padding-top:2px}
@media (max-width:640px){.bili-recap-page{padding:16px 14px 30px}}
`.trim();
      async function api(path, payload) {
        const init = { method: payload === void 0 ? "GET" : "POST", credentials: "same-origin" };
        if (payload !== void 0) {
          init.headers = { "content-type": "application/json" };
          init.body = JSON.stringify(payload);
        }
        let response;
        try {
          response = await fetch(API_BASE + path, init);
        } catch (error) {
          throw new Error(String(error?.message ?? error));
        }
        let data = null;
        try {
          data = await response.json();
        } catch {
        }
        if (!response.ok || data?.ok === false) {
          throw new Error(String(data?.error || `HTTP ${response.status}`));
        }
        return data || {};
      }
      function formatBytes(value) {
        const number = Number(value);
        if (!Number.isFinite(number) || number < 0) return "";
        return `${(number / 1048576).toFixed(1)} MB`;
      }
      function BiliRecapIcon({ size = 18, active = false }) {
        return h(
          "svg",
          {
            width: size,
            height: size,
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: 1.7,
            strokeLinecap: "round",
            strokeLinejoin: "round",
            "aria-hidden": true,
            style: { display: "block", opacity: active ? 1 : 0.82 }
          },
          h("rect", { x: 2.8, y: 5.2, width: 18.4, height: 13.6, rx: 3 }),
          h("path", { d: "M9.8 9.1l4.7 3.3-4.7 3.3z", fill: "currentColor", stroke: "none" }),
          h("path", { d: "M6.3 2.9l2 2.3M17.7 2.9l-2 2.3" })
        );
      }
      const cookieListeners = /* @__PURE__ */ new Set();
      const loginChecks = /* @__PURE__ */ new WeakMap();
      let writingCookie = false;
      function notifyCookie(writing, cookie) {
        writingCookie = writing;
        for (const sync of cookieListeners) sync(cookie);
      }
      function BiliRecapPage({ t, accountOnly = false }) {
        const tr = (key) => {
          try {
            const translated = typeof t === "function" ? t(key) : "";
            if (typeof translated === "string" && translated !== "" && translated !== key) return translated;
          } catch {
          }
          return zh[key] ?? en[key] ?? key;
        };
        const [state, setState] = useState(null);
        const [loadError, setLoadError] = useState("");
        const [progressError, setProgressError] = useState("");
        const [error, setError] = useState("");
        const [notice, setNotice] = useState("");
        const [busy, setBusy] = useState("");
        const [sessdataDraft, setSessdataDraft] = useState("");
        const [showCookieForm, setShowCookieForm] = useState(false);
        const [pathDraft, setPathDraft] = useState("");
        const [pathInitialized, setPathInitialized] = useState(false);
        const autoAttempted = useRef(false);
        const [cookie, setCookie] = useState(null);
        const [cookieBusy, setCookieBusy] = useState(writingCookie);
        const login = cookie?.login ?? (cookie?.configured ? "checking" : "none");
        useEffect(() => {
          if (cookieBusy || login !== "checking") return;
          let active = true;
          const update = (next) => {
            if (active) setCookie((prev) => prev === cookie ? next : prev);
          };
          if (!loginChecks.has(cookie)) loginChecks.set(cookie, api("/cookie/check", {}));
          loginChecks.get(cookie).then((data) => update(data.cookie)).catch(() => update({ ...cookie, login: "unknown" }));
          return () => {
            active = false;
          };
        }, [cookie, login, cookieBusy]);
        function loadState({ cookie: cookie2, ...settings }) {
          setState(settings);
          setCookie((current) => current ?? cookie2);
        }
        useEffect(() => {
          let alive = true;
          const sync = (next) => {
            setCookieBusy(writingCookie);
            if (next) setCookie(next);
          };
          cookieListeners.add(sync);
          sync();
          api("/state").then((data) => {
            if (!alive) return;
            loadState(data);
            setLoadError("");
          }).catch((reason) => {
            if (alive) setLoadError(String(reason?.message ?? reason));
          });
          return () => {
            alive = false;
            cookieListeners.delete(sync);
          };
        }, []);
        useEffect(() => {
          if (state && !pathInitialized) {
            setPathDraft(state.manualFfmpegPath || "");
            setPathInitialized(true);
          }
        }, [state, pathInitialized]);
        const ffmpegStatus = accountOnly ? void 0 : state?.ffmpeg?.status;
        const canDownload = state?.ffmpeg?.canDownload === true && !state.manualFfmpegPath;
        useEffect(() => {
          if (ffmpegStatus !== "downloading" && ffmpegStatus !== "extracting") return void 0;
          let alive = true;
          let checking = false;
          const timer = window.setInterval(async () => {
            if (checking) return;
            checking = true;
            try {
              const data = await api("/state");
              if (!alive) return;
              setProgressError("");
              setState((previous) => ({ ...previous, ffmpeg: data.ffmpeg }));
            } catch (reason) {
              if (alive) setProgressError(String(reason?.message ?? reason));
            } finally {
              checking = false;
            }
          }, 1e3);
          return () => {
            alive = false;
            window.clearInterval(timer);
          };
        }, [ffmpegStatus]);
        useEffect(() => {
          if (canDownload && ffmpegStatus === "missing" && !autoAttempted.current) {
            autoAttempted.current = true;
            api("/ffmpeg/download", {}).then((data) => {
              if (data?.ffmpeg)
                setState((previous) => previous ? { ...previous, ffmpeg: data.ffmpeg } : previous);
            }).catch((reason) => {
              setError(String(reason?.message ?? reason));
            });
          }
        }, [canDownload, ffmpegStatus]);
        async function run(action, task) {
          if (busy !== "") return;
          setBusy(action);
          setError("");
          setNotice("");
          try {
            await task();
          } catch (reason) {
            setError(String(reason?.message ?? reason));
          } finally {
            setBusy("");
          }
        }
        function mergeFfmpegResult(data) {
          setState(
            (previous) => previous ? {
              ...previous,
              ffmpeg: data.ffmpeg ?? previous.ffmpeg,
              manualFfmpegPath: data.manualFfmpegPath ?? previous.manualFfmpegPath
            } : previous
          );
        }
        function saveCookie() {
          if (sessdataDraft.trim() === "") {
            setError(tr("cookieEmptyError"));
            return;
          }
          writeCookie("/cookie", { sessdata: sessdataDraft.trim() }, "cookieSaved");
        }
        function clearCookie() {
          if (!window.confirm(tr("cookieClearConfirm"))) return;
          writeCookie("/cookie/clear", {}, "cookieCleared");
        }
        function writeCookie(path, payload, notice2) {
          if (writingCookie) return;
          run("cookie", async () => {
            notifyCookie(true);
            let next;
            try {
              const { configured, writable, login: login2 } = (await api(path, payload)).cookie;
              next = { configured, writable, login: login2 };
              setSessdataDraft("");
              setShowCookieForm(false);
              setNotice(tr(notice2));
            } finally {
              notifyCookie(false, next);
            }
          });
        }
        function closeCookie() {
          setShowCookieForm(false);
          setSessdataDraft("");
          setError("");
        }
        function downloadFfmpeg() {
          run("download", async () => {
            const result = await api("/ffmpeg/download", {});
            mergeFfmpegResult(result);
          });
        }
        function redetectFfmpeg() {
          run("redetect", async () => {
            const result = await api("/ffmpeg/redetect", {});
            mergeFfmpegResult(result);
            if (result.ffmpeg?.status === "ok") setNotice(tr("ffmpegRedetected"));
          });
        }
        function savePath() {
          const value = pathDraft.trim();
          if (value === "") {
            setError(tr("ffmpegPathEmptyError"));
            return;
          }
          run("save-path", async () => {
            const result = await api("/ffmpeg/path", { path: value });
            mergeFfmpegResult(result);
            setPathDraft(result.manualFfmpegPath ?? value);
            if (result.ffmpeg?.status === "ok") setNotice(tr("ffmpegPathSaved"));
          });
        }
        function clearPath() {
          run("clear-path", async () => {
            const result = await api("/ffmpeg/path", { path: "" });
            mergeFfmpegResult(result);
            setPathDraft("");
            setNotice(tr("ffmpegPathCleared"));
          });
        }
        const disabled = busy !== "";
        function button(label, onClick, options = {}) {
          return h(
            "button",
            {
              type: "button",
              className: `bili-recap-btn${options.primary ? " bili-recap-btn--primary" : ""}`,
              onClick,
              disabled: disabled || options.disabled === true,
              ...options.title ? { title: options.title } : {}
            },
            label
          );
        }
        function cookieCard() {
          const configured = cookie?.configured === true;
          const writable = cookie?.writable && !cookieBusy;
          const [label, tone, description = "cookieDesc"] = {
            none: ["notConfigured", "idle"],
            checking: ["loginChecking", "idle"],
            valid: ["loginValid", "ok"],
            expired: ["loginExpired", "warn", "loginExpiredDesc"],
            unknown: ["loginUnknown", "idle", "loginUnknownDesc"]
          }[login];
          const children = [
            h(
              "div",
              { className: "bili-recap-card-head" },
              h("h2", { className: "bili-recap-h2" }, tr("cookieTitle")),
              h(
                "span",
                {
                  className: `bili-recap-badge bili-recap-badge--${tone}`,
                  role: "status"
                },
                tr(label)
              )
            ),
            h("p", { className: "bili-recap-desc" }, tr(description))
          ];
          if (login !== "none") {
            if (configured && login === "valid")
              children.push(h("p", { className: "bili-recap-muted" }, tr("cookieConfiguredDesc")));
            if (!showCookieForm) {
              children.push(
                h(
                  "div",
                  { className: "bili-recap-actions" },
                  button(tr("loginRetry"), () => setCookie((prev) => ({ ...prev, login: "checking" })), {
                    disabled: cookieBusy || login === "checking"
                  }),
                  button(tr("cookieReplace"), () => setShowCookieForm(true), {
                    disabled: !writable,
                    primary: login === "expired"
                  }),
                  button(tr("cookieClear"), clearCookie, { disabled: !writable })
                )
              );
            }
          } else if (!showCookieForm) {
            children.push(
              h(
                "div",
                { className: "bili-recap-actions" },
                button(tr("cookieSetup"), () => setShowCookieForm(true), { disabled: !writable })
              )
            );
          }
          if (showCookieForm) {
            if (!configured) {
              children.push(h("p", { className: "bili-recap-muted" }, tr("cookieGuideIntro")));
              children.push(
                h(
                  "ol",
                  { className: "bili-recap-steps" },
                  h("li", null, tr("cookieStep1")),
                  h("li", null, tr("cookieStep2")),
                  h("li", null, tr("cookieStep3")),
                  h("li", null, tr("cookieStep4"))
                )
              );
            }
            children.push(
              h(
                "div",
                { className: "bili-recap-cookie-field" },
                h(
                  "label",
                  { className: "bili-recap-label", htmlFor: "bili-recap-sessdata" },
                  tr("cookieSessdataLabel")
                ),
                h("input", {
                  id: "bili-recap-sessdata",
                  className: "bili-recap-input",
                  type: "password",
                  value: sessdataDraft,
                  placeholder: tr("cookieSessdataPlaceholder"),
                  spellCheck: false,
                  autoComplete: "off",
                  onChange: (event) => setSessdataDraft(event.target.value)
                }),
                h("p", { className: "bili-recap-muted bili-recap-cookie-hint" }, tr("cookieSessdataDesc"))
              )
            );
            children.push(
              h(
                "div",
                { className: "bili-recap-actions" },
                button(tr("cookieSave"), saveCookie, { primary: true, disabled: !writable }),
                button(tr(configured ? "cookieCancel" : "cookieSkip"), closeCookie)
              )
            );
          }
          return h("section", { className: "bili-recap-card" }, ...children);
        }
        function sourceLabel(source) {
          if (source === "manual") return tr("ffmpegSourceManual");
          if (source === "path") return tr("ffmpegSourcePath");
          if (source === "managed") return tr("ffmpegSourceManaged");
          return "\u2014";
        }
        function ffmpegBadge(ff) {
          const status = ff?.status || "unchecked";
          const groups = {
            ok: ["ffmpegStatusOk", "bili-recap-badge--ok"],
            missing: ["ffmpegStatusMissing", "bili-recap-badge--warn"],
            downloading: ["ffmpegStatusDownloading", "bili-recap-badge--warn"],
            extracting: ["ffmpegStatusExtracting", "bili-recap-badge--warn"],
            error: ["ffmpegStatusError", "bili-recap-badge--error"]
          };
          const group = groups[status] || ["ffmpegStatusUnchecked", "bili-recap-badge--idle"];
          return h("span", { className: `bili-recap-badge ${group[1]}` }, tr(group[0]));
        }
        function ffmpegCard() {
          const ff = state?.ffmpeg || { status: "unchecked" };
          const status = ff.status || "unchecked";
          const children = [
            h(
              "div",
              { className: "bili-recap-card-head" },
              h("h2", { className: "bili-recap-h2" }, tr("ffmpegTitle")),
              ffmpegBadge(ff)
            ),
            h("p", { className: "bili-recap-desc" }, tr("ffmpegDesc"))
          ];
          if (progressError)
            children.push(
              h("p", { className: "bili-recap-error", role: "alert" }, tr("loadFailed") + " " + progressError)
            );
          if (status === "ok") {
            children.push(
              h(
                "dl",
                { className: "bili-recap-kv" },
                h(
                  "div",
                  { className: "bili-recap-kv-row" },
                  h("dt", null, tr("ffmpegVersion")),
                  h("dd", null, ff.version || "\u2014")
                ),
                h(
                  "div",
                  { className: "bili-recap-kv-row" },
                  h("dt", null, tr("ffmpegSourceLabel")),
                  h("dd", null, sourceLabel(ff.source))
                ),
                h(
                  "div",
                  { className: "bili-recap-kv-row" },
                  h("dt", null, tr("ffmpegPathLabel")),
                  h("dd", null, h("code", { className: "bili-recap-path" }, ff.path || "\u2014"))
                )
              )
            );
            if (state.manualFfmpegPath && ff.source !== "manual")
              children.push(h("p", { className: "bili-recap-warn" }, tr("ffmpegManualNotUsed")));
          } else if (status === "downloading") {
            children.push(h("p", { className: "bili-recap-warn" }, tr("ffmpegDownloadingText")));
            const progress = ff.progress || {};
            const received = Number(progress.received) || 0;
            const total = Number(progress.total) || 0;
            const percent = total > 0 ? Math.max(0, Math.min(100, Math.round(received / total * 100))) : null;
            children.push(
              h(
                "div",
                {
                  className: "bili-recap-progress",
                  role: "progressbar",
                  "aria-label": tr("ffmpegStatusDownloading"),
                  "aria-valuemin": 0,
                  "aria-valuemax": 100,
                  ...percent === null ? {} : { "aria-valuenow": percent }
                },
                h("div", {
                  className: `bili-recap-progress-bar${percent === null ? " bili-recap-progress-bar--indeterminate" : ""}`,
                  ...percent === null ? {} : { style: { width: `${percent}%` } }
                })
              )
            );
            children.push(
              h(
                "p",
                { className: "bili-recap-muted" },
                total > 0 ? `${formatBytes(received)} / ${formatBytes(total)} \xB7 ${percent}%` : formatBytes(received)
              )
            );
          } else if (status === "extracting") {
            children.push(h("p", { className: "bili-recap-warn" }, tr("ffmpegExtractingText")));
            children.push(
              h(
                "div",
                {
                  className: "bili-recap-progress",
                  role: "progressbar",
                  "aria-label": tr("ffmpegStatusExtracting")
                },
                h("div", { className: "bili-recap-progress-bar bili-recap-progress-bar--indeterminate" })
              )
            );
          } else if (status === "missing") {
            children.push(
              h(
                "p",
                { className: "bili-recap-warn" },
                tr(canDownload ? "ffmpegMissingText" : "ffmpegManualHelp")
              )
            );
            children.push(
              h(
                "div",
                { className: "bili-recap-actions" },
                canDownload && button(tr("ffmpegDownload"), downloadFfmpeg, { primary: true }),
                button(tr("ffmpegRedetect"), redetectFfmpeg)
              )
            );
          } else if (status === "error") {
            children.push(
              h("p", { className: "bili-recap-error", role: "alert" }, ff.error || tr("ffmpegStatusError"))
            );
            if (state.manualFfmpegPath)
              children.push(h("p", { className: "bili-recap-desc" }, tr("ffmpegManualFix")));
            children.push(
              h(
                "div",
                { className: "bili-recap-actions" },
                canDownload && button(tr("ffmpegRetryDownload"), downloadFfmpeg, { primary: true }),
                button(tr("ffmpegRedetect"), redetectFfmpeg)
              )
            );
          } else {
            children.push(h("p", { className: "bili-recap-muted" }, tr("loading")));
          }
          const pathField = h(
            "div",
            { className: "bili-recap-field" },
            h(
              "label",
              { className: "bili-recap-label", htmlFor: "bili-recap-ffmpeg-path" },
              tr("ffmpegManualLabel")
            ),
            h(
              "div",
              { className: "bili-recap-field-row" },
              h("input", {
                id: "bili-recap-ffmpeg-path",
                className: "bili-recap-input",
                type: "text",
                value: pathDraft,
                placeholder: tr("ffmpegManualPlaceholder"),
                spellCheck: false,
                onChange: (event) => setPathDraft(event.target.value)
              }),
              button(tr("ffmpegSavePath"), savePath, { disabled: pathDraft.trim() === "" }),
              button(tr("ffmpegClearPath"), clearPath, {
                disabled: pathDraft.trim() === "" && !state.manualFfmpegPath
              })
            )
          );
          if (status !== "downloading" && status !== "extracting") {
            children.push(
              status === "ok" && !state.manualFfmpegPath ? h("details", null, h("summary", null, tr("ffmpegChangePath")), pathField) : pathField
            );
          }
          return h("section", { className: "bili-recap-card" }, ...children);
        }
        function dataCard() {
          return h(
            "section",
            { className: "bili-recap-card" },
            h("h2", { className: "bili-recap-h2" }, tr("dataTitle")),
            h("p", { className: "bili-recap-desc" }, tr("dataDesc")),
            h("p", { className: "bili-recap-muted" }, `${tr("dataDirLabel")}\uFF1A`),
            h("code", { className: "bili-recap-path" }, state?.dataDir || "\u2014")
          );
        }
        const header = h(
          "header",
          null,
          h("h1", { className: "bili-recap-title" }, tr("title")),
          h("p", { className: "bili-recap-subtitle" }, tr("subtitle")),
          h("p", { className: "bili-recap-subtitle" }, tr("billing"))
        );
        let content;
        if (!state) {
          content = h(
            "div",
            { className: "bili-recap-card" },
            h(
              "p",
              { className: loadError ? "bili-recap-error" : "bili-recap-muted" },
              loadError ? `${tr("loadFailed")} ${loadError}` : tr("loading")
            ),
            loadError ? h(
              "div",
              { className: "bili-recap-actions" },
              h(
                "button",
                {
                  type: "button",
                  className: "bili-recap-btn",
                  onClick: () => {
                    setLoadError("");
                    api("/state").then(loadState).catch((reason) => setLoadError(String(reason?.message ?? reason)));
                  }
                },
                tr("retryLoad")
              )
            ) : null
          );
        } else {
          content = [
            error ? h("div", { className: "bili-recap-error-box", role: "alert" }, error) : null,
            notice ? h("div", { className: "bili-recap-notice", role: "status" }, notice) : null,
            !accountOnly && ffmpegCard(),
            cookieCard(),
            !accountOnly && dataCard()
          ];
        }
        if (accountOnly) return h("div", { className: "bili-recap-inner br-account" }, content);
        return h(
          React.Fragment,
          null,
          h("style", null, CSS),
          h(
            "section",
            { className: "bili-recap-page" },
            h(
              "div",
              { className: "bili-recap-inner" },
              header,
              ...Array.isArray(content) ? content : [content],
              h(
                "div",
                { className: "bili-recap-footer" },
                h("span", null, `${tr("versionLabel")} ${state?.version ? `v${state.version}` : ""}`),
                h("span", null, "dsh-bili-recap")
              )
            )
          )
        );
      }
      return {
        inject: ["slots", "locale"],
        apply(ctx) {
          ctx.effect(() => ctx.locale.register(NS, { en, zh }));
          ctx.effect(() => {
            const style = document.createElement("style");
            style.textContent = recap_default;
            document.head.appendChild(style);
            return () => style.remove();
          });
          const t = ctx.locale.bind(NS);
          ctx.inject(["theme"], (c) => {
            updateReaderTheme(c.theme?.getTheme?.());
            c.on("theme/change", updateReaderTheme);
            c.on("dispose", () => {
              hostScheme = void 0;
            });
          });
          ctx.inject(["sidebarRightTabs", "sidebarRight", "layout"], (c) => {
            const id = "dsh-bili-recap/article";
            c.effect(
              () => c.sidebarRightTabs.register({
                id,
                kind: "biliReading",
                priority: "builtin",
                title: () => "\u89C6\u9891\u9605\u8BFB"
              })
            );
            c.slots.inject(
              "sidebar.right.pane.tab",
              () => c.slots.register({ name: "sidebar.right.pane.tab", key: id }, Tab)
            );
            layout = c.layout;
            side = c.sidebarRight;
            c.on("dispose", () => {
              side = layout = void 0;
            });
          });
          ctx.slots.inject(
            "plugins.bundle.config",
            () => ctx.slots.register(
              { name: "plugins.bundle.config", key: "dsh-bili-recap", locale: NS },
              BiliRecapPage
            )
          );
          ctx.slots.inject(
            "conversation.chat.markdown.fence",
            () => ctx.slots.register(
              { name: "conversation.chat.markdown.fence", key: "bili-recap", id: "dsh-bili-recap/reader" },
              Card
            )
          );
          ctx.slots.inject(
            "conversation.chat.turnTail",
            () => ctx.slots.register(
              {
                name: "conversation.chat.turnTail",
                id: "dsh-bili-recap/turn-recovery",
                order: 60
              },
              RecapTail
            )
          );
          ctx.slots.inject(
            "sidebar.panellist",
            () => ctx.slots.register(
              {
                name: "sidebar.panellist",
                id: PANEL_ID,
                order: 30,
                label: () => t("nav")
              },
              BiliRecapIcon
            )
          );
          ctx.slots.inject(
            "main",
            () => ctx.slots.register(
              {
                name: "main",
                key: PANEL_ID,
                locale: NS
              },
              (props) => h(
                "div",
                { className: "bili-recap-page", style: { height: "100%", overflow: "auto" } },
                h("style", null, CSS),
                h(History, { ...props, t })
              )
            )
          );
        }
      };
    }
  });
})();

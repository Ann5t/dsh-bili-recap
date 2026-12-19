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

  // <stdin>
  window.__ModuleLoader__.load({
    id: "dsh-bili-recap",
    factory(require2) {
      const React = require2("react");
      const h = React.createElement;
      const { useEffect, useRef, useState } = React;
      let side, layout;
      function Tab({ useTabInfo, inputActions, sessionId }) {
        const { tab } = useTabInfo();
        const k = "bili-tab:" + sessionId + ":" + tab.id;
        const id = tab.navigation.params?.id || localStorage.getItem(k);
        useEffect(() => {
          if (id) localStorage.setItem(k, id);
        }, [id]);
        return id ? /* @__PURE__ */ React.createElement(Reader, { key: id, id, inputActions, full: true }) : /* @__PURE__ */ React.createElement(History, null);
      }
      function Reader({ id, inputActions, full = false }) {
        const [manual, copy] = useState("");
        const [html, set] = useState("");
        const [error, fail] = useState("");
        const frame = useRef(null);
        const key = "bili:" + id;
        useEffect(() => {
          let active = true;
          let title = "";
          const fetchReader = async () => {
            try {
              const r = await api("/reader", { id });
              if (!active) return;
              title = r.title || "";
              if (r.html) set(r.html);
            } catch (e) {
              if (active) fail(e.message);
            }
          };
          fetchReader();
          const save = (e) => {
            if (e.source !== frame.current?.contentWindow || e.data?.key !== key) return;
            if (typeof e.data.quote === "string") {
              const text = (title || "B\u7AD9\u89C6\u9891\u8D44\u6599") + " \xB7 " + e.data.quote + " [" + id + "]";
              if (!inputActions?.insertQuote?.(text)) copy(text);
              return;
            }
            if (e.data.state) localStorage.setItem(key, JSON.stringify(e.data.state));
          };
          window.addEventListener("message", save);
          return () => {
            active = false;
            window.removeEventListener("message", save);
          };
        }, [id, inputActions]);
        function restore() {
          let state;
          try {
            state = JSON.parse(localStorage.getItem(key) || "null");
          } catch {
          }
          frame.current?.contentWindow?.postMessage({ key, state: { more: true, ...state } }, "*");
        }
        return error ? /* @__PURE__ */ React.createElement("p", null, error) : html ? /* @__PURE__ */ React.createElement("div", { style: { height: full ? "100%" : "72vh", display: "flex", flexDirection: "column" } }, manual && /* @__PURE__ */ React.createElement("div", null, "\u590D\u5236\u5230\u9700\u8981\u7684\u4F1A\u8BDD", /* @__PURE__ */ React.createElement("input", { readOnly: true, onFocus: (e) => e.target.select(), value: manual }), /* @__PURE__ */ React.createElement("button", { onClick: () => copy("") }, "\u5173\u95ED")), /* @__PURE__ */ React.createElement(
          "iframe",
          {
            ref: frame,
            title: "\u89C6\u9891\u9605\u8BFB",
            sandbox: "allow-scripts allow-popups allow-popups-to-escape-sandbox",
            onLoad: restore,
            srcDoc: html,
            style: { width: "100%", flex: 1, minHeight: 0, border: 0, borderRadius: 12 }
          }
        )) : /* @__PURE__ */ React.createElement("p", null, "\u8F7D\u5165\u9605\u8BFB\u8BB0\u5F55\u2026");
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
      const link = {
        color: "#4776db",
        background: "transparent",
        cursor: "pointer",
        border: 0,
        padding: "6px 0",
        font: "inherit"
      };
      function Preview({ id, cached, mode, inputActions }) {
        const [info, set] = useState(null), [inline, show] = useState(false);
        useEffect(() => {
          let stop = false, timer;
          async function load(n = 0) {
            try {
              const r = await api("/reader", { id, preview: true });
              if (stop) return;
              set(r);
              if (!cached && r.waiting && n < 12) timer = setTimeout(() => load(n + 1), 2500);
            } catch {
              if (!stop) set({});
            }
          }
          load();
          return () => {
            stop = true;
            clearTimeout(timer);
          };
        }, [id, cached]);
        function open() {
          try {
            if (side) {
              side.openTab("biliReading", { params: { id } });
              return;
            }
          } catch {
          }
          show(!inline);
        }
        const b = info?.briefs || [], s = info?.stats;
        return /* @__PURE__ */ React.createElement("div", { style: { lineHeight: 1.85, overflowWrap: "anywhere" } }, info ? /* @__PURE__ */ React.createElement(React.Fragment, null, mode !== "L1" && info.intro?.text ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", { style: { whiteSpace: "pre-line" } }, info.intro.text), info.intro.url && /* @__PURE__ */ React.createElement("a", { href: info.intro.url, target: "_blank", rel: "noreferrer" }, info.intro.label)) : /* @__PURE__ */ React.createElement("p", null, info.lead || info.summary || b[0])) : "\u6B63\u5728\u8BFB\u53D6\u89C6\u9891\u8D44\u6599\u2026", /* @__PURE__ */ React.createElement("button", { style: link, onClick: open }, inline ? "\u6536\u8D77\u56FE\u6587" : "\u67E5\u770B\u5B8C\u6574\u56FE\u6587 \u2197"), cached ? /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("small", null, "\u5DF2\u590D\u7528\u5386\u53F2\u8D44\u6599 \xB7 \u672A\u91CD\u65B0\u5206\u6790\u89C6\u9891")) : s && /* @__PURE__ */ React.createElement("details", { style: { fontSize: 13, opacity: 0.78 } }, /* @__PURE__ */ React.createElement("summary", { style: { cursor: "pointer" } }, s.combined ? "" : "\u5B50\u4EE3\u7406\u5C0F\u8BA1 \xB7 ", s.seconds, " \u79D2 \xB7 ", s.price || "\u8D39\u7528\u672A\u77E5"), s.tokens ?? "\u672A\u77E5", " Token \xB7 \u4E3B\u4F1A\u8BDD ", s.main?.tokens ?? "\u2014", " \xB7 \u5B50\u4EE3\u7406 ", s.worker?.tokens ?? "\u2014", /* @__PURE__ */ React.createElement("br", null), "ASR ", s.audio ?? "\u2014", " \u79D2 \xB7 ", s.asrPrice, "\u3000\u6A21\u578B ", s.modelPrice, "\uFF08\u542B\u753B\u9762\uFF09", /* @__PURE__ */ React.createElement("br", null), s.basis), inline && /* @__PURE__ */ React.createElement(Reader, { id, inputActions }));
      }
      function History({ inputActions } = {}) {
        const [items, set] = useState(null);
        const [query, search] = useState("");
        const [selected, show] = useState("");
        const [err, fail] = useState("");
        const [notice, notify] = useState("");
        const request = useRef(0);
        const reload = async () => {
          const seq = ++request.current;
          try {
            const r = await api("/history");
            if (seq !== request.current) return;
            set(r.items);
            fail("");
          } catch (e) {
            if (seq === request.current) fail(e.message);
          }
        };
        useEffect(() => {
          reload();
          const refresh = () => {
            if (!document.hidden) reload();
          };
          document.addEventListener("visibilitychange", refresh);
          return () => document.removeEventListener("visibilitychange", refresh);
        }, []);
        async function cleanup(r) {
          if (!window.confirm("\u4EC5\u6E05\u7406\u5F53\u524D\u7248\u672C\u672A\u88AB\u6587\u6863\u6216\u8BC1\u636E\u5F15\u7528\u7684\u63A2\u7D22\u622A\u56FE\uFF1F")) return;
          try {
            const result = await api("/cleanup", { id: r.id, confirm: "unused-frames" });
            notify("\u5DF2\u6E05\u7406 " + result.count + " \u5F20\u672A\u5F15\u7528\u622A\u56FE");
            await reload();
          } catch (e) {
            fail(e.message);
          }
        }
        const term = query.trim().toLowerCase();
        const results = (items || []).filter(
          (r) => [r.id, r.title, r.owner, r.topic, r.headings].join(" ").toLowerCase().includes(term)
        );
        return /* @__PURE__ */ React.createElement("section", { className: "bili-recap-card" }, /* @__PURE__ */ React.createElement("div", { className: "bili-recap-card-head" }, /* @__PURE__ */ React.createElement("h2", { className: "bili-recap-h2" }, "\u89C6\u9891\u8D44\u6599"), /* @__PURE__ */ React.createElement(
          "button",
          {
            className: "bili-recap-btn",
            onClick: () => {
              notify("");
              reload();
            }
          },
          "\u5237\u65B0\u8FDB\u5EA6"
        )), /* @__PURE__ */ React.createElement(
          "input",
          {
            className: "bili-recap-input",
            type: "search",
            "aria-label": "\u641C\u7D22\u89C6\u9891\u8D44\u6599",
            placeholder: "\u6807\u9898\u3001\u4E3B\u9898\u3001UP \u4E3B\u6216 BV \u53F7",
            value: query,
            onChange: (e) => search(e.target.value)
          }
        ), err && /* @__PURE__ */ React.createElement("p", { role: "alert" }, "\u5237\u65B0\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002", err), !err && notice && /* @__PURE__ */ React.createElement("div", { role: "status" }, notice), !err && !results.length && /* @__PURE__ */ React.createElement("div", { role: "status", className: "bili-recap-desc" }, !items ? "\u6B63\u5728\u8BFB\u53D6\u8D44\u6599\u2026" : !items.length ? "\u8FD8\u6CA1\u6709\u89C6\u9891\u8D44\u6599\u3002\u5728\u4F1A\u8BDD\u91CC\u53D1\u9001 B \u7AD9\u89C6\u9891\u94FE\u63A5\u5373\u53EF\u5F00\u59CB\u3002" : /* @__PURE__ */ React.createElement(React.Fragment, null, "\u6CA1\u6709\u5339\u914D\u7684\u89C6\u9891\u3002", /* @__PURE__ */ React.createElement("button", { style: link, onClick: () => search("") }, "\u6E05\u7A7A\u641C\u7D22"))), results.map((r) => /* @__PURE__ */ React.createElement("div", { key: r.id, style: { padding: "10px 0", overflowWrap: "anywhere" } }, r.readable ? /* @__PURE__ */ React.createElement(
          "button",
          {
            className: "bili-recap-btn",
            style: { maxWidth: "100%", whiteSpace: "normal", textAlign: "left" },
            "aria-expanded": selected === r.id,
            onClick: () => show(selected === r.id ? "" : r.id)
          },
          r.title
        ) : /* @__PURE__ */ React.createElement("strong", null, r.title), /* @__PURE__ */ React.createElement("div", { className: "bili-recap-desc" }, [
          r.owner,
          r.legacy ? "\u5386\u53F2\u8BB0\u5F55" : r.readable ? "\u56FE\u6587\u8D44\u6599" : "\u6682\u65E0\u6210\u7A3F",
          r.status,
          formatBytes(r.bytes)
        ].filter(Boolean).join(" \xB7 ")), r.topic && /* @__PURE__ */ React.createElement("p", null, r.topic), r.readable && !r.legacy && side && layout && /* @__PURE__ */ React.createElement(
          "button",
          {
            style: link,
            onClick: () => {
              try {
                layout.selectPanel(null);
                const openWhenMounted = (remaining) => {
                  if (!side) return;
                  try {
                    side.openTab("biliReading", { params: { id: r.id } });
                  } catch {
                    if (remaining > 0) requestAnimationFrame(() => openWhenMounted(remaining - 1));
                    else layout?.selectPanel(PANEL_ID);
                  }
                };
                requestAnimationFrame(() => openWhenMounted(12));
              } catch {
                show(r.id);
                notify("\u8BF7\u5728\u4F1A\u8BDD\u4E2D\u6253\u5F00\u4FA7\u680F\uFF0C\u5F53\u524D\u5DF2\u5C55\u5F00\u6B63\u6587");
              }
            }
          },
          "\u5728\u5F53\u524D\u4F1A\u8BDD\u9605\u8BFB \u2197"
        ), selected === r.id && r.canClean && /* @__PURE__ */ React.createElement("button", { className: "bili-recap-btn", onClick: () => cleanup(r) }, "\u6E05\u7406\u672A\u5F15\u7528\u622A\u56FE"), r.readable && selected === r.id ? /* @__PURE__ */ React.createElement(Reader, { id: r.id, inputActions }) : null)));
      }
      const NS = "bili-recap";
      const PANEL_ID = "bili-recap-settings";
      const API_BASE = "/api/bili-recap";
      const SKIP_KEY = "dsh-bili-recap:skip-cookie-guide";
      const zh = {
        nav: "B\u7AD9\u89C6\u9891",
        eyebrow: "Bili Recap",
        title: "B\u7AD9\u89C6\u9891\u8BBE\u7F6E",
        subtitle: "\u7BA1\u7406 B \u7AD9\u767B\u5F55\u51ED\u636E\u4E0E FFmpeg \u8FD0\u884C\u65F6\u3002\u5728\u804A\u5929\u91CC\u53D1\u4E00\u4E2A B \u7AD9\u89C6\u9891\u94FE\u63A5\u6216\u8BF4\u201C\u603B\u7ED3\u8FD9\u4E2A\u89C6\u9891\u201D\u5C31\u4F1A\u81EA\u52A8\u5F00\u59CB\u3002",
        loading: "\u6B63\u5728\u8BFB\u53D6\u63D2\u4EF6\u72B6\u6001\u2026",
        loadFailed: "\u65E0\u6CD5\u8BFB\u53D6\u63D2\u4EF6\u72B6\u6001\u3002",
        retryLoad: "\u91CD\u65B0\u8BFB\u53D6",
        cookieTitle: "B \u7AD9\u8D26\u53F7\uFF08\u53EF\u9009\uFF09",
        cookieDesc: "\u914D\u7F6E\u540E\uFF0C\u53EF\u8BBF\u95EE\u767B\u5F55\u53EF\u89C1\u3001\u5927\u4F1A\u5458\u753B\u8D28\u6216\u8D26\u53F7\u6709\u6743\u89C2\u770B\u7684\u6295\u7A3F\uFF1B\u4E0D\u586B\u4E5F\u80FD\u603B\u7ED3\u516C\u5F00\u89C6\u9891\u3002",
        configured: "\u5DF2\u914D\u7F6E",
        notConfigured: "\u672A\u914D\u7F6E",
        cookieConfiguredDesc: "\u5DF2\u914D\u7F6E B \u7AD9 Cookie\u3002\u63D2\u4EF6\u4F1A\u7528\u5B83\u8BBF\u95EE\u4F60\u6709\u6743\u9650\u7684\u5185\u5BB9\uFF0C\u5DF2\u4FDD\u5B58\u7684\u503C\u4E0D\u4F1A\u663E\u793A\u5728\u754C\u9762\u4E0A\u3002",
        cookieGuideIntro: "\u9996\u6B21\u4F7F\u7528\u6309\u4E0B\u5217\u6B65\u9AA4\u83B7\u53D6 SESSDATA \u7684\u503C\uFF08\u53EA\u4FDD\u5B58\u5728\u672C\u673A DSH \u51ED\u636E\u5E93\uFF09\uFF1A",
        cookieStep1: "\u5728\u6D4F\u89C8\u5668\u6253\u5F00 bilibili.com \u5E76\u767B\u5F55\u3002",
        cookieStep2: "\u6309 F12 \u6253\u5F00\u5F00\u53D1\u8005\u5DE5\u5177\uFF0C\u5207\u5230\u201C\u5E94\u7528\u201D\uFF08Application\uFF09\u2192 Cookies \u2192 https://www.bilibili.com\u3002",
        cookieStep3: "\u627E\u5230 SESSDATA\uFF0C\u590D\u5236\u5B83\u7684\u201C\u503C\u201D\uFF08Value\uFF09\u3002",
        cookieStep4: "\u628A\u503C\u7C98\u8D34\u5230\u4E0B\u9762\u8FD9\u4E00\u884C\uFF1A\u4E0D\u7528\u5199 SESSDATA=\uFF0C\u4E5F\u4E0D\u7528\u5E26\u5206\u53F7\u3002",
        cookieSessdataLabel: "SESSDATA\uFF08\u5FC5\u586B\uFF0C\u767B\u5F55\u51ED\u8BC1\uFF09",
        cookieSessdataDesc: "B \u7AD9\u7684\u767B\u5F55\u4F1A\u8BDD Cookie\uFF1A\u63D2\u4EF6\u7528\u5B83\u4EE3\u8868\u4F60\u7684\u8D26\u53F7\u8BFB\u53D6\u767B\u5F55\u53EF\u89C1\u5185\u5BB9\u3002\u5B83\u662F\u552F\u4E00\u9700\u8981\u586B\u5199\u7684\u5B57\u6BB5\u3002",
        cookieSessdataPlaceholder: "\u7C98\u8D34 SESSDATA \u7684\u503C",
        cookieSave: "\u4FDD\u5B58 Cookie",
        cookieReplace: "\u66F4\u6362 Cookie",
        cookieCancel: "\u53D6\u6D88",
        cookieClear: "\u6E05\u9664 Cookie",
        cookieSkip: "\u6682\u4E0D\u914D\u7F6E\uFF0C\u4EC5\u4F7F\u7528\u516C\u5F00\u8BBF\u95EE",
        cookieSetup: "\u914D\u7F6E B \u7AD9\u8D26\u53F7",
        cookieSkipped: "\u672A\u914D\u7F6E B \u7AD9\u8D26\u53F7\uFF0C\u5F53\u524D\u6309\u516C\u5F00\u8BBF\u95EE\u5904\u7406\u3002",
        cookieEmptyError: "\u8BF7\u5148\u586B\u5199 SESSDATA \u7684\u503C\u3002",
        cookieSaved: "B \u7AD9 Cookie \u5DF2\u4FDD\u5B58\u3002",
        cookieCleared: "B \u7AD9 Cookie \u5DF2\u6E05\u9664\u3002",
        cookieClearConfirm: "\u6E05\u9664\u5DF2\u4FDD\u5B58\u7684 B \u7AD9 Cookie\uFF1F\u6E05\u9664\u540E\u5C06\u6309\u516C\u5F00\u8BBF\u95EE\u5904\u7406\u3002",
        ffmpegTitle: "FFmpeg \u8FD0\u884C\u65F6",
        ffmpegDesc: "\u7528\u6765\u628A\u97F3\u8F68\u5207\u6210 ASR \u5206\u7247\uFF0C\u4EE5\u53CA\u6309\u65F6\u95F4\u70B9\u62BD\u5E27\u3002\u4F18\u5148\u7528\u672C\u673A\u5DF2\u6709\u7248\u672C\uFF1B\u6CA1\u6709\u65F6\u81EA\u52A8\u4E0B\u8F7D\u6258\u7BA1\u7248\u672C\u5230 DSH \u7F13\u5B58\u5E76\u6821\u9A8C\u3002",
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
        ffmpegDownloadingText: "\u6B63\u5728\u4E0B\u8F7D\u4FBF\u643A\u7248 FFmpeg\uFF08\u6765\u81EA gyan.dev\uFF0C\u7EA6 119 MB\uFF09\u2026",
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
        downloadStarted: "\u5DF2\u5F00\u59CB\u4E0B\u8F7D FFmpeg\u3002",
        ffmpegManualNotUsed: "\u5DF2\u4FDD\u5B58\u7684\u624B\u52A8\u8DEF\u5F84\u5F53\u524D\u672A\u88AB\u4F7F\u7528\uFF0C\u6B63\u5728\u4F7F\u7528\u81EA\u52A8\u68C0\u6D4B\u5230\u7684\u7248\u672C\u3002",
        dataTitle: "\u8F93\u51FA\u4E0E\u6570\u636E",
        dataDesc: "\u6BCF\u4E2A\u89C6\u9891\u4F1A\u751F\u6210\u4E00\u4E2A\u672C\u5730\u6587\u4EF6\u5939\uFF1Asummary.md\u3001images/ \u548C\u81EA\u52A8\u5BFC\u51FA\u7684\u5355\u6587\u4EF6 summary.html\u3002\u5B8C\u6574\u8F6C\u5199\u4E5F\u4F1A\u4FDD\u5B58\u5728\u540C\u76EE\u5F55\u7684 transcript.txt\uFF0C\u4E0D\u8FDB\u5165\u4E3B\u5BF9\u8BDD\u4E0A\u4E0B\u6587\u3002",
        dataDirLabel: "\u6570\u636E\u76EE\u5F55",
        versionLabel: "\u7248\u672C"
      };
      const en = {
        nav: "Bilibili videos",
        eyebrow: "Bili Recap",
        title: "Bilibili video settings",
        subtitle: 'Manage Bilibili sign-in credentials and the FFmpeg runtime. Send a Bilibili video link in chat or say "summarize this video" to start automatically.',
        loading: "Reading plugin state\u2026",
        loadFailed: "Could not read plugin state.",
        retryLoad: "Try again",
        cookieTitle: "Bilibili account (optional)",
        cookieDesc: "Configure it to access login-only videos, higher quality, or uploads your account can view. Public videos work without it.",
        configured: "Configured",
        notConfigured: "Not configured",
        cookieConfiguredDesc: "A Bilibili Cookie is stored. The plugin uses it for content your account can access; the saved value is never shown here.",
        cookieGuideIntro: "First-time setup \u2014 get the SESSDATA value using these steps (stored only in the local DSH credential store):",
        cookieStep1: "Open bilibili.com in your browser and sign in.",
        cookieStep2: "Press F12 to open DevTools, then choose Application \u2192 Cookies \u2192 https://www.bilibili.com.",
        cookieStep3: "Find SESSDATA and copy its Value.",
        cookieStep4: "Paste the value into the single field below. No cookie name or semicolon is needed.",
        cookieSessdataLabel: "SESSDATA (required, session credential)",
        cookieSessdataDesc: "Bilibili login-session cookie. The plugin uses it to read login-only content as your account; it is the only field you need to fill in.",
        cookieSessdataPlaceholder: "Paste the SESSDATA Value",
        cookieSave: "Save Cookie",
        cookieReplace: "Replace Cookie",
        cookieCancel: "Cancel",
        cookieClear: "Clear Cookie",
        cookieSkip: "Skip for now \u2014 public access only",
        cookieSetup: "Set up Bilibili account",
        cookieSkipped: "No Bilibili account configured; currently using public access.",
        cookieEmptyError: "Enter the SESSDATA value first.",
        cookieSaved: "Bilibili Cookie saved.",
        cookieCleared: "Bilibili Cookie cleared.",
        cookieClearConfirm: "Clear the saved Bilibili Cookie? Public access will be used afterwards.",
        ffmpegTitle: "FFmpeg runtime",
        ffmpegDesc: "Used to split audio for ASR and to extract frames at timestamps. An existing local FFmpeg is preferred; otherwise the plugin downloads and verifies a managed copy in the DSH cache.",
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
        ffmpegDownloadingText: "Downloading the portable FFmpeg build from gyan.dev (about 119 MB)\u2026",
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
        downloadStarted: "FFmpeg download started.",
        ffmpegManualNotUsed: "The saved manual path is not currently used; the automatically detected version is active.",
        dataTitle: "Output and data",
        dataDesc: "Each video gets a local folder with summary.md, images/, and an automatically exported single-file summary.html. The full transcript is saved next to them as transcript.txt and stays out of the main conversation context.",
        dataDirLabel: "Data directory",
        versionLabel: "Version"
      };
      const CSS = `
.bili-recap-page{box-sizing:border-box;height:100%;overflow-y:auto;padding:24px 28px 44px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;line-height:20px}
.bili-recap-inner{max-width:780px;margin:0 auto;display:flex;flex-direction:column;gap:16px}
.bili-recap-eyebrow{font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--dsw-alias-brand-primary)}
.bili-recap-title{margin:4px 0 0;font-size:20px;line-height:28px;font-weight:600}
.bili-recap-subtitle{margin:6px 0 0;color:var(--dsw-alias-label-secondary)}
.bili-recap-card{box-sizing:border-box;padding:16px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:10px}
.bili-recap-card-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
.bili-recap-h2{margin:0;font-size:15px;line-height:22px;font-weight:600}
.bili-recap-desc{margin:0;color:var(--dsw-alias-label-secondary)}
.bili-recap-muted{color:var(--dsw-alias-label-secondary)}
.bili-recap-ok{color:var(--dsw-alias-state-success-primary)}
.bili-recap-warn{color:var(--dsw-alias-state-warn-primary)}
.bili-recap-error{color:var(--dsw-alias-state-error-primary)}
.bili-recap-badge{display:inline-flex;align-items:center;box-sizing:border-box;padding:2px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);font-size:12px;line-height:16px;white-space:nowrap;color:var(--dsw-alias-label-secondary)}
.bili-recap-badge--ok{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.bili-recap-badge--warn{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}
.bili-recap-badge--error{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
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
.bili-recap-input::placeholder{color:var(--dsw-alias-state-idle-primary)}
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
.bili-recap-notice{border:1px solid var(--dsw-alias-state-success-primary);border-radius:10px;padding:8px 12px;color:var(--dsw-alias-state-success-primary);background:var(--dsw-alias-bg-layer-1)}
.bili-recap-error-box{border:1px solid var(--dsw-alias-state-error-primary);border-radius:10px;padding:8px 12px;color:var(--dsw-alias-state-error-primary);background:var(--dsw-alias-bg-layer-1);white-space:pre-wrap;word-break:break-word}
.bili-recap-footer{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;color:var(--dsw-alias-label-secondary);font-size:12px;padding-top:2px}
@media (max-width:640px){.bili-recap-page{padding:16px 14px 30px}}
`.trim();
      function readSkipped() {
        try {
          return window.localStorage.getItem(SKIP_KEY) === "1";
        } catch {
          return false;
        }
      }
      function writeSkipped(value) {
        try {
          window.localStorage.setItem(SKIP_KEY, value ? "1" : "0");
        } catch {
        }
      }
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
      function BiliRecapPage({ t }) {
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
        const [error, setError] = useState("");
        const [notice, setNotice] = useState("");
        const [busy, setBusy] = useState("");
        const [sessdataDraft, setSessdataDraft] = useState("");
        const [showCookieForm, setShowCookieForm] = useState(false);
        const [skipped, setSkipped] = useState(readSkipped);
        const [pathDraft, setPathDraft] = useState("");
        const [pathInitialized, setPathInitialized] = useState(false);
        const autoAttempted = useRef(false);
        useEffect(() => {
          let alive = true;
          api("/state").then((data) => {
            if (!alive) return;
            setState(data);
            setLoadError("");
          }).catch((reason) => {
            if (alive) setLoadError(String(reason?.message ?? reason));
          });
          return () => {
            alive = false;
          };
        }, []);
        useEffect(() => {
          if (state && !pathInitialized) {
            setPathDraft(state.manualFfmpegPath || "");
            setPathInitialized(true);
          }
        }, [state, pathInitialized]);
        const ffmpegStatus = state?.ffmpeg?.status;
        useEffect(() => {
          if (ffmpegStatus !== "downloading" && ffmpegStatus !== "extracting") return void 0;
          let alive = true;
          const timer = window.setInterval(() => {
            api("/state").then((data) => {
              if (alive) setState(data);
            }).catch((reason) => {
              if (alive) setError(String(reason?.message ?? reason));
            });
          }, 1e3);
          return () => {
            alive = false;
            window.clearInterval(timer);
          };
        }, [ffmpegStatus]);
        useEffect(() => {
          if (ffmpegStatus === "missing" && !autoAttempted.current) {
            autoAttempted.current = true;
            api("/ffmpeg/download", {}).then((data) => {
              if (data?.ffmpeg)
                setState((previous) => previous ? { ...previous, ffmpeg: data.ffmpeg } : previous);
            }).catch((reason) => {
              setError(String(reason?.message ?? reason));
            });
          }
        }, [ffmpegStatus]);
        async function reloadState() {
          const data = await api("/state");
          setState(data);
          return data;
        }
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
          run("cookie", async () => {
            const result = await api("/cookie", { sessdata: sessdataDraft.trim() });
            setSessdataDraft("");
            setShowCookieForm(false);
            setState(
              (previous) => previous ? { ...previous, cookie: result.cookie ?? previous.cookie } : previous
            );
            setNotice(tr("cookieSaved"));
          });
        }
        function clearCookie() {
          if (!window.confirm(tr("cookieClearConfirm"))) return;
          run("clear-cookie", async () => {
            const result = await api("/cookie/clear", {});
            setSessdataDraft("");
            setShowCookieForm(false);
            setState(
              (previous) => previous ? { ...previous, cookie: result.cookie ?? previous.cookie } : previous
            );
            setNotice(tr("cookieCleared"));
          });
        }
        function skipCookie() {
          setSkipped(true);
          writeSkipped(true);
          setSessdataDraft("");
        }
        function setupCookie() {
          setSkipped(false);
          writeSkipped(false);
        }
        function downloadFfmpeg() {
          run("download", async () => {
            const result = await api("/ffmpeg/download", {});
            mergeFfmpegResult(result);
            setNotice(tr("downloadStarted"));
          });
        }
        function redetectFfmpeg() {
          run("redetect", async () => {
            const result = await api("/ffmpeg/redetect", {});
            mergeFfmpegResult(result);
            setNotice(tr("ffmpegRedetected"));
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
            setNotice(tr("ffmpegPathSaved"));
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
          const configured = state?.cookie?.configured === true;
          const editing = showCookieForm || !configured && !skipped;
          const children = [
            h(
              "div",
              { className: "bili-recap-card-head" },
              h("h2", { className: "bili-recap-h2" }, tr("cookieTitle")),
              h(
                "span",
                {
                  className: `bili-recap-badge ${configured ? "bili-recap-badge--ok" : "bili-recap-badge--idle"}`
                },
                configured ? tr("configured") : tr("notConfigured")
              )
            ),
            h("p", { className: "bili-recap-desc" }, tr("cookieDesc"))
          ];
          if (configured) {
            children.push(h("p", { className: "bili-recap-muted" }, tr("cookieConfiguredDesc")));
            if (!showCookieForm) {
              children.push(
                h(
                  "div",
                  { className: "bili-recap-actions" },
                  button(tr("cookieReplace"), () => setShowCookieForm(true)),
                  button(tr("cookieClear"), clearCookie)
                )
              );
            }
          } else if (skipped && !showCookieForm) {
            children.push(h("p", { className: "bili-recap-muted" }, tr("cookieSkipped")));
            children.push(
              h(
                "div",
                { className: "bili-recap-actions" },
                button(tr("cookieSetup"), setupCookie, { primary: true })
              )
            );
          }
          if (editing) {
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
                button(tr("cookieSave"), saveCookie, { primary: true }),
                configured ? button(tr("cookieCancel"), () => {
                  setShowCookieForm(false);
                  setSessdataDraft("");
                }) : button(tr("cookieSkip"), skipCookie)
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
            children.push(h("p", { className: "bili-recap-warn" }, tr("ffmpegMissingText")));
            children.push(
              h(
                "div",
                { className: "bili-recap-actions" },
                button(tr("ffmpegDownload"), downloadFfmpeg, { primary: true }),
                button(tr("ffmpegRedetect"), redetectFfmpeg)
              )
            );
          } else if (status === "error") {
            children.push(h("p", { className: "bili-recap-error" }, ff.error || tr("ffmpegStatusError")));
            children.push(
              h(
                "div",
                { className: "bili-recap-actions" },
                button(tr("ffmpegRetryDownload"), downloadFfmpeg, { primary: true }),
                button(tr("ffmpegRedetect"), redetectFfmpeg)
              )
            );
          } else {
            children.push(h("p", { className: "bili-recap-muted" }, tr("loading")));
          }
          children.push(
            h(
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
            )
          );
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
          h("div", { className: "bili-recap-eyebrow" }, tr("eyebrow")),
          h("h1", { className: "bili-recap-title" }, tr("title")),
          h("p", { className: "bili-recap-subtitle" }, tr("subtitle"))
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
                    api("/state").then(setState).catch((reason) => setLoadError(String(reason?.message ?? reason)));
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
            cookieCard(),
            ffmpegCard(),
            dataCard()
          ];
        }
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
          const t = ctx.locale.bind(NS);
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
                h("div", { className: "bili-recap-inner" }, h(History, props))
              )
            )
          );
        }
      };
    }
  });
})();

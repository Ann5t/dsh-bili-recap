window.__ModuleLoader__.load({
  id: 'dsh-bili-recap',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React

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
        const state = JSON.parse(localStorage.getItem(key) || "null");
        frame.current?.contentWindow?.postMessage({ key, state: { ...state, more: true } }, "*");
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
      const [items, set] = useState([]);
      const [query, search] = useState("");
      const [selected, show] = useState("");
      const [err, fail] = useState("");
      const reload = () => api("/history").then((r) => set(r.items)).catch((e) => fail(e.message));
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
          fail("\u5DF2\u6E05\u7406 " + result.count + " \u5F20\u672A\u5F15\u7528\u622A\u56FE");
          await reload();
        } catch (e) {
          fail(e.message);
        }
      }
      return /* @__PURE__ */ React.createElement("section", { className: "bili-recap-card" }, /* @__PURE__ */ React.createElement("h2", null, "\u89C6\u9891\u8D44\u6599"), /* @__PURE__ */ React.createElement("input", { placeholder: "\u6807\u9898\u3001\u4E3B\u9898\u3001UP \u4E3B\u6216 BV \u53F7", value: query, onChange: (e) => search(e.target.value) }), /* @__PURE__ */ React.createElement("button", { className: "bili-recap-btn", onClick: reload }, "\u5237\u65B0\u8FDB\u5EA6"), /* @__PURE__ */ React.createElement("p", null, err), items.filter(
        (r) => [r.id, r.title, r.owner, r.topic, r.headings].join(" ").toLowerCase().includes(query.toLowerCase())
      ).map((r) => /* @__PURE__ */ React.createElement("div", { key: r.id, style: { padding: "10px 0" } }, /* @__PURE__ */ React.createElement("button", { className: "bili-recap-btn", onClick: () => show(selected === r.id ? "" : r.id) }, r.title), /* @__PURE__ */ React.createElement("div", null, r.owner, " \xB7 ", r.legacy ? "\u5386\u53F2\u8BB0\u5F55" : "\u56FE\u6587\u8D44\u6599", " \xB7 ", r.status, " \xB7 ", formatBytes(r.bytes)), r.topic && /* @__PURE__ */ React.createElement("p", null, r.topic), !r.legacy && side && layout && /* @__PURE__ */ React.createElement(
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
              fail("\u8BF7\u5728\u4F1A\u8BDD\u4E2D\u6253\u5F00\u4FA7\u680F\uFF0C\u5F53\u524D\u5DF2\u5C55\u5F00\u6B63\u6587");
            }
          }
        },
        "\u5728\u5F53\u524D\u4F1A\u8BDD\u9605\u8BFB \u2197"
      ), selected === r.id && r.canClean && /* @__PURE__ */ React.createElement("button", { className: "bili-recap-btn", onClick: () => cleanup(r) }, "\u6E05\u7406\u672A\u5F15\u7528\u622A\u56FE"), selected === r.id ? /* @__PURE__ */ React.createElement(Reader, { id: r.id, inputActions }) : null)));
    }
    const NS = 'bili-recap'
    const PANEL_ID = 'bili-recap-settings'
    const API_BASE = '/api/bili-recap'
    const SKIP_KEY = 'dsh-bili-recap:skip-cookie-guide'

    const zh = {
      nav: 'B站视频',
      eyebrow: 'Bili Recap',
      title: 'B站视频设置',
      subtitle: '管理 B 站登录凭据与 FFmpeg 运行时。在聊天里发一个 B 站视频链接或说“总结这个视频”就会自动开始。',
      loading: '正在读取插件状态…',
      loadFailed: '无法读取插件状态。',
      retryLoad: '重新读取',
      cookieTitle: 'B 站账号（可选）',
      cookieDesc: '配置后，可访问登录可见、大会员画质或账号有权观看的投稿；不填也能总结公开视频。',
      configured: '已配置',
      notConfigured: '未配置',
      cookieConfiguredDesc: '已配置 B 站 Cookie。插件会用它访问你有权限的内容，已保存的值不会显示在界面上。',
      cookieGuideIntro: '首次使用按下列步骤获取 SESSDATA 的值（只保存在本机 DSH 凭据库）：',
      cookieStep1: '在浏览器打开 bilibili.com 并登录。',
      cookieStep2: '按 F12 打开开发者工具，切到“应用”（Application）→ Cookies → https://www.bilibili.com。',
      cookieStep3: '找到 SESSDATA，复制它的“值”（Value）。',
      cookieStep4: '把值粘贴到下面这一行：不用写 SESSDATA=，也不用带分号。',
      cookieSessdataLabel: 'SESSDATA（必填，登录凭证）',
      cookieSessdataDesc: 'B 站的登录会话 Cookie：插件用它代表你的账号读取登录可见内容。它是唯一需要填写的字段。',
      cookieSessdataPlaceholder: '粘贴 SESSDATA 的值',
      cookieSave: '保存 Cookie',
      cookieReplace: '更换 Cookie',
      cookieCancel: '取消',
      cookieClear: '清除 Cookie',
      cookieSkip: '暂不配置，仅使用公开访问',
      cookieSetup: '配置 B 站账号',
      cookieSkipped: '未配置 B 站账号，当前按公开访问处理。',
      cookieEmptyError: '请先填写 SESSDATA 的值。',
      cookieSaved: 'B 站 Cookie 已保存。',
      cookieCleared: 'B 站 Cookie 已清除。',
      cookieClearConfirm: '清除已保存的 B 站 Cookie？清除后将按公开访问处理。',
      ffmpegTitle: 'FFmpeg 运行时',
      ffmpegDesc: '用来把音轨切成 ASR 分片，以及按时间点抽帧。优先用本机已有版本；没有时自动下载托管版本到 DSH 缓存并校验。',
      ffmpegStatusOk: '可用',
      ffmpegStatusMissing: '未找到',
      ffmpegStatusDownloading: '下载中',
      ffmpegStatusExtracting: '校验并解压中',
      ffmpegStatusError: '不可用',
      ffmpegStatusUnchecked: '未检测',
      ffmpegVersion: '版本',
      ffmpegPathLabel: '路径',
      ffmpegSourceLabel: '来源',
      ffmpegSourceManual: '手动设置',
      ffmpegSourcePath: '系统 PATH',
      ffmpegSourceManaged: '插件托管',
      ffmpegDownloadingText: '正在下载便携版 FFmpeg（来自 gyan.dev，约 119 MB）…',
      ffmpegExtractingText: '下载完成，正在校验 SHA-256 并解压…',
      ffmpegMissingText: '未找到 FFmpeg。会自动下载约 119 MB 的便携版，校验后放进 DSH 缓存目录。',
      ffmpegRetryDownload: '重试下载',
      ffmpegDownload: '下载 FFmpeg',
      ffmpegRedetect: '重新检测',
      ffmpegManualLabel: '手动指定 ffmpeg 路径（可选）',
      ffmpegManualPlaceholder: '例如 C:\\ffmpeg\\bin\\ffmpeg.exe',
      ffmpegSavePath: '保存路径',
      ffmpegClearPath: '清除手动路径',
      ffmpegPathSaved: '已保存 FFmpeg 路径并重新检测。',
      ffmpegPathCleared: '已清除手动路径。',
      ffmpegRedetected: '已重新检测 FFmpeg。',
      ffmpegPathEmptyError: '请先填写 ffmpeg 执行文件路径。',
      downloadStarted: '已开始下载 FFmpeg。',
      ffmpegManualNotUsed: '已保存的手动路径当前未被使用，正在使用自动检测到的版本。',
      dataTitle: '输出与数据',
      dataDesc: '每个视频会生成一个本地文件夹：summary.md、images/ 和自动导出的单文件 summary.html。完整转写也会保存在同目录的 transcript.txt，不进入主对话上下文。',
      dataDirLabel: '数据目录',
      versionLabel: '版本',
    }

    const en = {
      nav: 'Bilibili videos',
      eyebrow: 'Bili Recap',
      title: 'Bilibili video settings',
      subtitle: 'Manage Bilibili sign-in credentials and the FFmpeg runtime. Send a Bilibili video link in chat or say "summarize this video" to start automatically.',
      loading: 'Reading plugin state…',
      loadFailed: 'Could not read plugin state.',
      retryLoad: 'Try again',
      cookieTitle: 'Bilibili account (optional)',
      cookieDesc: 'Configure it to access login-only videos, higher quality, or uploads your account can view. Public videos work without it.',
      configured: 'Configured',
      notConfigured: 'Not configured',
      cookieConfiguredDesc: 'A Bilibili Cookie is stored. The plugin uses it for content your account can access; the saved value is never shown here.',
      cookieGuideIntro: 'First-time setup — get the SESSDATA value using these steps (stored only in the local DSH credential store):',
      cookieStep1: 'Open bilibili.com in your browser and sign in.',
      cookieStep2: 'Press F12 to open DevTools, then choose Application → Cookies → https://www.bilibili.com.',
      cookieStep3: 'Find SESSDATA and copy its Value.',
      cookieStep4: 'Paste the value into the single field below. No cookie name or semicolon is needed.',
      cookieSessdataLabel: 'SESSDATA (required, session credential)',
      cookieSessdataDesc: 'Bilibili login-session cookie. The plugin uses it to read login-only content as your account; it is the only field you need to fill in.',
      cookieSessdataPlaceholder: 'Paste the SESSDATA Value',
      cookieSave: 'Save Cookie',
      cookieReplace: 'Replace Cookie',
      cookieCancel: 'Cancel',
      cookieClear: 'Clear Cookie',
      cookieSkip: 'Skip for now — public access only',
      cookieSetup: 'Set up Bilibili account',
      cookieSkipped: 'No Bilibili account configured; currently using public access.',
      cookieEmptyError: 'Enter the SESSDATA value first.',
      cookieSaved: 'Bilibili Cookie saved.',
      cookieCleared: 'Bilibili Cookie cleared.',
      cookieClearConfirm: 'Clear the saved Bilibili Cookie? Public access will be used afterwards.',
      ffmpegTitle: 'FFmpeg runtime',
      ffmpegDesc: 'Used to split audio for ASR and to extract frames at timestamps. An existing local FFmpeg is preferred; otherwise the plugin downloads and verifies a managed copy in the DSH cache.',
      ffmpegStatusOk: 'Available',
      ffmpegStatusMissing: 'Not found',
      ffmpegStatusDownloading: 'Downloading',
      ffmpegStatusExtracting: 'Verifying and extracting',
      ffmpegStatusError: 'Unavailable',
      ffmpegStatusUnchecked: 'Not checked',
      ffmpegVersion: 'Version',
      ffmpegPathLabel: 'Path',
      ffmpegSourceLabel: 'Source',
      ffmpegSourceManual: 'Manual path',
      ffmpegSourcePath: 'System PATH',
      ffmpegSourceManaged: 'Managed by plugin',
      ffmpegDownloadingText: 'Downloading the portable FFmpeg build from gyan.dev (about 119 MB)…',
      ffmpegExtractingText: 'Download finished. Verifying SHA-256 and extracting…',
      ffmpegMissingText: 'FFmpeg was not found. The plugin will download the portable build (about 119 MB), verify it, and place it in the DSH cache.',
      ffmpegRetryDownload: 'Retry download',
      ffmpegDownload: 'Download FFmpeg',
      ffmpegRedetect: 'Check again',
      ffmpegManualLabel: 'Manual ffmpeg path (optional)',
      ffmpegManualPlaceholder: 'for example C:\\ffmpeg\\bin\\ffmpeg.exe',
      ffmpegSavePath: 'Save path',
      ffmpegClearPath: 'Clear manual path',
      ffmpegPathSaved: 'FFmpeg path saved and checked.',
      ffmpegPathCleared: 'Manual path cleared.',
      ffmpegRedetected: 'FFmpeg checked again.',
      ffmpegPathEmptyError: 'Enter the ffmpeg executable path first.',
      downloadStarted: 'FFmpeg download started.',
      ffmpegManualNotUsed: 'The saved manual path is not currently used; the automatically detected version is active.',
      dataTitle: 'Output and data',
      dataDesc: 'Each video gets a local folder with summary.md, images/, and an automatically exported single-file summary.html. The full transcript is saved next to them as transcript.txt and stays out of the main conversation context.',
      dataDirLabel: 'Data directory',
      versionLabel: 'Version',
    }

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
`.trim()

    function readSkipped() {
      try { return window.localStorage.getItem(SKIP_KEY) === '1' } catch { return false }
    }

    function writeSkipped(value) {
      try { window.localStorage.setItem(SKIP_KEY, value ? '1' : '0') } catch { /* local storage may be unavailable */ }
    }

    async function api(path, payload) {
      const init = { method: payload === undefined ? 'GET' : 'POST', credentials: 'same-origin' }
      if (payload !== undefined) {
        init.headers = { 'content-type': 'application/json' }
        init.body = JSON.stringify(payload)
      }
      let response
      try {
        response = await fetch(API_BASE + path, init)
      } catch (error) {
        throw new Error(String(error?.message ?? error))
      }
      let data = null
      try { data = await response.json() } catch { /* not JSON */ }
      if (!response.ok || data?.ok === false) {
        throw new Error(String(data?.error || `HTTP ${response.status}`))
      }
      return data || {}
    }

    function formatBytes(value) {
      const number = Number(value)
      if (!Number.isFinite(number) || number < 0) return ''
      return `${(number / 1048576).toFixed(1)} MB`
    }

    function BiliRecapIcon({ size = 18, active = false }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, style: { display: 'block', opacity: active ? 1 : 0.82 },
      },
        h('rect', { x: 2.8, y: 5.2, width: 18.4, height: 13.6, rx: 3 }),
        h('path', { d: 'M9.8 9.1l4.7 3.3-4.7 3.3z', fill: 'currentColor', stroke: 'none' }),
        h('path', { d: 'M6.3 2.9l2 2.3M17.7 2.9l-2 2.3' }),
      )
    }

    function BiliRecapPage({ t }) {
      const tr = (key) => {
        try {
          const translated = typeof t === 'function' ? t(key) : ''
          if (typeof translated === 'string' && translated !== '' && translated !== key) return translated
        } catch { /* fall through */ }
        return zh[key] ?? en[key] ?? key
      }

      const [state, setState] = useState(null)
      const [loadError, setLoadError] = useState('')
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [busy, setBusy] = useState('')
      const [sessdataDraft, setSessdataDraft] = useState('')
      const [showCookieForm, setShowCookieForm] = useState(false)
      const [skipped, setSkipped] = useState(readSkipped)
      const [pathDraft, setPathDraft] = useState('')
      const [pathInitialized, setPathInitialized] = useState(false)
      const autoAttempted = useRef(false)

      useEffect(() => {
        let alive = true
        api('/state').then((data) => {
          if (!alive) return
          setState(data)
          setLoadError('')
        }).catch((reason) => {
          if (alive) setLoadError(String(reason?.message ?? reason))
        })
        return () => { alive = false }
      }, [])

      useEffect(() => {
        if (state && !pathInitialized) {
          setPathDraft(state.manualFfmpegPath || '')
          setPathInitialized(true)
        }
      }, [state, pathInitialized])

      const ffmpegStatus = state?.ffmpeg?.status
      useEffect(() => {
        if (ffmpegStatus !== 'downloading' && ffmpegStatus !== 'extracting') return undefined
        let alive = true
        const timer = window.setInterval(() => {
          api('/state').then((data) => {
            if (alive) setState(data)
          }).catch((reason) => {
            if (alive) setError(String(reason?.message ?? reason))
          })
        }, 1000)
        return () => {
          alive = false
          window.clearInterval(timer)
        }
      }, [ffmpegStatus])

      useEffect(() => {
        if (ffmpegStatus === 'missing' && !autoAttempted.current) {
          autoAttempted.current = true
          api('/ffmpeg/download', {}).then((data) => {
            if (data?.ffmpeg) setState((previous) => (previous ? { ...previous, ffmpeg: data.ffmpeg } : previous))
          }).catch((reason) => {
            setError(String(reason?.message ?? reason))
          })
        }
      }, [ffmpegStatus])

      async function reloadState() {
        const data = await api('/state')
        setState(data)
        return data
      }

      async function run(action, task) {
        if (busy !== '') return
        setBusy(action)
        setError('')
        setNotice('')
        try {
          await task()
        } catch (reason) {
          setError(String(reason?.message ?? reason))
        } finally {
          setBusy('')
        }
      }

      function mergeFfmpegResult(data) {
        setState((previous) => previous ? {
          ...previous,
          ffmpeg: data.ffmpeg ?? previous.ffmpeg,
          manualFfmpegPath: data.manualFfmpegPath ?? previous.manualFfmpegPath,
        } : previous)
      }

      function saveCookie() {
        if (sessdataDraft.trim() === '') {
          setError(tr('cookieEmptyError'))
          return
        }
        run('cookie', async () => {
          const result = await api('/cookie', { sessdata: sessdataDraft.trim() })
          setSessdataDraft('')
          setShowCookieForm(false)
          setState((previous) => previous ? { ...previous, cookie: result.cookie ?? previous.cookie } : previous)
          setNotice(tr('cookieSaved'))
        })
      }

      function clearCookie() {
        if (!window.confirm(tr('cookieClearConfirm'))) return
        run('clear-cookie', async () => {
          const result = await api('/cookie/clear', {})
          setSessdataDraft('')
          setShowCookieForm(false)
          setState((previous) => previous ? { ...previous, cookie: result.cookie ?? previous.cookie } : previous)
          setNotice(tr('cookieCleared'))
        })
      }

      function skipCookie() {
        setSkipped(true)
        writeSkipped(true)
        setSessdataDraft('')
      }

      function setupCookie() {
        setSkipped(false)
        writeSkipped(false)
      }

      function downloadFfmpeg() {
        run('download', async () => {
          const result = await api('/ffmpeg/download', {})
          mergeFfmpegResult(result)
          setNotice(tr('downloadStarted'))
        })
      }

      function redetectFfmpeg() {
        run('redetect', async () => {
          const result = await api('/ffmpeg/redetect', {})
          mergeFfmpegResult(result)
          setNotice(tr('ffmpegRedetected'))
        })
      }

      function savePath() {
        const value = pathDraft.trim()
        if (value === '') {
          setError(tr('ffmpegPathEmptyError'))
          return
        }
        run('save-path', async () => {
          const result = await api('/ffmpeg/path', { path: value })
          mergeFfmpegResult(result)
          setPathDraft(result.manualFfmpegPath ?? value)
          setNotice(tr('ffmpegPathSaved'))
        })
      }

      function clearPath() {
        run('clear-path', async () => {
          const result = await api('/ffmpeg/path', { path: '' })
          mergeFfmpegResult(result)
          setPathDraft('')
          setNotice(tr('ffmpegPathCleared'))
        })
      }

      const disabled = busy !== ''

      function button(label, onClick, options = {}) {
        return h('button', {
          type: 'button',
          className: `bili-recap-btn${options.primary ? ' bili-recap-btn--primary' : ''}`,
          onClick,
          disabled: disabled || options.disabled === true,
          ...(options.title ? { title: options.title } : {}),
        }, label)
      }

      function cookieCard() {
        const configured = state?.cookie?.configured === true
        const editing = showCookieForm || (!configured && !skipped)
        const children = [
          h('div', { className: 'bili-recap-card-head' },
            h('h2', { className: 'bili-recap-h2' }, tr('cookieTitle')),
            h('span', { className: `bili-recap-badge ${configured ? 'bili-recap-badge--ok' : 'bili-recap-badge--idle'}` }, configured ? tr('configured') : tr('notConfigured'))),
          h('p', { className: 'bili-recap-desc' }, tr('cookieDesc')),
        ]

        if (configured) {
          children.push(h('p', { className: 'bili-recap-muted' }, tr('cookieConfiguredDesc')))
          if (!showCookieForm) {
            children.push(h('div', { className: 'bili-recap-actions' },
              button(tr('cookieReplace'), () => setShowCookieForm(true)),
              button(tr('cookieClear'), clearCookie)))
          }
        } else if (skipped && !showCookieForm) {
          children.push(h('p', { className: 'bili-recap-muted' }, tr('cookieSkipped')))
          children.push(h('div', { className: 'bili-recap-actions' }, button(tr('cookieSetup'), setupCookie, { primary: true })))
        }

        if (editing) {
          if (!configured) {
            children.push(h('p', { className: 'bili-recap-muted' }, tr('cookieGuideIntro')))
            children.push(h('ol', { className: 'bili-recap-steps' },
              h('li', null, tr('cookieStep1')),
              h('li', null, tr('cookieStep2')),
              h('li', null, tr('cookieStep3')),
              h('li', null, tr('cookieStep4'))))
          }
          children.push(h('div', { className: 'bili-recap-cookie-field' },
            h('label', { className: 'bili-recap-label', htmlFor: 'bili-recap-sessdata' }, tr('cookieSessdataLabel')),
            h('input', {
              id: 'bili-recap-sessdata', className: 'bili-recap-input', type: 'password',
              value: sessdataDraft, placeholder: tr('cookieSessdataPlaceholder'),
              spellCheck: false, autoComplete: 'off',
              onChange: (event) => setSessdataDraft(event.target.value),
            }),
            h('p', { className: 'bili-recap-muted bili-recap-cookie-hint' }, tr('cookieSessdataDesc'))))
          children.push(h('div', { className: 'bili-recap-actions' },
            button(tr('cookieSave'), saveCookie, { primary: true }),
            configured
              ? button(tr('cookieCancel'), () => { setShowCookieForm(false); setSessdataDraft('') })
              : button(tr('cookieSkip'), skipCookie)))
        }

        return h('section', { className: 'bili-recap-card' }, ...children)
      }

      function sourceLabel(source) {
        if (source === 'manual') return tr('ffmpegSourceManual')
        if (source === 'path') return tr('ffmpegSourcePath')
        if (source === 'managed') return tr('ffmpegSourceManaged')
        return '—'
      }

      function ffmpegBadge(ff) {
        const status = ff?.status || 'unchecked'
        const groups = {
          ok: ['ffmpegStatusOk', 'bili-recap-badge--ok'],
          missing: ['ffmpegStatusMissing', 'bili-recap-badge--warn'],
          downloading: ['ffmpegStatusDownloading', 'bili-recap-badge--warn'],
          extracting: ['ffmpegStatusExtracting', 'bili-recap-badge--warn'],
          error: ['ffmpegStatusError', 'bili-recap-badge--error'],
        }
        const group = groups[status] || ['ffmpegStatusUnchecked', 'bili-recap-badge--idle']
        return h('span', { className: `bili-recap-badge ${group[1]}` }, tr(group[0]))
      }

      function ffmpegCard() {
        const ff = state?.ffmpeg || { status: 'unchecked' }
        const status = ff.status || 'unchecked'
        const children = [
          h('div', { className: 'bili-recap-card-head' },
            h('h2', { className: 'bili-recap-h2' }, tr('ffmpegTitle')),
            ffmpegBadge(ff)),
          h('p', { className: 'bili-recap-desc' }, tr('ffmpegDesc')),
        ]

        if (status === 'ok') {
          children.push(h('dl', { className: 'bili-recap-kv' },
            h('div', { className: 'bili-recap-kv-row' },
              h('dt', null, tr('ffmpegVersion')), h('dd', null, ff.version || '—')),
            h('div', { className: 'bili-recap-kv-row' },
              h('dt', null, tr('ffmpegSourceLabel')), h('dd', null, sourceLabel(ff.source))),
            h('div', { className: 'bili-recap-kv-row' },
              h('dt', null, tr('ffmpegPathLabel')), h('dd', null, h('code', { className: 'bili-recap-path' }, ff.path || '—')))))
          if (state.manualFfmpegPath && ff.source !== 'manual') children.push(h('p', { className: 'bili-recap-warn' }, tr('ffmpegManualNotUsed')))
        } else if (status === 'downloading') {
          children.push(h('p', { className: 'bili-recap-warn' }, tr('ffmpegDownloadingText')))
          const progress = ff.progress || {}
          const received = Number(progress.received) || 0
          const total = Number(progress.total) || 0
          const percent = total > 0 ? Math.max(0, Math.min(100, Math.round((received / total) * 100))) : null
          children.push(h('div', {
            className: 'bili-recap-progress', role: 'progressbar', 'aria-label': tr('ffmpegStatusDownloading'),
            'aria-valuemin': 0, 'aria-valuemax': 100, ...(percent === null ? {} : { 'aria-valuenow': percent }),
          }, h('div', {
            className: `bili-recap-progress-bar${percent === null ? ' bili-recap-progress-bar--indeterminate' : ''}`,
            ...(percent === null ? {} : { style: { width: `${percent}%` } }),
          })))
          children.push(h('p', { className: 'bili-recap-muted' }, total > 0 ? `${formatBytes(received)} / ${formatBytes(total)} · ${percent}%` : formatBytes(received)))
        } else if (status === 'extracting') {
          children.push(h('p', { className: 'bili-recap-warn' }, tr('ffmpegExtractingText')))
          children.push(h('div', { className: 'bili-recap-progress', role: 'progressbar', 'aria-label': tr('ffmpegStatusExtracting') },
            h('div', { className: 'bili-recap-progress-bar bili-recap-progress-bar--indeterminate' })))
        } else if (status === 'missing') {
          children.push(h('p', { className: 'bili-recap-warn' }, tr('ffmpegMissingText')))
          children.push(h('div', { className: 'bili-recap-actions' },
            button(tr('ffmpegDownload'), downloadFfmpeg, { primary: true }),
            button(tr('ffmpegRedetect'), redetectFfmpeg)))
        } else if (status === 'error') {
          children.push(h('p', { className: 'bili-recap-error' }, ff.error || tr('ffmpegStatusError')))
          children.push(h('div', { className: 'bili-recap-actions' },
            button(tr('ffmpegRetryDownload'), downloadFfmpeg, { primary: true }),
            button(tr('ffmpegRedetect'), redetectFfmpeg)))
        } else {
          children.push(h('p', { className: 'bili-recap-muted' }, tr('loading')))
        }

        children.push(h('div', { className: 'bili-recap-field' },
          h('label', { className: 'bili-recap-label', htmlFor: 'bili-recap-ffmpeg-path' }, tr('ffmpegManualLabel')),
          h('div', { className: 'bili-recap-field-row' },
            h('input', {
              id: 'bili-recap-ffmpeg-path', className: 'bili-recap-input', type: 'text',
              value: pathDraft, placeholder: tr('ffmpegManualPlaceholder'), spellCheck: false,
              onChange: (event) => setPathDraft(event.target.value),
            }),
            button(tr('ffmpegSavePath'), savePath, { disabled: pathDraft.trim() === '' }),
            button(tr('ffmpegClearPath'), clearPath, { disabled: pathDraft.trim() === '' && !state.manualFfmpegPath }))))

        return h('section', { className: 'bili-recap-card' }, ...children)
      }

      function dataCard() {
        return h('section', { className: 'bili-recap-card' },
          h('h2', { className: 'bili-recap-h2' }, tr('dataTitle')),
          h('p', { className: 'bili-recap-desc' }, tr('dataDesc')),
          h('p', { className: 'bili-recap-muted' }, `${tr('dataDirLabel')}：`),
          h('code', { className: 'bili-recap-path' }, state?.dataDir || '—'))
      }

      const header = h('header', null,
        h('div', { className: 'bili-recap-eyebrow' }, tr('eyebrow')),
        h('h1', { className: 'bili-recap-title' }, tr('title')),
        h('p', { className: 'bili-recap-subtitle' }, tr('subtitle')))

      let content
      if (!state) {
        content = h('div', { className: 'bili-recap-card' },
          h('p', { className: loadError ? 'bili-recap-error' : 'bili-recap-muted' }, loadError ? `${tr('loadFailed')} ${loadError}` : tr('loading')),
          loadError ? h('div', { className: 'bili-recap-actions' }, h('button', {
            type: 'button', className: 'bili-recap-btn',
            onClick: () => { setLoadError(''); api('/state').then(setState).catch((reason) => setLoadError(String(reason?.message ?? reason))) },
          }, tr('retryLoad'))) : null)
      } else {
        content = [
          error ? h('div', { className: 'bili-recap-error-box', role: 'alert' }, error) : null,
          notice ? h('div', { className: 'bili-recap-notice', role: 'status' }, notice) : null,
          cookieCard(),
          ffmpegCard(),
          dataCard(),
        ]
      }

      return h(React.Fragment, null,
        h('style', null, CSS),
        h('section', { className: 'bili-recap-page' },
          h('div', { className: 'bili-recap-inner' },
            header,
            ...(Array.isArray(content) ? content : [content]),
            h('div', { className: 'bili-recap-footer' },
              h('span', null, `${tr('versionLabel')} ${state?.version ? `v${state.version}` : ''}`),
              h('span', null, 'dsh-bili-recap')))))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }))
        const t = ctx.locale.bind(NS)
        ctx.inject(['sidebarRightTabs','sidebarRight','layout'], c=>{
          const id='dsh-bili-recap/article'
          c.effect(()=>c.sidebarRightTabs.register({id,kind:'biliReading',priority:'builtin',title:()=> '视频阅读'}))
          c.slots.inject('sidebar.right.pane.tab',()=>c.slots.register({name:'sidebar.right.pane.tab',key:id},Tab))
          layout=c.layout;side=c.sidebarRight
          c.on('dispose',()=>{side=layout=undefined})
        })
        ctx.slots.inject('plugins.bundle.config',()=>ctx.slots.register({name:'plugins.bundle.config',key:'dsh-bili-recap',locale:NS},BiliRecapPage))
        ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({name:'conversation.chat.markdown.fence',key:'bili-recap',id:'dsh-bili-recap/reader'},Card))
        ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
          name: 'conversation.chat.turnTail', id: 'dsh-bili-recap/turn-recovery', order: 60,
        }, RecapTail))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 30, label: () => t('nav'),
        }, BiliRecapIcon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: PANEL_ID, locale: NS,
        }, props=>h('div',{className:'bili-recap-page',style:{height:'100%',overflow:'auto'}},h('style',null,CSS),h('div',{className:'bili-recap-inner'},h(History,props)))))
      },
    }
  },
})

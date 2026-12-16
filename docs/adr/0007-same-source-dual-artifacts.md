# ADR 0007：摘要产物的同源双形态

- 状态：历史方案。现行阅读器从结构化数据生成 HTML 和 Markdown，手改 Markdown 不会更新阅读器。见 [ADR 0009](0009-versioned-reading.md)
- 日期：2026-12-15

## 背景

Markdown 最适合继续加工、改编和长期编辑，但带一批本地图片的 Markdown 文件夹不方便直接分享。另做一份手工排版 HTML 又会与 Markdown 漂移。

## 决定

每个视频用一个本地文件夹保存产物。`summary.md` 加 `images/` 是唯一主稿，可编辑、可重新加工；`summary.html` 从同一份 Markdown 自动生成，图片以 data URL 内嵌，是离线单文件分享版。HTML 不要求手工维护，也不得远程加载脚本或图片。

## 影响

- 分享时发一个 HTML 文件即可，继续加工与二次生成用 Markdown。
- 修改正文只改 Markdown，然后重新导出。
- HTML 要转义原始 HTML、阻止危险链接协议，并带禁止脚本的 CSP。

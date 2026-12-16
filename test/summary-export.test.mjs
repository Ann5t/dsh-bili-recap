import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import {
  buildChatMarkdown,
  buildSummaryFileLinks,
  buildSummaryMarkdown,
  buildSummaryHtml,
  inspectSummarySections,
} from '../src/summary-export.js'

const meta = {
  title: '测试视频',
  owner: '测试 UP 主',
  duration: 213,
  pageCount: 1,
  page: 1,
  watchUrl: 'https://www.bilibili.com/video/BV1GJ411x7h7',
}
const transcript = { source: 'subtitle', languageLabel: '中文' }
const goodBody = [
  '## 一句话结论',
  '这是一段测试。',
  '## 分章要点',
  '- [00:15](https://www.bilibili.com/video/BV1GJ411x7h7?t=15) 测试要点',
  '## 视觉核验记录',
  '- 00:15 已核对',
  '## 不确定或未覆盖项',
  '- 测试限制',
].join('\n')

test('composed Markdown has title metadata, a blank line and the video link', () => {
  const md = buildSummaryMarkdown({ meta, transcript, body: goodBody, generatedAt: '2026-12-15T08:00:00Z' })
  assert.match(md, /^# 测试视频\n\n> UP 主：测试 UP 主/)
  assert.match(md, /\n>\s\[在 B 站打开原视频\]\(https:\/\/www\.bilibili\.com\/video\/BV1GJ411x7h7\)/)
  assert.ok(md.includes('\n\n## 一句话结论'))
  assert.deepEqual(inspectSummarySections(goodBody), { missing: [] })
})

test('HTML embeds local images, escapes raw HTML, removes javascript links and reports missing pictures', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bili-recap-test-'))
  try {
    await mkdir(join(dir, 'images'), { recursive: true })
    await writeFile(
      join(dir, 'images', 'a.png'),
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        'base64',
      ),
    )
    const md = `${goodBody}\n\n![图](images/a.png)\n\n![缺失](images/missing.png)\n\n<script>alert(1)</script>\n\n[bad](javascript:alert(1))`
    const { html, missingImages } = buildSummaryHtml({ markdown: md, outputDir: dir, title: meta.title })
    assert.ok(html.includes('data:image/png;base64,'))
    assert.ok(!html.includes('<script>alert(1)</script>'))
    assert.ok(!html.includes('href="javascript:'))
    assert.ok(html.includes('测试视频'))
    assert.deepEqual(missingImages, ['images/missing.png'])
    assert.ok(html.includes("default-src 'none'"))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('chat Markdown uses absolute image paths that DSH resolves against the workspace', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bili-recap-chat-'))
  try {
    await mkdir(join(dir, 'images'), { recursive: true })
    await writeFile(join(dir, 'images', 'a.png'), Buffer.from('x'))
    await writeFile(join(dir, 'images', 'b.png'), Buffer.from('x'))
    const md = [
      '![A](images/a.png)',
      '![B](images/b.png "title")',
      '![remote](https://example.com/a.png)',
      '![missing](images/missing.png)',
    ].join('\n\n')
    const out = buildChatMarkdown(md, dir)
    const a = resolve(dir, 'images', 'a.png').replaceAll('\\', '/')
    const b = resolve(dir, 'images', 'b.png').replaceAll('\\', '/')
    assert.ok(out.includes(`![A](<${a}>)`))
    assert.ok(out.includes(`![B](<${b}> "title")`))
    assert.ok(out.includes('![remote](https://example.com/a.png)'))
    assert.ok(!out.includes('](images/'))
    assert.match(out, /（图片缺失：missing）/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('summary file links are clickable Markdown links with normalized absolute paths', () => {
  const links = buildSummaryFileLinks('C:\\Users\\me\\work\\summary.md', 'C:\\Users\\me\\work\\summary.html')
  assert.equal(
    links,
    [
      '[打开图文版 summary.html](<C:/Users/me/work/summary.html>)',
      '[查看 Markdown 原稿 summary.md](<C:/Users/me/work/summary.md>)',
    ].join('\n'),
  )
})

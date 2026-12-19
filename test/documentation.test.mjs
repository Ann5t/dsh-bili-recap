import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { marked } from 'marked'
import manifest from '../package.json' with { type: 'json' }

const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
const repo = manifest.homepage.split('#')[0]
const readmes = ['README.md', 'README.en.md']
const pages = [...readmes, 'docs/guide.md']

const log = read('CHANGELOG.md')
const firstReleasePending = !log.includes('https://www.npmjs.com/package/' + manifest.name + '/v/')
const stable = log.match(/^## \[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}/m)?.[1]
const installSource = firstReleasePending
  ? `${repo}/releases/download/v${stable}/${manifest.name}-${stable}.tgz`
  : manifest.name

test('installation shows an available source and explains when to migrate to npm', () => {
  for (const file of pages) {
    const source = read(file)
    const snippets = marked.lexer(source).filter((t) => t.type === 'code')
    assert.equal(snippets[0].text, installSource, file)
    assert.equal(snippets.filter((s) => s.text === manifest.name).length, firstReleasePending ? 0 : 1, file)
    if (firstReleasePending) {
      assert.ok(stable)
      assert.match(source, /查看完整图文/)
      assert.match(source, /在当前会话阅读/)
      assert.match(source, /阅读图文/)
      assert.match(
        source.slice(0, source.indexOf(installSource)),
        /npm 首发尚未核验|first npm release has not been verified/i,
        file,
      )
    } else {
      assert.doesNotMatch(source, /npm 首发尚未核验|first npm release has not been verified/i, file)
    }
    assert.ok(source.includes(manifest.engines.dsh), file)
    assert.ok(source.includes('#从旧版本升级'), file)
    assert.match(source, /压缩包|tarball/i, file)
    assert.match(source, /重新检查|recheck/i, file)
    assert.match(source, /刷新|Refresh/, file)
  }
  const guide = read('docs/guide.md')
  assert.match(guide, /显示预发布版本/)
  assert.match(guide, /保留数据目录/)
  assert.match(guide, /代码来源/)
  assert.ok(log.includes('## [' + manifest.version + ']'))
  if (firstReleasePending) {
    const migration = guide.split('### 从旧版本升级')[1].split('###')[0]
    assert.match(migration.split('1.')[0], /请勿卸载/)
    assert.match(migration, /\.\.\/CHANGELOG\.md/)
  }
})

test('each install shortcut includes the billing notice before the first copyable example', () => {
  for (const file of readmes) {
    const source = read(file)
    const heading = file === 'README.md' ? '安装' : 'Install'
    assert.ok(source.includes('](#' + heading.toLowerCase() + ')'), file)
    const start = source.split('\n## ' + heading + '\n')[1]
    assert.ok(start, file)
    const [install, example] = marked.lexer(start).filter((t) => t.type === 'code')
    const notice = start.slice(0, start.indexOf(install.raw))
    assert.match(notice, /DeepSeek/, file)
    assert.match(notice, /¥1/, file)
    assert.equal(install.text, installSource, file)
    assert.match(example.text, /^https:\/\/www\.bilibili\.com\/video\/BV\w{10}$/, file)
  }
})

test('README and guide links lead to existing project files and headings', () => {
  for (const file of pages) {
    const check = (href) => {
      const local = repo + '/blob/main/'
      const raw = 'https://raw.githubusercontent.com/Ann5t/dsh-bili-recap/main/'
      if (href.startsWith(raw)) href = local + href.slice(raw.length)
      if (href.startsWith('https:') && !href.startsWith(local)) return
      const [path, fragment] = decodeURI(href).split('#')
      const target = path.startsWith(local)
        ? path.slice(local.length)
        : path
          ? resolve(dirname(file), path)
          : file
      const label = file + ' → ' + href
      assert.ok(existsSync(target), label)
      if (!fragment) return
      const headings = marked.lexer(read(target)).filter((t) => t.type === 'heading')
      // These documents link to simple, unique heading names.
      assert.ok(
        headings.some((t) => t.text.toLowerCase().replaceAll(' ', '-') === fragment),
        label,
      )
    }
    marked.walkTokens(marked.lexer(read(file)), (token) => {
      if (token.type === 'link' || token.type === 'image') check(token.href)
      if (token.type === 'html')
        for (const match of token.raw.matchAll(/(?:src|href)="([^"]+)"/g)) check(match[1])
    })
  }
})

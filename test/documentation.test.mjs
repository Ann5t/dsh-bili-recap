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
const installSource = manifest.name
const npmPage = 'https://www.npmjs.com/package/' + installSource

test('installation leads with the npm name and explains migration from a local package', () => {
  for (const file of pages) {
    const source = read(file)
    const snippets = marked.lexer(source).filter((t) => t.type === 'code')
    assert.equal(snippets[0].text, installSource, file)
    assert.equal(snippets.filter((s) => s.text === installSource).length, 1, file)
    assert.ok(source.includes('](' + npmPage + ')'), file)
    assert.doesNotMatch(source, /npm 首发尚未核验|first npm release has not been verified/i, file)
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
  assert.ok(log.includes(npmPage + '/v/0.4.1'))
  const migration = guide.split('### 从旧版本升级')[1].split('###')[0]
  assert.match(migration, /先.*目标版本[\s\S]+卸载旧插件[\s\S]+打开原记录/)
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

test('the quick start and chapter walkthrough use the same official music video', () => {
  const prefix = 'https://www.bilibili.com/video/'
  const video = prefix + 'BV1GJ411x7h7'
  for (const file of pages) {
    const source = read(file)
    const tokens = marked.lexer(source)
    const example = tokens.find((t) => t.type === 'code' && t.text.startsWith(prefix))
    assert.equal(example?.text, video, file)
    const links = []
    marked.walkTokens(tokens, (t) => {
      if (t.type === 'link' && t.href.startsWith(prefix)) links.push(t)
    })
    for (const seconds of [43, 46]) {
      const shot = links.find((link) => link.text.includes('00:' + seconds))
      assert.equal(shot?.href, video + '?p=1&t=' + seconds, file)
    }
    assert.ok(source.includes('双人伴舞'), file)
    if (readmes.includes(file)) assert.match(source, /<img [^>]*alt="[^"]*Never Gonna Give You Up/, file)
  }
})

test('documentation links lead to existing project files and headings', () => {
  for (const file of [...pages, 'SUPPORT.md', 'CONTRIBUTING.md']) {
    const check = (href, image = false) => {
      // npm renders the READMEs outside the checkout and the package omits .github/images.
      if (image && readmes.includes(file)) assert.match(href, /^https:\/\//, file + ' → ' + href)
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
      if (token.type === 'link' || token.type === 'image') check(token.href, token.type === 'image')
      if (token.type !== 'html') return
      for (const [, attr, value] of token.raw.matchAll(/\s(src|href|srcset)="([^"]+)"/g)) {
        if (attr === 'srcset') {
          for (const image of value.split(',')) check(image.trim().split(/\s+/)[0], true)
        } else check(value, attr === 'src')
      }
    })
  }
})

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

test('stable installation examples match the latest release, not the checkout version', () => {
  const version = read('CHANGELOG.md').match(/^## \[(\d+\.\d+\.\d+)\]/m)?.[1]
  assert.ok(version)
  const url = `${repo}/releases/download/v${version}/${manifest.name}-${version}.tgz`
  for (const file of pages) {
    const source = read(file)
    assert.ok(source.includes(url), file)
    assert.ok(source.includes(manifest.engines.dsh), file)
    // A local pack can have a different version. Only the release URL may pin a filename.
    assert.doesNotMatch(source.replaceAll(url, ''), /dsh-bili-recap-[\w.-]+\.tgz/, file)
  }
})

test('each install shortcut includes the billing notice before the first copyable example', () => {
  for (const file of readmes) {
    const source = read(file)
    const heading = file === 'README.md' ? '安装' : 'Install'
    assert.ok(source.includes('](#' + heading.toLowerCase() + ')'), file)
    const start = source.split('\n## ' + heading + '\n')[1]
    assert.ok(start, file)
    const [download, example] = marked.lexer(start).filter((t) => t.type === 'code')
    const notice = start.slice(0, start.indexOf(download.raw))
    assert.match(notice, /DeepSeek/, file)
    assert.match(notice, /¥1/, file)
    assert.ok(download.text.endsWith('.tgz'), file)
    assert.match(example.text, /^https:\/\/www\.bilibili\.com\/video\/BV\w{10}$/, file)
  }
})

test('README and guide links lead to existing project files and headings', () => {
  for (const file of pages) {
    const check = (href) => {
      const local = repo + '/blob/main/'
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

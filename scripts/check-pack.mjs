import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const pkg = JSON.parse(readFileSync('package.json'))
const [pack] = JSON.parse(
  execFileSync(
    process.execPath,
    [process.env.npm_execpath, 'pack', '--dry-run', '--json', '--ignore-scripts'],
    { encoding: 'utf8' },
  ),
)
assert.equal(pack.version, pkg.version)
const required = [
  'package.json',
  'index.js',
  'client.js',
  'src/reader.css',
  'icon.svg',
  'cordis.patch.yml',
  'locale/en.json',
  'locale/zh.json',
  'LICENSE',
  'README.md',
  ...readdirSync('src', { recursive: true })
    .filter((x) => x.endsWith('.js'))
    .map((x) => 'src/' + x.replaceAll('\\', '/')),
]
const files = new Set(pack.files.map((x) => x.path))
for (const f of required) assert(files.has(f), 'Missing ' + f)
for (const f of ['src/risk.js', 'src/verification.js'])
  assert(!files.has(f), 'Experimental runtime included: ' + f)
for (const f of files)
  assert(
    required.includes(f) ||
      /^(?:docs\/(?:adr\/)?[\w.-]+\.(?:md|png)|README.en.md|GLOSSARY.md|CHANGELOG.md)$/.test(f),
    'Unexpected ' + f,
  )
console.log(pack.name, pack.version, files.size, 'files', pack.unpackedSize, 'bytes')

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs'
import assert from 'node:assert/strict'
import { integrity, releaseInfo } from './npm-release.mjs'

const pkg = JSON.parse(readFileSync('package.json'))
const lock = JSON.parse(readFileSync('package-lock.json'))
const { filename, tag } = releaseInfo(pkg)
assert.equal(lock.version, pkg.version)
assert.equal(lock.packages[''].version, pkg.version)
const save = process.argv.includes('--pack')
if (save) mkdirSync('dist', { recursive: true })
// Validate before replacing the last verified archive, even when npm pack succeeds.
const staging = save ? mkdtempSync('dist/.pack-') : null
try {
  const mode = save ? ['--pack-destination', staging] : ['--dry-run']
  const [pack] = JSON.parse(
    execFileSync(
      process.execPath,
      [process.env.npm_execpath, 'pack', ...mode, '--json', '--ignore-scripts'],
      {
        encoding: 'utf8',
      },
    ),
  )
  assert.equal(pack.version, pkg.version)
  assert.equal(pack.name, pkg.name)
  assert.equal(pack.filename, filename)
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
  // A local debug script or private screenshot can otherwise match the package globs.
  if (existsSync('.git')) {
    const tracked = new Set(execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0'))
    for (const file of files) assert(tracked.has(file), 'Untracked file in npm package: ' + file)
  }
  for (const f of ['src/risk.js', 'src/verification.js'])
    assert(!files.has(f), 'Experimental runtime included: ' + f)
  for (const f of files)
    assert(
      required.includes(f) ||
        /^(?:docs\/(?:adr\/)?[\w.-]+\.(?:md|png)|README.en.md|GLOSSARY.md|CHANGELOG.md)$/.test(f),
      'Unexpected ' + f,
    )
  console.log(pack.name, pack.version, files.size, 'files', pack.unpackedSize, 'bytes')
  if (save) {
    const candidate = staging + '/' + filename
    assert.equal(pack.integrity, integrity(readFileSync(candidate)))
    if (process.env.EXPECTED_NPM_INTEGRITY) {
      assert.equal(
        pack.integrity,
        process.env.EXPECTED_NPM_INTEGRITY,
        'Package differs from the release plan',
      )
    }
    renameSync(candidate, 'dist/' + filename)
    console.log('dist/' + filename, tag, pack.integrity)
  }
} finally {
  if (staging) rmSync(staging, { recursive: true, force: true })
}

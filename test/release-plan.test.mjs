import test from 'node:test'
import assert from 'node:assert/strict'
import manifest from '../package.json' with { type: 'json' }
import { planRelease, stageVersion, releaseMode } from '../scripts/plan-npm.mjs'
import { releaseInfo } from '../scripts/npm-release.mjs'

const pkg = { ...manifest, version: '0.4.1' }
function listing(version = '0.4.1') {
  const found = { ...structuredClone(pkg), version }
  found.dist = {
    tarball: releaseInfo(found).tarball,
    integrity: 'sha512-' + Buffer.alloc(64).toString('base64'),
  }
  return {
    name: pkg.name,
    'dist-tags': { latest: version },
    versions: { [version]: found, '0.4.8-rc.1': {} },
  }
}

test('a runtime change bumps the public patch even when the checkout is behind npm', () => {
  for (const path of [
    'index.js',
    'src/engine.js',
    'client.js',
    'locale\\zh.json',
    'cordis.patch.yml',
    'icon.svg',
    'new-runtime.wasm',
  ]) {
    const plan = planRelease(pkg, listing('0.4.4'), [path])
    assert.equal(plan.version, '0.4.5')
    assert.equal(plan.base, '0.4.4')
    assert.equal(plan.changed, true)
  }
  for (const patch of [
    { dsh: { ...pkg.dsh, client: {} } },
    { dependencies: { marked: '^19' } },
    { engines: { ...pkg.engines, node: '>=25' } },
  ]) {
    assert.equal(planRelease({ ...pkg, ...patch }, listing(), ['package.json']).version, '0.4.2')
  }
})

test('docs, tooling and reruns never create a second release', () => {
  const same = planRelease({ ...pkg, devDependencies: {}, scripts: {} }, listing('0.4.4'), [
    'package.json',
    'docs/guide.md',
    'docs/preview.png',
    'README.md',
    'README.en.md',
    'CHANGELOG.md',
    'GLOSSARY.md',
  ])
  assert.equal(same.version, '0.4.4')
  assert.equal(same.changed, false)
  assert.equal(releaseMode(same, same.integrity), 'verify')
  assert.equal(releaseMode(same, 'different docs'), 'skip')
  const next = planRelease(pkg, listing(), ['src/library.js'])
  assert.equal(releaseMode(next, 'different code'), 'publish')
  assert.equal(planRelease({ ...pkg, version: '0.5.0' }, listing(), ['index.js']).version, '0.5.0')
})

test('stop on an unexpected registry, a stale latest tag, bad metadata or a prerelease', () => {
  for (const corrupt of [
    (data) => delete data.versions['0.4.1'],
    (data) => (data.name = 'another-package'),
    (data) => (data.versions['0.4.2'] = {}),
    (data) => (data.versions['0.4.1'].deprecated = 'do not use'),
    (data) => (data.versions['0.4.1'].repository.url = 'https://example.com/'),
    (data) => (data.versions['0.4.1'].dist.tarball = 'https://example.com/'),
    (data) => (data.versions['0.4.1'].dist.integrity = ''),
    (data) => (data['dist-tags'].latest = '0.4.8-rc.1'),
  ]) {
    const data = listing()
    corrupt(data)
    assert.throws(() => planRelease(pkg, data, ['index.js']))
  }
  assert.throws(() => planRelease({ ...pkg, version: '0.4.2-preview.1' }, listing(), ['index.js']))
})

test('version preparation updates both lock entries, keeps release notes and is idempotent', () => {
  const lock = { version: pkg.version, packages: { '': { version: pkg.version } } }
  const log = '# Changelog\n\n## 未发布\n\n- 支持搜索。\n\n## [0.4.1]\n'
  const first = stageVersion(pkg, lock, log, '0.4.2')
  assert.equal(first.pkg.version, '0.4.2')
  assert.equal(first.lock.version, '0.4.2')
  assert.equal(first.lock.packages[''].version, '0.4.2')
  assert.match(
    first.log,
    /## \[0\.4\.2\]\(https:\/\/www\.npmjs\.com\/package\/dsh-bili-recap\/v\/0\.4\.2\)\n\n- 支持搜索。/,
  )
  assert.doesNotMatch(first.log, /未发布/)
  assert.deepEqual(stageVersion(first.pkg, first.lock, first.log, '0.4.2'), first)
  assert.equal(pkg.version, '0.4.1')
  assert.equal(lock.version, '0.4.1')
  const fallback = stageVersion(pkg, lock, '# Changelog\n\n## [0.4.1]\n', '0.4.2')
  assert.match(fallback.log, /## \[0\.4\.2\].*\n\n- .*检查更新/)
  assert.throws(() => stageVersion(pkg, lock, log, '0.4.0'))
  assert.throws(() => stageVersion(pkg, lock, log, '0.4.2-pre.1'))
  assert.throws(() => stageVersion(pkg, { ...lock, version: '0.4.2' }, log, '0.4.3'))
})

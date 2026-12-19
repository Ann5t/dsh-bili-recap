import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import semver from 'semver'
import { registry, releaseInfo } from './npm-release.mjs'

const repository = 'git+https://github.com/Ann5t/dsh-bili-recap.git'
const metadata = [
  'description',
  'type',
  'main',
  'exports',
  'bin',
  'engines',
  'dsh',
  'dependencies',
  'optionalDependencies',
  'peerDependencies',
  'peerDependenciesMeta',
  'os',
  'cpu',
  'libc',
]
const docs = /^(?:docs\/|(?:README(?:\.en)?|CHANGELOG|GLOSSARY|SUPPORT)\.md$|LICENSE$|package\.json$)/

function stable(version) {
  assert.ok(
    typeof version === 'string' && semver.valid(version) === version && !semver.prerelease(version),
    'Expected a stable npm version',
  )
  return version
}

export function planRelease(pkg, listing, paths) {
  assert.equal(releaseInfo(pkg).tag, 'latest', 'A preview cannot be promoted to latest')
  assert.equal(pkg.repository?.url, repository)
  assert.equal(listing.name, pkg.name)
  const base = stable(listing['dist-tags']?.latest)
  assert.equal(base, semver.maxSatisfying(Object.keys(listing.versions), '*'), 'Check the npm latest tag')
  const previous = listing.versions[base]
  assert.equal(previous.name, pkg.name)
  assert.equal(previous.version, base)
  assert.equal(previous.repository?.url, repository)
  assert.ok(!previous.deprecated, 'Review the deprecated npm version before releasing')
  assert.equal(previous.dist.tarball, releaseInfo({ ...pkg, version: base }).tarball)
  const integrity = previous.dist.integrity
  assert.match(integrity, /^sha512-[A-Za-z0-9+/]{86}==$/)
  const changed =
    paths.some((p) => !docs.test(p.replaceAll('\\', '/'))) ||
    metadata.some((key) => !isDeepStrictEqual(pkg[key], previous[key]))
  const explicit = semver.gt(pkg.version, base)
  const version = explicit ? pkg.version : changed ? semver.inc(base, 'patch') : base
  return { base, version, changed: explicit || changed, integrity }
}

export function releaseMode(plan, digest) {
  if (plan.changed) return 'publish'
  return digest === plan.integrity ? 'verify' : 'skip'
}

export function stageVersion(pkg, lock, log, version) {
  assert.equal(lock.version, pkg.version)
  assert.equal(lock.packages[''].version, pkg.version)
  assert.ok(semver.gte(stable(version), stable(pkg.version)), 'Refusing to downgrade')
  const next = structuredClone(lock)
  next.version = next.packages[''].version = version
  const heading = '## [' + version + '](https://www.npmjs.com/package/' + pkg.name + '/v/' + version + ')'
  if (!log.includes('## [' + version + ']')) {
    assert.match(log, /^# Changelog\n/)
    if (/^## 未发布$/m.test(log)) log = log.replace(/^## 未发布$/m, heading)
    else {
      const note = '- 在 Harness 的 **插件 → 刷新** 中检查更新，打开 **B站视频回顾** 核对兼容版本。'
      log = log.replace('# Changelog\n', '# Changelog\n\n' + heading + '\n\n' + note + '\n')
    }
  }
  return { pkg: { ...pkg, version }, lock: next, log }
}

function stage(pkg, version) {
  const lock = JSON.parse(readFileSync('package-lock.json'))
  const log = readFileSync('CHANGELOG.md', 'utf8').replaceAll('\r\n', '\n')
  const staged = stageVersion(pkg, lock, log, version)
  if (pkg.version !== version) {
    writeFileSync('package.json', JSON.stringify(staged.pkg, null, 2) + '\n')
    writeFileSync('package-lock.json', JSON.stringify(staged.lock, null, 2) + '\n')
  }
  if (log !== staged.log) writeFileSync('CHANGELOG.md', staged.log)
}

// Compare the files npm actually ships. Git pushes may contain several commits or
// pick up a previous change whose release never reached the registry.
function npm(...args) {
  return execFileSync(
    process.execPath,
    [process.env.npm_execpath, ...args, '--ignore-scripts', '--color=false', '--registry=' + registry],
    { encoding: 'utf8' },
  ).trim()
}

async function main() {
  const pkg = JSON.parse(readFileSync('package.json'))
  const [flag, version] = process.argv.slice(2)
  if (flag === '--stage') return stage(pkg, version)
  assert.ok([undefined, '--write', '--ci'].includes(flag), 'Unknown release option')
  assert.equal(releaseInfo(pkg).tag, 'latest', 'Use a stable version on main')
  const res = await fetch(registry + pkg.name, {
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    cache: 'no-store',
  })
  assert.ok(res.ok, 'npm metadata HTTP ' + res.status)
  const listing = await res.json()
  const base = stable(listing['dist-tags']?.latest)
  const paths = npm(
    'diff',
    '--diff=' + pkg.name + '@' + base,
    '--diff=file:.',
    '--diff-name-only',
    '--prefer-online',
  )
    .split(/\r?\n/)
    .filter(Boolean)
  const plan = planRelease(pkg, listing, paths)
  console.log(
    'npm latest ' + base + ' · ' + (plan.changed ? 'candidate ' + plan.version : 'no new runtime version'),
  )
  if (flag === '--write' && plan.changed) stage(pkg, plan.version)
  if (flag !== '--ci') return
  assert.ok(process.env.GITHUB_OUTPUT, 'Missing GitHub output file')
  stage(pkg, plan.version)
  const [preview] = JSON.parse(npm('pack', '--json', '--dry-run'))
  assert.equal(preview.name, pkg.name)
  assert.equal(preview.version, plan.version)
  const digest = preview.integrity
  assert.match(digest, /^sha512-[A-Za-z0-9+/]{86}==$/)
  const mode = releaseMode(plan, digest)
  const result = { base, version: plan.version, digest, mode }
  for (const [key, value] of Object.entries(result))
    appendFileSync(process.env.GITHUB_OUTPUT, key + '=' + value + '\n')
  console.log('Release decision · ' + mode + ' ' + plan.version)
}

if (import.meta.main) await main()

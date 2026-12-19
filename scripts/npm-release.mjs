import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import semver from 'semver'

export const registry = 'https://registry.npmjs.org/'

// DSH reads the package manifest from the registry, before downloading the bundle.
export function releaseInfo(pkg) {
  assert.equal(pkg.name, 'dsh-bili-recap')
  assert.equal(pkg.publishConfig?.registry, registry)
  assert.equal(pkg.publishConfig?.access, 'public')
  assert.ok(!pkg.private)
  assert.equal(pkg.publishConfig.tag, undefined, 'Choose the npm tag at publish time')
  assert.ok(
    typeof pkg.version === 'string' && semver.valid(pkg.version) === pkg.version,
    'Invalid npm version',
  )
  for (const engine of ['dsh', 'node']) {
    const range = pkg.engines?.[engine]
    assert.ok(
      typeof range === 'string' && range.trim() && semver.validRange(range),
      'Invalid engines.' + engine,
    )
  }
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml')
  const tag = semver.prerelease(pkg.version) ? 'next' : 'latest'
  const filename = `${pkg.name}-${pkg.version}.tgz`
  return { tag, filename, tarball: `${registry}${pkg.name}/-/${filename}` }
}

export function integrity(bytes) {
  return 'sha512-' + createHash('sha512').update(bytes).digest('base64')
}

export function checkPublished(pkg, listing, localBytes) {
  const { tag, tarball } = releaseInfo(pkg)
  assert.equal(listing.name, pkg.name)
  assert.equal(listing['dist-tags']?.[tag], pkg.version, `Check the npm ${tag} tag`)
  if (tag === 'next') {
    assert.notEqual(listing['dist-tags'].latest, pkg.version)
  } else {
    const versions = Object.keys(listing.versions || {})
    const newest = semver.maxSatisfying(versions, '*')
    assert.ok(!newest || !semver.gt(newest, pkg.version), 'A newer stable version exists: ' + newest)
  }
  const found = listing.versions?.[pkg.version]
  assert.ok(found, `Missing npm version ${pkg.version}`)
  assert.ok(!found.deprecated, 'npm marks this release deprecated')
  for (const key of ['name', 'version', 'description', 'repository', 'engines', 'dsh', 'dependencies']) {
    assert.deepEqual(found[key], pkg[key], `Published ${key} differs from package.json`)
  }
  assert.equal(found.dist?.tarball, tarball)
  assert.equal(found.dist.integrity, integrity(localBytes), 'npm returned a different package digest')
  return tarball
}

export async function verifyPublished(pkg, localBytes, request = fetch, waitForRegistry) {
  // npm can publish metadata before its CDN expires a cached 404 on the tarball.
  async function retry(reason, attempt) {
    if (!waitForRegistry || attempt >= 20) {
      throw new Error(`npm still reports ${reason}. Recheck later, do not republish.`)
    }
    await waitForRegistry(reason, attempt)
  }
  async function get(url, timeout) {
    return request(url, { redirect: 'error', signal: AbortSignal.timeout(timeout) })
  }
  async function metadata() {
    const url = registry + pkg.name
    const res = await get(url, 30000)
    if (!res.ok) throw new Error(`${url} returned HTTP ${res.status}`)
    return res.json()
  }
  async function download(url) {
    let missing = 0
    let retriedTimeout = false
    for (;;) {
      try {
        const res = await get(url, 120000)
        // The timeout can also fire after fetch has returned the response headers.
        if (res.ok) return Buffer.from(await res.arrayBuffer())
        await res.body?.cancel()
        if (res.status !== 404) throw new Error(`${url} returned HTTP ${res.status}`)
      } catch (error) {
        if (error?.name !== 'TimeoutError') throw error
        if (!waitForRegistry || retriedTimeout) {
          throw new Error('npm download timed out. Recheck later, do not republish.', { cause: error })
        }
        retriedTimeout = true
        await waitForRegistry('download timeout', 0)
        continue
      }
      await retry('tarball HTTP 404', missing++)
    }
  }
  // npm can serve the previous stable index while a new release propagates.
  // Never retry a tag conflict with an existing version or a newer stable release.
  function pending(index) {
    if (index.name !== pkg.name || !index.versions || index.versions[pkg.version]) return false
    const latest = index['dist-tags']?.latest
    if (latest === '0.0.0-stage') return true
    return (
      releaseInfo(pkg).tag === 'latest' &&
      semver.valid(latest) &&
      semver.lt(latest, pkg.version) &&
      latest === semver.maxSatisfying(Object.keys(index.versions), '*')
    )
  }
  let listing = await metadata()
  for (let i = 0; pending(listing); i++) {
    await retry(listing['dist-tags'].latest, i)
    listing = await metadata()
  }
  const url = checkPublished(pkg, listing, localBytes)
  const bytes = await download(url)
  assert.ok(bytes.equals(localBytes), 'Downloaded bytes differ from the tested tarball')
}

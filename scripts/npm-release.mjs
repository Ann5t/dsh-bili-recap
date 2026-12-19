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
  for (const key of ['name', 'version', 'engines', 'dsh', 'dependencies']) {
    assert.deepEqual(found[key], pkg[key], `Published ${key} differs from package.json`)
  }
  assert.equal(found.dist?.tarball, tarball)
  assert.equal(found.dist.integrity, integrity(localBytes), 'npm returned a different package digest')
  return tarball
}

export async function verifyPublished(pkg, localBytes, request = fetch) {
  async function get(url) {
    const res = await request(url, { redirect: 'error', signal: AbortSignal.timeout(30000) })
    if (!res.ok) throw new Error(`${url} returned HTTP ${res.status}`)
    return res
  }
  const listing = await (await get(registry + pkg.name)).json()
  const url = checkPublished(pkg, listing, localBytes)
  const bytes = Buffer.from(await (await get(url)).arrayBuffer())
  assert.ok(bytes.equals(localBytes), 'Downloaded bytes differ from the tested tarball')
}

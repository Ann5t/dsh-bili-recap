import test from 'node:test'
import assert from 'node:assert/strict'
import manifest from '../package.json' with { type: 'json' }
import { checkPublished, integrity, releaseInfo, verifyPublished } from '../scripts/npm-release.mjs'

const blob = Buffer.from('verified package')
function sample(version) {
  const pkg = { ...manifest, version }
  const { name } = pkg
  const { tag, tarball } = releaseInfo(pkg)
  const listing = {
    name,
    'dist-tags': { [tag]: version },
    versions: {
      [version]: { ...structuredClone(pkg), dist: { tarball, integrity: integrity(blob) } },
    },
  }
  return { pkg, listing, found: listing.versions[version] }
}

test('the npm package name, registry and DSH bundle stay consistent across releases', () => {
  const { tag, filename, tarball } = releaseInfo({ ...manifest, version: '1.2.3' })
  assert.equal(tag, 'latest')
  assert.equal(filename, 'dsh-bili-recap-1.2.3.tgz')
  assert.equal(tarball, 'https://registry.npmjs.org/dsh-bili-recap/-/' + filename)
  assert.equal(releaseInfo({ ...manifest, version: '1.2.4-preview.1' }).tag, 'next')
  for (const change of [
    { name: 'other' },
    { version: null },
    { version: '01.2.3' },
    { version: '0.4.1-preview..1' },
    { engines: { ...manifest.engines, dsh: 'typo' } },
    { publishConfig: { ...manifest.publishConfig, tag: 'latest' } },
    { private: true },
    { publishConfig: { access: 'public', registry: 'https://example.com/' } },
    { engines: { node: '>=24' } },
    { dsh: {} },
  ])
    assert.throws(() => releaseInfo({ ...manifest, ...change }))
})

test('public metadata must match the checked archive and the version DSH can update to', () => {
  const { pkg, listing, found } = sample('1.2.3')
  assert.equal(checkPublished(pkg, listing, blob), found.dist.tarball)
  assert.throws(() => checkPublished(pkg, listing, Buffer.from('different archive')))
  for (const change of [
    { deprecated: 'retired' },
    { dsh: {} },
    { engines: { dsh: '^9' } },
    { dist: { ...found.dist, tarball: 'https://example.com/a.tgz' } },
  ]) {
    const updated = { ...listing, versions: { [pkg.version]: { ...found, ...change } } }
    assert.throws(() => checkPublished(pkg, updated, blob))
  }
  listing['dist-tags'].latest = '1.2.2'
  assert.throws(() => checkPublished(pkg, listing, blob))
})

test('publishing a preview must not silently replace latest', () => {
  const { pkg, listing } = sample('1.2.4-preview.1')
  listing['dist-tags'].latest = '1.2.3'
  checkPublished(pkg, listing, blob)
  listing['dist-tags'].latest = pkg.version
  assert.throws(() => checkPublished(pkg, listing, blob))
})

test('public verification reads the registry without credentials and compares the downloaded bytes', async () => {
  const { pkg, listing, found } = sample('1.2.3')
  const index = 'https://registry.npmjs.org/dsh-bili-recap'
  const urls = []
  const serve = (bytes) => async (url, opts) => {
    urls.push(url)
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.headers, undefined)
    assert.ok(opts.signal instanceof AbortSignal)
    return url === index ? Response.json(listing) : new Response(bytes)
  }
  await verifyPublished(pkg, blob, serve(blob))
  assert.deepEqual(urls, [index, found.dist.tarball])
  await assert.rejects(verifyPublished(pkg, blob, serve('stale cache')), /Downloaded bytes differ/)
  await assert.rejects(
    verifyPublished(pkg, blob, async () => new Response(null, { status: 404 })),
    /HTTP 404/,
  )
  urls.length = 0
  found.dist.tarball = 'https://example.com/different.tgz'
  await assert.rejects(verifyPublished(pkg, blob, serve(blob)))
  assert.deepEqual(urls, [index])
})

test('latest cannot silently move behind a newer supported release line', () => {
  const { pkg, listing } = sample('1.2.3')
  listing.versions['1.3.0-preview.1'] = {}
  checkPublished(pkg, listing, blob)
  listing.versions['1.2.4'] = {}
  assert.throws(() => checkPublished(pkg, listing, blob), /newer stable/)
})

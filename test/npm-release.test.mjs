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
    { description: 'stale description' },
    { repository: { url: 'https://example.com/' } },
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

test('the first npm placeholder is retried without ever downloading or publishing it', async () => {
  const { pkg, listing, found } = sample('1.2.3')
  const stage = { name: pkg.name, 'dist-tags': { latest: '0.0.0-stage' }, versions: { '0.0.0-stage': {} } }
  let polls = 0
  const pause = async () => {
    polls++
  }
  const requests = []
  const request = async (url) => {
    requests.push(url)
    if (url === found.dist.tarball) return new Response(blob)
    return Response.json(polls ? listing : stage)
  }
  await verifyPublished(pkg, blob, request, pause)
  assert.equal(polls, 1)
  const index = 'https://registry.npmjs.org/dsh-bili-recap'
  assert.deepEqual(requests, [index, index, found.dist.tarball])
  polls = 0
  await assert.rejects(
    verifyPublished(pkg, blob, async () => Response.json(stage), pause),
    /0\.0\.0-stage.*do not republish/i,
  )
  assert.equal(polls, 20)
  polls = 0
  listing['dist-tags'].latest = '0.0.0-stage'
  await assert.rejects(
    verifyPublished(pkg, blob, async () => Response.json(listing), pause),
    /Check the npm latest tag/,
  )
  assert.equal(polls, 0)
})

test('wait for an older cached index without downloading the previous release or retrying conflicts', async () => {
  const { pkg, listing, found } = sample('1.2.3')
  const old = sample('1.2.2').listing
  const pauses = []
  const pause = async (reason) => pauses.push(reason)
  const request = async (url) => {
    if (url === found.dist.tarball) return new Response(blob)
    assert.equal(url, 'https://registry.npmjs.org/dsh-bili-recap')
    return Response.json(pauses.length ? listing : old)
  }
  await verifyPublished(pkg, blob, request, pause)
  assert.deepEqual(pauses, ['1.2.2'])
  pauses.length = 0
  for (const bad of [
    sample('1.2.4').listing,
    { ...old, name: 'other' },
    { ...old, versions: { ...old.versions, ...listing.versions } },
    { ...old, versions: { ...old.versions, '1.2.4': {} } },
  ]) {
    await assert.rejects(verifyPublished(pkg, blob, async () => Response.json(bad), pause))
    assert.deepEqual(pauses, [])
  }
  await assert.rejects(
    verifyPublished(pkg, blob, async () => Response.json(old), pause),
    /do not republish/,
  )
  assert.equal(pauses.length, 20)
})

test('retry only a missing tarball after all registry metadata and integrity checks pass', async () => {
  const { pkg, listing, found } = sample('1.2.3')
  const attempts = []
  let status = 404
  const pause = async (reason) => attempts.push(reason)
  const request = async (url) => {
    if (url !== found.dist.tarball) return Response.json(listing)
    if (status === 404 && attempts.length) return new Response(blob)
    return new Response(null, { status })
  }
  await verifyPublished(pkg, blob, request, pause)
  assert.deepEqual(attempts, ['tarball HTTP 404'])
  attempts.length = 0
  status = 403
  await assert.rejects(verifyPublished(pkg, blob, request, pause), /HTTP 403/)
  assert.deepEqual(attempts, [])
  await assert.rejects(
    verifyPublished(
      pkg,
      blob,
      async (url) =>
        url === found.dist.tarball ? new Response(null, { status: 404 }) : Response.json(listing),
      pause,
    ),
    /tarball HTTP 404.*do not republish/i,
  )
  assert.equal(attempts.length, 20)
})

test('a timeout partway through a download retries once and checks the new bytes', async () => {
  const { pkg, listing, found } = sample('1.2.3')
  const timeout = new DOMException('Download too slow', 'TimeoutError')
  for (const outcome of ['valid', 'wrong bytes', 'timeout']) {
    let downloads = 0
    const pauses = []
    const request = async (url) => {
      if (url !== found.dist.tarball) return Response.json(listing)
      downloads++
      if (downloads === 1 || outcome === 'timeout') {
        return {
          ok: true,
          arrayBuffer: async () => {
            throw timeout
          },
        }
      }
      return new Response(outcome === 'valid' ? blob : 'wrong bytes')
    }
    const run = verifyPublished(pkg, blob, request, async (reason) => pauses.push(reason))
    if (outcome === 'valid') await run
    else await assert.rejects(run, outcome === 'timeout' ? /do not republish/i : /Downloaded bytes differ/)
    assert.equal(downloads, 2)
    assert.deepEqual(pauses, ['download timeout'])
  }
})

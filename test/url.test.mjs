import test from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanShareLinks,
  extractBilibiliReference,
  formatTime,
  parseTimestamp,
  timeSlug,
} from '../src/url.js'

test('extracts a Bilibili video URL with page and strips trailing Chinese punctuation', () => {
  assert.deepEqual(
    extractBilibiliReference('看看这个 https://www.bilibili.com/video/BV1GJ411x7h7/?p=2&spm_id_from=333。'),
    { kind: 'video', bvid: 'BV1GJ411x7h7', page: 2 },
  )
})

test('supports m.bilibili.com, protocol-relative URLs, av ids, bare ids and b23 short links', () => {
  assert.deepEqual(extractBilibiliReference('https://m.bilibili.com/video/BV1GJ411x7h7'), {
    kind: 'video',
    bvid: 'BV1GJ411x7h7',
  })
  assert.deepEqual(extractBilibiliReference('//www.bilibili.com/video/BV1GJ411x7h7'), {
    kind: 'video',
    bvid: 'BV1GJ411x7h7',
  })
  assert.deepEqual(extractBilibiliReference('https://www.bilibili.com/video/av80433022'), {
    kind: 'video',
    aid: 80433022,
  })
  assert.equal(extractBilibiliReference('BV1GJ411x7h7').kind, 'video')
  assert.deepEqual(extractBilibiliReference('https://b23.tv/BmGrD3M'), {
    kind: 'short',
    url: 'https://b23.tv/BmGrD3M',
  })
})

test('ignores non-Bilibili links and flags invalid p instead of silently using page 1', () => {
  assert.equal(extractBilibiliReference('https://www.youtube.com/watch?v=abc'), null)
  assert.deepEqual(extractBilibiliReference('https://www.bilibili.com/video/BV1GJ411x7h7?p=0'), {
    kind: 'video',
    bvid: 'BV1GJ411x7h7',
    pageInvalid: true,
  })
  assert.deepEqual(extractBilibiliReference('https://www.bilibili.com/video/BV1GJ411x7h7?p=abc'), {
    kind: 'video',
    bvid: 'BV1GJ411x7h7',
    pageInvalid: true,
  })
})

test('does not treat a BV id inside an artifact path or work-directory name as a request', () => {
  assert.equal(
    extractBilibiliReference('C:\\Users\\me\\.dsh\\data\\dsh-bili-recap\\work\\BV1GJ411x7h7-p1\\summary.md'),
    null,
  )
  assert.equal(extractBilibiliReference('D:/output/BV1GJ411x7h7-p1/summary.html'), null)
  assert.equal(extractBilibiliReference('BV1GJ411x7h7-p1'), null)
})

test('formats and parses timestamps', () => {
  assert.equal(formatTime(0), '00:00')
  assert.equal(formatTime(754), '12:34')
  assert.equal(formatTime(3723), '1:02:03')
  assert.equal(parseTimestamp('12:34'), 754)
  assert.equal(parseTimestamp('1:02:03'), 3723)
  assert.equal(parseTimestamp('125'), 125)
  assert.equal(parseTimestamp('12:60'), null)
  assert.equal(parseTimestamp(-1), null)
  assert.equal(timeSlug(75), '01m15s')
})

test('worker copy drops share tracking but keeps page, playback time and question', () => {
  assert.equal(
    cleanShareLinks(
      '看看 https://www.bilibili.com/video/BV1w6mQz9ECM/?buvid=secret&p=2&t=32&share_session_id=123 讲了什么？',
    ),
    '看看 https://www.bilibili.com/video/BV1w6mQz9ECM/?p=2&t=32 讲了什么？',
  )
})

test('cleaning short links keeps their path, playback parameters and unrelated query fields', () => {
  for (const host of ['b23.tv', 'bili2233.cn']) {
    const path = `https://${host}/BmGrD3M`
    const link = `${path}?share_source=chat&p=2&vd_source=secret&t=32&extra=keep&buvid=id`
    assert.equal(cleanShareLinks(`看看 ${link} 讲了什么？`), `看看 ${path}?p=2&t=32&extra=keep 讲了什么？`)
    assert.deepEqual(extractBilibiliReference(link), { kind: 'short', url: link, page: 2 })
  }
})

import { spawn } from 'node:child_process'
import { BILI_UA, BILI_REFERER } from './bilibili.js'
import { workIdFor } from './work-store.js'

// Decode locally. Peak change in a tile keeps tiny edits visible even on a static desktop.
const W = 640,
  H = 360,
  N = W * H
export function change(a, b) {
  const bins = new Uint16Array(40 * 23),
    cols = new Uint16Array(W)
  let count = 0,
    max = 0,
    cell = 0,
    left = W,
    right = -1
  for (let i = 0; i < N; i++) {
    if (Math.abs(a[i] - b[i]) < 32) continue
    const x = i % W,
      y = (i / W) | 0,
      k = (y >> 4) * 40 + (x >> 4)
    count++
    cols[x]++
    left = Math.min(left, x)
    right = Math.max(right, x)
    if (++bins[k] > max) {
      max = bins[k]
      cell = k
    }
  }
  if (
    max < 5 ||
    (right - left <= 2 && count >= 18) ||
    cols.some((v, i) => v >= 10 && v + cols[i + 1] >= count * 0.85)
  )
    return
  return {
    x: (cell % 40) * 16,
    y: Math.floor(cell / 40) * 16,
    local: count < N * 0.025,
    score: max + Math.log2(count),
  }
}

// Detect overlays even when a moving background dominates pixel differences.
// A newly stationary high-contrast edge votes once after persisting for ~0.6 s.
export function overlayTracker(rate = 5) {
  const keep = Math.max(2, Math.round(rate * 0.6))
  const age = new Uint8Array(N)
  const candidates = []
  function push(frame, at) {
    let count = 0,
      peak = 0,
      cell = 0
    const cells = new Uint16Array(20 * 12)
    for (let i = W + 1; i < N; i++) {
      const d = frame[i] - frame[i - 1],
        v = frame[i] - frame[i - W]
      if (Math.max(Math.abs(d), Math.abs(v)) < 45) {
        age[i] = 0
        continue
      }
      if (age[i] >= keep || ++age[i] !== keep) continue
      count++
      const bin = ((i % W) >> 5) + 20 * (((i / W) | 0) >> 5)
      if (++cells[bin] > peak) {
        cell = bin
        peak = cells[bin]
      }
    }
    if (peak > 12 && at >= keep / rate) candidates.push({ at, peak, count, cell })
  }
  function best(limit = 8) {
    const result = []
    for (const c of candidates.sort((a, b) => b.peak - a.peak)) {
      if (result.every((x) => Math.abs(x.at - c.at) > 2)) result.push(c)
      if (result.length === limit) break
    }
    return result
  }
  return { push, best }
}
export async function scan(ffmpeg, url, start, duration, signal, rate = 5, tracker) {
  const child = spawn(
    ffmpeg,
    [
      '-v',
      'error',
      '-nostdin',
      ...(/^https?:/.test(url)
        ? ['-user_agent', BILI_UA, '-referer', BILI_REFERER]
        : ['-protocol_whitelist', 'file']),
      '-ss',
      String(start),
      '-i',
      url,
      '-t',
      String(duration),
      '-an',
      '-vf',
      'fps=' + rate + ',scale=640:360:flags=area',
      '-pix_fmt',
      'gray',
      '-f',
      'rawvideo',
      'pipe:1',
    ],
    {
      windowsHide: true,
      signal: AbortSignal.any([AbortSignal.timeout(30000), ...(signal ? [signal] : [])]),
      stdio: ['ignore', 'pipe', 'ignore'],
    },
  )
  const peaks = []
  let frame = Buffer.allocUnsafe(N),
    prev,
    used = 0,
    num = 0
  await new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('close', (code) => (code === 0 && num > 1 ? resolve() : reject(Error('画面检测不可用'))))
    child.stdout.on('data', (chunk) => {
      for (let off = 0; off < chunk.length;) {
        const n = Math.min(N - used, chunk.length - off)
        chunk.copy(frame, used, off, off + n)
        off += n
        used += n
        if (used !== N) continue
        tracker?.push(frame, +(start + num / rate).toFixed(2))
        const diff = prev && change(prev, frame)
        if (diff) peaks.push({ ...diff, at: +(start + num / rate).toFixed(2) })
        const next = prev
        prev = frame
        frame = next ?? Buffer.allocUnsafe(N)
        num++
        used = 0
      }
    })
  })
  // Retain separated peaks per region of time, not just transitions at the beginning.
  const result = []
  for (const local of [true, false]) {
    const buckets = new Map()
    for (const e of peaks.filter((e) => e.local === local)) {
      const k = Math.floor((e.at - start) / Math.max(0.1, duration / (rate === 10 ? 40 : 10)))
      if (!buckets.has(k) || buckets.get(k).score < e.score) buckets.set(k, e)
    }
    for (const { at, x, y } of buckets.values()) result.push({ at, local, x, y })
  }
  return result.sort((a, b) => a.at - b.at)
}
export async function hints(engine, id, start = 0, length = 150, signal, fine = false) {
  const meta = await engine.store.readMeta(id)
  if (
    !meta ||
    !Number.isFinite(start) ||
    start < 0 ||
    start >= meta.duration ||
    !Number.isFinite(length) ||
    length <= 0
  )
    throw Error('无效检测范围')
  const video = await engine.client.resolveVideo(meta.watchUrl, signal)
  if (workIdFor(video) !== id) throw Error('片源已更新')
  const play = await engine.client.getPlayInfo(meta.bvid, meta.cid, signal, 480, meta.duration)
  if (!play.videoUrl) throw Error('无视频')
  const duration = Math.min(length, meta.duration - start, fine ? 30 : 360)
  const tracker = fine ? null : overlayTracker()
  const executable = await engine.ffmpeg.ensureAvailable({ signal })
  const events = await engine.media.use(id, meta.duration, play, signal, (url) =>
    scan(executable, url, start, duration, signal, fine ? 10 : 5, tracker),
  )
  return {
    start,
    duration,
    events,
    checkpoints: tracker ? checkpoints(tracker.best(10), start + duration) : [],
    unit: '640×360 左上角坐标，候选点不作证据，请抽取前后画面核实',
  }
}

// Keep short-lived states separate. A new corner panel often changes again
// while it stays on screen, so inspect both its onset and its later values.
export function checkpoints(events, end) {
  const selected = []
  function add(at, reason) {
    at = +at.toFixed(2)
    if (at >= end - 0.05 || selected.some((e) => Math.abs(e.at - at) < 0.55)) return
    selected.push({ at, height: 720, reason })
  }
  const strong = events.filter((e) => e.peak >= 40)
  const corner = strong.find(({ cell }) => (cell % 20 < 5 || cell % 20 >= 15) && (cell < 60 || cell >= 160))
  if (corner) {
    add(corner.at + 0.25, '边角控件出现，核对模式、读数')
    add(corner.at + 3, '回看控件初期状态、读数')
    add(corner.at + 8, '比较后续状态，是否切换、撤销或消失')
  }
  for (const e of strong.slice(0, 8)) add(e.at + 0.35, '短暂界面候选，核实新增文字、选中结果或操作反馈')
  return selected
}

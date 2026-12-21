/**
 * Authenticated owner-only JSON routes used by the "B站视频设置" sidebar page.
 *
 * These use DSH's `/api` connection fetch channel rather than a raw web
 * server route: only the owner browser reaches an exact Fetch route.
 */

import { hasTimeline, intro, reader } from './reader.js'
import { recapTitle } from './summary-export.js'
import { clearExploration, history, previewFrame, previewText } from './library.js'
import { join } from 'node:path'
import { readJson } from './work-store.js'
import { readFile } from 'node:fs/promises'
import { cookieFromFields, validateCookie } from './bilibili.js'

export const COOKIE_RECORD_KEY = 'dsh-bili-recap/cookie'

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

async function readObject(request) {
  const text = await request.text()
  if (text.trim() === '') return {}
  const value = JSON.parse(text)
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new Error('请求体必须是 JSON 对象')
  return value
}

/**
 * @param {any} ctx
 * @param {{client: import('./bilibili.js').BiliClient, store: import('./work-store.js').WorkStore, ffmpeg: import('./ffmpeg.js').FfmpegRuntime, settings: import('./settings-store.js').SettingsStore, version: string, dataDir: string}} options
 */
export function registerWebApi(ctx, { client, store, ffmpeg, settings, version, dataDir }) {
  ctx.inject(['connection', 'credentials'], (scope) => {
    const credentials = scope.credentials

    async function cookieState() {
      try {
        const info = await credentials.describeRecord(COOKIE_RECORD_KEY)
        return { configured: info.configured === true, writable: info.writable === true }
      } catch {
        return { configured: false, writable: false, login: 'unknown' }
      }
    }

    async function state() {
      const ffmpegState = await ffmpeg.detect()
      const manual = await settings.getFfmpegPath().catch(() => '')
      return {
        ok: true,
        version,
        dataDir,
        cookie: await cookieState(),
        ffmpeg: ffmpegState,
        manualFfmpegPath: manual,
      }
    }

    // Registration is owned by the injected scope's context; its disposer is
    // tied to that context by the connection service itself.
    const route = (path, methods, fetch) => {
      scope.connection.fetch.register({ path, methods, requestBody: 'buffered', fetch })
    }

    route('/api/bili-recap/cleanup', ['POST'], async (request) => {
      const { id, confirm } = await readObject(request)
      if (confirm !== 'unused-frames' || !/^BV[a-zA-Z0-9]+-p\d+__\d+-\d+$/.test(id))
        return json({ ok: false }, 400)
      return json({ ok: true, count: await clearExploration(store, id) })
    })
    route('/api/bili-recap/history', ['GET'], async () =>
      json({ ok: true, items: await history(store, { forReader: true }) }),
    )
    route('/api/bili-recap/reader', ['POST'], async (request) => {
      try {
        const { id, statusOnly, preview, thumbnailOnly, skipThumbnail } = await readObject(request)
        const p = store.pathsFor(id)
        const book = await readJson(join(p.dir, 'book.json')).catch(() => null)
        if (thumbnailOnly) return json({ ok: true, thumbnail: await previewFrame(p, book) })
        const stats = book?.stats
        const waiting = !!stats?.started && !stats.combined && Date.now() - stats.started < 3600000
        if (statusOnly && waiting) return json({ ok: true, waiting })
        const meta = await store.readMeta(id)
        if (preview)
          return json({
            ok: true,
            waiting,
            stats,
            title: recapTitle(meta),
            owner: meta?.owner,
            duration: meta?.duration,
            count: hasTimeline(book) ? book.chapters.length : 0,
            visualOnly: !!book?.visualOnly,
            thumbnail: skipThumbnail ? undefined : await previewFrame(p, book),
            intro: intro(meta, book),
            lead: previewText(book, 'L1'),
            briefs: Array.isArray(book?.chapters)
              ? book.chapters.map((c) => c?.brief).filter(Boolean)
              : undefined,
            summary: previewText(book, 'L2')?.slice(0, 600),
          })
        return json({
          ok: true,
          waiting,
          title: recapTitle(meta),
          html:
            book?.levels && meta && !book.legacy
              ? reader(p, meta, book, book.initial || 'L2')
              : await readFile(p.summaryHtml, 'utf8'),
        })
      } catch {
        return json({ ok: false, error: '尚无阅读文档，请查看分析进度' }, 404)
      }
    })
    route('/api/bili-recap/state', ['GET'], async () => json(await state()))

    route('/api/bili-recap/cookie/check', ['POST'], async () => {
      const cookie = await cookieState()
      if (cookie.configured) cookie.login = await client.checkLogin()
      return json({ ok: true, cookie })
    })

    route('/api/bili-recap/cookie', ['POST'], async (request) => {
      try {
        const input = await readObject(request)
        const result = 'sessdata' in input ? cookieFromFields(input) : validateCookie(input.cookie)
        if (!result.ok) return json({ ok: false, error: result.error }, 400)
        await credentials.modifyRecord(COOKIE_RECORD_KEY, async () => ({
          kind: 'grant',
          payload: { cookie: result.cookie },
        }))
        return json({ ok: true, cookie: await cookieState() })
      } catch (error) {
        return json({ ok: false, error: `保存 B 站 Cookie 失败：${String(error?.message ?? error)}` }, 400)
      }
    })

    route('/api/bili-recap/cookie/clear', ['POST'], async () => {
      try {
        await credentials.deleteRecord(COOKIE_RECORD_KEY)
        return json({ ok: true, cookie: await cookieState() })
      } catch (error) {
        return json({ ok: false, error: `清除 B 站 Cookie 失败：${String(error?.message ?? error)}` }, 500)
      }
    })

    route('/api/bili-recap/ffmpeg/path', ['POST'], async (request) => {
      try {
        const input = await readObject(request)
        if (['downloading', 'extracting'].includes(ffmpeg.getState().status))
          return json({ ok: false, error: 'FFmpeg 正在安装，完成后再更改路径。' }, 409)
        await settings.setFfmpegPath(typeof input.path === 'string' ? input.path : '')
        const ffmpegState = await ffmpeg.detect({ force: true })
        return json({ ok: true, ffmpeg: ffmpegState, manualFfmpegPath: await settings.getFfmpegPath() })
      } catch (error) {
        return json({ ok: false, error: `保存 FFmpeg 路径失败：${String(error?.message ?? error)}` }, 400)
      }
    })

    route('/api/bili-recap/ffmpeg/redetect', ['POST'], async () => {
      try {
        const ffmpegState = await ffmpeg.detect({ force: true })
        return json({ ok: true, ffmpeg: ffmpegState, manualFfmpegPath: await settings.getFfmpegPath() })
      } catch (error) {
        return json({ ok: false, error: `检测 FFmpeg 失败：${String(error?.message ?? error)}` }, 500)
      }
    })

    route('/api/bili-recap/ffmpeg/download', ['POST'], async () => {
      try {
        if (await settings.getFfmpegPath())
          return json({ ok: false, error: '已指定 FFmpeg 路径。请先清除手动路径，再使用自动下载。' }, 409)
        // Start or join the single managed download. The page polls /state for
        // progress; this request returns without holding an HTTP response for
        // the whole 100+ MiB transfer.
        void ffmpeg.downloadManaged().catch(() => undefined)
        return json({ ok: true, ffmpeg: ffmpeg.getState() })
      } catch (error) {
        return json({ ok: false, error: `启动 FFmpeg 下载失败：${String(error?.message ?? error)}` }, 500)
      }
    })
  })
}

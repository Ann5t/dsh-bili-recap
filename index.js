/**
 * Host half of dsh-bili-recap.
 *
 * Everything model-facing is registered here: tools used by the
 * delegated child agent, one model-invocable skill that explains the
 * workflow, an auto-trigger that delegates plain Bilibili links, and the
 * authenticated HTTP routes behind the "B站视频设置" sidebar page.
 */

import manifest from './package.json' with { type: 'json' }
import { BiliClient } from './src/bilibili.js'
import { RecapEngine } from './src/engine.js'
import { FfmpegRuntime } from './src/ffmpeg.js'
import { pluginPaths } from './src/paths.js'
import { SKILL_CONTENT, SKILL_DESCRIPTION, SKILL_NAME } from './src/prompts.js'
import { COOKIE_RECORD_KEY, registerWebApi } from './src/server-api.js'
import { SettingsStore } from './src/settings-store.js'
import { account, guardDelivery } from './src/session.js'
import { registerTools } from './src/tools.js'
import { createPreStepListener } from './src/trigger.js'
import { WorkStore } from './src/work-store.js'

export const name = 'dsh-bili-recap'
export const inject = ['tools', 'skills', 'attachments']

const VERSION = manifest.version

export function apply(ctx, config = {}) {
  const paths = pluginPaths()
  const settings = new SettingsStore({ dataDir: paths.data })
  const ffmpeg = new FfmpegRuntime({
    cacheDir: paths.cache,
    getManualPath: () => settings.getFfmpegPath(),
  })

  const getCookie = async () => {
    const credentials = ctx.get?.('credentials')
    if (!credentials || typeof credentials.readRecord !== 'function') return ''
    const record = await credentials.readRecord(COOKIE_RECORD_KEY)
    if (
      record?.kind === 'grant' &&
      record.payload &&
      typeof record.payload === 'object' &&
      typeof record.payload.cookie === 'string'
    ) {
      return record.payload.cookie
    }
    return ''
  }

  const client = new BiliClient({
    getCookie,
    minIntervalMs: Number.isFinite(Number(config?.minRequestIntervalMs))
      ? Math.max(0, Number(config.minRequestIntervalMs))
      : 1500,
    maxRetries: 2,
  })
  const store = new WorkStore({ dataDir: paths.data, cacheDir: paths.cache })
  const engine = new RecapEngine({
    client,
    store,
    ffmpeg,
    getSpeechToText: () => ctx.get?.('speechToText'),
    asrChunkSeconds: config?.asrChunkSeconds ?? 60,
  })

  const disposers = []
  const keep = (disposer) => {
    if (typeof disposer === 'function') disposers.push(disposer)
  }

  keep(
    ctx.on('session/event', (session, event) => {
      account(store, engine, session, event)?.catch(() => console.warn('[bili-recap] 任务账单未能更新'))
    }),
  )
  keep(ctx.on('tools/pre-execute', guardDelivery))
  for (const dispose of registerTools(ctx, { engine, store })) keep(dispose)

  try {
    keep(
      ctx.skills.register({
        name: SKILL_NAME,
        description: SKILL_DESCRIPTION,
        whenToUse:
          '用户提到历史视频或发来 bilibili.com 或 b23.tv 视频链接，或要求总结/回顾一个 B 站视频时。主代理只委派子代理，不自己读稿与抽帧。',
        content: SKILL_CONTENT,
        source: 'plugin:dsh-bili-recap',
        invocation: { modelInvocable: true, userInvocable: false },
        metadata: { plugin: 'dsh-bili-recap' },
      }),
    )
  } catch (error) {
    console.error('[dsh-bili-recap] failed to register bili-recap skill:', error?.message ?? error)
  }

  try {
    keep(ctx.on('agent/pre-step', createPreStepListener(ctx)))
  } catch (error) {
    console.error('[dsh-bili-recap] failed to register pre-step trigger:', error?.message ?? error)
  }

  registerWebApi(ctx, { client, store, ffmpeg, settings, version: VERSION, dataDir: paths.data })

  // Warm the runtime state without blocking plugin activation. No network is
  // touched here; this only looks for an existing executable.
  void ffmpeg.detect().catch(() => undefined)

  if (typeof ctx.effect === 'function') {
    try {
      ctx.effect(() => () => {
        for (const dispose of disposers.splice(0).reverse()) {
          try {
            dispose()
          } catch {
            /* already disposed */
          }
        }
      })
    } catch {
      /* optional lifecycle helper */
    }
  }

  return disposers
}

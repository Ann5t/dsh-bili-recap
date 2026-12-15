import { sessionTools, begin, prepared, finish } from './session.js'
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'

function requiredString(args, key) {
  const value = args?.[key]
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`参数 ${key} 必须是非空字符串`)
  return value
}

const jsonRender = (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }]

/**
 * Register the four model tools. Each descriptor supplies its own raw JSON
 * Schema so the plugin needs no imports from @deepseek-ai packages.
 *
 * @param {any} ctx
 * @param {{engine: import('./engine.js').RecapEngine, store: import('./work-store.js').WorkStore}} options
 */
export function registerTools(ctx, { engine, store }) {
  const disposers = sessionTools(ctx, engine, store)
  const keep = (disposer) => {
    if (typeof disposer === 'function') disposers.push(disposer)
  }

  keep(
    ctx.tools.register({
      name: 'bili_recap_prepare',
      description:
        '【B 站视频总结子代理工具】解析 B 站视频链接，获取元数据与转写稿。优先站方字幕；无可用字幕时用 DSH 的 deepseek-asr 转写（音频按约 60 秒切片）。返回 workId 与转写统计，不会把完整转写稿塞进结果。',
      parameters: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: 'B 站视频链接（bilibili.com/video/BV…、b23.tv 短链），也可包含该链接的用户文本。',
          },
        },
        required: ['url'],
        additionalProperties: false,
      },
      output: { schema: { type: 'object' }, render: jsonRender },
      async execute(args, exec) {
        begin(exec)
        const result = await engine.prepare(requiredString(args, 'url'), { signal: exec?.signal })
        prepared(exec, result)
        return result
      },
    }),
  )

  keep(
    ctx.tools.register({
      name: 'bili_recap_read_transcript',
      description:
        '【B 站视频总结子代理工具】分页读取已准备好的转写稿。每次返回若干行（n、at 秒数、atLabel、end、endLabel、text），可能因字符预算少于 limit 行；用 nextOffset 继续，直到 hasMore=false。',
      parameters: {
        type: 'object',
        properties: {
          workId: { type: 'string', description: 'bili_recap_prepare 返回的 workId。' },
          offset: { type: 'integer', description: '从 0 开始的行偏移；首次传 0，之后用上次的 nextOffset。' },
          limit: { type: 'integer', description: '本次最多返回的行数，默认 80，最大 200。' },
        },
        required: ['workId'],
        additionalProperties: false,
      },
      output: { schema: { type: 'object' }, render: jsonRender },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        return engine.readTranscript(requiredString(args, 'workId'), {
          offset: args?.offset,
          limit: args?.limit,
          signal: exec?.signal,
        })
      },
    }),
  )

  keep(
    ctx.tools.register({
      name: 'bili_recap_capture_frames',
      description:
        '【B 站视频总结子代理工具】按时间点从视频抽帧并返回图片给子代理看。不设每视频总帧预算：由子代理按“理解必需”或“图文并茂”判断需要抽哪些时刻；一次建议不超过 8 张，可按需多调几次。结果含每帧的 file 路径，可在摘要 Markdown 中引用。',
      parameters: {
        type: 'object',
        properties: {
          workId: { type: 'string', description: 'bili_recap_prepare 返回的 workId。' },
          frames: {
            type: 'array',
            description: '要抽的时刻列表。',
            items: {
              type: 'object',
              properties: {
                height: { type: 'integer', enum: [480, 720, 1080] },
                crop: { type: 'array', items: { type: 'number' }, description: '归一化 [x,y,宽,高]' },
                at: { type: 'string', description: '时间点，可用秒数（如 "125"）或 mm:ss（如 "02:05"）。' },
                reason: { type: 'string', description: '抽这一帧的用途：要核验什么，或为何值得展示。' },
              },
              required: ['at'],
              additionalProperties: false,
            },
          },
        },
        required: ['workId', 'frames'],
        additionalProperties: false,
      },
      output: {
        schema: { type: 'object' },
        render(_args, value) {
          const meta = {
            workId: value.workId,
            outputDir: value.outputDir,
            frames: value.frames.map((frame) => ({
              id: frame.id,
              at: frame.at,
              atLabel: frame.atLabel,
              file: frame.file,
              reason: frame.reason,
              reused: frame.reused,
            })),
          }
          const blocks = [{ type: 'text', text: JSON.stringify(meta, null, 2) }]
          for (const frame of value.frames) {
            blocks.push({ type: 'text', text: `\n— ${frame.id} @ ${frame.atLabel}：${frame.reason} —` })
            blocks.push({ type: 'image', attachment: frame.attachment })
          }
          return blocks
        },
      },
      async execute(args, exec) {
        const workId = requiredString(args, 'workId')
        if (!Array.isArray(args?.frames) || args.frames.length === 0) throw new Error('frames 必须是非空数组')
        const result = await engine.captureFrames(workId, args.frames, { signal: exec?.signal })
        const inputs = await Promise.all(
          result.frames.map(async (frame) => ({
            data: await readFile(frame.absolutePath),
            mediaType: 'image/jpeg',
            name: basename(frame.file),
          })),
        )
        const refs = await ctx.attachments.saveImages(inputs)
        const frames = result.frames.map((frame, index) => ({
          id: frame.id,
          at: frame.at,
          atLabel: frame.atLabel,
          file: frame.file,
          reason: frame.reason,
          reused: frame.reused === true,
          attachment: refs[index],
        }))
        return { workId, outputDir: store.pathsFor(workId).dir, frames }
      },
    }),
  )

  keep(
    ctx.tools.register({
      name: 'bili_recap_save_summary',
      description:
        '【B 站视频总结子代理工具】把摘要正文保存为该视频的 summary.md，并用同一份内容自动生成内嵌图片的单文件 summary.html；同时返回 chatMarkdown（图片已改为 DSH 聊天可预览的绝对路径，主代理回传时应原样使用）。只提交一次已完成的内容，无需操作文件。正文不要写视频大标题；默认章节为“一句话结论”“分章要点”“视觉核验记录”“不确定或未覆盖项”。summary.md 里的图片用 capture_frames 返回的 images/... 相对路径。',
      parameters: {
        type: 'object',
        properties: {
          workId: { type: 'string', description: 'bili_recap_prepare 返回的 workId。' },
          analysis: {
            type: 'object',
            required: ['mode'],
            properties: {
              mode: { type: 'string', enum: ['all', 'L1', 'L2', 'L3', 'L4', 'L5'] },
              L1: { type: 'string' },
              L2: { type: 'string' },
              draft: { type: 'boolean' },
              chapters: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    at: { type: 'number' },
                    title: { type: 'string' },
                    brief: { type: 'string' },
                    detail: { type: 'string' },
                    evidence: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['at', 'title', 'brief'],
                },
              },
            },
          },
          markdown: {
            type: 'string',
            description:
              '摘要正文（中文 Markdown；导出工具会自动加视频标题、原视频链接、UP 主、时长与来源）。',
          },
        },
        required: ['workId', 'markdown', 'analysis'],
        additionalProperties: false,
      },
      output: { schema: { type: 'object' }, render: jsonRender },
      async execute(args, exec) {
        await finish(exec, store, args.workId)
        return engine.saveSummary(requiredString(args, 'workId'), requiredString(args, 'markdown'), {
          analysis: args.analysis,
          signal: exec?.signal,
        })
      },
    }),
  )

  return disposers
}

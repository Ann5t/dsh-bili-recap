import { resumeQuote } from './session.js'
import { randomUUID } from 'node:crypto'
import { textFromMessageContent } from './bilibili.js'
import { extractBilibiliReference } from './url.js'
import { buildDelegationInstruction, canonicalTargetUrl, TRIGGER_SOURCE } from './prompts.js'

function isSubagent(ctx, agent) {
  try {
    const subagents = ctx.get?.('subagents')
    if (subagents && typeof subagents.namesOf === 'function') {
      return Boolean(subagents.namesOf(agent)?.parent)
    }
  } catch {
    // If the registry cannot describe this agent, prefer normal user handling.
  }
  return false
}

/**
 * Watch only newly claimed real user messages. A plugin-owned reminder is
 * appended immediately to the same step, so delegation starts without an
 * extra turn and subagents do not recursively create more subagents.
 *
 * @param {any} ctx
 */
export function createPreStepListener(ctx) {
  return async function onPreStep({ agent, messages, signal }, next) {
    const decision = await next()
    try {
      if (!decision || decision.kind === 'reject') return decision
      if (isSubagent(ctx, agent)) return decision
      const entering = Array.isArray(decision.messages) ? decision.messages : []
      const base = entering.length > 0 ? entering : Array.isArray(messages) ? messages : []
      for (const message of base) {
        if (message?.role !== 'user' || message?.source?.kind !== 'user') continue
        const text = textFromMessageContent(message.content)
        const resume = resumeQuote(agent?.session, text)
        if (resume)
          return {
            ...decision,
            messages: [
              ...base,
              {
                id: randomUUID(),
                role: 'user',
                source: { kind: TRIGGER_SOURCE, form: 'directive' },
                content: [
                  {
                    type: 'text',
                    text:
                      '费用确认续接。用原参数调用一次 bili_recap_plan ' +
                      JSON.stringify(resume) +
                      '。按返回 next 执行，原始用户需求不变。',
                  },
                ],
              },
            ],
          }
        const ref = extractBilibiliReference(text)
        if (ref === null) continue
        const target = canonicalTargetUrl(ref)
        if (target === '' && !ref.pageInvalid) continue
        signal?.throwIfAborted?.()
        const instruction = ref.pageInvalid
          ? '[dsh-bili-recap] 用户无总结意图则忽略。否则请直接回复“分 P 参数 p 无效，请使用正整数（例如 ?p=2）后重新发送链接。”不要调用工具或委派。'
          : buildDelegationInstruction(text, target)
        const directive = {
          id: randomUUID(),
          role: 'user',
          content: [{ type: 'text', text: instruction }],
          source: { kind: TRIGGER_SOURCE, form: 'directive' },
        }
        return { ...decision, messages: [...base, directive] }
      }
      return decision
    } catch {
      return decision
    }
  }
}

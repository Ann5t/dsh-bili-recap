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
      const base = entering.length > 0 ? entering : (Array.isArray(messages) ? messages : [])
      for (const message of base) {
        if (message?.role !== 'user' || message?.source?.kind !== 'user') continue
        const text = textFromMessageContent(message.content)
        const ref = extractBilibiliReference(text)
        if (ref === null) continue
        const target = canonicalTargetUrl(ref)
        if (target === '') continue
        signal?.throwIfAborted?.()
        const directive = {
          id: randomUUID(),
          role: 'user',
          content: [{ type: 'text', text: buildDelegationInstruction(text, target) }],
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

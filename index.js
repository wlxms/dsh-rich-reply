/**
 * Host half of dsh-rich-reply.
 *
 * Replaces @local/dsh-answer-presenter: instead of unconditionally running a
 * second-pass rewrite on every turn (which printed conclusions twice), this
 * plugin injects a compact first-draft policy and runs an optional, strictly
 * selective zero-LLM violation gate on agent/turn-stopping.
 */

import { randomUUID } from 'node:crypto'
import z from './vendor/schemastery.js'
import {
  evaluateTurnGate,
  GATE_KIND,
  GATE_SOURCE,
  latestAssistantText,
  latestUserPromptForTurn,
} from './gate.js'
import { composePolicyPrompt, PROMPT_ORDER, PROMPT_SECTION } from './prompt.js'

export const name = 'dsh-rich-reply'
export const inject = ['systemPrompt']

export const DEFAULT_ENFORCE_GATE = 'selective'
export const DEFAULT_GATE_MIN_CHARS = 380

export const Config = z.object({
  plainConcise: z.boolean().default(true).description('Lead with plain-language conclusions and cut redundant evidence dumps.').volatile(),
  richVisual: z.boolean().default(true).description('Prefer visual sliders, diagrams, flowcharts, and interactive GenUI forms over long prose.').volatile(),
  enforceGate: z.union([z.const('selective'), z.const('off')]).default(DEFAULT_ENFORCE_GATE).description('Run one corrective pass only when a turn clearly violates the policy.').volatile(),
  gateMinChars: z.number().min(200).max(2000).default(DEFAULT_GATE_MIN_CHARS).description('Minimum non-code prose length before the selective gate can trigger.').volatile(),
})

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.freeze(value)
  for (const nested of Object.values(value)) deepFreeze(nested)
  return value
}

function readVolatile(config, key, fallback) {
  const field = config?.[key]
  const value = typeof field?.get === 'function' ? field.get() : field
  return value === undefined ? fallback : value
}

export function readOptions(config) {
  const enforceRaw = readVolatile(config, 'enforceGate', DEFAULT_ENFORCE_GATE)
  const minRaw = Number(readVolatile(config, 'gateMinChars', DEFAULT_GATE_MIN_CHARS))
  return {
    plainConcise: readVolatile(config, 'plainConcise', true) !== false,
    richVisual: readVolatile(config, 'richVisual', true) !== false,
    enforceGate: enforceRaw === 'off' ? 'off' : 'selective',
    gateMinChars: Number.isFinite(minRaw) ? Math.max(200, Math.min(2000, Math.round(minRaw))) : DEFAULT_GATE_MIN_CHARS,
  }
}

export function createGateMessage(instruction) {
  return deepFreeze({
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text: instruction }],
    source: GATE_SOURCE,
  })
}

export function isGateAlreadyTriggered(events, turn) {
  let turnStart = -1
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type === 'turn/start' && event.data?.turn === turn) {
      turnStart = index
      break
    }
  }
  if (turnStart < 0) return false
  for (let index = turnStart + 1; index < events.length; index += 1) {
    const event = events[index]
    if (event?.type === 'user/message' && event.data?.source?.kind === GATE_KIND) return true
  }
  return false
}

function maybeCorrect(payload, config, pendingBySession) {
  const { agent, turn, signal } = payload ?? {}
  if (signal?.aborted === true) return false
  const session = agent?.session
  if (session?.header?.origin !== undefined) return false
  if (typeof session?.snapshotEvents !== 'function' || typeof agent?.steer !== 'function') return false
  if (pendingBySession.get(session)?.has(turn) === true) return false

  const options = readOptions(config)
  if (options.enforceGate !== 'selective') return false

  const events = session.snapshotEvents()
  if (!Array.isArray(events) || isGateAlreadyTriggered(events, turn)) return false

  const assistantText = latestAssistantText(events, turn)
  const userPrompt = latestUserPromptForTurn(events, turn)
  const verdict = evaluateTurnGate({ assistantText, userPrompt, ...options })
  if (!verdict.trigger || verdict.instruction === '') return false

  agent.steer(createGateMessage(verdict.instruction))
  let scheduled = pendingBySession.get(session)
  if (scheduled === undefined) {
    scheduled = new Set()
    pendingBySession.set(session, scheduled)
  }
  scheduled.add(turn)
  return true
}

/**
 * Register the dynamic policy section and the selective stopping gate.
 * @param ctx - Cordis context with systemPrompt service.
 * @param config - Resolved Host config with volatile fields.
 */
export function apply(ctx, config = {}) {
  ctx.systemPrompt.section({
    name: PROMPT_SECTION,
    order: PROMPT_ORDER,
    interpolate: false,
    text: () => composePolicyPrompt(readOptions(config)),
  })

  const pendingBySession = new WeakMap()
  ctx.on('agent/turn-stopping', (payload) => {
    try {
      maybeCorrect(payload, config, pendingBySession)
    } catch (error) {
      ctx.logger?.warn?.(`[dsh-rich-reply] 纠偏门禁跳过：${String(error)}`)
    }
  })
}

export { PROMPT_SECTION, PROMPT_ORDER, composePolicyPrompt, GATE_KIND, GATE_SOURCE, evaluateTurnGate }

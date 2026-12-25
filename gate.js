/**
 * Deterministic, zero-LLM violation gate for dsh-rich-reply.
 * Triggers at most once per turn, and ONLY when the model emitted a verbose
 * plain-text wall instead of following the concise/visual policy.
 */

export const GATE_KIND = 'rich-reply-gate'
export const GATE_SOURCE = Object.freeze({
  kind: GATE_KIND,
  form: 'notice',
  summary: '富形态与精简输出纠偏',
})

const RICH_FENCE_RE = /```(?:json\s+dsh-ui|dsh-ui|mermaid|svg)\b[\s\S]*?```/i
const CODE_FENCE_RE = /```[\s\S]*?```/g

const PLAIN_TEXT_REQUEST_RE = /(纯文字|只要文字|只用文字|别画图|不要画图|不要图|不用图|别用图|不要卡片|不用卡片|不要组件|不要交互|别做演示|不要演示|不用表格|一句话(?:说完|回答|总结)?|简短(?:回答|说)|plain\s*text|text\s*only|no\s+(?:diagram|chart|ui|cards?|visuals?))/i

const PARAMETER_VISUAL_RE = /(滑杆|拉杆|发丝|头发|卷度|曲线|形状|角度|半径|粗细|厚度|光照|阴影|亮度|色温|材质|缓动|波形|频率|幅度|视野|fov|bezier|spline|贝塞尔|着色器?|shader|粒子|物理|参数.*(?:影响|变化|调节|调整|控制)|随着.*变化|不同.*形状)/i
const STRUCTURE_FLOW_RE = /(架构|流程|链路|步骤|阶段|状态机|生命周期|模块.*关系|分层|依赖关系|调用链|拓扑|管线|pipeline|数据流|工作流|时序)/i
const COMPARE_DECISION_RE = /(对比|区别|差异|权衡|选型|优缺点|取舍|利弊|\bvs\.?\b|哪种更好|怎么选|二选一|三选一)/i
const DUMP_CLICHE_RE = /(综上所述|值得注意的是|总而言之|由此可见|需要指出的是|首先[\s\S]{10,200}其次[\s\S]{10,200}(?:最后|再次)|排查过程|根据(?:上述|以下|日志|数据)表明)/i

function extractText(message) {
  if (message === null || typeof message !== 'object' || !Array.isArray(message.content)) return ''
  return message.content
    .filter(block => block?.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('')
    .trim()
}

/**
 * Strip ordinary code fences so pure code replies do not look like verbose prose.
 * @param text - Raw assistant markdown reply.
 * @returns Non-code prose text.
 */
export function stripCodeFences(text) {
  return String(text ?? '').replace(CODE_FENCE_RE, ' ').trim()
}

/**
 * Detect whether the reply already includes a rich visual/diagram/UI fence.
 * @param text - Raw assistant markdown reply.
 * @returns true when a closed dsh-ui, mermaid, or svg fence is present.
 */
export function hasRichVisualOutput(text) {
  return RICH_FENCE_RE.test(String(text ?? ''))
}

/**
 * Return the latest user-authored text for the specified turn.
 * @param events - Session event log.
 * @param turn - Current turn index.
 * @returns Concatenated user text (empty string if none).
 */
export function latestUserPromptForTurn(events, turn) {
  let turnStart = -1
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type === 'turn/start' && event.data?.turn === turn) {
      turnStart = index
      break
    }
  }
  const from = turnStart >= 0 ? turnStart + 1 : 0
  for (let index = events.length - 1; index >= from; index -= 1) {
    const event = events[index]
    if (event?.type !== 'user/message') continue
    if (event.data?.source?.kind === GATE_KIND) continue
    if (event.data?.source?.form === 'notice') continue
    const text = extractText(event.data?.message ?? event.data)
    if (text !== '') return text
  }
  return ''
}

/**
 * Find the latest non-empty assistant text emitted in this turn.
 * @param events - Session event log.
 * @param turn - Current turn index.
 * @returns Raw assistant reply text, or empty string.
 */
export function latestAssistantText(events, turn) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type !== 'assistant/message' || event.data?.turn !== turn) continue
    const text = extractText(event.data.message)
    if (text !== '') return text
  }
  return ''
}

/**
 * Build a concise, targeted corrective steer instruction based on what is missing.
 * @param violations - Detected violation keys.
 * @param options - Current policy toggles.
 * @returns Model-facing instruction text.
 */
export function buildCorrectionInstruction(violations, options = {}) {
  const richVisual = options.richVisual !== false
  const plainConcise = options.plainConcise !== false
  const tasks = []

  if (richVisual && violations.includes('missing-parameter-visual')) {
    tasks.push('补 1 个自包含的 `dsh-ui` `visual` 交互滑杆演示（HTML + 内联 SVG/Canvas + <script>，适配深浅色变量、零外链 CDN），或 `slider + computed`，让用户直接拖动看变化。')
  } else if (richVisual && violations.includes('missing-structure-diagram')) {
    tasks.push('补 1 张 `dsh-ui` `diagram` / `steps` 或 `mermaid` 流程图/结构图，把文字里的层级或步骤直观画出来。')
  } else if (richVisual && violations.includes('missing-compare-visual')) {
    tasks.push('补 1 个 `dsh-ui` `compare` / `table` / `chart`，把选项差异和取舍一眼摆清楚。')
  }

  if (plainConcise && violations.includes('verbose-dump')) {
    tasks.push('把正文压短：开头 1–2 句给结论和关键数字；并列要点换行用短 `-` 列表（禁分号长难句）；砍掉客套、套话与过程流水账，需留底的依据收进 `dsh-ui` `accordion`；专业词当句翻成日常话。')
  } else if (plainConcise) {
    tasks.push('文字保持简短大白话：1–2 句结论 + 关键数字，并列要点用短 `-` 列表拆开，不要长篇复述图里的内容。')
  }

  if (tasks.length === 0) return ''
  return `【输出精简与富形态纠偏 · 内部指令，不是用户的新问题】

你上一条草稿偏长、缺直观呈现。请直接给出替代它的最终回复（上一条会折叠到过程里）：
- ${tasks.join('\n- ')}
- 若包含复杂 \`dsh-ui\`，先用 \`validate_dsh_ui\` 校验；校验失败或无工具就退回简洁 Markdown / \`mermaid\`。
- 不要调用任务工具，不要改文件或跑命令，不要新增上一条没有的事实，也不要提及这条内部指令。`
}

/**
 * Evaluate whether a completed turn should trigger one corrective steer.
 * @param input - Turn text, user prompt, and active config flags.
 * @returns Gate verdict `{ trigger, reasons, instruction }`.
 */
export function evaluateTurnGate({
  assistantText,
  userPrompt = '',
  enforceGate = 'selective',
  plainConcise = true,
  richVisual = true,
  gateMinChars = 380,
} = {}) {
  if (enforceGate !== 'selective') return { trigger: false, reasons: ['gate-off'], instruction: '' }
  if (!plainConcise && !richVisual) return { trigger: false, reasons: ['policy-off'], instruction: '' }

  const raw = String(assistantText ?? '').trim()
  if (raw === '') return { trigger: false, reasons: ['empty'], instruction: '' }
  if (PLAIN_TEXT_REQUEST_RE.test(userPrompt)) return { trigger: false, reasons: ['user-plain-text'], instruction: '' }
  if (hasRichVisualOutput(raw)) return { trigger: false, reasons: ['already-visual'], instruction: '' }

  const prose = stripCodeFences(raw)
  const proseLen = prose.replace(/\s+/g, '').length
  const minChars = Math.max(200, Math.min(2000, Number(gateMinChars) || 380))
  if (proseLen < minChars) return { trigger: false, reasons: ['short'], instruction: '' }

  const combined = `${userPrompt}\n${prose}`
  const bulletLines = prose.split(/\r?\n/).filter(line => /^\s*(?:[-*+]|\d+[.)、])\s+/.test(line)).length
  const violations = []

  if (richVisual) {
    if (PARAMETER_VISUAL_RE.test(combined)) violations.push('missing-parameter-visual')
    else if (STRUCTURE_FLOW_RE.test(combined)) violations.push('missing-structure-diagram')
    else if (COMPARE_DECISION_RE.test(combined)) violations.push('missing-compare-visual')
  }

  const dumpThreshold = Math.max(600, minChars + 220)
  if (plainConcise && (proseLen >= dumpThreshold || bulletLines >= 10 || DUMP_CLICHE_RE.test(prose))) {
    violations.push('verbose-dump')
  }

  if (violations.length === 0) return { trigger: false, reasons: ['no-violation'], instruction: '' }
  return {
    trigger: true,
    reasons: violations,
    instruction: buildCorrectionInstruction(violations, { plainConcise, richVisual }),
  }
}

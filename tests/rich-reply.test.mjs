import assert from 'node:assert/strict'
import test from 'node:test'
import {
  apply,
  Config,
  createGateMessage,
  DEFAULT_ENFORCE_GATE,
  DEFAULT_GATE_MIN_CHARS,
  evaluateTurnGate,
  GATE_KIND,
  GATE_SOURCE,
  inject,
  isGateAlreadyTriggered,
  name,
  PROMPT_ORDER,
  PROMPT_SECTION,
  readOptions,
} from '../index.js'

const start = (seq, turn) => ({ type: 'turn/start', seq, data: { turn } })
const user = (seq, text = '请讲解发丝卷度和粗细怎么影响造型', source = { kind: 'user' }) => ({
  type: 'user/message',
  seq,
  data: { id: `u${seq}`, role: 'user', content: [{ type: 'text', text }], source },
})
const assistant = (seq, turn, text, extra = []) => ({
  type: 'assistant/message',
  seq,
  data: {
    turn,
    step: 1,
    message: {
      id: `a${seq}`,
      role: 'assistant',
      content: [...extra, ...(text === '' ? [] : [{ type: 'text', text }])],
      source: { kind: 'model' },
    },
  },
})

function fixture(events, options = {}) {
  const steered = []
  const warnings = []
  const sections = []
  let listener
  const ctx = {
    logger: { warn(msg) { warnings.push(msg) } },
    systemPrompt: { section(s) { sections.push(s); return () => {} } },
    on(event, fn) { assert.equal(event, 'agent/turn-stopping'); listener = fn },
  }
  apply(ctx, options.config ?? {})
  const session = {
    header: options.header ?? {},
    snapshotEvents() {
      if (options.snapshotError) throw options.snapshotError
      return events
    },
  }
  const agent = {
    session,
    steer(message) {
      if (options.steerError) throw options.steerError
      steered.push(message)
    },
  }
  return { steered, warnings, sections, listener, agent }
}

const LONG_HAIR_PROSE = '发丝的卷度、粗细和弹性共同决定了最终蓬松度与垂坠轮廓。当曲率半径不断变小时，单根头发会在重力作用下形成螺旋弹簧结构，此时如果发丝直径较细，整体看起来会轻盈贴合头皮；如果发丝直径较粗且刚性较高，螺旋之间就会互相顶开形成明显的体积膨胀。进一步来说，在实际渲染或物理模拟中，弯曲刚度与直径的四次方成正比，这意味着只要把发丝半径提高百分之二十，抗弯能力就会成倍增加，从而彻底改变发梢的回弹高度、阴影自遮挡层次以及受光后的高光带位置。很多情况下如果只调节单一参数而不顾及另一端，容易出现要么僵硬如钢丝、要么软塌成一团的失真现象，因此在做造型设计或着色器调节时，需要同步观察卷度频率、粗细比例和重力阻尼三者的协同变化，才能准确判断最终形态落在自然波浪、羊毛卷还是直顺垂落区间。如果再把湿度和表面毛鳞片摩擦考虑进去，发束之间是否容易抱团成缕、边缘散毛感有多强，也会跟着这些参数产生非线性的联动变化。'

test('metadata, Config defaults, and dynamic prompt section', () => {
  assert.equal(name, 'dsh-rich-reply')
  assert.deepEqual(inject, ['systemPrompt'])
  assert.equal(DEFAULT_ENFORCE_GATE, 'selective')
  assert.equal(DEFAULT_GATE_MIN_CHARS, 380)

  const defaults = Config({})
  assert.equal(defaults.plainConcise.get(), true)
  assert.equal(defaults.richVisual.get(), true)
  assert.equal(defaults.enforceGate.get(), 'selective')
  assert.equal(defaults.gateMinChars.get(), 380)

  let richVisual = true
  const config = {
    plainConcise: { get: () => true },
    richVisual: { get: () => richVisual },
    enforceGate: { get: () => 'selective' },
    gateMinChars: { get: () => 380 },
  }
  const { sections } = fixture([], { config })
  assert.equal(sections.length, 1)
  assert.equal(sections[0].name, PROMPT_SECTION)
  assert.equal(sections[0].order, PROMPT_ORDER)
  assert.equal(sections[0].interpolate, false)
  const full = sections[0].text()
  assert.match(full, /结论先行/)
  assert.match(full, /短句拆点/)
  assert.match(full, /窄栏自适应/)
  assert.match(full, /visual/)
  assert.match(full, /accordion/)
  assert.match(full, /validate_dsh_ui/)
  assert.ok(full.length < 1000, `policy prompt too long: ${full.length}`)

  richVisual = false
  const conciseOnly = sections[0].text()
  assert.match(conciseOnly, /结论先行/)
  assert.doesNotMatch(conciseOnly, /富形态与交互优先/)
})

test('readOptions clamps gateMinChars and rejects unknown enforceGate values', () => {
  assert.deepEqual(readOptions({ gateMinChars: 50, enforceGate: 'weird' }), {
    plainConcise: true,
    richVisual: true,
    enforceGate: 'selective',
    gateMinChars: 200,
  })
  assert.equal(readOptions({ gateMinChars: 99999 }).gateMinChars, 2000)
  assert.equal(readOptions({ enforceGate: 'off' }).enforceGate, 'off')
})

test('gate lets short replies, visual replies, pure code replies, and plain-text requests pass', () => {
  assert.equal(evaluateTurnGate({ assistantText: '改好了，测试全部通过。' }).trigger, false)

  const withDshUi = `${LONG_HAIR_PROSE}\n\`\`\`dsh-ui\n{"items":[{"type":"visual","html":"<input type=range>"}]}\n\`\`\``
  assert.equal(evaluateTurnGate({ assistantText: withDshUi, userPrompt: '发丝卷度怎么影响造型' }).trigger, false)

  const withMermaid = `${LONG_HAIR_PROSE}\n\`\`\`mermaid\nflowchart LR\nA-->B\n\`\`\``
  assert.equal(evaluateTurnGate({ assistantText: withMermaid, userPrompt: '架构流程' }).trigger, false)

  const pureCode = `已写入代码：\n\`\`\`ts\n${'const value = 1;\n'.repeat(60)}\n\`\`\``
  assert.equal(evaluateTurnGate({ assistantText: pureCode, userPrompt: '帮我写个架构模块代码' }).trigger, false)

  assert.equal(evaluateTurnGate({
    assistantText: LONG_HAIR_PROSE,
    userPrompt: '请纯文字解释，别画图，发丝卷度和粗细怎么影响造型',
  }).trigger, false)

  assert.equal(evaluateTurnGate({
    assistantText: LONG_HAIR_PROSE,
    userPrompt: '发丝卷度和粗细',
    enforceGate: 'off',
  }).trigger, false)
})

test('gate triggers targeted corrections for parameter, structure, comparison, and verbose dumps', () => {
  const hair = evaluateTurnGate({
    assistantText: LONG_HAIR_PROSE,
    userPrompt: '解释一下发丝卷度和粗细怎么影响造型',
  })
  assert.equal(hair.trigger, true)
  assert.ok(hair.reasons.includes('missing-parameter-visual'))
  assert.match(hair.instruction, /visual/)
  assert.match(hair.instruction, /滑杆/)

  const flowText = '整个请求链路分为接入层、鉴权层、路由层、业务处理层和存储层五个阶段。请求先进入网关完成限流和协议转换，再经过令牌校验确认身份和权限范围，随后依据路由规则分发到具体工作节点，节点在事务内读写数据库并把变更写入事件日志，最后通过统一序列化器组装响应并返回给客户端，任意阶段失败都会触发重试或降级策略。'.repeat(3)
  const flow = evaluateTurnGate({ assistantText: flowText, userPrompt: '画一下系统流程和架构' })
  assert.equal(flow.trigger, true)
  assert.ok(flow.reasons.includes('missing-structure-diagram'))
  assert.match(flow.instruction, /diagram|mermaid/)

  const cmpText = '方案一和方案二在性能、维护成本与扩展能力上各有区别和权衡，如果团队规模较小且追求上线速度，方案一的前期改造成本明显更低，但后期模块耦合会上升；方案二的初期搭建周期较长，但职责边界更清晰，更适合长期演进与多人并行开发。'.repeat(4)
  const cmp = evaluateTurnGate({ assistantText: cmpText, userPrompt: '帮我对比方案一和方案二怎么选' })
  assert.equal(cmp.trigger, true)
  assert.ok(cmp.reasons.includes('missing-compare-visual'))
  assert.match(cmp.instruction, /compare|table|chart/)

  const dumpText = '综上所述，值得注意的是，总而言之。'.padEnd(650, '这段话在不停堆砌背景数据和重复依据，但没有任何结构化重点。')
  const dump = evaluateTurnGate({ assistantText: dumpText, userPrompt: '总结一下' })
  assert.equal(dump.trigger, true)
  assert.ok(dump.reasons.includes('verbose-dump'))
  assert.match(dump.instruction, /accordion/)
})

test('createGateMessage builds an immutable internal notice message', () => {
  const msg = createGateMessage('请补一个图')
  assert.equal(msg.role, 'user')
  assert.deepEqual(msg.source, GATE_SOURCE)
  assert.equal(msg.source.kind, GATE_KIND)
  assert.equal(Object.isFrozen(msg), true)
  assert.equal(Object.isFrozen(msg.content), true)
  assert.equal(Object.isFrozen(msg.content[0]), true)
  assert.notEqual(createGateMessage('请补一个图').id, msg.id)
})

test('stopping listener fires once per violating turn, stays idempotent on reload, and skips subagents/aborted', () => {
  const events = [start(1, 1), user(2), assistant(3, 1, LONG_HAIR_PROSE)]
  const { listener, steered, agent } = fixture(events)
  listener({ agent, turn: 1, signal: new AbortController().signal })
  listener({ agent, turn: 1, signal: new AbortController().signal })
  assert.equal(steered.length, 1)

  events.push(user(4, '内部纠偏', GATE_SOURCE), assistant(5, 1, '已精简并补充滑杆演示。'))
  assert.equal(isGateAlreadyTriggered(events, 1), true)
  const reloaded = fixture(events)
  reloaded.listener({ agent: reloaded.agent, turn: 1, signal: new AbortController().signal })
  assert.equal(reloaded.steered.length, 0)

  const sub = fixture([start(1, 1), user(2), assistant(3, 1, LONG_HAIR_PROSE)], { header: { origin: 'subagent' } })
  sub.listener({ agent: sub.agent, turn: 1, signal: new AbortController().signal })
  assert.equal(sub.steered.length, 0)

  const aborted = fixture([start(1, 1), user(2), assistant(3, 1, LONG_HAIR_PROSE)])
  aborted.listener({ agent: aborted.agent, turn: 1, signal: AbortSignal.abort() })
  assert.equal(aborted.steered.length, 0)

  const off = fixture([start(1, 1), user(2), assistant(3, 1, LONG_HAIR_PROSE)], { config: { enforceGate: 'off' } })
  off.listener({ agent: off.agent, turn: 1, signal: new AbortController().signal })
  assert.equal(off.steered.length, 0)
})

test('stopping listener swallows faults and logs a warning', () => {
  const bad = fixture([], { snapshotError: new Error('db down') })
  assert.doesNotThrow(() => bad.listener({ agent: bad.agent, turn: 1, signal: new AbortController().signal }))
  assert.equal(bad.warnings.length, 1)
  assert.match(bad.warnings[0], /db down/)
})

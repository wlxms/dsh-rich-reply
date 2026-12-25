import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

function loadClientModule() {
  const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  let loaded
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState: initial => [initial, () => {}],
    useRef: initial => ({ current: initial }),
    useEffect: () => {},
    useCallback: fn => fn,
  }
  const window = {
    __ModuleLoader__: {
      load(def) { loaded = def },
    },
  }
  vm.runInNewContext(source, { window, React: react, console })
  assert.equal(loaded.id, 'dsh-rich-reply')
  return loaded.factory(id => {
    if (id === 'react') return react
    throw new Error(`Unexpected import: ${id}`)
  })
}

test('client module registers settings row and validates config writes', async () => {
  const mod = loadClientModule()
  assert.deepEqual([...mod.inject], ['slots', 'configForms', 'locale'])

  const writes = []
  let disposed = 0
  let listener
  const snapshot = {
    status: 'ready',
    writable: true,
    value: { plainConcise: true, richVisual: true, enforceGate: 'selective', gateMinChars: 380 },
  }
  const form = {
    getSnapshot: () => snapshot,
    subscribe(fn) { listener = fn; return () => { disposed += 1 } },
    async set(key, value) { writes.push([key, value]); return true },
  }
  let registered
  const cleanups = []
  const ctx = {
    configForms: { get(id) { assert.equal(id, 'rich-reply'); return form } },
    locale: { register(ns, dict) { assert.equal(ns, 'richReply'); assert.ok(dict.zh['section.title']); return () => {} } },
    effect(fn) { cleanups.push(fn()) },
    slots: {
      inject(slot, register) { assert.equal(slot, 'settings.general.group.interaction.item'); register() },
      register(spec, Component) { registered = { spec, Component }; return () => {} },
    },
  }

  mod.apply(ctx)
  assert.equal(registered.spec.id, 'rich-reply')
  assert.equal(typeof listener, 'function')

  const injected = registered.spec.inject()
  assert.equal(injected.hooks.richReply.getSnapshot().gateMinChars, 380)
  await injected.setField('plainConcise', false)
  await injected.setField('enforceGate', 'off')
  await injected.setField('gateMinChars', 500)
  assert.deepEqual(writes, [
    ['plainConcise', false],
    ['enforceGate', 'off'],
    ['gateMinChars', 500],
  ])
  assert.throws(() => injected.setField('enforceGate', 'always'), { name: 'TypeError' })
  assert.throws(() => injected.setField('plainConcise', 'yes'), { name: 'TypeError' })
  assert.throws(() => injected.setField('unknownKey', true), { name: 'TypeError' })

  const tree = registered.Component({
    t: key => key,
    useRichReply: sel => sel(injected.hooks.richReply.getSnapshot()),
    setField: injected.setField,
  })
  assert.equal(tree.props['data-rich-reply-settings'], '')

  for (const cleanup of cleanups) {
    if (typeof cleanup === 'function') cleanup()
  }
  assert.equal(disposed, 1)
})

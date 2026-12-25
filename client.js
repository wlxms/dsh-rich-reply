/**
 * Settings UI for dsh-rich-reply.
 * Zero-build browser module reading/writing volatile Host config via configForms.
 */
window.__ModuleLoader__.load({
  id: 'dsh-rich-reply',
  factory(require) {
    const React = require('react')
    const NS = 'richReply'
    const HOST_ENTRY = 'rich-reply'
    const SLOT_NAME = 'settings.general.group.interaction.item'

    const TEXT = {
      zh: {
        'section.title': '精简与富形态回复',
        'section.description': '取代旧版全量二次改写：第一稿直接约束为大白话 + 结论先行 + 交互/图解优先，并按需开启违规门禁。',
        'plainConcise.title': '精简大白话回复',
        'plainConcise.description': '开头先给结论与关键数字，砍掉客套和证据墙；专业词同句翻成日常表达。',
        'richVisual.title': '富形态与交互演示优先',
        'richVisual.description': '遇参数/形状/物理变化优先发可拖动 visual 滑杆演示，遇流程/对比优先发结构图与对比表。',
        'enforceGate.title': '半强制纠偏门禁',
        'enforceGate.description': '仅当回复明显又长又缺图/交互时才纠正 1 次；短答和已带图的回复直接放行。',
        'enforceGate.selective': '仅违规纠偏',
        'enforceGate.off': '关闭（绝对 1 遍）',
        'gateMinChars.title': '触发纠偏字数阈值',
        'gateMinChars.description': '去掉普通代码块后的正文达到该字数才会检查违规（200–2000）。',
        'row.failed': '保存失败，请稍后重试。',
      },
      en: {
        'section.title': 'Concise & rich replies',
        'section.description': 'Replaces unconditional second-pass rewriting: guides the first draft toward plain language, crisp conclusions, and visual/interactive demos, with an optional selective gate.',
        'plainConcise.title': 'Plain & concise answers',
        'plainConcise.description': 'Lead with conclusions and key figures, skip filler and evidence dumps, and translate jargon inline.',
        'richVisual.title': 'Prefer diagrams & interactive demos',
        'richVisual.description': 'Use draggable visual sliders for parameter/shape intuition, and diagrams or tables for flows and trade-offs.',
        'enforceGate.title': 'Selective enforcement gate',
        'enforceGate.description': 'Runs one corrective pass only on clearly long text-only violations; short or visual replies pass untouched.',
        'enforceGate.selective': 'Violations only',
        'enforceGate.off': 'Off (always 1 pass)',
        'gateMinChars.title': 'Gate minimum prose length',
        'gateMinChars.description': 'Non-code character count required before checking for violations (200–2000).',
        'row.failed': 'Could not save. Try again.',
      },
    }

    const DEFAULTS = {
      plainConcise: true,
      richVisual: true,
      enforceGate: 'selective',
      gateMinChars: 380,
    }

    function project(snapshot) {
      try {
        const ready = snapshot?.status === 'ready'
        const val = ready ? snapshot.value : undefined
        const minRaw = Number(val?.gateMinChars)
        return {
          visible: snapshot?.status !== 'unavailable',
          ready,
          writable: ready && snapshot.writable === true,
          plainConcise: val?.plainConcise !== false,
          richVisual: val?.richVisual !== false,
          enforceGate: val?.enforceGate === 'off' ? 'off' : 'selective',
          gateMinChars: Number.isFinite(minRaw) ? Math.max(200, Math.min(2000, Math.round(minRaw))) : DEFAULTS.gateMinChars,
        }
      } catch {
        return { visible: false, ready: false, writable: false, ...DEFAULTS }
      }
    }

    function sameState(a, b) {
      return a.visible === b.visible
        && a.ready === b.ready
        && a.writable === b.writable
        && a.plainConcise === b.plainConcise
        && a.richVisual === b.richVisual
        && a.enforceGate === b.enforceGate
        && a.gateMinChars === b.gateMinChars
    }

    function createRichReplySource(form) {
      let state = project(form.getSnapshot())
      let disposed = false
      const listeners = new Set()
      let unsubscribe = () => {}
      try {
        unsubscribe = form.subscribe(() => {
          if (disposed) return
          const next = project(form.getSnapshot())
          if (sameState(state, next)) return
          state = next
          for (const listener of Array.from(listeners)) listener()
        })
      } catch {
        state = { visible: false, ready: false, writable: false, ...DEFAULTS }
      }
      return {
        getSnapshot() { return state },
        subscribe(listener) {
          if (disposed) return () => {}
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        dispose() {
          if (disposed) return
          disposed = true
          try { unsubscribe?.() } catch { /* ignore */ }
          listeners.clear()
        },
      }
    }

    const styles = {
      card: {
        padding: '14px 0',
        fontFamily: 'inherit',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      },
      header: {
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
      },
      sectionTitle: {
        fontSize: '14px',
        fontWeight: 600,
        lineHeight: '22px',
        color: 'var(--dsw-alias-label-primary, #1f2328)',
      },
      row: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '16px',
        paddingLeft: '12px',
        borderLeft: '2px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.22))',
      },
      copy: { minWidth: 0, flex: 1 },
      title: {
        display: 'block',
        fontSize: '13px',
        fontWeight: 500,
        lineHeight: '20px',
        color: 'var(--dsw-alias-label-primary, #1f2328)',
      },
      description: {
        display: 'block',
        maxWidth: '620px',
        marginTop: '1px',
        fontSize: '12px',
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary, #6b7280)',
      },
      error: {
        fontSize: '12px',
        lineHeight: '18px',
        color: 'var(--dsw-alias-danger-primary, #d33)',
      },
      switch: {
        appearance: 'none',
        flex: '0 0 auto',
        display: 'inline-flex',
        alignItems: 'center',
        width: '36px',
        height: '20px',
        padding: '2px',
        border: 'none',
        borderRadius: '999px',
        background: 'var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.35))',
        cursor: 'pointer',
        boxSizing: 'border-box',
        transition: 'background 120ms ease',
      },
      switchOn: { background: 'var(--dsw-alias-label-primary, #1f2328)' },
      disabled: { opacity: 0.5, cursor: 'not-allowed' },
      thumb: {
        display: 'block',
        width: '16px',
        height: '16px',
        borderRadius: '50%',
        background: '#fff',
        boxShadow: '0 1px 2px rgba(0, 0, 0, 0.25)',
        transform: 'translateX(0)',
        transition: 'transform 120ms ease',
      },
      thumbOn: {
        transform: 'translateX(16px)',
        background: 'var(--dsw-alias-bg-layer-1, #ffffff)',
      },
      seg: {
        display: 'inline-flex',
        flex: '0 0 auto',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.3))',
        overflow: 'hidden',
      },
      segBtn: {
        appearance: 'none',
        border: 'none',
        background: 'transparent',
        padding: '4px 10px',
        fontSize: '12px',
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary, #6b7280)',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      },
      segBtnActive: {
        background: 'var(--dsw-alias-label-primary, #1f2328)',
        color: 'var(--dsw-alias-bg-layer-1, #ffffff)',
        fontWeight: 600,
      },
      numInput: {
        width: '76px',
        flex: '0 0 auto',
        padding: '4px 8px',
        borderRadius: '6px',
        border: '1px solid var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.3))',
        background: 'transparent',
        color: 'var(--dsw-alias-label-primary, #1f2328)',
        fontSize: '12px',
        lineHeight: '18px',
        textAlign: 'right',
      },
    }

    function SwitchControl({ checked, label, disabled, onClick, attr }) {
      return React.createElement('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': checked,
        'aria-label': label,
        [attr]: '',
        disabled,
        onClick,
        style: {
          ...styles.switch,
          ...(checked ? styles.switchOn : null),
          ...(disabled ? styles.disabled : null),
        },
      }, React.createElement('span', { style: { ...styles.thumb, ...(checked ? styles.thumbOn : null) } }))
    }

    function RichReplySettings(props) {
      const { t, useRichReply, setField } = props
      const state = useRichReply(snapshot => snapshot)
      const [busy, setBusy] = React.useState(false)
      const [failed, setFailed] = React.useState(false)
      const [draftMin, setDraftMin] = React.useState(String(state.gateMinChars))
      const mounted = React.useRef(true)
      const pending = React.useRef(false)
      React.useEffect(() => () => { mounted.current = false }, [])
      React.useEffect(() => { setDraftMin(String(state.gateMinChars)) }, [state.gateMinChars])

      const disabled = busy || !state.ready || !state.writable

      const update = React.useCallback((key, value) => {
        if (pending.current || !state.ready || !state.writable) return
        pending.current = true
        setBusy(true)
        setFailed(false)
        const finish = accepted => {
          if (!mounted.current) return
          pending.current = false
          setBusy(false)
          setFailed(!accepted)
        }
        Promise.resolve()
          .then(() => setField(key, value))
          .then(accepted => finish(accepted === true), () => finish(false))
      }, [setField, state.ready, state.writable])

      const commitMinChars = React.useCallback(() => {
        const parsed = Number(draftMin)
        if (!Number.isFinite(parsed)) {
          setDraftMin(String(state.gateMinChars))
          return
        }
        const clamped = Math.max(200, Math.min(2000, Math.round(parsed)))
        setDraftMin(String(clamped))
        if (clamped !== state.gateMinChars) update('gateMinChars', clamped)
      }, [draftMin, state.gateMinChars, update])

      if (!state.visible) return null

      return React.createElement('div', { 'data-rich-reply-settings': '', style: styles.card },
        React.createElement('div', { style: styles.header },
          React.createElement('span', { style: styles.sectionTitle }, t('section.title')),
          React.createElement('span', { style: styles.description }, t('section.description')),
          failed ? React.createElement('span', { role: 'alert', style: styles.error }, t('row.failed')) : null,
        ),
        React.createElement('div', { style: styles.row },
          React.createElement('div', { style: styles.copy },
            React.createElement('span', { style: styles.title }, t('plainConcise.title')),
            React.createElement('span', { style: styles.description }, t('plainConcise.description')),
          ),
          React.createElement(SwitchControl, {
            checked: state.plainConcise,
            label: t('plainConcise.title'),
            disabled,
            attr: 'data-rich-reply-plain',
            onClick: () => update('plainConcise', !state.plainConcise),
          }),
        ),
        React.createElement('div', { style: styles.row },
          React.createElement('div', { style: styles.copy },
            React.createElement('span', { style: styles.title }, t('richVisual.title')),
            React.createElement('span', { style: styles.description }, t('richVisual.description')),
          ),
          React.createElement(SwitchControl, {
            checked: state.richVisual,
            label: t('richVisual.title'),
            disabled,
            attr: 'data-rich-reply-visual',
            onClick: () => update('richVisual', !state.richVisual),
          }),
        ),
        React.createElement('div', { style: styles.row },
          React.createElement('div', { style: styles.copy },
            React.createElement('span', { style: styles.title }, t('enforceGate.title')),
            React.createElement('span', { style: styles.description }, t('enforceGate.description')),
          ),
          React.createElement('div', {
            role: 'radiogroup',
            'aria-label': t('enforceGate.title'),
            style: { ...styles.seg, ...(disabled ? styles.disabled : null) },
          },
          React.createElement('button', {
            type: 'button',
            role: 'radio',
            'aria-checked': state.enforceGate === 'selective',
            'data-rich-reply-gate-selective': '',
            disabled,
            onClick: () => { if (state.enforceGate !== 'selective') update('enforceGate', 'selective') },
            style: { ...styles.segBtn, ...(state.enforceGate === 'selective' ? styles.segBtnActive : null) },
          }, t('enforceGate.selective')),
          React.createElement('button', {
            type: 'button',
            role: 'radio',
            'aria-checked': state.enforceGate === 'off',
            'data-rich-reply-gate-off': '',
            disabled,
            onClick: () => { if (state.enforceGate !== 'off') update('enforceGate', 'off') },
            style: { ...styles.segBtn, ...(state.enforceGate === 'off' ? styles.segBtnActive : null) },
          }, t('enforceGate.off'))),
        ),
        state.enforceGate === 'selective' ? React.createElement('div', { style: styles.row },
          React.createElement('div', { style: styles.copy },
            React.createElement('span', { style: styles.title }, t('gateMinChars.title')),
            React.createElement('span', { style: styles.description }, t('gateMinChars.description')),
          ),
          React.createElement('input', {
            type: 'number',
            min: 200,
            max: 2000,
            step: 20,
            value: draftMin,
            disabled,
            'aria-label': t('gateMinChars.title'),
            'data-rich-reply-min-chars': '',
            style: { ...styles.numInput, ...(disabled ? styles.disabled : null) },
            onChange: e => setDraftMin(e.target.value),
            onBlur: commitMinChars,
            onKeyDown: e => { if (e.key === 'Enter') commitMinChars() },
          }),
        ) : null,
      )
    }

    function apply(ctx) {
      const form = ctx.configForms.get(HOST_ENTRY)
      const richReply = createRichReplySource(form)
      ctx.effect(() => () => richReply.dispose())
      ctx.effect(() => ctx.locale.register(NS, TEXT))
      ctx.slots.inject(SLOT_NAME, () => ctx.slots.register({
        name: SLOT_NAME,
        id: 'rich-reply',
        order: 30,
        locale: NS,
        inject: () => ({
          hooks: { richReply },
          setField: (key, value) => {
            if (key === 'plainConcise' || key === 'richVisual') {
              if (typeof value !== 'boolean') throw new TypeError(`${key} must be a boolean`)
            } else if (key === 'enforceGate') {
              if (value !== 'selective' && value !== 'off') throw new TypeError('enforceGate must be selective or off')
            } else if (key === 'gateMinChars') {
              if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError('gateMinChars must be a finite number')
            } else {
              throw new TypeError(`Unknown config field: ${key}`)
            }
            return form.set(key, value)
          },
        }),
      }, RichReplySettings))
    }

    return { inject: ['slots', 'configForms', 'locale'], apply }
  },
})

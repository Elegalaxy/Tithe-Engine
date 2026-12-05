import { describe, expect, it } from 'vitest'
import { createUiStore, LEDGER_TOAST_MS, TOAST_MS } from './uiState.ts'

function setup() {
  const timers: { fn: () => void; ms: number }[] = []
  const ui = createUiStore({ setTimer: (fn, ms) => timers.push({ fn, ms }) })
  return { ui, timers }
}

describe('showToast', () => {
  it('defaults to the game voice and the short timer', () => {
    const { ui, timers } = setup()
    ui.showToast('Hello', 'good')
    expect(ui.get().toast).toMatchObject({ text: 'Hello', tone: 'good', voice: 'game' })
    expect(timers[0]?.ms).toBe(TOAST_MS)
  })

  it('shows the ledger voice for 6 s', () => {
    const { ui, timers } = setup()
    ui.showToast('NOTICE', 'info', 'ledger')
    expect(ui.get().toast?.voice).toBe('ledger')
    expect(timers[0]?.ms).toBe(LEDGER_TOAST_MS)
    expect(LEDGER_TOAST_MS).toBe(6000)
  })

  it('lets a stale timer leave a newer toast alone', () => {
    const { ui, timers } = setup()
    ui.showToast('one')
    ui.showToast('two')
    timers[0]?.fn()
    expect(ui.get().toast?.text).toBe('two')
    timers[1]?.fn()
    expect(ui.get().toast).toBeNull()
  })
})

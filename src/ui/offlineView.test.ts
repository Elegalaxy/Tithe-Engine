import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { SHIELD_UNITS_PER_POINT } from '../sim/constants.ts'
import type { OfflineReport } from '../sim/offline.ts'
import { durationText, hasLedgerPart, mergeWelcome, welcomeReady, welcomeView } from './offlineView.ts'

function report(over: Partial<OfflineReport> = {}): OfflineReport {
  return {
    elapsedTicks: 36_000,
    appliedTicks: 36_000,
    capped: false,
    effectiveTicks: 36_000,
    ranOut: null,
    stockDelta: { ember: {}, mire: {}, rime: {} },
    offered: {},
    shieldBefore: 80 * SHIELD_UNITS_PER_POINT,
    shieldAfter: 80 * SHIELD_UNITS_PER_POINT,
    shieldPointsBefore: 80,
    shieldPointsAfter: 80,
    shieldDrained: 0,
    shieldGained: 0,
    lockdownStarted: false,
    lockdownEnded: false,
    tiersCompleted: [],
    metersSetHungry: false,
    cuts: 0,
    events: [],
    ...over,
  }
}

describe('durationText', () => {
  it('formats ticks as seconds, minutes and hours', () => {
    expect(durationText(450)).toBe('45 s')
    expect(durationText(7200)).toBe('12 min')
    expect(durationText(36_000)).toBe('1 h')
    expect(durationText(115_200)).toBe('3 h 12 min')
    expect(durationText(-5)).toBe('0 s')
  })
})

describe('welcomeView', () => {
  it('lists stock gains per planet in item order and skips zero rows', () => {
    const [first, second] = DEFS.itemOrder
    const v = welcomeView(report({ stockDelta: { ember: { [second as string]: 5, [first as string]: 12 }, mire: {}, rime: {} } }), DEFS)
    expect(v.planets).toHaveLength(1)
    expect(v.planets[0]?.planet).toBe('ember')
    expect(v.planets[0]?.rows.map((r) => r.id)).toEqual([first, second])
    expect(v.planets[0]?.rows[0]?.delta).toBe(12)
  })

  it('shows the shield change and the seals in whole points', () => {
    const v = welcomeView(
      report({
        offered: { seal: 3 },
        shieldPointsBefore: 80,
        shieldPointsAfter: 52,
        shieldDrained: 36 * SHIELD_UNITS_PER_POINT,
        shieldGained: 8 * SHIELD_UNITS_PER_POINT,
      }),
      DEFS,
    )
    expect(v).toMatchObject({ offered: [{ id: 'seal', label: 'Seals', qty: 3 }], shieldBefore: 80, shieldAfter: 52, drained: 36, gained: 8 })
    expect(hasLedgerPart(v)).toBe(true)
  })

  it('names the ingredient that ran out in a game-voice note', () => {
    const [item] = DEFS.itemOrder
    const v = welcomeView(report({ ranOut: { planet: 'ember', item: item as string, ticks: 100 } }), DEFS)
    expect(v.notes).toEqual([{ id: 'ranOut', voice: 'game', text: `${DEFS.items[item as string]?.name} ran out, so some work stopped early.` }])
  })

  it('has no ledger part when nothing about the account changed', () => {
    expect(hasLedgerPart(welcomeView(report(), DEFS))).toBe(false)
  })

  it('notes the cap, lockdown, tier and hunger in the right voice', () => {
    const v = welcomeView(
      report({ elapsedTicks: 1_000_000, appliedTicks: 288_000, capped: true, lockdownStarted: true, tiersCompleted: [1], metersSetHungry: true }),
      DEFS,
    )
    expect(v.away).toBe('27 h 46 min')
    expect(v.counted).toBe('8 h')
    expect(v.cappedNote).toMatch(/8 h/)
    expect(v.notes.map((n) => [n.id, n.voice])).toEqual([
      ['lockdown', 'ledger'],
      ['tier1', 'ledger'],
      ['hungry', 'game'],
    ])
  })
})

describe('mergeWelcome', () => {
  it('adds times, gains and seals and spans the shield from first before to last after', () => {
    const [item] = DEFS.itemOrder
    const a = welcomeView(report({ appliedTicks: 7200, elapsedTicks: 7200, offered: { seal: 1 }, stockDelta: { ember: { [item as string]: 4 }, mire: {}, rime: {} }, shieldPointsAfter: 70 }), DEFS)
    const b = welcomeView(
      report({ appliedTicks: 3600, elapsedTicks: 3600, offered: { seal: 2 }, stockDelta: { ember: { [item as string]: 6 }, mire: {}, rime: {} }, shieldPointsBefore: 70, shieldPointsAfter: 60, metersSetHungry: true }),
      DEFS,
    )
    const m = mergeWelcome(a, b)
    expect(m.away).toBe('18 min')
    expect(m.offered).toEqual([{ id: 'seal', label: 'Seals', qty: 3 }])
    expect(m.shieldBefore).toBe(80)
    expect(m.shieldAfter).toBe(60)
    expect(m.planets[0]?.rows[0]?.delta).toBe(10)
    expect(m.notes.map((n) => n.id)).toEqual(['hungry'])
  })
})

describe('welcomeReady', () => {
  const snap = (over: object = {}) => ({ state: { tribute: { tier: 1, given: {} }, flags: { tier1Complete: false, receiptSeen: 0 }, ...over } }) as never
  const ui = (over: object = {}) => ({ welcome: {}, problem: null, helpOpen: false, settingsOpen: false, ...over }) as never
  it('waits for the end receipt, help, settings and the load notice', () => {
    expect(welcomeReady(snap(), ui())).toBe(true)
    expect(welcomeReady(snap(), ui({ welcome: null }))).toBe(false)
    expect(welcomeReady(snap(), ui({ helpOpen: true }))).toBe(false)
    expect(welcomeReady(snap(), ui({ settingsOpen: true }))).toBe(false)
    expect(welcomeReady(snap(), ui({ problem: { kind: 'corrupt' } }))).toBe(false)
    expect(welcomeReady(snap({ tribute: { tier: 2, given: {} }, flags: { tier1Complete: true, receiptSeen: 0 } }), ui())).toBe(false)
    expect(welcomeReady(snap({ tribute: { tier: 2, given: {} }, flags: { tier1Complete: true, receiptSeen: 1 } }), ui())).toBe(true)
  })
})

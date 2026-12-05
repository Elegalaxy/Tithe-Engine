import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { SHIELD_UNITS_PER_POINT } from '../sim/constants.ts'
import { createGame } from '../sim/game.ts'
import { endView, endVisible } from './endView.ts'

describe('endVisible', () => {
  it('shows only between tier 1 complete and dismissal', () => {
    const s = createGame(DEFS, 'end')
    expect(endVisible(s)).toBe(false)
    s.flags.tier1Complete = true
    expect(endVisible(s)).toBe(true)
    s.flags.endSeen = true
    expect(endVisible(s)).toBe(false)
  })
})

describe('endView', () => {
  it('lists milestones in the order reached, with clock text', () => {
    const s = createGame(DEFS, 'end')
    s.milestones = { tier1: 36000, firstCatch: 600, landedOnMire: 18000, odd: 20000 }
    s.tribute.offeredTotal = 25
    s.shield.units = 66.5 * SHIELD_UNITS_PER_POINT
    s.ship.trips = 4
    const v = endView(s, DEFS)
    expect(v.milestones.map((m) => [m.label, m.time])).toEqual([
      ['First catch', '1:00'],
      ['Landed on Mire', '30:00'],
      ['odd', '33:20'],
      ['First tithe received', '60:00'],
    ])
    expect(v).toMatchObject({ sealsRemitted: 25, shield: 66, trips: 4 })
  })
})

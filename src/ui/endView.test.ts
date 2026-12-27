import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { SHIELD_UNITS_PER_POINT } from '../sim/constants.ts'
import { createGame } from '../sim/game.ts'
import { bestTraits, endView, endVisible } from './endView.ts'

describe('endVisible', () => {
  it('shows only between tier 1 complete and dismissal', () => {
    const s = createGame(DEFS, 'end')
    expect(endVisible(s)).toBe(false)
    s.tribute.tier = 2
    s.flags.tier1Complete = true
    expect(endVisible(s)).toBe(true)
    s.flags.receiptSeen = 1
    expect(endVisible(s)).toBe(false)
  })
})

describe('endView', () => {
  it('lists milestones in the order reached, with clock text', () => {
    const s = createGame(DEFS, 'end')
    s.milestones = { tier1: 36000, firstCatch: 600, landedOnMire: 18000, odd: 20000 }
    s.tribute.given = { seal: 25 }
    s.shield.units = 66.5 * SHIELD_UNITS_PER_POINT
    s.ship.trips = 4
    const v = endView(s, DEFS)
    expect(v.milestones.map((m) => [m.label, m.time])).toEqual([
      ['First catch', '1:00'],
      ['Landed on Mire', '30:00'],
      ['odd', '33:20'],
      ['First tithe received', '60:00'],
    ])
    expect(v).toMatchObject({ goods: 'Seals', remitted: 25, shield: 66, trips: 4 })
  })
})

describe('bestTraits', () => {
  it('picks the highest speed and yield and the lowest appetite, ties to the lowest id', () => {
    const s = createGame(DEFS, 'end')
    const mk = (id: number, speed: number, yld: number, appetite: number) => ({
      id, species: 'mole', planet: 'ember' as const, speed, yield: yld, appetite, feed: 0, rig: null, dropProgress: 0, dropIndex: 0,
    })
    s.creatures = [mk(1, 3, 5, 6), mk(2, 7, 5, 4), mk(3, 7, 2, 4)]
    const best = bestTraits(s, DEFS)
    expect(best.map((b) => [b.trait, b.value, b.who])).toEqual([
      ['speed', 7, 'Cinder mole #2'],
      ['yield', 5, 'Cinder mole #1'],
      ['appetite', 4, 'Cinder mole #2'],
    ])
  })

  it('is empty with no creatures', () => {
    const s = createGame(DEFS, 'end')
    s.creatures = []
    expect(bestTraits(s, DEFS)).toEqual([])
  })
})

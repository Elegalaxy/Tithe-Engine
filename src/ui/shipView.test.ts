import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import type { GameState } from '../sim/types.ts'
import { cargoView, fuelView, manifestView, parseQuota, repairReason, repairRows, shipHead, shipTimer, stepQuota } from './shipView.ts'

const cfg = DEFS.tuning.ship

function game(): GameState {
  return createGame(DEFS, 'ship-view')
}

function repaired(patch: Partial<GameState['ship']> = {}, fuel = 10): GameState {
  const s = game()
  s.ship = { ...s.ship, repaired: true, ...patch }
  s.planets.ember.stock.fuel = fuel
  return s
}

describe('shipHead', () => {
  it('is wrecked before the repair, docked after, and en route in flight', () => {
    expect(shipHead(game(), DEFS)).toMatchObject({ status: 'unrepaired', word: 'Needs repair' })
    expect(shipHead(repaired(), DEFS)).toMatchObject({ status: 'docked', where: 'Docked at Ember' })
    expect(shipHead(repaired({ at: 'toMire' }), DEFS)).toMatchObject({ status: 'traveling', where: 'Heading to Mire' })
    expect(shipHead(repaired({ at: 'toEmber' }), DEFS).where).toBe('Heading to Ember')
  })

  it('says no fuel when ready to leave without fuel', () => {
    expect(shipHead(repaired({ timer: cfg.dockWaitTicks }, 0), DEFS).status).toBe('noFuel')
  })
})

describe('shipTimer', () => {
  it('has no timer before the repair', () => {
    expect(shipTimer(game(), DEFS)).toBeNull()
  })

  it('counts the flight down in seconds with a progress fraction', () => {
    const t = shipTimer(repaired({ at: 'toMire', timer: cfg.travelTicks / 2 }), DEFS)
    expect(t?.secondsLeft).toBe(60)
    expect(t?.progress).toBeCloseTo(0.5)
    expect(t?.label).toContain('Mire')
  })

  it('counts the dock wait down, and says when the hold is full', () => {
    const t = shipTimer(repaired({ timer: 0 }), DEFS)
    expect(t?.secondsLeft).toBe(cfg.dockWaitTicks / 10)
    const full = repaired({ cargo: { cloth: cfg.capacity } })
    expect(shipTimer(full, DEFS)?.label).toBe('Hold is full, leaving')
  })

  it('waits for fuel without a number', () => {
    const t = shipTimer(repaired({ timer: cfg.dockWaitTicks }, 0), DEFS)
    expect(t).toEqual({ label: 'Waiting for fuel', secondsLeft: null, progress: 1 })
  })
})

describe('cargo and fuel', () => {
  it('lists the hold in item order with the total', () => {
    const v = cargoView(repaired({ cargo: { cloth: 5, coal: 3 } }), DEFS)
    expect(v.total).toBe(8)
    expect(v.capacity).toBe(cfg.capacity)
    expect(v.items.map((i) => i.item)).toEqual(['coal', 'cloth'])
  })

  it('compares the fuel need with Ember stock', () => {
    expect(fuelView(repaired({}, 2), DEFS)).toMatchObject({ need: cfg.fuelPerTrip, have: 2, enough: false })
    expect(fuelView(repaired({}, 9), DEFS).enough).toBe(true)
  })
})

describe('repair', () => {
  it('lists the cost in item order against Ember stock', () => {
    const s = game()
    s.planets.ember.stock.ingot = 12
    const rows = repairRows(s, DEFS)
    expect(rows.map((r) => r.item)).toEqual(['coal', 'ingot'])
    expect(rows.find((r) => r.item === 'ingot')).toMatchObject({ need: cfg.repairCost.ingot, have: 12 })
  })

  it('explains what is missing, or is null when affordable', () => {
    const s = game()
    s.planets.ember.stock = { ingot: 30, coal: cfg.repairCost.coal }
    expect(repairReason(s, DEFS)).toBe(`Needs ${cfg.repairCost.ingot - 30} more ingot`)
    s.planets.ember.stock = {}
    expect(repairReason(s, DEFS)).toMatch(/^Needs \d+ more coal, \d+ more ingot$/)
    s.planets.ember.stock = { ingot: 99, coal: 99 }
    expect(repairReason(s, DEFS)).toBeNull()
  })

  it('is closed once repaired', () => {
    expect(repairReason(repaired(), DEFS)).toBe('Already repaired')
  })
})

describe('manifestView', () => {
  it('shows items with a quota and offers the rest', () => {
    const s = game()
    s.ship.manifest.ember = { coal: 10, ingot: 8 }
    s.planets.ember.stock.coal = 4
    const v = manifestView(s, DEFS, 'ember')
    expect(v.rows.map((r) => [r.item, r.qty, r.stock])).toEqual([
      ['coal', 10, 4],
      ['ingot', 8, 0],
    ])
    expect(v.addable.map((a) => a.item)).toEqual(['ore', 'spores', 'cloth', 'fuel', 'seal'])
    expect(v.total).toBe(18)
    expect(v.to).toBe('mire')
  })

  it('warns that a coal quota draws on Ember stock, and only on Ember', () => {
    const s = game()
    s.ship.manifest.ember = { coal: 5 }
    s.ship.manifest.mire = { coal: 5 }
    expect(manifestView(s, DEFS, 'ember').warnings.join(' ')).toContain('Coal quota draws on Ember stock')
    expect(manifestView(s, DEFS, 'mire').warnings).toEqual([])
  })

  it('warns about a fuel quota and about quotas above the hold size', () => {
    const s = game()
    s.ship.manifest.ember = { fuel: 6, ingot: cfg.capacity }
    const w = manifestView(s, DEFS, 'ember').warnings
    expect(w.some((x) => x.startsWith('Fuel quota draws on Ember stock'))).toBe(true)
    expect(w.some((x) => x.includes(`hold takes ${cfg.capacity}`))).toBe(true)
  })

  it('has no warnings for the default manifest total within the hold', () => {
    const s = game()
    s.ship.manifest.ember = { ingot: 8 }
    expect(manifestView(s, DEFS, 'ember').warnings).toEqual([])
  })
})

describe('quota input', () => {
  it('steps inside 0..max', () => {
    expect(stepQuota(0, -1, 40)).toBe(0)
    expect(stepQuota(40, 1, 40)).toBe(40)
    expect(stepQuota(5, 1, 40)).toBe(6)
  })

  it('parses whole numbers only and caps at the max', () => {
    expect(parseQuota(' 12 ', 40)).toBe(12)
    expect(parseQuota('99', 40)).toBe(40)
    expect(parseQuota('', 40)).toBeNull()
    expect(parseQuota('-3', 40)).toBeNull()
    expect(parseQuota('2.5', 40)).toBeNull()
    expect(parseQuota('abc', 40)).toBeNull()
  })
})

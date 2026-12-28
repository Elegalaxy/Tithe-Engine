// Ship tests (plan Step 12): repair, route timing, fuel, manifest, unlocking Mire, rejects.
// Sim tests may not import content, so this file builds a small Defs fixture.

import { describe, expect, it } from 'vitest'
import { applyCommand } from './commands.ts'
import { createGame } from './game.ts'
import { stateHash } from './hash.ts'
import { cargoTotal, shipStatus } from './ship.ts'
import { runTicks } from './tick.ts'
import type { BuildingKind, Command, Defs, GameState, SimEvent } from './types.ts'

const FREE = { ember: {}, mire: {}, rime: {} }
const KINDS: BuildingKind[] = ['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness']

const DEFS: Defs = {
  buildings: Object.fromEntries(KINDS.map((kind) => [kind, { kind, name: kind, cost: FREE }])) as Defs['buildings'],
  items: {
    coal: { id: 'coal', name: 'Coal' },
    ore: { id: 'ore', name: 'Ore' },
    ingot: { id: 'ingot', name: 'Ingot' },
    cloth: { id: 'cloth', name: 'Cloth' },
    fuel: { id: 'fuel', name: 'Fuel' },
  },
  itemOrder: ['coal', 'ore', 'ingot', 'cloth', 'fuel'],
  species: {},
  recipes: {},
  harvestTicks: 60,
  planets: {
    ember: {
      id: 'ember', name: 'Ember', width: 12, height: 8, deposits: [],
      slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: true,
    },
    rime: { id: 'rime', name: 'Rime', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false },
    mire: {
      id: 'mire', name: 'Mire', width: 12, height: 8, deposits: [],
      slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false,
    },
  },
  tuning: {
    ship: {
      repairCost: { ingot: 40, coal: 20 },
      capacity: 40,
      travelTicks: 1200,
      dockWaitTicks: 600,
      fuelPerTrip: 4,
      fuelItem: 'fuel',
      defaultManifest: { ember: { coal: 10, ingot: 8 }, mire: { cloth: 40 }, rime: {} },
    },
    logistics: { beltCapacity: 2, beltStepTicks: 3, dispenserIntervalTicks: 3 },
    shield: { startPoints: 100, lockdownWorkPct: 50 },
  } as unknown as Defs['tuning'],
}

const repair: Command = { type: 'repairShip' }

function fresh(ember: Record<string, number>, mire: Record<string, number> = {}): GameState {
  const s = createGame(DEFS, 'ship-seed')
  s.planets.ember.stock = { ...ember }
  s.planets.mire.stock = { ...mire }
  return s
}

function repaired(ember: Record<string, number>, mire: Record<string, number> = {}): GameState {
  const stock = { ...ember }
  stock.ingot = (stock.ingot ?? 0) + 40
  stock.coal = (stock.coal ?? 0) + 20
  const s = fresh(stock, mire)
  return applyCommand(s, DEFS, repair).state
}

/** Run n ticks collecting every event with its type. */
function run(s: GameState, n: number): { state: GameState; events: SimEvent[] } {
  const events: SimEvent[] = []
  const state = runTicks(s, DEFS, n, (ev) => events.push(...ev))
  return { state, events }
}

const rejectReason = (s: GameState, cmd: Command): string => {
  const r = applyCommand(s, DEFS, cmd)
  expect(r.result.ok).toBe(false)
  expect(r.state).toBe(s)
  return r.result.ok ? '' : r.result.reason
}

describe('repairShip', () => {
  it('pays 40 ingot + 20 coal from Ember and marks the ship repaired', () => {
    const r = applyCommand(fresh({ ingot: 45, coal: 25 }), DEFS, repair)
    expect(r.result.ok).toBe(true)
    expect(r.state.ship.repaired).toBe(true)
    expect(r.state.planets.ember.stock).toEqual({ ingot: 5, coal: 5 })
    expect(r.state.milestones.shipRepaired).toBe(0)
  })

  it('rejects without the cost and when already repaired, leaving the hash unchanged', () => {
    const s = fresh({ ingot: 39, coal: 20 })
    expect(rejectReason(s, repair)).toBe('need 40 ingot')
    expect(rejectReason(fresh({ ingot: 40, coal: 19 }), repair)).toBe('need 20 coal')
    const done = repaired({})
    expect(rejectReason(done, repair)).toBe('already repaired')
    expect(stateHash(applyCommand(s, DEFS, repair).state)).toBe(stateHash(s))
  })

  it('an unrepaired ship never moves', () => {
    const s = runTicks(fresh({ fuel: 10, ingot: 5 }), DEFS, 2000)
    expect(s.ship.at).toBe('ember')
    expect(s.ship.trips).toBe(0)
    expect(shipStatus(s, DEFS)).toBe('unrepaired')
  })
})

describe('the route', () => {
  it('leaves after the dock wait, lands after 1200 ticks and unlocks Mire once', () => {
    const s0 = repaired({ fuel: 8 })
    expect(s0.planets.mire.unlocked).toBe(false)
    const events: Array<{ tick: number; ev: SimEvent }> = []
    const s = runTicks(s0, DEFS, 3600, (ev) => events.push(...ev.map((e) => ({ tick: e.tick, ev: e }))))
    const launches = events.filter((e) => e.ev.type === 'shipLaunched')
    const landings = events.filter((e) => e.ev.type === 'shipLanded')
    // Dock wait 600 ticks from repair at tick 0, flight 1200, dock wait 600, flight 1200.
    expect(launches.map((e) => e.tick)).toEqual([599, 2399])
    expect(landings.map((e) => e.tick)).toEqual([1799, 3599])
    expect(s.ship.at).toBe('ember')
    expect(s.ship.trips).toBe(1)
    expect(s.flags.landedOnMire).toBe(true)
    expect(s.planets.mire.unlocked).toBe(true)
    expect(s.milestones.firstLaunch).toBe(599)
    expect(s.milestones.landedOnMire).toBe(1799)
    expect(events.filter((e) => e.ev.type === 'milestone' && e.ev.id === 'landedOnMire')).toHaveLength(1)
  })

  it('burns exactly 4 fuel per round trip, only when leaving Ember', () => {
    let s = repaired({ fuel: 10 })
    s = runTicks(s, DEFS, 600)
    expect(s.ship.at).toBe('toMire')
    expect(s.planets.ember.stock.fuel).toBe(6)
    s = runTicks(s, DEFS, 1800)
    expect(s.ship.at).toBe('toEmber')
    expect(s.planets.ember.stock.fuel).toBe(6)
    s = runTicks(s, DEFS, 1200 + 600)
    expect(s.planets.ember.stock.fuel).toBe(2)
  })

  it('without fuel the ship waits at the dock and goes once fuel arrives', () => {
    let s = repaired({ fuel: 3 })
    s = runTicks(s, DEFS, 2000)
    expect(s.ship.at).toBe('ember')
    expect(s.ship.timer).toBe(600)
    expect(s.planets.ember.stock.fuel).toBe(3)
    expect(shipStatus(s, DEFS)).toBe('noFuel')
    s.planets.ember.stock.fuel = 4
    s = runTicks(s, DEFS, 1)
    expect(s.ship.at).toBe('toMire')
    expect(s.planets.ember.stock.fuel).toBe(0)
  })

  it('full cargo leaves before the dock wait runs out', () => {
    const s0 = repaired({ fuel: 4, coal: 50, ingot: 50 }, {})
    const s1 = applyCommand(s0, DEFS, { type: 'setManifest', from: 'ember', item: 'coal', qty: 40 }).state
    const { state, events } = run(s1, 100)
    expect(state.ship.at).toBe('toMire')
    expect(cargoTotal(state)).toBe(40)
    expect(events.find((e) => e.type === 'shipLaunched')?.tick).toBeLessThan(10)
  })

  it('carries the default manifest to Mire and cloth home to Ember stock', () => {
    const s0 = repaired({ fuel: 8, coal: 30, ingot: 20 }, { cloth: 50 })
    // Quotas met on the first docked tick: the ship loads and leaves at once (Step 24b), not after 600.
    let s = runTicks(s0, DEFS, 1)
    expect(s.ship.at).toBe('toMire')
    expect(s.ship.cargo).toEqual({ coal: 10, ingot: 8 })
    expect(s.planets.ember.stock.coal).toBe(20)
    expect(s.planets.ember.stock.ingot).toBe(12)
    s = runTicks(s, DEFS, 1201) // 1200 ticks of flight, then the loading tick
    expect(s.ship.cargo).toEqual({ cloth: 40 }) // landed, unloaded, and 40 cloth (full hold) left Mire at once
    expect(s.ship.at).toBe('toEmber')
    expect(s.planets.mire.stock).toEqual({ coal: 10, ingot: 8, cloth: 10 })
    s = runTicks(s, DEFS, 1200)
    expect(s.planets.ember.stock.cloth).toBe(40)
    expect(s.ship.at).toBe('ember')
  })

  it('leaves early only when every quota of the manifest is met', () => {
    // Coal 10 is short (5 in stock): waits for the timer.
    let s = repaired({ fuel: 8, coal: 5, ingot: 20 })
    s = runTicks(s, DEFS, 599)
    expect(s.ship.at).toBe('ember')
    expect(shipStatus(s, DEFS)).toBe('docked')
    s = runTicks(s, DEFS, 1)
    expect(s.ship.at).toBe('toMire')
    // Coal arrives during the wait: leaves on the tick the last quota is met.
    s = repaired({ fuel: 8, coal: 5, ingot: 20 })
    s = runTicks(s, DEFS, 100)
    expect(s.ship.at).toBe('ember')
    s.planets.ember.stock.coal = 5
    s = runTicks(s, DEFS, 1)
    expect(s.ship.at).toBe('toMire')
    expect(s.ship.cargo).toEqual({ coal: 10, ingot: 8 })
  })

  it('an empty manifest waits the whole dock timer and leaves empty', () => {
    let s = repaired({ fuel: 8, coal: 30, ingot: 20 })
    s = applyCommand(s, DEFS, { type: 'setManifest', from: 'ember', item: 'coal', qty: 0 }).state
    s = applyCommand(s, DEFS, { type: 'setManifest', from: 'ember', item: 'ingot', qty: 0 }).state
    s = runTicks(s, DEFS, 599)
    expect(s.ship.at).toBe('ember')
    s = runTicks(s, DEFS, 1)
    expect(s.ship.at).toBe('toMire')
    expect(cargoTotal(s)).toBe(0)
  })

  it('met quotas without fuel report noFuel and leave once fuel arrives', () => {
    let s = repaired({ fuel: 3, coal: 30, ingot: 20 })
    s = runTicks(s, DEFS, 5)
    expect(s.ship.at).toBe('ember')
    expect(shipStatus(s, DEFS)).toBe('noFuel')
    s.planets.ember.stock.fuel = 4
    s = runTicks(s, DEFS, 1)
    expect(s.ship.at).toBe('toMire')
  })

  it('loads stock that arrives during the dock wait, and never exceeds capacity or the quota', () => {
    let s = repaired({ fuel: 4, coal: 100 })
    s = applyCommand(s, DEFS, { type: 'setManifest', from: 'ember', item: 'ore', qty: 40 }).state
    s = applyCommand(s, DEFS, { type: 'setManifest', from: 'ember', item: 'coal', qty: 35 }).state
    s = runTicks(s, DEFS, 100)
    expect(s.ship.cargo).toEqual({ coal: 35 })
    s.planets.ember.stock.ore = 20
    s = runTicks(s, DEFS, 1)
    expect(s.ship.cargo.coal).toBe(35)
    expect(s.ship.cargo.ore).toBe(5)
    expect(cargoTotal(s)).toBe(40)
  })

  it('is deterministic: same state and ticks give the same hash', () => {
    const s0 = repaired({ fuel: 8 }, { cloth: 50 })
    expect(stateHash(runTicks(s0, DEFS, 4000))).toBe(stateHash(runTicks(s0, DEFS, 4000)))
  })
})

describe('setManifest', () => {
  it('sets a quota per planet and item', () => {
    const r = applyCommand(fresh({}), DEFS, { type: 'setManifest', from: 'mire', item: 'cloth', qty: 25 })
    expect(r.result.ok).toBe(true)
    expect(r.state.ship.manifest.mire.cloth).toBe(25)
    expect(r.state.ship.manifest.ember).toEqual({ coal: 10, ingot: 8 })
    const z = applyCommand(r.state, DEFS, { type: 'setManifest', from: 'mire', item: 'cloth', qty: 0 })
    expect(z.state.ship.manifest.mire.cloth).toBe(0)
  })

  it('rejects out-of-range, non-integer, unknown items and bad planets', () => {
    const s = fresh({})
    const set = (qty: number, item = 'coal', from = 'ember'): Command =>
      ({ type: 'setManifest', from, item, qty }) as Command
    expect(rejectReason(s, set(-1))).toBe('quota must be 0 to 40')
    expect(rejectReason(s, set(41))).toBe('quota must be 0 to 40')
    expect(rejectReason(s, set(1.5))).toBe('quota must be 0 to 40')
    expect(rejectReason(s, set(Number.NaN))).toBe('quota must be 0 to 40')
    expect(rejectReason(s, set(5, 'gold'))).toBe('unknown item')
    expect(rejectReason(s, set(5, '__proto__'))).toBe('unknown item')
    expect(rejectReason(s, set(5, 'coal', 'venus'))).toBe('invalid command')
  })
})

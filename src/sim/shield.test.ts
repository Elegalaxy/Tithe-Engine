// Shield tests (plan Step 13): grace, drain, seals, warnings, the cut, lockdown hysteresis, tier-1 end.
// Sim tests may not import content, so this file builds a small Defs fixture.

import { describe, expect, it } from 'vitest'
import { applyCommand } from './commands.ts'
import { SHIELD_UNITS_PER_POINT as U } from './constants.ts'
import { acceptAltar } from './depot.ts'
import { createGame } from './game.ts'
import { stateHash } from './hash.ts'
import { shieldDrainPerTick, shieldPoints, tier1Remaining } from './shield.ts'
import { runTicks } from './tick.ts'
import type { BuildingKind, Defs, GameState, SimEvent } from './types.ts'

const FREE = { ember: {}, mire: {}, rime: {} }
const KINDS: BuildingKind[] = ['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness']

const DEFS: Defs = {
  buildings: Object.fromEntries(KINDS.map((kind) => [kind, { kind, name: kind, cost: FREE }])) as Defs['buildings'],
  items: {
    coal: { id: 'coal', name: 'Coal' },
    ore: { id: 'ore', name: 'Ore' },
    seal: { id: 'seal', name: 'Seal', tributeTier: 1 },
  },
  itemOrder: ['coal', 'ore', 'seal'],
  species: {},
  recipes: {},
  harvestTicks: 60,
  planets: {
    ember: { id: 'ember', name: 'Ember', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: true },
    rime: { id: 'rime', name: 'Rime', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false },
    mire: { id: 'mire', name: 'Mire', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false },
  },
  tuning: {
    logistics: { beltCapacity: 2, beltStepTicks: 3, dispenserIntervalTicks: 3 },
    ship: { defaultManifest: { ember: {}, mire: {}, rime: {} } },
    shield: {
      enabled: true,
      startPoints: 100,
      drainUnitsPerTick: [2, 3, 4],
      sealShieldPoints: 2,
      warnAtPoints: [50, 25],
      cutBelowPoints: 25,
      cutIntervalTicks: 3000,
      cutPercent: 10,
      lockdownWorkPct: 50,
      lockdownEndsAtPoints: 10,
    },
    tiers: [{ good: 'seal', needed: 25, shieldPerGood: 2, bonusSlotsPerPlanet: 2 }],
  } as unknown as Defs['tuning'],
}

function landed(points = 100): GameState {
  const s = createGame(DEFS, 'shield-seed')
  s.flags.landedOnMire = true
  s.shield.units = points * U
  return s
}

function run(s: GameState, n: number): { state: GameState; events: SimEvent[] } {
  const events: SimEvent[] = []
  const state = runTicks(s, DEFS, n, (e) => events.push(...e))
  return { state, events }
}

/** Offer `n` seals through a real altar tile. */
function offer(s: GameState, n: number): GameState {
  const out = applyCommand(s, DEFS, { type: 'place', planet: 'ember', kind: 'altar', x: 5, y: 3, dir: 0 })
  const next = structuredClone(out.state)
  const altar = next.planets.ember.buildings.find((b) => b.kind === 'altar')
  if (altar === undefined || altar.kind !== 'altar') throw new Error('no altar')
  for (let i = 0; i < n; i += 1) {
    acceptAltar(next, DEFS, next.planets.ember, altar, { id: 900 + i, type: 'seal' }, 2)
  }
  return next
}

describe('grace and drain', () => {
  it('does not drain before the first Mire landing', () => {
    const s = createGame(DEFS, 'g')
    expect(run(s, 6000).state.shield.units).toBe(100 * U)
  })

  it('drains exactly 1 point per 600 ticks at tier 1 and 1.5 at tier 2', () => {
    expect(shieldPoints(run(landed(), 600).state)).toBe(99)
    const t2 = landed()
    t2.tribute.tier = 2
    expect(shieldDrainPerTick(t2, DEFS)).toBe(3)
    expect(shieldPoints(run(t2, 600).state)).toBe(98.5)
  })

  it('never goes below 0 and the run continues', () => {
    const s = run(landed(1), 5000).state
    expect(s.shield.units).toBe(0)
  })

  it('is skipped when disabled', () => {
    const defs = structuredClone(DEFS)
    defs.tuning.shield.enabled = false
    expect(runTicks(landed(), defs, 600).shield.units).toBe(100 * U)
  })
})

describe('seals', () => {
  it('adds 2 points per seal, clamps at 100, and still counts when full', () => {
    const a = offer(landed(50), 3)
    expect(shieldPoints(a)).toBe(56)
    const b = offer(landed(99), 3)
    expect(shieldPoints(b)).toBe(100)
    expect(b.tribute.given.seal).toBe(3)
  })
})

describe('warnings', () => {
  it('emits each warning once when crossing 50 and 25', () => {
    const w50 = landed(50)
    w50.shield.units += 1
    const { events } = run(w50, 3)
    const w = events.filter((e) => e.type === 'shieldWarning')
    expect(w).toEqual([{ type: 'shieldWarning', tick: 0, atPoints: 50 }])
    const again = run(landed(30), 6000).events.filter((e) => e.type === 'shieldWarning')
    expect(again.map((e) => (e.type === 'shieldWarning' ? e.atPoints : 0))).toEqual([25])
  })
})

describe('the Assessors cut', () => {
  it('waits cutIntervalTicks below 25, then takes 10% of every stack but seals', () => {
    const s = landed(20)
    s.planets.ember.stock = { coal: 25, ore: 5, seal: 99 }
    const early = run(s, 2999)
    expect(early.events.some((e) => e.type === 'cut')).toBe(false)
    const { state, events } = run(s, 3000)
    expect(events.filter((e) => e.type === 'cut')).toEqual([
      { type: 'cut', tick: 2999, item: 'coal', qty: 2 },
      { type: 'cut', tick: 2999, item: 'ore', qty: 1 },
    ])
    expect(state.planets.ember.stock).toEqual({ coal: 23, ore: 4, seal: 99 })
  })

  it('takes at least 1 from a small stack, skips empty ones and never takes seals', () => {
    const s = landed(20)
    s.planets.ember.stock = { coal: 0, ore: 1, seal: 50 }
    const { state, events } = run(s, 3000)
    expect(events.filter((e) => e.type === 'cut')).toEqual([{ type: 'cut', tick: 2999, item: 'ore', qty: 1 }])
    expect(state.planets.ember.stock).toEqual({ coal: 0, ore: 0, seal: 50 })
    const onlySeals = landed(20)
    onlySeals.planets.ember.stock = { seal: 10 }
    expect(run(onlySeals, 3000).events.some((e) => e.type === 'cut')).toBe(false)
  })

  it('resets the timer when the shield is back at 25 or more and does not run above 25', () => {
    const s = landed(24)
    s.planets.ember.stock = { coal: 50 }
    const mid = run(s, 2000).state
    expect(mid.shield.cutTimer).toBe(2000)
    const back = offer(mid, 3)
    expect(run(back, 1).state.shield.cutTimer).toBe(0)
    const high = landed(60)
    high.planets.ember.stock = { coal: 50 }
    expect(run(high, 4000).events.some((e) => e.type === 'cut')).toBe(false)
  })
})

describe('lockdown', () => {
  it('starts at 0 and ends only at 10 or more (hysteresis)', () => {
    const s = landed(0)
    s.shield.units = 2
    const a = run(s, 2)
    expect(a.state.shield.lockdown).toBe(true)
    expect(a.events).toContainEqual({ type: 'lockdown', tick: 0, active: true })
    const b = run(offer(a.state, 4), 1) // 8 points: still locked
    expect(b.state.shield.lockdown).toBe(true)
    const c = run(offer(a.state, 6), 1) // 12 points: ends
    expect(c.state.shield.lockdown).toBe(false)
    expect(c.events).toContainEqual({ type: 'lockdown', tick: 2, active: false })
  })
})

describe('tier 1 end', () => {
  it('completes at 25 seals once: slots, flags, tier 2, milestone', () => {
    const s = offer(landed(), 24)
    expect(tier1Remaining(s, DEFS)).toBe(1)
    expect(run(s, 5).state.flags.tier1Complete).toBe(false)
    const done = offer(s, 1)
    const { state, events } = run(done, 5)
    expect(state.flags.tier1Complete).toBe(true)
    expect(state.tribute.tier).toBe(2)
    expect(state.planets.ember.slots).toBe(6)
    expect(state.planets.mire.slots).toBe(6)
    expect(state.milestones.tier1).toBe(0)
    expect(events.filter((e) => e.type === 'tierComplete')).toHaveLength(1)
    const later = runTicks(state, DEFS, 50)
    expect(later.planets.ember.slots).toBe(6)
    expect(tier1Remaining(later, DEFS)).toBe(0)
    expect(later.milestones.tier1).toBe(0)
  })

  it('completes each tier once, in order, on its own good', () => {
    const two: Defs = {
      ...DEFS,
      tuning: {
        ...DEFS.tuning,
        tiers: [...DEFS.tuning.tiers, { good: 'censer', needed: 3, shieldPerGood: 3, bonusSlotsPerPlanet: 0 }],
      },
    }
    const s = landed()
    s.tribute.given = { seal: 25, censer: 3 }
    const state = runTicks(s, two, 5)
    expect(state.tribute.tier).toBe(3)
    expect(state.milestones.tier1).toBe(0)
    expect(state.milestones.tier2).toBe(0)
    expect(state.planets.ember.slots).toBe(6)
    expect(runTicks(state, two, 50).tribute.tier).toBe(3)
    const first = applyCommand(state, two, { type: 'dismissEnd' })
    const second = applyCommand(first.state, two, { type: 'dismissEnd' })
    expect(second.state.flags.receiptSeen).toBe(2)
    expect(applyCommand(second.state, two, { type: 'dismissEnd' }).result.ok).toBe(false)
  })

  it('dismissEnd needs tier 1 complete and works once; rejects keep the state', () => {
    const s = landed()
    const early = applyCommand(s, DEFS, { type: 'dismissEnd' })
    expect(early.result.ok).toBe(false)
    expect(early.state).toBe(s)
    const done = run(offer(s, 25), 1).state
    const ok = applyCommand(done, DEFS, { type: 'dismissEnd' })
    expect(ok.result.ok).toBe(true)
    expect(ok.state.flags.receiptSeen).toBe(1)
    const twice = applyCommand(ok.state, DEFS, { type: 'dismissEnd' })
    expect(twice.result.ok).toBe(false)
    expect(stateHash(twice.state)).toBe(stateHash(ok.state))
  })
})

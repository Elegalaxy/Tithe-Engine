// Flow sampling and offline catch-up tests (plan Step 15). Sim tests may not import content, so the Defs are inline.

import { describe, expect, it } from 'vitest'
import { SHIELD_UNITS_PER_POINT as U } from './constants.ts'
import { createGame } from './game.ts'
import { stateHash } from './hash.ts'
import { applyOffline, catchUp, effectiveTicks } from './offline.ts'
import { runTicks } from './tick.ts'
import type { BuildingKind, Defs, FlowSample, GameState } from './types.ts'

const FREE = { ember: {}, mire: {}, rime: {} }
const KINDS: BuildingKind[] = ['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness']
const HOUR = 36000
/** Fills each sample's made and used from its stock change since the first sample (a rise is made, a fall used). */
function counted(samples: Omit<FlowSample, 'made' | 'used'>[]): FlowSample[] {
  return samples.map((s) => {
    const made: Record<string, number> = {}
    const used: Record<string, number> = {}
    const base = samples[0]?.stock ?? {}
    for (const item of new Set([...Object.keys(base), ...Object.keys(s.stock)])) {
      const d = (s.stock[item] ?? 0) - (base[item] ?? 0)
      if (d > 0) made[item] = d
      if (d < 0) used[item] = -d
    }
    return { ...s, made, used }
  })
}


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
    ember: { id: 'ember', name: 'Ember', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: { coal: 5 }, startsUnlocked: true },
    rime: { id: 'rime', name: 'Rime', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false },
    mire: { id: 'mire', name: 'Mire', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false },
  },
  tuning: {
    logistics: { beltCapacity: 2, beltStepTicks: 3, dispenserIntervalTicks: 3 },
    ship: { defaultManifest: { ember: {}, mire: {}, rime: {} } },
    hunger: { feedMaxUnits: 120000 },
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
    offline: {
      capTicks: 8 * HOUR,
      fullRateTicks: 2 * HOUR,
      overflowPct: 50,
      shieldDrainPermille: [150, 100, 75],
      hungryAfterTicks: 2 * HOUR,
      hungryMeterPct: 30,
      flowWindowTicks: 6000,
      flowSamples: 11,
      drainSlack: 2,
      hiddenCatchUpSeconds: 60,
    },
  } as unknown as Defs['tuning'],
}

function base(): GameState {
  const s = createGame(DEFS, 'offline-seed')
  s.flags.landedOnMire = true
  s.planets.mire.unlocked = true
  return s
}

/** Two samples 6000 ticks apart: coal +60, ore -30 on Ember. */
function withFlow(s: GameState): GameState {
  s.planets.ember.stock = { coal: 1000, ore: 1000 }
  s.planets.ember.flow = counted([
    { tick: 0, stock: { coal: 100, ore: 500 }, offered: {} },
    { tick: 6000, stock: { coal: 160, ore: 470 }, offered: { seal: 3 } },
  ])
  return s
}

describe('flow samples', () => {
  it('pushes a sample every interval per unlocked planet and keeps 11', () => {
    const s = runTicks(base(), DEFS, 600 * 14)
    expect(s.planets.ember.flow).toHaveLength(11)
    expect(s.planets.mire.flow).toHaveLength(11)
    expect(s.planets.ember.flow[10]?.tick).toBe(7800)
    expect(s.planets.ember.flow[0]?.tick).toBe(1800)
    const locked = runTicks(createGame(DEFS, 'x'), DEFS, 1200)
    expect(locked.planets.mire.flow).toHaveLength(0)
    expect(locked.planets.ember.flow).toHaveLength(1)
  })
})

describe('applyOffline', () => {
  it('applies the 100% then 50% rule: 4 h away is exactly 3 h of flow', () => {
    expect(effectiveTicks(4 * HOUR, DEFS)).toBe(3 * HOUR)
    expect(effectiveTicks(HOUR, DEFS)).toBe(HOUR)
    const s = withFlow(base())
    const { state, report } = applyOffline(s, DEFS, 4 * HOUR)
    // 60 coal per 6000 ticks over 108000 effective ticks = 1080.
    expect(state.planets.ember.stock.coal).toBe(1000 + 1080)
    expect(report.effectiveTicks).toBe(3 * HOUR)
    expect(report.stockDelta.ember.coal).toBe(1080)
  })

  it('never lets stock go negative', () => {
    const s = withFlow(base())
    s.planets.ember.stock.ore = 100
    const { state } = applyOffline(s, DEFS, 8 * HOUR)
    expect(state.planets.ember.stock.ore).toBe(0)
    for (const p of Object.values(state.planets)) for (const q of Object.values(p.stock)) expect(q).toBeGreaterThanOrEqual(0)
  })

  it('caps at 8 h', () => {
    const a = applyOffline(withFlow(base()), DEFS, 8 * HOUR)
    const b = applyOffline(withFlow(base()), DEFS, 20 * HOUR)
    expect(b.report.capped).toBe(true)
    expect(b.state.planets.ember.stock).toEqual(a.state.planets.ember.stock)
    expect(b.state.tick).toBe(8 * HOUR)
  })

  it('a broken factory at tier 1 with a full shield ends at 28 after 8 h', () => {
    const { state, report } = applyOffline(base(), DEFS, 8 * HOUR)
    expect(state.shield.units).toBe(28 * U)
    expect(report.shieldDrained).toBe(72 * U)
    expect(state.shield.lockdown).toBe(false)
  })

  it('drains about 72 points over 8 h at every tier (D7)', () => {
    for (const tier of [1, 2, 3]) {
      const s = base()
      s.tribute.tier = tier
      expect(applyOffline(s, DEFS, 8 * HOUR).report.shieldDrained).toBe(72 * U)
    }
  })

  it('does not drain before landing', () => {
    const s = createGame(DEFS, 'x')
    expect(applyOffline(s, DEFS, 8 * HOUR).state.shield.units).toBe(100 * U)
  })

  it('sets meters to 36000 only after more than 2 h', () => {
    const s = base()
    s.creatures.push({ id: 1, species: 'x', planet: 'ember', speed: 1, yield: 1, appetite: 1, feed: 99999, rig: null, dropProgress: 0, dropIndex: 0 } as never)
    expect(applyOffline(s, DEFS, 2 * HOUR).state.creatures[0]?.feed).toBe(99999)
    const long = applyOffline(s, DEFS, 2 * HOUR + 1)
    expect(long.state.creatures[0]?.feed).toBe(36000)
    expect(long.report.metersSetHungry).toBe(true)
  })

  it('leaves the rng untouched, does not mutate the input and is deterministic', () => {
    const s = withFlow(base())
    const before = stateHash(s)
    const a = applyOffline(s, DEFS, 3 * HOUR)
    expect(stateHash(s)).toBe(before)
    expect(a.state.rng).toEqual(s.rng)
    expect(stateHash(catchUp(s, DEFS, 3 * HOUR).state)).toBe(stateHash(a.state))
  })

  it('fewer than 2 samples means zero rate', () => {
    const s = base()
    s.planets.ember.stock = { coal: 7 }
    s.planets.ember.flow = counted([{ tick: 0, stock: { coal: 0 }, offered: {} }])
    const { state } = applyOffline(s, DEFS, 4 * HOUR)
    expect(state.planets.ember.stock.coal).toBe(7)
  })

  it('offered seals count toward tier 1, add shield and complete the tier', () => {
    const s = withFlow(base())
    s.shield.units = 50 * U
    s.tribute.tier = 1
    s.planets.ember.flow = counted([
      { tick: 0, stock: {}, offered: {} },
      { tick: 6000, stock: {}, offered: { seal: 10 } },
    ])
    const { state, report } = applyOffline(s, DEFS, HOUR) // 36000 / 6000 x 10 = 60 seals
    expect(report.offered).toEqual({ seal: 60 })
    expect(state.tribute.given.seal).toBe(60)
    expect(report.tiersCompleted).toEqual([1])
    expect(state.flags.tier1Complete).toBe(true)
    expect(state.tribute.tier).toBe(2)
    // drain 36000 x 2 x 150 / 1000 = 10800 units; seals +60 x 2 points, clamped at 100.
    expect(state.shield.units).toBe(100 * U)
  })

  it('offers two goods at their own shield value and completes a tier once', () => {
    const two: Defs = {
      ...DEFS,
      items: { ...DEFS.items, censer: { id: 'censer', name: 'Censer', tributeTier: 2 } },
      itemOrder: [...DEFS.itemOrder, 'censer'],
      tuning: {
        ...DEFS.tuning,
        tiers: [...DEFS.tuning.tiers, { good: 'censer', needed: 30, shieldPerGood: 3, bonusSlotsPerPlanet: 0 }],
      },
    }
    const s = base()
    s.tribute = { tier: 2, given: { seal: 25 } }
    s.flags.tier1Complete = true
    s.shield.units = 10 * U
    s.planets.ember.flow = counted([
      { tick: 0, stock: {}, offered: { seal: 25 } },
      { tick: 6000, stock: {}, offered: { seal: 26, censer: 5 } },
    ])
    const { state, report } = applyOffline(s, two, HOUR) // x 6: 6 seals, 30 censers
    expect(report.offered).toEqual({ seal: 6, censer: 30 })
    expect(state.tribute.given).toEqual({ seal: 31, censer: 30 })
    expect(report.shieldGained).toBe((6 * 2 + 30 * 3) * U)
    expect(report.tiersCompleted).toEqual([2])
    expect(state.tribute.tier).toBe(3)
    expect(applyOffline(state, two, HOUR).report.tiersCompleted).toEqual([])
  })

  it('starts lockdown when a broken factory drains an almost empty shield, and ends it when refilled', () => {
    const s = base()
    s.shield.units = 5 * U
    const a = applyOffline(s, DEFS, 8 * HOUR)
    expect(a.state.shield.units).toBe(0)
    expect(a.state.shield.lockdown).toBe(true)
    expect(a.report.lockdownStarted).toBe(true)
    expect(a.report.events.some((e) => e.type === 'lockdown' && e.active)).toBe(true)
    const b = base()
    b.shield.units = 30 * U
    b.shield.lockdown = true
    b.planets.ember.flow = counted([
      { tick: 0, stock: {}, offered: {} },
      { tick: 6000, stock: {}, offered: { seal: 6 } },
    ])
    const r = applyOffline(b, DEFS, HOUR)
    expect(r.report.lockdownEnded).toBe(true)
    expect(r.state.shield.lockdown).toBe(false)
  })

  it('does not run the cut offline', () => {
    const s = base()
    s.shield.units = 10 * U
    s.planets.ember.stock = { coal: 100 }
    const { state, report } = applyOffline(s, DEFS, 8 * HOUR)
    expect(state.planets.ember.stock.coal).toBe(100)
    expect(report.cuts).toBe(0)
  })

  it('resets the flow samples and ignores zero or bad elapsed time', () => {
    const s = withFlow(base())
    const { state } = applyOffline(s, DEFS, HOUR)
    expect(state.planets.ember.flow).toHaveLength(1)
    expect(state.planets.ember.flow[0]?.tick).toBe(HOUR)
    for (const bad of [0, -5, Number.NaN]) {
      const r = applyOffline(s, DEFS, bad)
      expect(r.state).toBe(s)
      expect(r.report.appliedTicks).toBe(0)
    }
  })
})

describe('limited by materials', () => {
  it('stops on a fall in stock even when the counters show enough supply', () => {
    const s = base()
    const id = s.nextId++
    s.planets.ember.buildings.push({ id, kind: 'dispenser', x: 1, y: 1, dir: 1, status: 'idle', item: 'ore', progress: 0 } as never)
    s.planets.ember.stock.ore = 30
    s.planets.ember.flow = [
      { tick: 0, stock: { ore: 130 }, offered: {}, made: {}, used: {} },
      { tick: 6000, stock: { ore: 30 }, offered: {}, made: { ore: 100 }, used: { ore: 100 } },
    ]
    expect(applyOffline(s, DEFS, 8 * HOUR).report.ranOut).toEqual({ planet: 'ember', item: 'ore', ticks: 1800 })
  })

  const MAT: Defs = {
    ...DEFS,
    species: { beetle: { id: 'beetle', name: 'Beetle', planet: 'ember', role: 'processor', diet: 'coal', bait: 'coal', feedBaseTenths: 1, recipes: ['stamp'], defaultRecipe: 'stamp', penDrops: [] } },
    recipes: { stamp: { id: 'stamp', name: 'Stamp', inputs: { ore: 1 }, output: 'seal', baseTicks: 60 } },
  }

  const dispenser = (s: GameState, planet: 'ember' | 'mire', item: string): void => {
    s.planets[planet].buildings.push({ id: s.nextId++, kind: 'dispenser', x: s.nextId, y: 0, dir: 1, status: 'ok', item, cooldown: 0 })
  }

  /** A rigged harness that stamps ore into seals. */
  const stamper = (s: GameState): void => {
    const id = s.nextId++
    s.planets.ember.buildings.push({ id, kind: 'harness', x: 3, y: 3, dir: 1, status: 'ok', tier: 1, creatureId: id + 1, recipe: 'stamp', input: {}, output: [], progress: 0, rr: 0, side2: false })
    s.creatures.push({ id: s.nextId++, species: 'beetle', planet: 'ember', speed: 1, yield: 0, appetite: 1, feed: 1000, rig: id, dropProgress: 0, dropIndex: 0 })
  }

  type Stock = Record<string, number>
  /** Sets one planet's stock to the window's end and its two samples; Ember offers `seals` in the window. */
  const flowWindow = (s: GameState, planet: 'ember' | 'mire', first: Stock, last: Stock, seals = 0): void => {
    s.planets[planet].stock = { ...last }
    s.planets[planet].flow = counted([
      { tick: 0, stock: first, offered: {} },
      { tick: 6000, stock: last, offered: planet === 'ember' && seals > 0 ? { seal: seals } : {} },
    ])
  }

  it('gives nothing when a dispenser-fed tribute has no material left', () => {
    const s = base()
    dispenser(s, 'ember', 'seal')
    flowWindow(s, 'ember', { seal: 10, coal: 0 }, { seal: 0, coal: 60 }, 10)
    const { state, report } = applyOffline(s, MAT, 8 * HOUR)
    expect(report.offered).toEqual({})
    expect(report.stockDelta.ember).toEqual({})
    expect(report.ranOut).toEqual({ planet: 'ember', item: 'seal', ticks: 0 })
    expect(state.tribute.given.seal ?? 0).toBe(0)
    expect(report.shieldDrained).toBe(72 * U)
  })

  it('stops gains and offers when the first ingredient runs out, using it up', () => {
    const s = base()
    stamper(s)
    // Ore falls 100 per window with 300 held: 3 windows, 18000 ticks.
    flowWindow(s, 'ember', { ore: 400, coal: 0 }, { ore: 300, coal: 60 }, 5)
    const { state, report } = applyOffline(s, MAT, 8 * HOUR)
    expect(report.ranOut).toEqual({ planet: 'ember', item: 'ore', ticks: 18_000 })
    expect(state.planets.ember.stock).toEqual({ ore: 0, coal: 240 })
    expect(report.offered).toEqual({ seal: 15 })
  })

  it('leaves a self-sustaining line alone, buffer jitter included', () => {
    const s = base()
    stamper(s)
    dispenser(s, 'ember', 'coal')
    flowWindow(s, 'ember', { ore: 2, coal: 1 }, { ore: 0, coal: 0 }, 5)
    const { report } = applyOffline(s, MAT, 8 * HOUR)
    expect(report.ranOut).toBeNull()
    expect(report.offered).toEqual({ seal: 150 })
  })

  it('ignores a one-off spend of something the planet does not consume', () => {
    const s = base()
    stamper(s)
    flowWindow(s, 'ember', { coal: 500, ore: 0 }, { coal: 0, ore: 0 }, 5)
    const { report } = applyOffline(s, MAT, 8 * HOUR)
    expect(report.ranOut).toBeNull()
    expect(report.offered).toEqual({ seal: 150 })
  })

  it('does not count a delivery between planets as a drain', () => {
    const s = base()
    stamper(s)
    s.ship.manifest.mire = { ore: 45 }
    flowWindow(s, 'ember', { ore: 0 }, { ore: 45 }, 5)
    flowWindow(s, 'mire', { ore: 45 }, { ore: 0 })
    expect(applyOffline(s, MAT, 8 * HOUR).report.ranOut).toBeNull()
  })

  it('stops the planet that is supplied by one that ran out', () => {
    const s = base()
    stamper(s)
    dispenser(s, 'mire', 'coal')
    s.ship.manifest.mire = { ore: 45 }
    flowWindow(s, 'mire', { coal: 200, ore: 5 }, { coal: 100, ore: 5 })
    flowWindow(s, 'ember', { ore: 5 }, { ore: 5 }, 5)
    const { state, report } = applyOffline(s, MAT, 8 * HOUR)
    expect(report.ranOut).toEqual({ planet: 'ember', item: 'coal', ticks: 6000 })
    expect(state.planets.mire.stock.coal).toBe(0)
    expect(report.offered).toEqual({ seal: 5 })
  })
  type Counts = Record<string, number>
  /** A planet's stock now and a window with these made and used counts. */
  const counterWindow = (s: GameState, planet: 'ember' | 'mire', stock: Counts, made: Counts, used: Counts, seals = 0): void => {
    s.planets[planet].stock = { ...stock }
    s.planets[planet].flow = [
      { tick: 0, stock: {}, offered: {}, made: {}, used: {} },
      { tick: 6000, stock: {}, offered: planet === 'ember' && seals > 0 ? { seal: seals } : {}, made, used },
    ]
  }

  it('does not read cargo in flight as a drain', () => {
    const s = base()
    stamper(s)
    s.ship.manifest.mire = { ore: 45 }
    s.ship.cargo = { ore: 45 }
    s.ship.at = 'toEmber'
    // Mire made 45 ore, all of it now in the hold; Ember used what was delivered before.
    counterWindow(s, 'mire', { ore: 0 }, { ore: 45 }, {})
    counterWindow(s, 'ember', { ore: 0 }, {}, { ore: 45 }, 5)
    const { report } = applyOffline(s, MAT, 8 * HOUR)
    expect(report.ranOut).toBeNull()
    expect(report.offered).toEqual({ seal: 150 })
    expect(report.stockDelta).toEqual({ ember: {}, mire: {}, rime: {} })
  })

  it('sees an ingredient that was only ever in the hold run down, though stock stays at 0', () => {
    const s = base()
    stamper(s)
    s.ship.manifest.mire = { ore: 45 }
    s.ship.cargo = { ore: 30 }
    counterWindow(s, 'mire', { ore: 0 }, {}, {})
    counterWindow(s, 'ember', { ore: 0 }, {}, { ore: 90 }, 9)
    const { report } = applyOffline(s, MAT, 8 * HOUR)
    expect(report.ranOut).toEqual({ planet: 'ember', item: 'ore', ticks: 2000 })
    expect(report.offered).toEqual({ seal: 3 })
  })

  it('pays a shipped item from the supplier, and its shortfall from the other planets', () => {
    const s = base()
    stamper(s)
    s.ship.manifest.mire = { ore: 45 }
    counterWindow(s, 'mire', { ore: 1000 }, { ore: 10 }, {})
    counterWindow(s, 'ember', { ore: 0 }, {}, { ore: 20 })
    const { state } = applyOffline(s, MAT, HOUR)
    // Supply 60, use 120 over 1 h: Mire's 60 cover half, and its stock covers the rest.
    expect(state.planets.mire.stock.ore).toBe(940)
    expect(state.planets.ember.stock.ore).toBe(0)
  })
})

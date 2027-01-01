// Tests for the save format (plan Step 16). persist tests may not import content, so the fixture is an inline
// Defs; states come from the real sim (createGame, applyLayout, applyCommand, runTicks, applyOffline).
// Checked: serialize -> parse keeps stateHash for a fresh game, a mid-game harness line, eggs, armed traps,
// a ship in flight, lockdown and a tier-1 end state, and an offline-caught-up state; a saved-then-loaded run
// equals an unsaved run; export/import; the storage wrapper (none, loaded, corrupt, quota, unavailable);
// version handling; and a long list of damaged inputs that must be rejected with a reason and never throw.

import { describe, expect, it } from 'vitest'
import { applyCommand } from '../sim/commands.ts'
import { createGame } from '../sim/game.ts'
import { growPlanet } from '../sim/grow.ts'
import { stateHash } from '../sim/hash.ts'
import { applyLayout } from '../sim/layout.ts'
import { applyOffline } from '../sim/offline.ts'
import { runTicks } from '../sim/tick.ts'
import type { BuildingKind, Command, Defs, GameState } from '../sim/types.ts'
import {
  CORRUPT_KEY,
  createSaveStore,
  exportSave,
  importSave,
  MIGRATIONS,
  parseSave,
  SAVE_KEY,
  SAVE_VERSION,
  serialize,
  type StorageLike,
} from './save.ts'

const FREE = { ember: {}, mire: {}, rime: {} }
const KINDS: BuildingKind[] = ['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness', 'trap']
const HOUR = 36000

const DEFS: Defs = {
  buildings: Object.fromEntries(KINDS.map((kind) => [kind, { kind, name: kind, cost: FREE }])) as Defs['buildings'],
  items: {
    coal: { id: 'coal', name: 'Coal' },
    ore: { id: 'ore', name: 'Ore' },
    ingot: { id: 'ingot', name: 'Ingot' },
    fuel: { id: 'fuel', name: 'Fuel' },
    cloth: { id: 'cloth', name: 'Cloth' },
    seal: { id: 'seal', name: 'Seal', tributeTier: 1 },
  },
  itemOrder: ['coal', 'ore', 'ingot', 'fuel', 'cloth', 'seal'],
  species: {
    mole: {
      id: 'mole', name: 'Mole', planet: 'ember', role: 'harvester', diet: 'coal', bait: 'coal',
      feedBaseTenths: 10, recipes: [], penDrops: ['coal', 'ore'],
    },
  },
  recipes: {},
  harvestTicks: 60,
  planets: {
    ember: {
      id: 'ember', name: 'Ember', width: 12, height: 8,
      deposits: [{ x: 1, y: 2, item: 'coal' }],
      slots: 4, freeTraps: 2, startStock: { coal: 12, ore: 6 }, startsUnlocked: true,
    },
    rime: { id: 'rime', name: 'Rime', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false },
    mire: {
      id: 'mire', name: 'Mire', width: 12, height: 8, deposits: [],
      slots: 4, freeTraps: 1, startStock: {}, startsUnlocked: false,
    },
  },
  tuning: {
    hunger: {
      feedMaxUnits: 120000, wellFedAboveUnits: 60000, wellFedPct: 120, hungryPct: 50,
      cycleSpeedBase: 9, yieldBonusPctPerPoint: 5,
    },
    traits: { min: 1, max: 10, wildSpeed: [1, 4], wildYield: [1, 4], wildAppetite: [4, 7] },
    harness: { outputPct: [100, 150], inputBatches: [2, 4], harvesterOutputCap: 2 },
    pen: { slotBuyAmount: 2, slotBuyCosts: [10, 20, 40], troughCap: 10, penDropTicks: 200, essenceAppetiteBase: 11 },
    logistics: { beltCapacity: 2, beltStepTicks: 3, dispenserIntervalTicks: 3 },
    ship: {
      repairCost: { ingot: 4 }, capacity: 40, travelTicks: 1200, dockWaitTicks: 600, fuelPerTrip: 4, fuelItem: 'fuel',
      defaultManifest: { ember: { coal: 10 }, mire: { cloth: 40 }, rime: {} },
    },
    breeding: { essenceCost: 8, incubationTicks: 900, mutationPct: 20, mutationStep: 1 },
    trap: { catchTicks: 600, baitCost: 3, extraTrapCost: { ingot: 5 }, bufferCap: 6 },
    shield: {
      enabled: true, startPoints: 100, drainUnitsPerTick: [2, 3, 4], sealShieldPoints: 2, warnAtPoints: [50, 25],
      cutBelowPoints: 25, cutIntervalTicks: 3000, cutPercent: 10, lockdownWorkPct: 50, lockdownEndsAtPoints: 10,
    },
    tiers: [{ good: 'seal', needed: 25, shieldPerGood: 2, bonusSlotsPerPlanet: 2 }],
    offline: {
      capTicks: 8 * HOUR, fullRateTicks: 2 * HOUR, overflowPct: 50, shieldDrainPermille: [150, 100, 75],
      hungryAfterTicks: 2 * HOUR, hungryMeterPct: 30, flowWindowTicks: 6000, flowSamples: 11, hiddenCatchUpSeconds: 60,
    },
  } as unknown as Defs['tuning'],
}

const put = (kind: BuildingKind, x: number, y: number, dir: 0 | 1 | 2 | 3 = 1): Command => ({
  type: 'place', planet: 'ember', kind, x, y, dir,
})

/** Harness at the coal seam with a rigged mole, fed by a dispenser, output belts into an intake. */
function coalLine(): GameState {
  const cmds: Command[] = [
    put('harness', 1, 2),
    put('dispenser', 0, 0, 2),
    { type: 'configure', planet: 'ember', x: 0, y: 0, item: 'coal' },
    put('belt', 0, 1, 2),
    put('belt', 0, 2, 1),
    ...[2, 3, 4, 5].map((x) => put('belt', x, 2)),
    put('intake', 6, 2),
  ]
  return applyLayout(createGame(DEFS, 'save-seed'), DEFS, cmds, {
    stock: { ember: { coal: 30, ore: 30, ingot: 20, fuel: 12 }, mire: { cloth: 80 } },
    creatures: [{ species: 'mole', planet: 'ember', speed: 2, yield: 2, appetite: 5, rig: { x: 1, y: 2 } }],
  }).state
}

function withEgg(): GameState {
  let s = coalLine()
  s.creatures.push(
    { id: s.nextId, species: 'mole', planet: 'ember', speed: 2, yield: 3, appetite: 5, feed: 100000, rig: null, dropProgress: 0, dropIndex: 0 },
    { id: s.nextId + 1, species: 'mole', planet: 'ember', speed: 6, yield: 4, appetite: 4, feed: 100000, rig: null, dropProgress: 0, dropIndex: 0 },
  )
  s.nextId += 2
  s.essence = 20
  const r = applyCommand(s, DEFS, { type: 'breed', a: s.nextId - 2, b: s.nextId - 1 })
  expect(r.result.ok).toBe(true)
  s = runTicks(r.state, DEFS, 120)
  expect(s.planets.ember.eggs).toHaveLength(1)
  return s
}

function withTraps(): GameState {
  let s = coalLine()
  s = applyCommand(s, DEFS, put('trap', 8, 5)).state
  s = applyCommand(s, DEFS, { type: 'configure', planet: 'ember', x: 8, y: 5, bait: 'coal' }).state
  s = applyCommand(s, DEFS, { type: 'loadBait', planet: 'ember', x: 8, y: 5 }).state
  s = runTicks(s, DEFS, 300)
  const trap = s.planets.ember.buildings.find((b) => b.kind === 'trap')
  expect(trap?.kind === 'trap' && trap.armed).toBe(true)
  return s
}

function shipInFlight(): GameState {
  let s = coalLine()
  s = applyCommand(s, DEFS, { type: 'repairShip' }).state
  s = runTicks(s, DEFS, 1100)
  expect(['toMire', 'toEmber']).toContain(s.ship.at)
  return s
}

function lateGame(): GameState {
  const s = runTicks(coalLine(), DEFS, 4000)
  s.planets.mire.unlocked = true
  s.flags = { landedOnMire: true, tier1Complete: true, receiptSeen: 1 }
  s.tribute = { tier: 2, given: { seal: 28 } }
  s.shield = { units: 9 * 1200, lockdown: true, cutTimer: 1500 }
  s.milestones.shipRepaired = 100
  s.essence = 33
  return runTicks(s, DEFS, 50)
}

const SCENARIOS: Record<string, () => GameState> = {
  fresh: () => createGame(DEFS, 'fresh'),
  'mid-game harness line': () => runTicks(coalLine(), DEFS, 3000),
  'egg in the nest': withEgg,
  'armed trap': withTraps,
  'ship in flight': shipInFlight,
  'lockdown and tier-1 end': lateGame,
  'after offline catch-up': () => applyOffline(runTicks(coalLine(), DEFS, 7000), DEFS, 3 * HOUR).state,
}

function clone(s: GameState): GameState {
  return structuredClone(s)
}

/** A tamper helper: mutate a deep copy and return the JSON envelope text. */
function tampered(base: GameState, edit: (s: Record<string, any>) => void): string {
  const s = clone(base) as unknown as Record<string, any>
  edit(s)
  return JSON.stringify({ version: SAVE_VERSION, savedAt: 5, state: s })
}

function fakeStorage(init: Record<string, string> = {}, fail: { get?: string; set?: string; remove?: string } = {}) {
  const data = new Map(Object.entries(init))
  const err = (name: string) => Object.assign(new Error(name), { name })
  const storage: StorageLike = {
    getItem: (k) => {
      if (fail.get) throw err(fail.get)
      return data.get(k) ?? null
    },
    setItem: (k, v) => {
      if (fail.set) throw err(fail.set)
      data.set(k, v)
    },
    removeItem: (k) => {
      if (fail.remove) throw err(fail.remove)
      data.delete(k)
    },
  }
  return { storage, data }
}

describe('round trip', () => {
  for (const [name, make] of Object.entries(SCENARIOS)) {
    it(`keeps stateHash: ${name}`, () => {
      const s = make()
      const r = parseSave(serialize(s, 1234))
      expect(r.ok).toBe(true)
      if (!r.ok) return
      expect(r.savedAtMs).toBe(1234)
      expect(stateHash(r.state)).toBe(stateHash(s))
      expect(r.state).toEqual(s)
    })
  }

  it('the scenarios really contain what their names say', () => {
    expect(SCENARIOS['mid-game harness line']().planets.ember.buildings.length).toBeGreaterThan(5)
    expect(shipInFlight().ship.at).not.toBe('ember')
    expect(lateGame().shield.lockdown).toBe(true)
  })

  it('a saved-then-loaded run equals the unsaved run', () => {
    for (const make of [coalLine, withEgg, withTraps, shipInFlight]) {
      const s = make()
      const r = parseSave(serialize(s))
      if (!r.ok) throw new Error(r.reason)
      expect(stateHash(runTicks(r.state, DEFS, 1500))).toBe(stateHash(runTicks(s, DEFS, 1500)))
    }
  })

  it('does not touch or mutate the state it serializes', () => {
    const s = withEgg()
    const before = stateHash(s)
    serialize(s)
    expect(stateHash(s)).toBe(before)
  })
})

describe('grown grid (tier 2)', () => {
  it('round-trips a 12 x 12 planet with its new deposits and a building on the new rows', () => {
    const grown = coalLine()
    growPlanet(grown.planets.ember, { width: 12, height: 12, deposits: [{ x: 1, y: 9, item: 'coal' }] })
    const s = applyCommand(grown, DEFS, put('belt', 4, 11)).state
    const r = parseSave(serialize(s))
    expect(r.ok && r.state.planets.ember.size).toEqual({ width: 12, height: 12 })
    expect(r.ok && stateHash(r.state)).toBe(stateHash(s))
    expect(s.planets.ember.tiles[11 * 12 + 4]).not.toBeNull()
  })
})

describe('export and import', () => {
  it('exportSave equals serialize and importSave ignores whitespace and a BOM', () => {
    const s = withEgg()
    const text = exportSave(s, 77)
    expect(text).toBe(serialize(s, 77))
    const r = importSave(`﻿  ${text}\n`)
    expect(r.ok && stateHash(r.state)).toBe(stateHash(s))
    expect(importSave(42).ok).toBe(false)
    expect(importSave('').ok).toBe(false)
  })
})

describe('versions', () => {
  const good = () => JSON.parse(serialize(coalLine())) as Record<string, any>

  it('rejects a save from a future version with a clear reason', () => {
    const env = good()
    env.version = 7
    const r = parseSave(JSON.stringify(env))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toMatch(/newer version/)
  })

  it('rejects missing, zero, negative, fractional and non-numeric versions', () => {
    for (const v of [undefined, 0, -1, 1.5, '1', null]) {
      const env = good()
      if (v === undefined) delete env.version
      else env.version = v
      expect(parseSave(JSON.stringify(env)).ok).toBe(false)
    }
  })

  it('rejects a state with the wrong inner version', () => {
    const env = good()
    env.state.version = 3
    expect(parseSave(JSON.stringify(env)).ok).toBe(false)
    const old = good()
    old.state.version = 1
    expect(parseSave(JSON.stringify(old)).ok).toBe(false)
  })

  it('has a migration hook that runs for older versions', () => {
    expect(Object.keys(MIGRATIONS)).toEqual(['1', '2', '3', '4', '5'])
    expect(SAVE_VERSION).toBe(6)
    // Version 0 is below the supported floor, so it is refused rather than migrated.
    const env = good()
    env.version = 0
    expect(parseSave(JSON.stringify(env)).ok).toBe(false)
  })
})

describe('rejections (none may throw)', () => {
  const base = withEgg()
  const reject = (text: unknown, why?: RegExp) => {
    let r: ReturnType<typeof parseSave> | undefined
    expect(() => {
      r = parseSave(text)
    }).not.toThrow()
    expect(r?.ok).toBe(false)
    if (r && !r.ok) {
      expect(r.reason.length).toBeGreaterThan(0)
      if (why) expect(r.reason).toMatch(why)
    }
  }

  it('non-text, empty, truncated and non-object input', () => {
    for (const v of [undefined, null, 5, {}, [], true]) reject(v, /not text/)
    reject('', /JSON/)
    reject(serialize(base).slice(0, 500), /JSON/)
    for (const v of ['null', '5', '[]', '"x"', 'true']) reject(v)
    reject('x'.repeat(9_000_000), /too large/)
  })

  it('missing or malformed state', () => {
    reject(JSON.stringify({ version: 1, savedAt: 0 }))
    reject(JSON.stringify({ version: 1, savedAt: 0, state: null }))
    reject(JSON.stringify({ version: 1, savedAt: 'x', state: base }))
    reject(JSON.stringify({ version: 1, savedAt: -1, state: base }))
    reject(JSON.stringify({ version: 1, savedAt: 0, state: [] }))
  })

  it('forbidden keys at any depth', () => {
    const text = serialize(base).replace('"stock":{', '"stock":{"__proto__":1,')
    reject(text, /forbidden key/)
    reject(tampered(base, (s) => (s.planets.ember.stock.constructor = 1)), /forbidden key/)
    reject(tampered(base, (s) => (s.planets.ember.buildings[0].prototype = {})), /forbidden key/)
    reject(JSON.stringify({ version: 1, savedAt: 0, state: JSON.parse('{"__proto__":{"x":1}}') }), /forbidden key/)
    let deep = '1'
    for (let i = 0; i < 100; i += 1) deep = `[${deep}]`
    reject(`{"version":1,"savedAt":0,"state":${deep}}`, /deeply/)
  })

  const cases: [string, (s: Record<string, any>) => void, RegExp?][] = [
    ['unknown top-level field', (s) => (s.extra = 1), /not a known field/],
    ['missing field', (s) => delete s.essence, /missing/],
    ['non-string seed', (s) => (s.seed = 5)],
    ['empty seed', (s) => (s.seed = '')],
    ['fractional tick', (s) => (s.tick = 1.5), /integer/],
    ['negative tick', (s) => (s.tick = -1)],
    ['NaN-ish tick as string', (s) => (s.tick = '5')],
    ['huge tick', (s) => (s.tick = 1e300)],
    ['negative essence', (s) => (s.essence = -3)],
    ['rng stream missing', (s) => delete s.rng.catch],
    ['rng value out of range', (s) => (s.rng.breed.a = 2 ** 32)],
    ['rng value fractional', (s) => (s.rng.yield.b = 0.5)],
    ['rng spare not finite', (s) => (s.rng.catch.spare = 'x')],
    ['nextId zero', (s) => (s.nextId = 1), /<=|used twice|integer/],
    ['nextId below used ids', (s) => (s.nextId = 3)],
    ['unknown planet', (s) => (s.planets.venus = s.planets.mire), /not a known field/],
    ['planet id mismatch', (s) => (s.planets.ember.id = 'mire')],
    ['tiles wrong length', (s) => s.planets.ember.tiles.pop(), /does not match/],
    ['tile points at missing building', (s) => (s.planets.ember.tiles[0] = 99), /not at this tile/],
    ['tile cleared under a building', (s) => (s.planets.ember.tiles[s.planets.ember.buildings[0].y * 12 + s.planets.ember.buildings[0].x] = null), /stands there/],
    ['building out of bounds', (s) => (s.planets.ember.buildings[0].x = 12)],
    ['building negative coordinate', (s) => (s.planets.ember.buildings[0].y = -1)],
    ['building bad dir', (s) => (s.planets.ember.buildings[0].dir = 4)],
    ['building unknown kind', (s) => (s.planets.ember.buildings[0].kind = 'oven')],
    ['building unknown status', (s) => (s.planets.ember.buildings[0].status = 'sleepy')],
    ['two buildings same tile', (s) => {
      const [a, b] = s.planets.ember.buildings
      b.x = a.x
      b.y = a.y
    }, /overlaps/],
    ['duplicate building id', (s) => (s.planets.ember.buildings[1].id = s.planets.ember.buildings[0].id)],
    ['belt with 3 slots', (s) => s.planets.ember.buildings.find((b: any) => b.kind === 'belt').slots.push(null), /2 slots/],
    ['belt item without type', (s) => (s.planets.ember.buildings.find((b: any) => b.kind === 'belt').slots[0] = { id: 1 })],
    ['belt item id from the future', (s) => (s.planets.ember.buildings.find((b: any) => b.kind === 'belt').slots[0] = { id: 9999, type: 'coal' })],
    ['dispenser negative cooldown', (s) => (s.planets.ember.buildings.find((b: any) => b.kind === 'dispenser').cooldown = -1)],
    ['harness bad tier', (s) => (s.planets.ember.buildings.find((b: any) => b.kind === 'harness').tier = 4)],
    ['harness input negative', (s) => (s.planets.ember.buildings.find((b: any) => b.kind === 'harness').input = { ore: -1 })],
    ['harness holds missing creature', (s) => (s.planets.ember.buildings.find((b: any) => b.kind === 'harness').creatureId = 500), /integer|missing/],
    ['harness holds creature that is not rigged', (s) => (s.creatures[0].rig = null), /not rigged|does not hold|missing/],
    ['creature rigged into missing harness', (s) => (s.creatures[1].rig = 12345), /integer|missing/],
    ['creature rigged into a belt', (s) => (s.creatures[1].rig = s.planets.ember.buildings.find((b: any) => b.kind === 'belt').id), /missing harness/],
    ['creature on wrong planet record', (s) => (s.creatures[0].planet = 'mire'), /missing harness|not rigged/],
    ['creature unknown planet', (s) => (s.creatures[0].planet = 'moon')],
    ['creature trait too high', (s) => (s.creatures[0].speed = 11)],
    ['creature trait negative', (s) => (s.creatures[0].appetite = -1)],
    ['creature trait fractional', (s) => (s.creatures[0].yield = 2.5)],
    ['creature negative feed', (s) => (s.creatures[0].feed = -1)],
    ['creature duplicate id', (s) => (s.creatures[1].id = s.creatures[0].id), /twice/],
    ['creature id above nextId', (s) => (s.creatures[1].id = s.nextId + 5)],
    ['creature extra field', (s) => (s.creatures[0].secret = 1)],
    ['egg hatches in the past', (s) => (s.planets.ember.eggs[0].hatchTick = s.tick), /integer/],
    ['egg hatches at tick 0', (s) => (s.planets.ember.eggs[0].hatchTick = 0)],
    ['egg id duplicates a creature', (s) => (s.planets.ember.eggs[0].id = s.creatures[0].id), /twice/],
    ['egg id duplicates a building', (s) => (s.planets.ember.eggs[0].id = s.planets.ember.buildings[0].id), /twice/],
    ['two eggs with one id', (s) => s.planets.ember.eggs.push(structuredClone(s.planets.ember.eggs[0])), /twice/],
    ['egg bad traits', (s) => (s.planets.ember.eggs[0].traits.speed = 99)],
    ['egg missing species', (s) => delete s.planets.ember.eggs[0].species],
    ['removed traps field comes back', (s) => (s.planets.ember.traps = []), /not a known field/],
    ['stock negative', (s) => (s.planets.ember.stock.coal = -1)],
    ['stock fractional', (s) => (s.planets.ember.stock.coal = 0.5)],
    ['stock string', (s) => (s.planets.ember.stock.coal = '9')],
    ['stock array', (s) => (s.planets.ember.stock = [1])],
    ['slots huge', (s) => (s.planets.ember.slots = 1e9)],
    ['flow sample without stock', (s) => (s.planets.ember.flow = [{ tick: 1, offered: {} }])],
    ['flow sample bad offered', (s) => (s.planets.ember.flow = [{ tick: 1, stock: {}, offered: { seal: -1 } }])],
    ['flow sample offered as a number', (s) => (s.planets.ember.flow = [{ tick: 1, stock: {}, offered: 0 }])],
    ['flow not an array', (s) => (s.planets.ember.flow = {})],
    ['ship unknown location', (s) => (s.ship.at = 'orbit')],
    ['ship cargo negative', (s) => (s.ship.cargo = { coal: -1 })],
    ['ship manifest missing planet', (s) => delete s.ship.manifest.mire],
    ['ship timer negative', (s) => (s.ship.timer = -1)],
    ['ship repaired not boolean', (s) => (s.ship.repaired = 1)],
    ['shield units fractional', (s) => (s.shield.units = 1.5)],
    ['shield lockdown string', (s) => (s.shield.lockdown = 'yes')],
    ['tribute tier zero', (s) => (s.tribute.tier = 0)],
    ['tribute given negative', (s) => (s.tribute.given = { seal: -1 })],
    ['old tribute field comes back', (s) => (s.tribute.offeredTotal = 1), /not a known field/],
    ['flags missing', (s) => delete s.flags.receiptSeen],
    ['receipt count not a number', (s) => (s.flags.receiptSeen = true)],
    ['flags not boolean', (s) => (s.flags.landedOnMire = 'true')],
    ['milestone in the future', (s) => (s.milestones.firstBreed = s.tick + 10)],
    ['milestone not a number', (s) => (s.milestones.firstBreed = 'x')],
    ['events not an array', (s) => (s.events = {})],
    ['event with unknown type', (s) => (s.events = [{ type: 'explode', tick: 1 }])],
    ['event with object field', (s) => (s.events = [{ type: 'milestone', tick: 1, id: { a: 1 } }])],
    ['too many creatures', (s) => (s.creatures = new Array(10001).fill(s.creatures[0])), /too many/],
  ]

  for (const [name, edit, why] of cases) {
    it(`rejects: ${name}`, () => reject(tampered(base, edit), why))
  }

  it('the untampered fixture is accepted (so every case above is the only change)', () => {
    expect(parseSave(tampered(base, () => undefined)).ok).toBe(true)
  })
})

describe('storage wrapper', () => {
  it('reports none, saves, loads, and clears', () => {
    const { storage, data } = fakeStorage()
    const store = createSaveStore(storage)
    expect(store.load()).toEqual({ status: 'none' })
    const s = withEgg()
    expect(store.save(s, 99)).toEqual({ ok: true })
    expect(data.has(SAVE_KEY)).toBe(true)
    const out = store.load()
    expect(out.status).toBe('loaded')
    if (out.status === 'loaded') {
      expect(out.savedAtMs).toBe(99)
      expect(stateHash(out.state)).toBe(stateHash(s))
    }
    expect(store.clear()).toEqual({ ok: true })
    expect(store.load()).toEqual({ status: 'none' })
  })

  it('keeps a copy of a corrupt save under the corrupt key and leaves the original', () => {
    const { storage, data } = fakeStorage({ [SAVE_KEY]: '{"version":1,' })
    const out = createSaveStore(storage).load()
    expect(out.status).toBe('corrupt')
    if (out.status === 'corrupt') expect(out.kept).toBe(true)
    expect(data.get(CORRUPT_KEY)).toBe('{"version":1,')
    expect(data.get(SAVE_KEY)).toBe('{"version":1,')
  })

  it('a future-version save is reported as corrupt with the reason and is preserved', () => {
    const env = JSON.parse(serialize(coalLine()))
    env.version = 7
    const { storage, data } = fakeStorage({ [SAVE_KEY]: JSON.stringify(env) })
    const out = createSaveStore(storage).load()
    expect(out.status).toBe('corrupt')
    if (out.status === 'corrupt') expect(out.reason).toMatch(/newer version/)
    expect(data.has(CORRUPT_KEY)).toBe(true)
  })

  it('corrupt save with a full storage: kept is false, nothing throws', () => {
    const { storage } = fakeStorage({ [SAVE_KEY]: 'junk' }, { set: 'QuotaExceededError' })
    const out = createSaveStore(storage).load()
    expect(out.status).toBe('corrupt')
    if (out.status === 'corrupt') expect(out.kept).toBe(false)
  })

  it('quota errors on save are reported as a full storage', () => {
    const { storage } = fakeStorage({}, { set: 'QuotaExceededError' })
    expect(createSaveStore(storage).save(createGame(DEFS, 'q'))).toEqual({ ok: false, reason: 'storage is full' })
  })

  it('unavailable storage (throwing or missing) never throws', () => {
    const broken = fakeStorage({}, { get: 'SecurityError', set: 'SecurityError', remove: 'SecurityError' }).storage
    const store = createSaveStore(broken)
    expect(store.load().status).toBe('error')
    expect(store.save(createGame(DEFS, 'q')).ok).toBe(false)
    expect(store.clear().ok).toBe(false)
    for (const none of [null, undefined]) {
      const st = createSaveStore(none)
      expect(st.load().status).toBe('error')
      expect(st.save(createGame(DEFS, 'q')).ok).toBe(false)
      expect(st.clear().ok).toBe(false)
    }
  })
})

describe('trap building in a save (TB1)', () => {
  function withTrapBuilding(): GameState {
    let s = createGame(DEFS, 'trap-building')
    s = applyCommand(s, DEFS, { type: 'place', planet: 'ember', kind: 'trap', x: 4, y: 0, dir: 0 }).state
    s = applyCommand(s, DEFS, { type: 'configure', planet: 'ember', x: 4, y: 0, bait: 'coal' }).state
    s = applyCommand(s, DEFS, { type: 'loadBait', planet: 'ember', x: 4, y: 0 }).state
    return runTicks(s, DEFS, 5)
  }

  it('round-trips with the same hash', () => {
    const s = withTrapBuilding()
    const b = s.planets.ember.buildings[0]
    expect(b.kind === 'trap' && b.armed).toBe(true)
    const r = parseSave(serialize(s))
    expect(r.ok).toBe(true)
    if (r.ok) expect(stateHash(r.state)).toBe(stateHash(s))
  })

  it('rejects armed without bait, a bad buffer and a missing field', () => {
    const base = withTrapBuilding()
    const edits: [string, (s: Record<string, any>) => void][] = [
      ['armed without bait', (s) => (s.planets.ember.buildings[0].bait = null)],
      ['negative buffer', (s) => (s.planets.ember.buildings[0].buffer = -1)],
      ['buffer too big', (s) => (s.planets.ember.buildings[0].buffer = 1000)],
      ['missing armed', (s) => delete s.planets.ember.buildings[0].armed],
      ['negative progress', (s) => (s.planets.ember.buildings[0].progress = -2)],
      ['bait number', (s) => (s.planets.ember.buildings[0].bait = 5)],
    ]
    for (const [name, edit] of edits) {
      const r = parseSave(tampered(base, edit))
      expect(r.ok, name).toBe(false)
    }
  })
})

// ---------------------------------------------------------------- v1 -> v2 migration (TB2)

type V1Trap = { bait: string | null; progress: number; armed: boolean }

/** Take the v4 and v5 additions out of a current state (`nextId` is left alone). */
function toV3(s: Record<string, any>): void {
  s.version = 3
  delete s.planets.rime
  delete s.ship.route
  delete s.ship.manifest.rime
  dropCounters(s)
  for (const p of Object.values(s.planets) as any[]) for (const b of p.buildings) if (b.kind === 'intake') delete b.limit
}

/** Take the v5 counters out of a state: a migration rebuilds them from stock, so they differ from a live run's. */
function dropCounters(s: Record<string, any>): void {
  for (const p of Object.values(s.planets) as any[]) {
    delete p.made
    delete p.used
    for (const f of p.flow) {
      delete f.made
      delete f.used
    }
  }
}

/** A state without what a migration adds (Rime, the id its trap took and the counters), for comparing with the original. */
function withoutRime(state: GameState): unknown {
  const s = structuredClone(state) as unknown as Record<string, any>
  delete s.planets.rime
  delete s.ship.manifest.rime
  delete s.nextId
  dropCounters(s)
  return s
}

/** Put a current state back into the v2 tribute shape: a seal count, `endSeen`, numeric flow samples. */
function toV2(s: Record<string, any>): void {
  toV3(s)
  const seals = s.tribute.given.seal ?? 0
  s.version = 2
  s.tribute = { tier: s.tribute.tier, offered: seals, offeredTotal: seals }
  s.flags = { landedOnMire: s.flags.landedOnMire, tier1Complete: s.flags.tier1Complete, endSeen: s.flags.receiptSeen > 0 }
  for (const p of Object.values(s.planets) as any[]) for (const f of p.flow) f.offered = f.offered.seal ?? 0
}

/** A v1 save text: a fresh game's state with the trap buildings removed and the old `traps` slots put back. */
function v1Save(traps: V1Trap[], edit: (s: Record<string, any>) => void = () => {}): string {
  const s = structuredClone(createGame(DEFS, 'v1-seed')) as unknown as Record<string, any>
  toV2(s)
  s.version = 1
  s.planets.ember.traps = traps
  s.planets.mire.traps = []
  edit(s)
  return JSON.stringify({ version: 1, savedAt: 99, state: s })
}

const trapsOn = (s: GameState, planet: 'ember' | 'mire' = 'ember') =>
  s.planets[planet].buildings.filter((b) => b.kind === 'trap')

describe('migration v1 to v2', () => {
  it('places armed, unarmed and unbaited traps on the first free tiles in index order', () => {
    const r = parseSave(v1Save([
      { bait: 'coal', progress: 250, armed: true },
      { bait: 'ore', progress: 0, armed: false },
      { bait: null, progress: 0, armed: false },
    ]))
    if (!r.ok) throw new Error(r.reason)
    expect(r.savedAtMs).toBe(99)
    expect(r.state.version).toBe(6)
    expect(r.state.tribute).toEqual({ tier: 1, given: {} })
    expect(r.state.flags.receiptSeen).toBe(0)
    expect('traps' in r.state.planets.ember).toBe(false)
    expect(trapsOn(r.state)).toEqual([
      { id: 1, kind: 'trap', x: 0, y: 0, dir: 1, status: 'idle', bait: 'coal', buffer: 0, progress: 250, armed: true },
      { id: 2, kind: 'trap', x: 1, y: 0, dir: 1, status: 'idle', bait: 'ore', buffer: 0, progress: 0, armed: false },
      { id: 3, kind: 'trap', x: 2, y: 0, dir: 1, status: 'idle', bait: null, buffer: 0, progress: 0, armed: false },
    ])
    expect(r.state.planets.ember.tiles.slice(0, 3)).toEqual([1, 2, 3])
    expect(r.state.nextId).toBe(5) // Rime's trap takes id 4 (v4)
  })

  it('skips occupied and deposit tiles, and bumps nextId past existing ids', () => {
    const r = parseSave(v1Save([{ bait: 'coal', progress: 0, armed: false }, { bait: null, progress: 0, armed: false }], (s) => {
      const p = s.planets.ember
      p.deposits.push({ x: 0, y: 0, item: 'coal' })
      p.buildings.push({ id: 1, kind: 'intake', x: 1, y: 0, dir: 1, status: 'idle' })
      p.tiles[1] = 1
      s.nextId = 2
    }))
    if (!r.ok) throw new Error(r.reason)
    expect(trapsOn(r.state).map((b) => [b.id, b.x, b.y])).toEqual([[2, 2, 0], [3, 3, 0]])
    expect(r.state.nextId).toBe(5)
  })

  it('drops a trap when the grid is full and refunds an armed trap bait (3) to stock', () => {
    const r = parseSave(v1Save([{ bait: 'coal', progress: 10, armed: true }, { bait: 'ore', progress: 0, armed: false }], (s) => {
      const p = s.planets.ember
      p.deposits = []
      p.tiles = p.tiles.map((_: unknown, i: number) => i + 1)
      p.buildings = p.tiles.map((id: number, i: number) => ({ id, kind: 'intake', x: i % 12, y: Math.floor(i / 12), dir: 1, status: 'idle' }))
      s.nextId = 97
    }))
    if (!r.ok) throw new Error(r.reason)
    expect(trapsOn(r.state)).toHaveLength(0)
    expect(r.state.planets.ember.stock).toEqual({ coal: 15, ore: 6 })
    expect(r.state.nextId).toBe(98)
  })

  it('migrate then serialise reloads to the same hash, and the run continues', () => {
    const r = parseSave(v1Save([{ bait: 'coal', progress: 100, armed: true }]))
    if (!r.ok) throw new Error(r.reason)
    const again = parseSave(serialize(r.state, 5))
    if (!again.ok) throw new Error(again.reason)
    expect(stateHash(again.state)).toBe(stateHash(r.state))
    const after = runTicks(again.state, DEFS, 600)
    expect(after.creatures).toHaveLength(1)
  })

  it('still rejects a v1 save with an armed trap without bait or unknown trap keys', () => {
    expect(parseSave(v1Save([{ bait: null, progress: 0, armed: true }])).ok).toBe(false)
    expect(parseSave(v1Save([], (s) => (s.planets.ember.extra = 1))).ok).toBe(false)
  })

  it('loads a current save as is', () => {
    const s = withTraps()
    const r = parseSave(serialize(s))
    expect(r.ok && stateHash(r.state)).toBe(stateHash(s))
  })
})

// ---------------------------------------------------------------- v2 -> v3 migration (T2-1)

/** A v2 save text of a current state, with `seals` offered and the Ember flow counting up to it. */
function v2Save(seals: number, endSeen = false): { text: string; state: GameState } {
  const state = runTicks(createGame(DEFS, 'v2-seed'), DEFS, 1300)
  state.tribute = { tier: seals >= 25 ? 2 : 1, given: seals > 0 ? { seal: seals } : {} }
  state.flags = { landedOnMire: seals > 0, tier1Complete: seals >= 25, receiptSeen: endSeen ? 1 : 0 }
  state.planets.mire.unlocked = seals > 0
  state.planets.ember.flow = [
    { tick: 600, stock: {}, offered: {}, made: {}, used: {} },
    { tick: 1200, stock: {}, offered: seals > 0 ? { seal: seals } : {}, made: {}, used: {} },
  ]
  state.planets.mire.flow = [{ tick: 1200, stock: {}, offered: {}, made: {}, used: {} }]
  const old = structuredClone(state) as unknown as Record<string, any>
  toV2(old)
  return { text: JSON.stringify({ version: 2, savedAt: 7, state: old }), state }
}

describe('migration v2 to v3', () => {
  const cases: [string, number, boolean][] = [
    ['a fresh game', 0, false],
    ['mid tier 1', 12, false],
    ['past tier 1 with 28 seals', 28, false],
    ['past tier 1 with the receipt seen', 28, true],
  ]
  for (const [name, seals, endSeen] of cases) {
    it(`converts ${name}`, () => {
      const { text, state } = v2Save(seals, endSeen)
      const r = parseSave(text)
      if (!r.ok) throw new Error(r.reason)
      expect(r.savedAtMs).toBe(7)
      expect(r.state.version).toBe(6)
      expect(r.state.tribute).toEqual(state.tribute)
      expect(r.state.flags).toEqual(state.flags)
      expect(r.state.planets.ember.flow.map((f) => f.offered)).toEqual(state.planets.ember.flow.map((f) => f.offered))
      expect(r.state.planets.mire.flow.map((f) => f.offered)).toEqual([{}])
      expect(withoutRime(r.state)).toEqual(withoutRime(state))
      expect(r.state.nextId).toBe(state.nextId + 1)
    })
  }

  it('chains from v1: the old seal count becomes given.seal', () => {
    const r = parseSave(v1Save([], (s) => {
      s.tribute = { tier: 2, offered: 28, offeredTotal: 28 }
      s.flags = { landedOnMire: true, tier1Complete: true, endSeen: true }
    }))
    if (!r.ok) throw new Error(r.reason)
    expect(r.state.version).toBe(6)
    expect(r.state.tribute).toEqual({ tier: 2, given: { seal: 28 } })
    expect(r.state.flags).toEqual({ landedOnMire: true, tier1Complete: true, receiptSeen: 1 })
  })

  it('still rejects a damaged v2 tribute or flag', () => {
    for (const edit of [
      (s: Record<string, any>) => (s.tribute.offeredTotal = -1),
      (s: Record<string, any>) => delete s.tribute.offered,
      (s: Record<string, any>) => (s.flags.endSeen = 'yes'),
      (s: Record<string, any>) => (s.planets.ember.flow[0].offered = -1),
    ]) {
      const env = JSON.parse(v2Save(3).text)
      edit(env.state)
      expect(parseSave(JSON.stringify(env)).ok).toBe(false)
    }
  })
})

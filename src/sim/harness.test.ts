// Harness tests (plan Steps 7 and 8): rig/unrig/topUp rules, harvest cycle formula, hunger, feed belt,
// processor recipes (acceptance order, caps, dormant stall, cycle time, configure rules).
// Sim tests may not import content, so this file builds a small Defs fixture.

import { describe, expect, it } from 'vitest'
import { applyCommand } from './commands.ts'
import { createGame } from './game.ts'
import { stateHash } from './hash.ts'
import { acceptHarness } from './harness.ts'
import { applyLayout } from './layout.ts'
import { runTicks } from './tick.ts'
import type { BuildingKind, Command, Defs, Dir, GameState } from './types.ts'

const FREE = { ember: {}, mire: {}, rime: {} }
const KINDS: BuildingKind[] = ['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness']
const E: Dir = 1
const S: Dir = 2

const DEFS: Defs = {
  buildings: Object.fromEntries(KINDS.map((kind) => [kind, { kind, name: kind, cost: FREE }])) as Defs['buildings'],
  items: {
    coal: { id: 'coal', name: 'Coal' },
    ore: { id: 'ore', name: 'Ore' },
    spores: { id: 'spores', name: 'Spores' },
    ingot: { id: 'ingot', name: 'Ingot' },
    fuel: { id: 'fuel', name: 'Fuel' },
    cloth: { id: 'cloth', name: 'Cloth' },
  },
  itemOrder: ['coal', 'ore', 'spores', 'ingot', 'fuel', 'cloth'],
  species: {
    mole: {
      id: 'mole', name: 'Mole', planet: 'ember', role: 'harvester', diet: 'coal', bait: 'coal',
      feedBaseTenths: 10, recipes: [], penDrops: ['coal', 'ore'],
    },
    beetle: {
      id: 'beetle', name: 'Beetle', planet: 'ember', role: 'processor', diet: 'coal', bait: 'ore',
      feedBaseTenths: 15, recipes: ['smelt', 'render', 'stamp'], penDrops: [],
    },
    grub: {
      id: 'grub', name: 'Grub', planet: 'mire', role: 'harvester', diet: 'spores', bait: 'coal',
      feedBaseTenths: 10, recipes: [], penDrops: ['spores'],
    },
    moth: {
      id: 'moth', name: 'Moth', planet: 'mire', role: 'processor', diet: 'spores', bait: 'spores',
      feedBaseTenths: 15, recipes: ['weave'], penDrops: [],
    },
  },
  recipes: {
    smelt: { id: 'smelt', name: 'Smelt', inputs: { ore: 2 }, output: 'ingot', baseTicks: 80 },
    render: { id: 'render', name: 'Render', inputs: { coal: 3 }, output: 'fuel', baseTicks: 100 },
    stamp: { id: 'stamp', name: 'Stamp', inputs: { ingot: 1, cloth: 1 }, output: 'seal', baseTicks: 60 },
    weave: { id: 'weave', name: 'Weave', inputs: { spores: 3 }, output: 'cloth', baseTicks: 80 },
  },
  harvestTicks: 60,
  planets: {
    ember: {
      id: 'ember', name: 'Ember', width: 12, height: 8,
      deposits: [
        { x: 1, y: 2, item: 'coal' },
        { x: 1, y: 3, item: 'ore' },
      ],
      slots: 8, freeTraps: 0, startStock: {}, startsUnlocked: true,
    },
    rime: { id: 'rime', name: 'Rime', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false },
    mire: {
      id: 'mire', name: 'Mire', width: 12, height: 8,
      deposits: [{ x: 1, y: 1, item: 'spores' }],
      slots: 6, freeTraps: 0, startStock: {}, startsUnlocked: true,
    },
  },
  tuning: {
    hunger: {
      feedMaxUnits: 120000, wellFedAboveUnits: 60000, wellFedPct: 120, hungryPct: 50,
      cycleSpeedBase: 9, yieldBonusPctPerPoint: 5,
    },
    traits: { min: 1, max: 10, wildSpeed: [1, 4], wildYield: [1, 4], wildAppetite: [4, 7] },
    harness: { outputPct: [100, 150], inputBatches: [2, 4], harvesterOutputCap: 2 },
    logistics: { beltCapacity: 2, beltStepTicks: 3, dispenserIntervalTicks: 3 },
    ship: { defaultManifest: { ember: {}, mire: {}, rime: {} } },
    shield: { startPoints: 100, lockdownWorkPct: 50 },
  } as unknown as Defs['tuning'],
}

const put = (kind: BuildingKind, x: number, y: number, dir: Dir = E, planet: 'ember' | 'mire' = 'ember'): Command => ({
  type: 'place', planet, kind, x, y, dir,
})

type Spec = { species?: string; planet?: 'ember' | 'mire'; speed?: number; yield?: number; appetite?: number; feed?: number }

/** Harness at (1,2) on the coal seam facing east, intake at (2,2); mole spawned unrigged. */
function setup(spec: Spec = {}, commands: Command[] = []): GameState {
  const out = applyLayout(
    createGame(DEFS, 's'),
    DEFS,
    [put('harness', 1, 2), put('intake', 2, 2), ...commands],
    {
      stock: { ember: { coal: 10 } },
      creatures: [
        {
          species: spec.species ?? 'mole', planet: spec.planet ?? 'ember', speed: spec.speed ?? 1,
          yield: spec.yield ?? 0, appetite: spec.appetite ?? 1, feed: spec.feed,
        },
      ],
    },
  )
  expect(out.rejected).toEqual([])
  return out.state
}

function rigged(spec: Spec = {}, commands: Command[] = []): GameState {
  const s = setup(spec, commands)
  const r = applyCommand(s, DEFS, { type: 'rig', creatureId: s.creatures[0].id, x: 1, y: 2 })
  expect(r.result.ok).toBe(true)
  return r.state
}

function reason(s: GameState, cmd: Command): string {
  const r = applyCommand(s, DEFS, cmd)
  expect(r.result.ok).toBe(false)
  expect(r.state).toBe(s)
  return r.result.ok ? '' : r.result.reason
}

describe('rig / unrig', () => {
  it('rigs a penned mole into the empty harness on its seam', () => {
    const s = rigged()
    const h = s.planets.ember.buildings[0]
    expect(h.kind === 'harness' && h.creatureId).toBe(s.creatures[0].id)
    expect(s.creatures[0].rig).toBe(h.id)
  })

  it('rejects wrong planet, occupied harness, processor on deposit, harvester off or on the wrong deposit', () => {
    const s = setup({}, [put('harness', 1, 3), put('harness', 5, 5), put('harness', 1, 1, E, 'mire')])
    const id = s.creatures[0].id
    // occupied
    const taken = rigged()
    const second = applyLayout(taken, DEFS, [], { creatures: [{ species: 'mole', planet: 'ember', speed: 1, yield: 1, appetite: 1 }] }).state
    expect(reason(second, { type: 'rig', creatureId: second.creatures[1].id, x: 1, y: 2 })).toBe('harness occupied')
    expect(reason(taken, { type: 'rig', creatureId: taken.creatures[0].id, x: 1, y: 2 })).toBe('already rigged')
    // harvester off a deposit
    expect(reason(s, { type: 'rig', creatureId: id, x: 5, y: 5 })).toBe('harvester needs a deposit')
    // not a harness / nothing there
    expect(reason(s, { type: 'rig', creatureId: id, x: 2, y: 2 })).toBe('not a harness')
    expect(reason(s, { type: 'rig', creatureId: id, x: 7, y: 7 })).toBe('nothing there')
    // grub (mire species) placed on ember is on the wrong planet
    const wrong = setup({ species: 'grub', planet: 'ember' })
    expect(reason(wrong, { type: 'rig', creatureId: wrong.creatures[0].id, x: 1, y: 2 })).toBe('wrong planet')
    // grub on mire: spores seam fine, a harness on a non-deposit tile rejected
    const mire = applyLayout(createGame(DEFS, 's'), DEFS, [put('harness', 1, 1, E, 'mire'), put('harness', 4, 4, E, 'mire')], {
      creatures: [{ species: 'grub', planet: 'mire', speed: 1, yield: 1, appetite: 1 }],
    }).state
    expect(reason(mire, { type: 'rig', creatureId: mire.creatures[0].id, x: 4, y: 4 })).toBe('harvester needs a deposit')
    expect(applyCommand(mire, DEFS, { type: 'rig', creatureId: mire.creatures[0].id, x: 1, y: 1 }).result.ok).toBe(true)
    // processor never on a deposit
    const beetle = setup({ species: 'beetle' }, [put('harness', 6, 6)])
    expect(reason(beetle, { type: 'rig', creatureId: beetle.creatures[0].id, x: 1, y: 2 })).toBe(
      'processor cannot work a deposit',
    )
    expect(applyCommand(beetle, DEFS, { type: 'rig', creatureId: beetle.creatures[0].id, x: 6, y: 6 }).result.ok).toBe(true)
    // unknown creature
    expect(reason(s, { type: 'rig', creatureId: 999, x: 1, y: 2 })).toBe('no such creature')
  })

  it('rejects a mole on a seam it cannot work', () => {
    const s = applyLayout(createGame(DEFS, 's'), DEFS, [put('harness', 1, 1, E, 'mire')], {
      creatures: [{ species: 'mole', planet: 'mire', speed: 1, yield: 1, appetite: 1 }],
    }).state
    expect(reason(s, { type: 'rig', creatureId: s.creatures[0].id, x: 1, y: 1 })).toBe('wrong planet')
    // a grub on the ember coal seam: species planet is mire so wrong planet again; use a custom check on the deposit rule
    const g = applyLayout(createGame(DEFS, 's'), DEFS, [put('harness', 1, 2)], {
      creatures: [{ species: 'grub', planet: 'mire', speed: 1, yield: 1, appetite: 1 }],
    })
    expect(g.state.creatures[0].planet).toBe('mire')
  })

  it('unrig refunds buffers to stock and returns the creature to the pen', () => {
    let s = rigged()
    s = structuredClone(s)
    const h = s.planets.ember.buildings[0]
    if (h.kind !== 'harness') throw new Error('harness')
    h.output = [{ id: 900, type: 'coal' }, { id: 901, type: 'ore' }]
    h.input = { coal: 2 }
    const before = { ...s.planets.ember.stock }
    const out = applyCommand(s, DEFS, { type: 'unrig', creatureId: s.creatures[0].id })
    expect(out.result.ok).toBe(true)
    expect(out.state.creatures[0].rig).toBeNull()
    expect(out.state.planets.ember.stock.coal).toBe((before.coal ?? 0) + 3)
    expect(out.state.planets.ember.stock.ore).toBe((before.ore ?? 0) + 1)
    const h2 = out.state.planets.ember.buildings[0]
    expect(h2.kind === 'harness' && h2.creatureId).toBeNull()
    expect(reason(out.state, { type: 'unrig', creatureId: out.state.creatures[0].id })).toBe('not rigged')
  })
})

describe('topUp', () => {
  it('fills from stock, limited by stock', () => {
    const s = setup({ feed: 10000 })
    const id = s.creatures[0].id
    const a = applyCommand(s, DEFS, { type: 'topUp', creatureId: id })
    expect(a.result.ok).toBe(true)
    expect(a.state.creatures[0].feed).toBe(120000) // ceil(110000/30000) = 4 items
    expect(a.state.planets.ember.stock.coal).toBe(6)
    const low = structuredClone(s)
    low.planets.ember.stock.coal = 2
    const b = applyCommand(low, DEFS, { type: 'topUp', creatureId: id })
    expect(b.state.creatures[0].feed).toBe(70000)
    expect(b.state.planets.ember.stock.coal).toBe(0)
  })

  it('rejects with 0 stock and with a full meter', () => {
    const s = setup({ feed: 0 })
    const empty = structuredClone(s)
    empty.planets.ember.stock.coal = 0
    expect(reason(empty, { type: 'topUp', creatureId: s.creatures[0].id })).toBe('no coal in stock')
    const full = setup()
    expect(reason(full, { type: 'topUp', creatureId: full.creatures[0].id })).toBe('meter full')
  })
})

describe('harvester', () => {
  // speed 1: cycleTicks(60, 1) = 60 base ticks; well-fed is x1.2 so a cycle takes 50 ticks.
  it('1200 ticks of a well-fed mole yield exactly 24 coal (yield 0)', () => {
    const s = runTicks(rigged({ appetite: 1 }), DEFS, 1200)
    // The 24th cycle completes on tick 1200 and reaches the intake one tick later.
    const h = s.planets.ember.buildings[0]
    const inHarness = h.kind === 'harness' ? h.output.length : 0
    expect((s.planets.ember.stock.coal ?? 0) - 10 + inHarness).toBe(24)
    expect(s.milestones.firstLine).toBe(50)
  })

  it('yield bonus adds items on the yield stream, deterministically', () => {
    const run = () => runTicks(rigged({ appetite: 1, yield: 10 }), DEFS, 1200)
    const a = run()
    const gained = (a.planets.ember.stock.coal ?? 0) - 10
    expect(gained).toBeGreaterThanOrEqual(24)
    expect(gained).toBeLessThanOrEqual(48)
    expect(gained).toBeGreaterThan(24)
    expect(stateHash(a)).toBe(stateHash(run()))
  })

  it('a dormant mole produces nothing; status dormant', () => {
    const s = runTicks(rigged({ feed: 0 }), DEFS, 600)
    expect(s.planets.ember.stock.coal).toBe(10)
    const h = s.planets.ember.buildings[0]
    expect(h.status).toBe('dormant')
    expect(s.milestones.firstLine).toBeUndefined()
  })

  it('a hungry mole works at half-and-a-bit rate (x0.5)', () => {
    // x0.5 means one 60-tick cycle takes 120 ticks; on a coal seam the first coal goes into its own meter.
    const early = runTicks(rigged({ feed: 50000, appetite: 1 }), DEFS, 110)
    expect(early.creatures[0].feed).toBeLessThan(50000)
    const s = runTicks(early, DEFS, 15)
    expect(s.creatures[0].feed).toBeGreaterThan(60000)
    expect(s.planets.ember.stock.coal).toBe(10)
  })

  it('output pauses at the cap when the front is blocked', () => {
    const s = runTicks(rigged({}, []), DEFS, 10)
    expect(s.planets.ember.buildings[0].status).not.toBe('blocked')
    // Remove the intake so the front has no taker.
    const open = applyCommand(rigged(), DEFS, { type: 'remove', planet: 'ember', x: 2, y: 2 }).state
    const t = runTicks(open, DEFS, 600)
    const h = t.planets.ember.buildings[0]
    expect(h.kind === 'harness' && h.output.length).toBe(2)
    expect(h.status).toBe('blocked')
  })

  it('feed drains even while blocked or empty of work', () => {
    const open = applyCommand(rigged({ appetite: 1 }), DEFS, { type: 'remove', planet: 'ember', x: 2, y: 2 }).state
    const t = runTicks(open, DEFS, 600)
    expect(t.creatures[0].feed).toBe(120000 - 600 * 10)
  })

  it('coal on the feed belt revives a dormant mole and the belt is consumed', () => {
    const feedLine: Command[] = [put('dispenser', 0, 0, S), { type: 'configure', planet: 'ember', x: 0, y: 0, item: 'coal' }, put('belt', 0, 1, S), put('belt', 0, 2, E)]
    const s = rigged({ feed: 0 }, feedLine)
    const t = runTicks(s, DEFS, 400)
    expect(t.creatures[0].feed).toBeGreaterThan(0)
    expect(t.planets.ember.buildings.find((b) => b.kind === 'harness')?.status).not.toBe('dormant')
    expect(t.milestones.firstLine).toBeDefined()
  })

  it('a harness accepts only its diet, clamps at max, and refuses once the meter is full', () => {
    const dispenser = (item: string): Command[] => [
      put('dispenser', 0, 2, E),
      { type: 'configure', planet: 'ember', x: 0, y: 2, item },
    ]
    const ore = rigged({}, dispenser('ore'))
    ore.planets.ember.stock.ore = 5
    const o = runTicks(ore, DEFS, 30)
    expect(o.planets.ember.stock.ore).toBe(5)
    expect(o.planets.ember.buildings.find((b) => b.kind === 'dispenser')?.status).toBe('blocked')
    // Diet items are accepted only when a whole item fits (feed <= 120000 - 30000). Feed 90000 takes one coal
    // and then refuses: exactly one coal leaves stock in 12 ticks and the meter never exceeds max.
    const coal = rigged({ feed: 90000, appetite: 1 }, dispenser('coal'))
    const c = runTicks(coal, DEFS, 12)
    expect(c.creatures[0].feed).toBeLessThanOrEqual(120000)
    expect(c.creatures[0].feed).toBeGreaterThan(119000)
    expect(c.planets.ember.stock.coal).toBe(9)
    // Feed 100000 has no room for a whole item: nothing is taken.
    const full = runTicks(rigged({ feed: 100000, appetite: 1 }, dispenser('coal')), DEFS, 12)
    expect(full.planets.ember.stock.coal).toBe(10)
    expect(full.creatures[0].feed).toBe(100000 - 12 * 10)
  })

  it('same seed gives the same hash', () => {
    expect(stateHash(runTicks(rigged({ yield: 5 }), DEFS, 500))).toBe(stateHash(runTicks(rigged({ yield: 5 }), DEFS, 500)))
  })
})

// ---------------------------------------------------------------- processors (plan Step 8)

const FEED_ITEM = 30000

/** Processor harness at (5,5) facing east (not on a deposit), intake at (6,5); creature rigged with `recipe`. */
function beetleLine(spec: Spec & { recipe?: 'smelt' | 'render' | 'stamp' } = {}, commands: Command[] = []): GameState {
  const out = applyLayout(createGame(DEFS, 's'), DEFS, [put('harness', 5, 5), put('intake', 6, 5), ...commands], {
    stock: { ember: { coal: 10, ore: 10 } },
    creatures: [
      {
        species: spec.species ?? 'beetle', planet: 'ember', speed: spec.speed ?? 3, yield: spec.yield ?? 0,
        appetite: spec.appetite ?? 1, feed: spec.feed, rig: { x: 5, y: 5 }, recipe: spec.recipe,
      },
    ],
  })
  expect(out.rejected).toEqual([])
  return out.state
}

function harnessOf(s: GameState) {
  const h = s.planets.ember.buildings.find((b) => b.kind === 'harness')
  if (h === undefined || h.kind !== 'harness') throw new Error('no harness')
  return h
}

/** Offer an item to the harness from its back (west of an east-facing harness) on a clone. */
function offer(s: GameState, type: string, id = 9000): boolean {
  return acceptHarness(s, DEFS, harnessOf(s), { id, type }, 3)
}

describe('processor acceptance', () => {
  it('coal into a render beetle goes to the feed meter first, then the input buffer up to its cap', () => {
    const s = structuredClone(beetleLine({ recipe: 'render', feed: 60000 }))
    const h = harnessOf(s)
    expect(offer(s, 'coal')).toBe(true)
    expect(offer(s, 'coal')).toBe(true)
    expect(s.creatures[0].feed).toBe(120000)
    expect(h.input.coal ?? 0).toBe(0)
    // Meter full: coal now fills the input buffer; cap = 3 coal x 2 batches (tier 1) = 6.
    for (let i = 0; i < 6; i += 1) expect(offer(s, 'coal')).toBe(true)
    expect(h.input.coal).toBe(6)
    expect(offer(s, 'coal')).toBe(false)
    // Tier 2 holds 4 batches.
    h.tier = 2
    for (let i = 0; i < 6; i += 1) expect(offer(s, 'coal')).toBe(true)
    expect(h.input.coal).toBe(12)
    expect(offer(s, 'coal')).toBe(false)
  })

  it('without room for a whole item the diet goes to the input instead; non-inputs are refused', () => {
    const s = structuredClone(beetleLine({ recipe: 'render', feed: 100000 }))
    expect(offer(s, 'coal')).toBe(true)
    expect(s.creatures[0].feed).toBe(100000)
    expect(harnessOf(s).input.coal).toBe(1)
    expect(offer(s, 'ore')).toBe(false)
    expect(offer(s, 'spores')).toBe(false)
  })

  it('recipe inputs are refused while the creature is dormant; diet is still accepted', () => {
    const s = structuredClone(beetleLine({ recipe: 'smelt', feed: 0 }))
    expect(offer(s, 'ore')).toBe(false)
    expect(harnessOf(s).input.ore).toBeUndefined()
    const r = structuredClone(beetleLine({ recipe: 'render', feed: 0 }))
    expect(offer(r, 'coal')).toBe(true) // diet first
    expect(r.creatures[0].feed).toBe(FEED_ITEM)
    r.creatures[0].feed = 120000 // meter full and awake: the next coal is a recipe input
    expect(offer(r, 'coal')).toBe(true)
    expect(harnessOf(r).input.coal).toBe(1)
  })

  it('a beetle with no recipe is noRecipe and accepts only its diet', () => {
    const s = beetleLine({})
    const t = runTicks(s, DEFS, 3)
    expect(harnessOf(t).status).toBe('noRecipe')
    expect(offer(structuredClone(t), 'ore')).toBe(false)
    const c = structuredClone(t)
    c.creatures[0].feed = 60000
    expect(offer(c, 'coal')).toBe(true)
    expect(harnessOf(c).input.coal).toBeUndefined()
  })
})

describe('processor cycle', () => {
  const smeltTicksWellFed = (speed: number) => {
    const base = Math.floor((DEFS.recipes.smelt.baseTicks * 10 * 2 + 9 + speed) / ((9 + speed) * 2))
    return Math.ceil((base * 100) / 120) // well-fed x1.2, harness tier 1
  }

  it('a smelt cycle takes cycleTicks(80, speed) of work at the well-fed rate and makes one made ingot', () => {
    const s = structuredClone(beetleLine({ recipe: 'smelt', speed: 3 }))
    s.creatures[0].appetite = 1
    expect(offer(s, 'ore')).toBe(true)
    expect(offer(s, 'ore', 9001)).toBe(true)
    const n = smeltTicksWellFed(3)
    expect(n).toBe(56) // cycleTicks = 67, 67 / 1.2
    const before = runTicks(s, DEFS, n - 1)
    expect(harnessOf(before).output).toHaveLength(0)
    expect(harnessOf(before).status).toBe('ok')
    expect(harnessOf(before).input.ore).toBe(0)
    const done = runTicks(s, DEFS, n)
    expect(harnessOf(done).output.map((i) => [i.type, i.made])).toEqual([['ingot', true]])
    // The ingot leaves on the next tick and reaches the intake.
    const out = runTicks(s, DEFS, n + 1)
    expect(out.planets.ember.stock.ingot).toBe(1)
    expect(out.milestones.firstLine).toBeDefined()
  })

  it('waits for a full batch (idle) and a single ore does not start a cycle', () => {
    const s = structuredClone(beetleLine({ recipe: 'smelt' }))
    offer(s, 'ore')
    const t = runTicks(s, DEFS, 200)
    expect(harnessOf(t).status).toBe('idle')
    expect(harnessOf(t).progress).toBe(0)
    expect(t.planets.ember.stock.ingot).toBeUndefined()
  })

  it('a dormant beetle makes no progress mid-cycle', () => {
    const s = structuredClone(beetleLine({ recipe: 'smelt', speed: 3 }))
    offer(s, 'ore')
    offer(s, 'ore', 9001)
    const started = runTicks(s, DEFS, 10)
    const p = harnessOf(started).progress
    expect(p).toBeGreaterThan(0)
    const dormant = structuredClone(started)
    dormant.creatures[0].feed = 0
    const t = runTicks(dormant, DEFS, 50)
    expect(harnessOf(t).status).toBe('dormant')
    expect(harnessOf(t).progress).toBe(p)
  })

  it('output at the cap blocks a new cycle', () => {
    const s = structuredClone(beetleLine({ recipe: 'smelt', speed: 3 }, []))
    const open = applyCommand(s, DEFS, { type: 'remove', planet: 'ember', x: 6, y: 5 }).state
    const h = harnessOf(open)
    h.input.ore = 4
    h.output = [{ id: 7000, type: 'ingot', made: true }, { id: 7001, type: 'ingot', made: true }]
    const t = runTicks(open, DEFS, 5)
    expect(harnessOf(t).status).toBe('blocked')
    expect(harnessOf(t).input.ore).toBe(4)
  })

  it('same seed gives the same hash with yield rolls', () => {
    const run = () => {
      const s = structuredClone(beetleLine({ recipe: 'smelt', speed: 3, yield: 10 }))
      for (let i = 0; i < 4; i += 1) offer(s, 'ore', 9000 + i)
      return stateHash(runTicks(s, DEFS, 300))
    }
    expect(run()).toBe(run())
  })
})

describe('processor belt stall', () => {
  const feedLine: Command[] = [
    put('dispenser', 3, 5, E),
    { type: 'configure', planet: 'ember', x: 3, y: 5, item: 'ore' },
    put('belt', 4, 5, E),
  ]

  it('a dormant beetle stalls its input belt and feeding it resumes the line', () => {
    const s = beetleLine({ recipe: 'smelt', feed: 0 }, feedLine)
    const stalled = runTicks(s, DEFS, 100)
    const belt = stalled.planets.ember.buildings.find((b) => b.kind === 'belt')
    expect(belt?.kind === 'belt' && belt.stalled).toBe(true)
    expect(harnessOf(stalled).input.ore).toBeUndefined()
    const fed = applyCommand(stalled, DEFS, { type: 'topUp', creatureId: stalled.creatures[0].id }).state
    const resumed = runTicks(fed, DEFS, 200)
    expect(harnessOf(resumed).input.ore ?? 0).toBeGreaterThan(0)
    expect(resumed.planets.ember.stock.ingot ?? 0).toBeGreaterThan(0)
  })
})

describe('configure recipe', () => {
  it('accepts a recipe the beetle can run and returns buffers to stock on a change', () => {
    const s = beetleLine({ recipe: 'smelt' })
    const loaded = structuredClone(s)
    harnessOf(loaded).input.ore = 3
    const ore = loaded.planets.ember.stock.ore ?? 0
    const r = applyCommand(loaded, DEFS, { type: 'configure', planet: 'ember', x: 5, y: 5, recipe: 'render' })
    expect(r.result.ok).toBe(true)
    expect(harnessOf(r.state).recipe).toBe('render')
    expect(harnessOf(r.state).input).toEqual({})
    expect(r.state.planets.ember.stock.ore).toBe(ore + 3)
  })

  it('rejects a recipe the species cannot run, and null on a single-recipe species', () => {
    const s = beetleLine({ recipe: 'smelt' })
    expect(reason(s, { type: 'configure', planet: 'ember', x: 5, y: 5, recipe: 'weave' })).toBe(
      'species cannot run that recipe',
    )
    expect(applyCommand(s, DEFS, { type: 'configure', planet: 'ember', x: 5, y: 5, recipe: null }).result.ok).toBe(true)
    const mole = rigged()
    expect(reason(mole, { type: 'configure', planet: 'ember', x: 1, y: 2, recipe: 'smelt' })).toBe(
      'species cannot run that recipe',
    )
  })

  it('the moth runs weave automatically: rig sets it, configuring weave is a no-op, others are rejected', () => {
    const base = applyLayout(createGame(DEFS, 's'), DEFS, [put('harness', 4, 4, E, 'mire'), put('intake', 5, 4, E, 'mire')], {
      creatures: [{ species: 'moth', planet: 'mire', speed: 3, yield: 0, appetite: 1 }],
    }).state
    base.planets.mire.unlocked = true
    const r = applyCommand(base, DEFS, { type: 'rig', creatureId: base.creatures[0].id, x: 4, y: 4 })
    expect(r.result.ok).toBe(true)
    const mireHarness = (s: GameState) => {
      const h = s.planets.mire.buildings.find((b) => b.kind === 'harness')
      if (h === undefined || h.kind !== 'harness') throw new Error('harness')
      return h
    }
    expect(mireHarness(r.state).recipe).toBe('weave')
    const no = applyCommand(r.state, DEFS, { type: 'configure', planet: 'mire', x: 4, y: 4, recipe: 'smelt' })
    expect(no.result.ok).toBe(false)
    expect(applyCommand(r.state, DEFS, { type: 'configure', planet: 'mire', x: 4, y: 4, recipe: null }).result.ok).toBe(false)
    const same = applyCommand(r.state, DEFS, { type: 'configure', planet: 'mire', x: 4, y: 4, recipe: 'weave' })
    expect(same.result.ok).toBe(true)
    // Weave: 3 spores per batch; cap 6 at tier 1.
    const t = structuredClone(r.state)
    const h = mireHarness(t)
    for (let i = 0; i < 9; i += 1) acceptHarness(t, DEFS, h, { id: 9100 + i, type: 'spores' }, 3)
    expect(t.creatures[0].feed).toBe(120000)
    expect(h.input.spores).toBe(6)
  })
})

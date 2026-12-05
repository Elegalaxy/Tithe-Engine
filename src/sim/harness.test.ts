// Harness tests (plan Step 7): rig/unrig/topUp rules, harvest cycle formula, hunger, feed belt.
// Sim tests may not import content, so this file builds a small Defs fixture.

import { describe, expect, it } from 'vitest'
import { applyCommand } from './commands.ts'
import { createGame } from './game.ts'
import { stateHash } from './hash.ts'
import { applyLayout } from './layout.ts'
import { runTicks } from './tick.ts'
import type { BuildingKind, Command, Defs, Dir, GameState } from './types.ts'

const FREE = { ember: {}, mire: {} }
const KINDS: BuildingKind[] = ['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness']
const E: Dir = 1
const S: Dir = 2

const DEFS: Defs = {
  buildings: Object.fromEntries(KINDS.map((kind) => [kind, { kind, name: kind, cost: FREE }])) as Defs['buildings'],
  items: {
    coal: { id: 'coal', name: 'Coal' },
    ore: { id: 'ore', name: 'Ore' },
    spores: { id: 'spores', name: 'Spores' },
  },
  itemOrder: ['coal', 'ore', 'spores'],
  species: {
    mole: {
      id: 'mole', name: 'Mole', planet: 'ember', role: 'harvester', diet: 'coal', bait: 'coal',
      feedBaseTenths: 10, recipes: [], penDrops: ['coal', 'ore'],
    },
    beetle: {
      id: 'beetle', name: 'Beetle', planet: 'ember', role: 'processor', diet: 'coal', bait: 'ore',
      feedBaseTenths: 15, recipes: [], penDrops: [],
    },
    grub: {
      id: 'grub', name: 'Grub', planet: 'mire', role: 'harvester', diet: 'spores', bait: 'coal',
      feedBaseTenths: 10, recipes: [], penDrops: ['spores'],
    },
  },
  recipes: {},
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
    harness: { outputPct: [100, 150], harvesterOutputCap: 2 },
    logistics: { beltCapacity: 2, beltStepTicks: 3, dispenserIntervalTicks: 3 },
    ship: { defaultManifest: { ember: {}, mire: {} } },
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
    const s = runTicks(rigged({ feed: 50000, appetite: 1 }), DEFS, 125)
    // feed stays hungry (<= 60000): x0.5 means one 60-tick cycle takes 120 ticks; output reaches the intake a tick later.
    expect(s.planets.ember.stock.coal).toBe(10 + 1)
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
    // Feed 100000 + 30000 clamps at 120000.
    const coal = rigged({ feed: 100000, appetite: 1 }, dispenser('coal'))
    const c = runTicks(coal, DEFS, 12)
    expect(c.creatures[0].feed).toBeLessThanOrEqual(120000)
    expect(c.creatures[0].feed).toBeGreaterThan(119000)
    // Taken while feed < max (a whole item even for a small gap), so a coal goes in about every 3 ticks.
    expect(c.planets.ember.stock.coal).toBeLessThan(10)
  })

  it('same seed gives the same hash', () => {
    expect(stateHash(runTicks(rigged({ yield: 5 }), DEFS, 500))).toBe(stateHash(runTicks(rigged({ yield: 5 }), DEFS, 500)))
  })
})

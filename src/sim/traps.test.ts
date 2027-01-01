// Trap tests (plan Step 10, trap buildings TB1/TB2): placement cost, bait in, arming, catching, auto-repeat, full pen, determinism, loadBait, configure, remove, bait reserve, trapTiles.
// Sim tests may not import content, so this file builds a small Defs fixture.

import { describe, expect, it } from 'vitest'
import { applyCommand } from './commands.ts'
import { createGame } from './game.ts'
import { stateHash } from './hash.ts'
import { acceptTrap, baitReserved, trapStatus } from './traps.ts'
import { runTicks } from './tick.ts'
import type { BuildingKind, Command, Defs, GameState, Trap } from './types.ts'

const FREE = { ember: {}, mire: {}, rime: {} }
const KINDS: BuildingKind[] = ['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness', 'trap']

const DEFS: Defs = {
  buildings: {
    ...(Object.fromEntries(KINDS.map((kind) => [kind, { kind, name: kind, cost: FREE }])) as Defs['buildings']),
    trap: { kind: 'trap', name: 'Trap', cost: { ember: { ingot: 5 }, mire: { ingot: 5 }, rime: { cloth: 5 } } },
  },
  items: {
    coal: { id: 'coal', name: 'Coal' },
    ore: { id: 'ore', name: 'Ore' },
    spores: { id: 'spores', name: 'Spores' },
    ingot: { id: 'ingot', name: 'Ingot' },
  },
  itemOrder: ['coal', 'ore', 'spores', 'ingot'],
  species: {
    mole: {
      id: 'mole', name: 'Mole', planet: 'ember', role: 'harvester', diet: 'coal', bait: 'coal',
      feedBaseTenths: 10, recipes: [], penDrops: ['coal', 'ore'],
    },
    beetle: {
      id: 'beetle', name: 'Beetle', planet: 'ember', role: 'processor', diet: 'coal', bait: 'ore',
      feedBaseTenths: 15, recipes: ['smelt'], penDrops: [],
    },
    moth: {
      id: 'moth', name: 'Moth', planet: 'mire', role: 'processor', diet: 'spores', bait: 'spores',
      feedBaseTenths: 15, recipes: [], penDrops: [],
    },
    grub: {
      id: 'grub', name: 'Grub', planet: 'mire', role: 'harvester', diet: 'spores', bait: 'coal',
      feedBaseTenths: 10, recipes: [], penDrops: ['spores'],
    },
  },
  recipes: { smelt: { id: 'smelt', name: 'Smelt', inputs: { ore: 2 }, output: 'ingot', baseTicks: 80 } },
  harvestTicks: 60,
  planets: {
    ember: {
      id: 'ember', name: 'Ember', width: 12, height: 8,
      deposits: [{ x: 1, y: 2, item: 'coal' }],
      slots: 4, freeTraps: 2, startStock: {}, startsUnlocked: true,
    },
    rime: { id: 'rime', name: 'Rime', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false },
    mire: {
      id: 'mire', name: 'Mire', width: 12, height: 8,
      deposits: [{ x: 1, y: 1, item: 'spores' }],
      slots: 4, freeTraps: 2, startStock: {}, startsUnlocked: true,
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
    ship: { defaultManifest: { ember: {}, mire: {}, rime: {} } },
    trap: { catchTicks: 600, baitCost: 3, extraTrapCost: { ingot: 5 }, bufferCap: 6 },
    shield: { startPoints: 100, lockdownWorkPct: 50 },
  } as unknown as Defs['tuning'],
}


function fresh(stock: Record<string, number>, slots = 4): GameState {
  const s = createGame(DEFS, 'trap-seed')
  s.planets.ember.stock = { ...stock }
  s.planets.ember.slots = slots
  return s
}

const rejectReason = (s: GameState, cmd: Command): string => {
  const r = applyCommand(s, DEFS, cmd)
  expect(r.result.ok).toBe(false)
  expect(r.state).toBe(s)
  return r.result.ok ? '' : r.result.reason
}


const place = (x: number, y = 0): Command => ({ type: 'place', planet: 'ember', kind: 'trap', x, y, dir: 0 })
const cfgBait = (x: number, item: string | null, y = 0): Command => ({ type: 'configure', planet: 'ember', x, y, bait: item })
const load = (x: number, qty?: number, y = 0): Command => ({ type: 'loadBait', planet: 'ember', x, y, ...(qty === undefined ? {} : { qty }) })

function ok(s: GameState, cmd: Command): GameState {
  const r = applyCommand(s, DEFS, cmd)
  expect(r.result.ok).toBe(true)
  return r.state
}

const trapAt = (s: GameState, x: number, y = 0): Trap => {
  const b = s.planets.ember.buildings.find((o) => o.x === x && o.y === y)
  if (b === undefined || b.kind !== 'trap') throw new Error('no trap')
  return b
}

/** A game with one trap building at (4,0) set to `item` and `qty` bait loaded from stock. */
function withTrap(stock: Record<string, number>, item: string, qty?: number, slots = 4): GameState {
  let s = fresh(stock, slots)
  s = ok(s, place(4))
  s = ok(s, cfgBait(4, item))
  return ok(s, load(4, qty))
}

describe('trap building placement cost', () => {
  it('is free for the first freeTraps traps, then 5 ingot', () => {
    let s = fresh({ ingot: 3 })
    s = ok(s, place(4))
    s = ok(s, place(5))
    expect(s.planets.ember.stock.ingot).toBe(3)
    expect(rejectReason(s, place(6))).toBe('cannot afford: missing 2 ingot')
    s.planets.ember.stock.ingot = 12
    s = ok(s, place(6))
    expect(s.planets.ember.stock.ingot).toBe(7)
  })

  it('refunds only the bought traps', () => {
    let s = fresh({ ingot: 5 })
    s = ok(s, place(4))
    s = ok(s, place(5))
    s = ok(s, place(6))
    expect(s.planets.ember.stock.ingot).toBe(0)
    s = ok(s, { type: 'remove', planet: 'ember', x: 6, y: 0 })
    expect(s.planets.ember.stock.ingot).toBe(5)
    s = ok(s, { type: 'remove', planet: 'ember', x: 5, y: 0 })
    expect(s.planets.ember.stock.ingot).toBe(5)
    s = ok(s, { type: 'remove', planet: 'ember', x: 4, y: 0 })
    expect(s.planets.ember.stock.ingot).toBe(5)
  })

  it('refuses a deposit tile', () => {
    expect(rejectReason(fresh({}), place(1, 2))).toBe('deposit accepts only harness')
  })
})

describe('acceptTrap', () => {
  it('needs a bait, the matching item and room; any side works', () => {
    let s = ok(fresh({}), place(4))
    const item = (type: string) => ({ id: 1, type })
    expect(acceptTrap(DEFS, trapAt(s, 4), item('coal'))).toBe(false)
    s = ok(s, cfgBait(4, 'coal'))
    const t = trapAt(s, 4)
    expect(acceptTrap(DEFS, t, item('ore'))).toBe(false)
    for (let i = 0; i < 6; i += 1) expect(acceptTrap(DEFS, t, item('coal'))).toBe(true)
    expect(t.buffer).toBe(6)
    expect(acceptTrap(DEFS, t, item('coal'))).toBe(false)
  })

  it('takes items from belts on every side', () => {
    let s = fresh({})
    s = ok(s, place(4, 3))
    s = ok(s, cfgBait(4, 'coal', 3))
    const sides: [number, number, 0 | 1 | 2 | 3][] = [[4, 2, 2], [3, 3, 1], [4, 4, 0], [5, 3, 3]]
    for (const [x, y, dir] of sides) s = ok(s, { type: 'place', planet: 'ember', kind: 'belt', x, y, dir })
    const p = s.planets.ember
    sides.forEach(([x, y], i) => {
      const belt = p.buildings.find((b) => b.x === x && b.y === y)
      if (belt?.kind === 'belt') belt.slots[1] = { id: 100 + i, type: 'coal' }
    })
    s = runTicks(s, DEFS, 3)
    // Four items arrived on tick 0; the trap armed on tick 1 and took 3.
    const t = trapAt(s, 4, 3)
    expect(t.buffer + (t.armed ? 3 : 0)).toBe(4)
  })
})

describe('trap building catching', () => {
  it('arms from the buffer, catches at 600 ticks, then auto-repeats from the buffer', () => {
    const s0 = withTrap({ coal: 12 }, 'coal')
    expect(trapAt(s0, 4).buffer).toBe(6)
    expect(s0.planets.ember.stock.coal).toBe(6)
    const one = runTicks(s0, DEFS, 1)
    expect(trapAt(one, 4).armed).toBe(true)
    expect(trapAt(one, 4).buffer).toBe(3)
    expect(trapAt(one, 4).status).toBe('ok')
    expect(runTicks(s0, DEFS, 599).creatures).toHaveLength(0)
    const c1 = runTicks(s0, DEFS, 600)
    expect(c1.creatures.map((c) => c.species)).toEqual(['mole'])
    expect(c1.milestones.firstCatch).toBe(599)
    expect(trapAt(c1, 4).status).toBe('empty')
    const c2 = runTicks(s0, DEFS, 1201)
    expect(c2.creatures).toHaveLength(2)
    expect(trapAt(c2, 4).buffer).toBe(0)
    expect(trapAt(c2, 4).armed).toBe(false)
    expect(trapStatus(c2, DEFS, 'ember', trapAt(c2, 4))).toBe('waitingBait')
  })

  it('does not arm below baitCost', () => {
    const s = runTicks(withTrap({ coal: 2 }, 'coal'), DEFS, 700)
    expect(s.creatures).toHaveLength(0)
    expect(trapAt(s, 4).buffer).toBe(2)
    expect(trapAt(s, 4).status).toBe('empty')
  })

  it('waits when the pen is full and resumes when a slot frees', () => {
    let s = runTicks(withTrap({ coal: 3 }, 'coal', undefined, 0), DEFS, 900)
    expect(s.creatures).toHaveLength(0)
    expect(trapAt(s, 4).progress).toBe(600)
    expect(trapAt(s, 4).status).toBe('blocked')
    s.planets.ember.slots = 1
    s = runTicks(s, DEFS, 1)
    expect(s.creatures).toHaveLength(1)
    expect(trapAt(s, 4).armed).toBe(false)
  })

  it('same seed twice gives the same hash', () => {
    const run = (): GameState => runTicks(withTrap({ coal: 12 }, 'coal'), DEFS, 2500)
    expect(stateHash(run())).toBe(stateHash(run()))
    expect(run().creatures.length).toBe(2)
  })
})

describe('loadBait', () => {
  it('fills to the cap, takes partial amounts and honours qty', () => {
    let s = fresh({ coal: 4 })
    s = ok(s, place(4))
    s = ok(s, cfgBait(4, 'coal'))
    s = ok(s, load(4, 2))
    expect(trapAt(s, 4).buffer).toBe(2)
    expect(s.planets.ember.stock.coal).toBe(2)
    s = ok(s, load(4))
    expect(trapAt(s, 4).buffer).toBe(4)
    expect(s.planets.ember.stock.coal).toBe(0)
    s.planets.ember.stock.coal = 10
    s = ok(s, load(4, 5))
    expect(trapAt(s, 4).buffer).toBe(6)
    expect(s.planets.ember.stock.coal).toBe(8)
  })

  it('rejects with the planned reasons', () => {
    let s = fresh({ coal: 10 })
    expect(rejectReason(s, load(4))).toBe('nothing there')
    s = ok(s, { type: 'place', planet: 'ember', kind: 'belt', x: 7, y: 0, dir: 0 })
    s = ok(s, place(4))
    expect(rejectReason(s, load(7))).toBe('not a trap')
    expect(rejectReason(s, load(4))).toBe('no bait set')
    s = ok(s, cfgBait(4, 'ore'))
    expect(rejectReason(s, load(4))).toBe('no ore in stock')
    s = ok(s, cfgBait(4, 'coal'))
    expect(rejectReason(s, load(4, 0))).toBe('invalid command')
    expect(rejectReason(s, load(4, 1.5))).toBe('invalid command')
    s = ok(s, load(4))
    expect(rejectReason(s, load(4))).toBe('bait full')
  })
})

describe('trap building configure and remove', () => {
  it('rejects bait on other kinds and non-bait items', () => {
    let s = fresh({})
    s = ok(s, { type: 'place', planet: 'ember', kind: 'belt', x: 7, y: 0, dir: 0 })
    s = ok(s, place(4))
    expect(rejectReason(s, cfgBait(7, 'coal'))).toBe('wrong kind')
    expect(rejectReason(s, cfgBait(4, 'ingot'))).toBe('not a bait here')
    expect(rejectReason(s, cfgBait(4, 'spores'))).toBe('not a bait here')
  })

  it('changing bait returns buffer plus armed bait and clears state', () => {
    let s = runTicks(withTrap({ coal: 12 }, 'coal'), DEFS, 10)
    expect(s.planets.ember.stock.coal).toBe(6)
    s = ok(s, cfgBait(4, 'ore'))
    expect(s.planets.ember.stock.coal).toBe(12)
    expect(trapAt(s, 4)).toMatchObject({ bait: 'ore', buffer: 0, armed: false, progress: 0 })
    const same = applyCommand(s, DEFS, cfgBait(4, 'ore')).state
    expect(trapAt(same, 4).bait).toBe('ore')
  })

  it('removal returns buffer plus armed bait to stock', () => {
    let s = runTicks(withTrap({ coal: 12 }, 'coal'), DEFS, 10)
    s = ok(s, { type: 'remove', planet: 'ember', x: 4, y: 0 })
    expect(s.planets.ember.stock.coal).toBe(12)
    expect(s.planets.ember.tiles.every((t) => t === null)).toBe(true)
  })
})

describe('catching species', () => {
  it('ore bait catches a beetle; mire spores catch a moth and coal a grub', () => {
    const s = runTicks(withTrap({ ore: 3 }, 'ore'), DEFS, 600)
    expect(s.creatures.map((c) => c.species)).toEqual(['beetle'])
    let m = createGame(DEFS, 'm')
    m.planets.mire.stock = { spores: 3, coal: 3 }
    for (const [x, item] of [[4, 'spores'], [5, 'coal']] as const) {
      m = ok(m, { type: 'place', planet: 'mire', kind: 'trap', x, y: 0, dir: 0 })
      m = ok(m, { type: 'configure', planet: 'mire', x, y: 0, bait: item })
      m = ok(m, { type: 'loadBait', planet: 'mire', x, y: 0 })
    }
    m = runTicks(m, DEFS, 600)
    expect(m.creatures.map((c) => c.species).sort()).toEqual(['grub', 'moth'])
  })
})

describe('trapTiles', () => {
  it('createGame places one idle trap building per trapTiles entry with consecutive ids', () => {
    const defs: Defs = {
      ...DEFS,
      planets: {
        ember: { ...DEFS.planets.ember, trapTiles: [{ x: 2, y: 0 }, { x: 3, y: 0 }] },
        mire: { ...DEFS.planets.mire, freeTraps: 1, trapTiles: [{ x: 2, y: 0 }] },
        rime: DEFS.planets.rime,
      },
    }
    const s = createGame(defs, 'tiles')
    expect(s.nextId).toBe(4)
    expect(s.planets.ember.buildings).toEqual([
      { id: 1, kind: 'trap', x: 2, y: 0, dir: 1, status: 'idle', bait: null, buffer: 0, progress: 0, armed: false },
      { id: 2, kind: 'trap', x: 3, y: 0, dir: 1, status: 'idle', bait: null, buffer: 0, progress: 0, armed: false },
    ])
    expect(s.planets.ember.tiles[2]).toBe(1)
    expect(s.planets.ember.tiles[3]).toBe(2)
    expect(s.planets.mire.tiles[2]).toBe(3)
    expect(s.version).toBe(6)
  })
})

describe('baitReserved', () => {
  const setup = (stock: Record<string, number>, bait: string | null): GameState => {
    let s = fresh(stock)
    s = ok(s, place(4))
    return bait === null ? s : ok(s, cfgBait(4, bait))
  }
  const dispenserAt = { x: 8, y: 3, dir: 1 as const }

  it('holds a non-diet bait back while a trap waits empty and stock is at most baitCost', () => {
    const p = setup({ ore: 3 }, 'ore').planets.ember
    expect(baitReserved(p, DEFS, 'ore', dispenserAt)).toBe(true)
    p.stock.ore = 4
    expect(baitReserved(p, DEFS, 'ore', dispenserAt)).toBe(false)
  })

  it('does not hold back diet items, other items, loaded or armed traps', () => {
    expect(baitReserved(setup({ coal: 3 }, 'coal').planets.ember, DEFS, 'coal', dispenserAt)).toBe(false)
    expect(baitReserved(setup({ ore: 3, coal: 3 }, 'ore').planets.ember, DEFS, 'coal', dispenserAt)).toBe(false)
    const loaded = ok(setup({ ore: 6 }, 'ore'), load(4, 3))
    loaded.planets.ember.stock.ore = 3
    expect(baitReserved(loaded.planets.ember, DEFS, 'ore', dispenserAt)).toBe(false)
  })

  it('never holds back a dispenser whose front tile is a trap', () => {
    const p = setup({ ore: 3 }, 'ore').planets.ember
    expect(baitReserved(p, DEFS, 'ore', { x: 3, y: 0, dir: 1 })).toBe(false)
    expect(baitReserved(p, DEFS, 'ore', { x: 4, y: 1, dir: 0 })).toBe(false)
    expect(baitReserved(p, DEFS, 'ore', { x: 4, y: 2, dir: 0 })).toBe(true)
  })
})

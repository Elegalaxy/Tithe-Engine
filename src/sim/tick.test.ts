// Tick loop: belts, intake, dispenser, altar. Sim tests may not import content, so this file
// builds a small Defs fixture.

import { describe, expect, it } from 'vitest'
import { applyCommand } from './commands.ts'
import { createGame } from './game.ts'
import { stateHash } from './hash.ts'
import { neighbor } from './grid.ts'
import { runTicks } from './tick.ts'
import type { BuildingKind, Command, Defs, Dir, GameState, PlanetId, SimEvent } from './types.ts'

const FREE = { ember: {}, mire: {}, rime: {} }
const KINDS: BuildingKind[] = ['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness']

function makeDefs(): Defs {
  const buildings = {} as Defs['buildings']
  for (const kind of KINDS) buildings[kind] = { kind, name: kind, cost: FREE }
  return {
    buildings,
    items: {
      coal: { id: 'coal', name: 'Coal' },
      seal: { id: 'seal', name: 'Seal', tributeTier: 1 },
      crown: { id: 'crown', name: 'Crown', tributeTier: 2 },
    },
    itemOrder: ['coal', 'seal', 'crown'],
    species: {},
    recipes: {},
    harvestTicks: 60,
    planets: {
      ember: {
        id: 'ember',
        name: 'Ember',
        width: 12,
        height: 8,
        deposits: [],
        slots: 8,
        freeTraps: 0,
        startStock: { coal: 20, seal: 5, crown: 5 },
        startsUnlocked: true,
      },
      rime: { id: 'rime', name: 'Rime', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false },
      mire: {
        id: 'mire',
        name: 'Mire',
        width: 12,
        height: 8,
        deposits: [],
        slots: 6,
        freeTraps: 0,
        startStock: {},
        startsUnlocked: false,
      },
    },
    tuning: {
      logistics: { beltCapacity: 2, beltStepTicks: 3, dispenserIntervalTicks: 3 },
      ship: { defaultManifest: { ember: {}, mire: {}, rime: {} } },
      shield: { startPoints: 100 },
    } as unknown as Defs['tuning'],
  }
}

const defs = makeDefs()

function must(state: GameState, cmd: Command): GameState {
  const out = applyCommand(state, defs, cmd)
  if (!out.result.ok) throw new Error(`rejected ${out.result.reason}`)
  return out.state
}

/** dispenser -> `belts` belts -> `end` kind, laid out along `dir` from (sx, sy). */
function buildLine(dir: Dir, sx: number, sy: number, item: string, belts = 5, end: BuildingKind = 'intake'): GameState {
  let s = createGame(defs, 'line')
  let p = { x: sx, y: sy }
  s = must(s, { type: 'place', planet: 'ember', kind: 'dispenser', x: p.x, y: p.y, dir })
  s = must(s, { type: 'configure', planet: 'ember', x: p.x, y: p.y, item })
  for (let i = 0; i < belts; i += 1) {
    p = neighbor(p.x, p.y, dir)
    s = must(s, { type: 'place', planet: 'ember', kind: 'belt', x: p.x, y: p.y, dir })
  }
  p = neighbor(p.x, p.y, dir)
  return must(s, { type: 'place', planet: 'ember', kind: end, x: p.x, y: p.y, dir })
}

function inFlight(s: GameState, planet: PlanetId = 'ember'): number {
  let n = 0
  for (const b of s.planets[planet].buildings) if (b.kind === 'belt') n += b.slots.filter((x) => x !== null).length
  return n
}

function total(s: GameState): number {
  return Object.values(s.planets.ember.stock).reduce((a, b) => a + b, 0) + inFlight(s)
}

const STARTS: [Dir, number, number][] = [
  [0, 3, 6],
  [1, 1, 3],
  [2, 3, 1],
  [3, 10, 3],
]

describe('dispenser -> belts -> intake', () => {
  it('conserves items and never overfills a belt', () => {
    const start = buildLine(1, 1, 3, 'coal')
    const before = total(start)
    let s = start
    for (let i = 0; i < 120; i += 1) {
      s = runTicks(s, defs, 1)
      expect(total(s)).toBe(before)
      for (const b of s.planets.ember.buildings) {
        if (b.kind === 'belt') expect(b.slots.filter((x) => x !== null).length).toBeLessThanOrEqual(2)
      }
    }
    expect(s.planets.ember.stock.coal).toBeGreaterThan(0)
  })

  it('has identical throughput facing N, E, S and W', () => {
    const results = STARTS.map(([dir, x, y]) => {
      const events: SimEvent[] = []
      const s = runTicks(buildLine(dir, x, y, 'coal'), defs, 90, (e) => events.push(...e))
      return {
        intake: events.filter((e) => e.type === 'intake').map((e) => e.tick),
        dispensed: events.filter((e) => e.type === 'dispensed').map((e) => e.tick),
        stock: s.planets.ember.stock.coal,
      }
    })
    expect(results[0]?.intake.length).toBeGreaterThan(5)
    for (const r of results) expect(r).toEqual(results[0])
  })

  it('stalls the dispenser on a dead-end line and stock stops dropping', () => {
    const start = buildLine(1, 1, 3, 'coal', 5, 'harness')
    const a = runTicks(start, defs, 100)
    const b = runTicks(a, defs, 50)
    expect(b.planets.ember.stock.coal).toBe(a.planets.ember.stock.coal)
    expect(inFlight(b)).toBe(10)
    const disp = b.planets.ember.buildings.find((x) => x.kind === 'dispenser')
    expect(disp?.status).toBe('blocked')
    const front = b.planets.ember.buildings.filter((x) => x.kind === 'belt').at(-1)
    expect(front?.kind === 'belt' && front.stalled).toBe(true)
  })

  it('does not dispense when stock is empty', () => {
    const start = buildLine(1, 1, 3, 'coal')
    start.planets.ember.stock.coal = 0
    const s = runTicks(start, defs, 30)
    expect(inFlight(s)).toBe(0)
    expect(s.planets.ember.buildings.find((x) => x.kind === 'dispenser')?.status).toBe('empty')
  })
})

describe('altar', () => {
  it('refuses coal (belt stalls) and accepts seal', () => {
    const coal = runTicks(buildLine(1, 1, 3, 'coal', 2, 'altar'), defs, 60)
    expect(coal.tribute).toEqual({ tier: 1, given: {} })
    expect(inFlight(coal)).toBe(4)
    expect(coal.planets.ember.buildings.filter((x) => x.kind === 'belt').at(-1)).toMatchObject({ stalled: true })

    const events: SimEvent[] = []
    const seal = runTicks(buildLine(1, 1, 3, 'seal', 2, 'altar'), defs, 60, (e) => events.push(...e))
    expect(seal.tribute.given).toEqual({ seal: 5 })
    expect(events.filter((e) => e.type === 'offered')).toHaveLength(5)
  })

  it('refuses an item of a higher tier than the current tribute tier', () => {
    const s = runTicks(buildLine(1, 1, 3, 'crown', 2, 'altar'), defs, 60)
    expect(s.tribute.given).toEqual({})
  })
})

describe('determinism and purity', () => {
  it('same seed and ticks give the same hash; splitting the run does not change it', () => {
    const a = runTicks(buildLine(2, 3, 1, 'coal'), defs, 77)
    const b = runTicks(runTicks(buildLine(2, 3, 1, 'coal'), defs, 40), defs, 37)
    expect(stateHash(a)).toBe(stateHash(b))
  })

  it('never mutates its input and assigns unique increasing item ids', () => {
    const start = buildLine(1, 1, 3, 'coal')
    const before = JSON.stringify(start)
    const s = runTicks(start, defs, 20)
    expect(JSON.stringify(start)).toBe(before)
    expect(s.tick).toBe(20)
    const ids = s.planets.ember.buildings.flatMap((b) => (b.kind === 'belt' ? b.slots.flatMap((x) => (x ? [x.id] : [])) : []))
    expect(new Set(ids).size).toBe(ids.length)
    expect(s.nextId).toBeGreaterThan(Math.max(...ids))
  })

  it('does not step a locked planet', () => {
    const s = runTicks(createGame(defs, 'x'), defs, 5)
    expect(s.tick).toBe(5)
    expect(s.events).toEqual([])
  })
})

// Tests for splitter, merger and filter (plan Step 5). Sim tests may not import content, so
// the Defs fixture is inline. Checked: the splitter alternates 50/50 (+-1) and sends
// everything to the open side when the other side is missing or stalled; the merger shares
// its output 50/50 between two saturated feeders; the filter sends only the chosen item
// left and everything else front (no filter: all front); each building holds one item.

import { describe, expect, it } from 'vitest'
import { applyCommand } from './commands.ts'
import { createGame } from './game.ts'
import { runTicks } from './tick.ts'
import { tryInsert } from './transfer.ts'
import type { BuildingKind, Command, Defs, Dir, GameState, Item } from './types.ts'

const FREE = { ember: {}, mire: {}, rime: {} }
const KINDS: BuildingKind[] = ['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness']
const N: Dir = 0
const E: Dir = 1
const S: Dir = 2

function makeDefs(): Defs {
  const buildings = {} as Defs['buildings']
  for (const kind of KINDS) buildings[kind] = { kind, name: kind, cost: FREE }
  return {
    buildings,
    items: { coal: { id: 'coal', name: 'Coal' }, ore: { id: 'ore', name: 'Ore' } },
    itemOrder: ['coal', 'ore'],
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
        startStock: { coal: 1000, ore: 1000 },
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

const put = (kind: BuildingKind, x: number, y: number, dir: Dir = E): Command => ({
  type: 'place',
  planet: 'ember',
  kind,
  x,
  y,
  dir,
})
const dispense = (x: number, y: number, item: string): Command => ({ type: 'configure', planet: 'ember', x, y, item })

function build(cmds: Command[]): GameState {
  let s = createGame(defs, 'test')
  for (const c of cmds) {
    const out = applyCommand(s, defs, c)
    if (!out.result.ok) throw new Error(`rejected ${c.type}: ${out.result.reason}`)
    s = out.state
  }
  return s
}

/** Step one tick at a time and collect the distinct item ids (with types) seen in a belt's slots. */
function watch(state: GameState, ticks: number, tiles: { x: number; y: number }[]): Map<string, Map<number, string>> {
  const seen = new Map<string, Map<number, string>>()
  for (const t of tiles) seen.set(`${t.x},${t.y}`, new Map())
  let s = state
  for (let i = 0; i < ticks; i += 1) {
    s = runTicks(s, defs, 1)
    for (const t of tiles) {
      const b = s.planets.ember.buildings.find((o) => o.x === t.x && o.y === t.y)
      if (b?.kind !== 'belt') continue
      for (const slot of b.slots) if (slot !== null) seen.get(`${t.x},${t.y}`)?.set(slot.id, slot.type)
    }
  }
  return seen
}

/** dispenser(coal) (2,3) -> belts (3,3),(4,3) -> splitter (5,3) facing E; left (5,2), right (5,4). */
function splitterBase(): Command[] {
  return [put('dispenser', 2, 3), dispense(2, 3, 'coal'), put('belt', 3, 3), put('belt', 4, 3), put('splitter', 5, 3)]
}
const ENDS_LEFT = [put('belt', 5, 2), put('belt', 6, 2), put('intake', 7, 2)]
const ENDS_RIGHT = [put('belt', 5, 4), put('belt', 6, 4), put('intake', 7, 4)]

describe('splitter', () => {
  it('alternates 50/50 (+-1) between left and right', () => {
    const s = build([...splitterBase(), ...ENDS_LEFT, ...ENDS_RIGHT])
    const seen = watch(s, 1200, [
      { x: 5, y: 2 },
      { x: 5, y: 4 },
    ])
    const left = seen.get('5,2')?.size ?? 0
    const right = seen.get('5,4')?.size ?? 0
    expect(left + right).toBeGreaterThan(50)
    expect(Math.abs(left - right)).toBeLessThanOrEqual(1)
  })

  it('sends 100% to the free side when the other side has no building', () => {
    const s = build([...splitterBase(), ...ENDS_RIGHT])
    const seen = watch(s, 600, [{ x: 5, y: 4 }])
    expect(seen.get('5,4')?.size ?? 0).toBeGreaterThan(30)
    const after = runTicks(s, defs, 600)
    const splitter = after.planets.ember.buildings.find((b) => b.kind === 'splitter')
    expect(splitter?.status).not.toBe('blocked')
  })

  it('sends 100% to the free side once the other side is a stalled dead end', () => {
    // Left side: a single belt facing east into nothing; it fills and stalls.
    const s = build([...splitterBase(), put('belt', 5, 2), ...ENDS_RIGHT])
    const warm = runTicks(s, defs, 120)
    const seen = watch(warm, 600, [
      { x: 5, y: 2 },
      { x: 5, y: 4 },
    ])
    const stalled = seen.get('5,2')
    // The only ids ever on the left belt are the 2 that were already stuck there.
    const leftBelt = warm.planets.ember.buildings.find((b) => b.x === 5 && b.y === 2)
    const stuck = leftBelt?.kind === 'belt' ? leftBelt.slots.filter((x) => x !== null).length : -1
    expect(stuck).toBe(2)
    expect(stalled?.size).toBe(2)
    expect(seen.get('5,4')?.size ?? 0).toBeGreaterThan(30)
  })

  it('holds one item and takes items only from its back', () => {
    const s = build([put('splitter', 5, 3)])
    const sp = s.planets.ember.buildings[0]
    if (sp?.kind !== 'splitter') throw new Error('missing splitter')
    const a: Item = { id: 9001, type: 'coal' }
    const b: Item = { id: 9002, type: 'coal' }
    expect(tryInsert(s, defs, s.planets.ember, sp, a, 0)).toBe(false) // from N side
    expect(tryInsert(s, defs, s.planets.ember, sp, a, E)).toBe(false) // from the front
    expect(tryInsert(s, defs, s.planets.ember, sp, a, 3)).toBe(true) // from the back (W)
    expect(tryInsert(s, defs, s.planets.ember, sp, b, 3)).toBe(false) // buffer full
  })
})

describe('merger', () => {
  it('shares its output 50/50 (+-1) between two saturated feeders', () => {
    // Merger (5,3) facing E: left feeder from the north (coal), right feeder from the south (ore).
    const s = build([
      put('dispenser', 5, 1, S),
      dispense(5, 1, 'coal'),
      put('belt', 5, 2, S),
      put('dispenser', 5, 5, N),
      dispense(5, 5, 'ore'),
      put('belt', 5, 4, N),
      put('merger', 5, 3),
      put('belt', 6, 3),
      put('intake', 7, 3),
    ])
    const counts: Record<string, number> = { coal: 0, ore: 0 }
    runTicks(s, defs, 1200, (events) => {
      for (const e of events) if (e.type === 'intake') counts[e.item] = (counts[e.item] ?? 0) + 1
    })
    expect((counts.coal ?? 0) + (counts.ore ?? 0)).toBeGreaterThan(50)
    expect(Math.abs((counts.coal ?? 0) - (counts.ore ?? 0))).toBeLessThanOrEqual(1)
  })

  it('takes items from left, right and back but never from its front', () => {
    const s = build([put('merger', 5, 3)])
    const m = s.planets.ember.buildings[0]
    if (m?.kind !== 'merger') throw new Error('missing merger')
    const item = (id: number): Item => ({ id, type: 'coal' })
    expect(tryInsert(s, defs, s.planets.ember, m, item(1), E)).toBe(false)
    expect(tryInsert(s, defs, s.planets.ember, m, item(2), N)).toBe(true)
    m.buf = null
    expect(tryInsert(s, defs, s.planets.ember, m, item(3), S)).toBe(true)
    m.buf = null
    expect(tryInsert(s, defs, s.planets.ember, m, item(4), 3)).toBe(true)
    expect(tryInsert(s, defs, s.planets.ember, m, item(5), 3)).toBe(false)
  })
})

describe('filter', () => {
  // ore + coal dispensers -> merger (3,3) -> belts -> filter (6,3) facing E; left (6,2), front (7,3).
  function filterLine(filterItem: string | null): Command[] {
    return [
      put('dispenser', 3, 2, S),
      dispense(3, 2, 'ore'),
      put('dispenser', 3, 4, N),
      dispense(3, 4, 'coal'),
      put('merger', 3, 3),
      put('belt', 4, 3),
      put('belt', 5, 3),
      put('filter', 6, 3),
      ...(filterItem === null ? [] : [{ type: 'configure', planet: 'ember', x: 6, y: 3, filterItem } as Command]),
      put('belt', 6, 2, N),
      put('intake', 6, 1, N),
      put('belt', 7, 3),
      put('intake', 8, 3),
    ]
  }

  it('sends only the chosen item to its side and everything else forward', () => {
    const seen = watch(build(filterLine('ore')), 900, [
      { x: 6, y: 2 },
      { x: 7, y: 3 },
    ])
    const side = [...(seen.get('6,2')?.values() ?? [])]
    const front = [...(seen.get('7,3')?.values() ?? [])]
    expect(side.length).toBeGreaterThan(20)
    expect(front.length).toBeGreaterThan(20)
    expect(side.every((t) => t === 'ore')).toBe(true)
    expect(front.every((t) => t === 'coal')).toBe(true)
  })

  it('with no filter item set everything goes forward', () => {
    const seen = watch(build(filterLine(null)), 600, [
      { x: 6, y: 2 },
      { x: 7, y: 3 },
    ])
    expect(seen.get('6,2')?.size).toBe(0)
    const front = new Set(seen.get('7,3')?.values())
    expect(front).toEqual(new Set(['coal', 'ore']))
  })
})

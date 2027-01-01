// Tests for the Burrow (QoL plan B1). Sim tests may not import content, so the Defs fixture is inline.
// Checked: pairing in all four facings, at and past the longest tunnel, another mouth in the way, crossing
// tunnels; a mouth takes from behind only and an exit nothing; throughput equals a belt; no item is lost.

import { describe, expect, it } from 'vitest'
import { burrowPartner, isBurrowEnd } from './burrow.ts'
import { applyCommand } from './commands.ts'
import { createGame } from './game.ts'
import { runTicks } from './tick.ts'
import { tryInsert } from './transfer.ts'
import type { Building, BuildingKind, Command, Defs, Dir, GameState } from './types.ts'

const FREE = { ember: {}, mire: {}, rime: {} }
const KINDS: BuildingKind[] = ['belt', 'burrow', 'burrowExit', 'merger', 'intake', 'dispenser']
const N: Dir = 0
const E: Dir = 1
const S: Dir = 2
const W: Dir = 3

const planet = (id: 'ember' | 'mire' | 'rime', startsUnlocked: boolean, startStock: Record<string, number>) => ({
  id,
  name: id,
  width: 12,
  height: 12,
  deposits: [],
  slots: 4,
  freeTraps: 0,
  startStock,
  startsUnlocked,
})

const buildings = {} as Defs['buildings']
for (const kind of KINDS) buildings[kind] = { kind, name: kind, cost: FREE }
const defs: Defs = {
  buildings,
  items: { coal: { id: 'coal', name: 'Coal' }, ore: { id: 'ore', name: 'Ore' } },
  itemOrder: ['coal', 'ore'],
  species: {},
  recipes: {},
  harvestTicks: 60,
  planets: { ember: planet('ember', true, { coal: 1000, ore: 1000 }), mire: planet('mire', false, {}), rime: planet('rime', false, {}) },
  tuning: {
    logistics: { beltCapacity: 2, beltStepTicks: 3, dispenserIntervalTicks: 3, burrowMaxHidden: 4 },
    ship: { defaultManifest: { ember: {}, mire: {}, rime: {} } },
    shield: { startPoints: 100 },
  } as unknown as Defs['tuning'],
}

const put = (kind: BuildingKind, x: number, y: number, dir: Dir = E): Command => ({ type: 'place', planet: 'ember', kind, x, y, dir })
const dispense = (x: number, y: number, item: string): Command => ({ type: 'configure', planet: 'ember', x, y, item })

function apply(s: GameState, cmd: Command): GameState {
  const out = applyCommand(s, defs, cmd)
  if (!out.result.ok) throw new Error(`rejected ${cmd.type}: ${out.result.reason}`)
  return out.state
}
const build = (cmds: Command[]): GameState => cmds.reduce(apply, createGame(defs, 'burrow'))

const at = (s: GameState, x: number, y: number): Building => s.planets.ember.buildings.find((b) => b.x === x && b.y === y) as Building

/** The tile of the other end of the tunnel whose end is at (x, y), or null. */
function partnerAt(s: GameState, x: number, y: number): string | null {
  const b = at(s, x, y)
  if (!isBurrowEnd(b)) throw new Error('not a burrow end')
  const t = burrowPartner(s.planets.ember, b, 4)
  return t === null ? null : `${t.x},${t.y}`
}

/** Items on the grid plus stock, for one item. */
function total(s: GameState, item: string): number {
  let n = s.planets.ember.stock[item] ?? 0
  for (const b of s.planets.ember.buildings) {
    if ('slots' in b) n += b.slots.filter((i) => i?.type === item).length
    if ('buf' in b && b.buf?.type === item) n += 1
  }
  return n
}

const STEP: Record<Dir, [number, number]> = { 0: [0, -1], 1: [1, 0], 2: [0, 1], 3: [-1, 0] }
/** The tile `d` steps from (5, 5) toward `dir`. */
const off = (dir: Dir, d: number): [number, number] => [5 + STEP[dir][0] * d, 5 + STEP[dir][1] * d]

describe('burrow pairing', () => {
  it.each([N, E, S, W])('pairs up to four hidden tiles, not five (facing %i)', (dir) => {
    for (const d of [1, 5]) {
      const [x, y] = off(dir, d)
      const s = build([put('burrow', 5, 5, dir), put('burrowExit', x, y, dir)])
      expect(partnerAt(s, 5, 5)).toBe(`${x},${y}`)
      expect(partnerAt(s, x, y)).toBe('5,5')
    }
    const [x, y] = off(dir, 6)
    if (x < 0 || y < 0) return
    const far = build([put('burrow', 5, 5, dir), put('burrowExit', x, y, dir)])
    expect(partnerAt(far, 5, 5)).toBeNull()
    expect(partnerAt(far, x, y)).toBeNull()
  })

  it('an exit behind the mouth, or facing another way, does not pair', () => {
    expect(partnerAt(build([put('burrow', 5, 5), put('burrowExit', 3, 5)]), 5, 5)).toBeNull()
    expect(partnerAt(build([put('burrow', 5, 5), put('burrowExit', 7, 5, W)]), 5, 5)).toBeNull()
  })

  it('the nearest same-facing end decides: a second mouth takes the exit', () => {
    const s = build([put('burrow', 2, 5), put('burrow', 3, 5), put('burrowExit', 5, 5), put('burrowExit', 6, 5)])
    expect(partnerAt(s, 2, 5)).toBeNull()
    expect(partnerAt(s, 3, 5)).toBe('5,5')
    expect(partnerAt(s, 5, 5)).toBe('3,5')
    expect(partnerAt(s, 6, 5)).toBeNull()
  })

  it('tunnels cross: ends of another facing are passed over', () => {
    const s = build([put('burrow', 3, 5), put('burrowExit', 7, 5), put('burrow', 5, 4, S), put('burrowExit', 5, 6, S), put('burrow', 4, 5, S)])
    expect(partnerAt(s, 3, 5)).toBe('7,5')
    expect(partnerAt(s, 5, 4)).toBe('5,6')
  })
})

describe('burrow items', () => {
  it('a mouth takes from behind only and an exit takes nothing', () => {
    const s = build([put('burrow', 5, 5), put('burrowExit', 7, 5)])
    const item = { id: 900, type: 'ore' }
    for (const from of [N, E, S]) expect(tryInsert(s, defs, s.planets.ember, at(s, 5, 5), item, from)).toBe(false)
    for (const from of [N, E, S, W]) expect(tryInsert(s, defs, s.planets.ember, at(s, 7, 5), item, from)).toBe(false)
    expect(tryInsert(s, defs, s.planets.ember, at(s, 5, 5), item, W)).toBe(true)
  })

  /** Dispenser at (0, 5), `line` from (1, 5), an intake at (10, 5). */
  const LINE = (line: Command[]): GameState =>
    build([put('dispenser', 0, 5), dispense(0, 5, 'ore'), ...line, put('intake', 10, 5)])
  const belts = (from: number, to: number): Command[] => Array.from({ length: to - from + 1 }, (_, i) => put('belt', from + i, 5))

  it('delivers at the rate of a belt, and loses nothing', () => {
    const straight = LINE(belts(1, 9))
    const tunnel = LINE([...belts(1, 2), put('burrow', 3, 5), put('burrowExit', 8, 5), ...belts(9, 9)])
    const intakeAfter = (s: GameState): number => {
      let n = 0
      let cur = runTicks(s, defs, 300)
      for (let i = 0; i < 600; i += 1) {
        cur = runTicks(cur, defs, 1)
        n += cur.events.filter((e) => e.type === 'intake').length
      }
      return n
    }
    expect(intakeAfter(tunnel)).toBe(intakeAfter(straight))
    expect(total(runTicks(tunnel, defs, 900), 'ore')).toBe(1000)
  })

  it('an unpaired mouth holds its items and stalls; removing or turning it returns them', () => {
    let s = runTicks(LINE([...belts(1, 2), put('burrow', 3, 5)]), defs, 120)
    const mouth = at(s, 3, 5)
    expect(mouth.status).toBe('blocked')
    expect('slots' in mouth && mouth.slots.filter((i) => i !== null).length).toBe(2)
    expect(total(s, 'ore')).toBe(1000)
    const removed = apply(s, { type: 'remove', planet: 'ember', x: 3, y: 5 })
    expect(removed.planets.ember.stock.ore).toBe((s.planets.ember.stock.ore ?? 0) + 2)
    s = apply(s, { type: 'rotate', planet: 'ember', x: 3, y: 5 })
    expect(total(s, 'ore')).toBe(1000)
    const turned = at(s, 3, 5)
    expect('slots' in turned && turned.slots).toEqual([null, null])
  })

  it('a merger takes the exit in turn with its other side', () => {
    const s = build([
      put('dispenser', 0, 5),
      dispense(0, 5, 'ore'),
      put('burrow', 1, 5),
      put('burrowExit', 3, 5),
      put('dispenser', 4, 4, S),
      dispense(4, 4, 'coal'),
      put('merger', 4, 5),
      put('intake', 5, 5),
    ])
    let cur = runTicks(s, defs, 300)
    const got: Record<string, number> = { ore: 0, coal: 0 }
    for (let i = 0; i < 600; i += 1) {
      cur = runTicks(cur, defs, 1)
      for (const e of cur.events) if (e.type === 'intake') got[e.item] = (got[e.item] ?? 0) + 1
    }
    expect(got.ore).toBeGreaterThan(80)
    expect(Math.abs((got.ore ?? 0) - (got.coal ?? 0))).toBeLessThanOrEqual(2)
  })
})

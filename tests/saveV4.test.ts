// Save v3 -> v4 (three planets) against the real content. The fixtures in tests/fixtures are saves written by the
// last v3 build (commit bb775dd): a fresh game, and floor-bot runs just after tier 1, mid tier 2 and after tier 2.
// Checked: each one loads, names only known ids, keeps playing and round-trips; the migrated Rime is the one
// `createGame` builds (apart from ids and slots); bad input is refused.

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DEFS } from '../src/content/index.ts'
import { parseSave, serialize } from '../src/persist/save.ts'
import { createGame } from '../src/sim/game.ts'
import { stateHash } from '../src/sim/hash.ts'
import { runTicks } from '../src/sim/tick.ts'
import type { GameState, PlanetState } from '../src/sim/types.ts'

const DIR = join(dirname(resolve(fileURLToPath(import.meta.url))), 'fixtures')
const FIXTURES: [name: string, tier: number, slots: number][] = [
  ['fresh', 1, 6],
  ['tier1-done', 2, 8],
  ['mid-tier2', 2, 8],
  ['tier2-done', 3, 8],
]

const read = (name: string): string => readFileSync(join(DIR, `${name}.v3.json`), 'utf8')

function load(text: string): GameState {
  const r = parseSave(text)
  if (!r.ok) throw new Error(r.reason)
  return r.state
}

/** Rime without the trap's id and the slot count, which depend on the save. */
function shape(p: PlanetState): unknown {
  return { ...p, slots: 0, tiles: p.tiles.map((t) => (t === null ? null : 0)), buildings: p.buildings.map((b) => ({ ...b, id: 0 })) }
}

describe('real v3 saves', () => {
  for (const [name, tier, slots] of FIXTURES) {
    it(`${name} migrates to the current version, round-trips and keeps playing`, () => {
      const old = JSON.parse(read(name)).state
      const s = load(read(name))
      expect(old.version).toBe(3)
      expect(s.version).toBe(5)
      expect(s.tribute).toEqual(old.tribute)
      expect(s.tribute.tier).toBe(tier)
      expect(s.ship.route).toBe('short')
      expect(s.ship.manifest.ember).toEqual(old.ship.manifest.ember)
      expect(s.ship.manifest.mire).toEqual(old.ship.manifest.mire)
      expect(s.ship.manifest.rime).toEqual(DEFS.tuning.ship.defaultManifest.rime)
      expect(s.planets.ember.stock).toEqual(old.planets.ember.stock)
      expect(s.planets.rime.slots).toBe(slots)
      expect(s.nextId).toBe(old.nextId + 1)
      expect(s.planets.rime.buildings.map((b) => b.id)).toEqual([old.nextId])
      expect(shape(s.planets.rime)).toEqual(shape(createGame(DEFS, 'x').planets.rime))
      const intakes = [...s.planets.ember.buildings, ...s.planets.mire.buildings].filter((b) => b.kind === 'intake')
      for (const b of intakes) expect(b.kind === 'intake' && b.limit).toBe(null)
      for (const p of Object.values(s.planets)) for (const d of p.deposits) expect(DEFS.items[d.item]).toBeDefined()
      expect(stateHash(load(serialize(s)))).toBe(stateHash(s))
      const later = runTicks(s, DEFS, 6000)
      expect(later.tick).toBe(s.tick + 6000)
      expect(load(serialize(later)).tick).toBe(later.tick)
      expect(later.planets.rime.unlocked).toBe(false)
    })
  }

  it('chains from v2 and v1 on a real save', () => {
    const env = JSON.parse(read('fresh'))
    const s = env.state
    s.version = 2
    s.tribute = { tier: 1, offered: 0, offeredTotal: 0 }
    s.flags = { landedOnMire: false, tier1Complete: false, endSeen: false }
    const v2 = load(JSON.stringify({ ...env, version: 2 }))
    expect(stateHash(v2)).toBe(stateHash(load(read('fresh'))))
    s.version = 1
    for (const p of Object.values(s.planets) as Record<string, unknown>[]) p.traps = []
    const v1 = load(JSON.stringify({ ...env, version: 1 }))
    expect(v1.version).toBe(5)
    expect(v1.planets.rime.buildings).toHaveLength(1)
  })

  it('refuses a v3 save that already holds v4 fields, and bad v4 values', () => {
    const bad = (name: string, edit: (s: Record<string, any>) => void): boolean => {
      const env = JSON.parse(name === 'v4' ? serialize(load(read('mid-tier2'))) : read('mid-tier2'))
      edit(env.state)
      return parseSave(JSON.stringify(env)).ok
    }
    const intake = (s: Record<string, any>) => s.planets.ember.buildings.find((b: { kind: string }) => b.kind === 'intake')
    expect(bad('v3', (s) => (s.ship.route = 'long'))).toBe(false)
    expect(bad('v3', (s) => (s.ship.manifest.rime = {}))).toBe(false)
    expect(bad('v3', (s) => (intake(s).limit = 5))).toBe(false)
    expect(bad('v3', (s) => delete s.planets.mire)).toBe(false)
    expect(bad('v4', () => {})).toBe(true)
    for (const limit of [1, 9999, null]) expect(bad('v4', (s) => (intake(s).limit = limit))).toBe(true)
    for (const limit of [0, 10000, 1.5, 'x']) expect(bad('v4', (s) => (intake(s).limit = limit))).toBe(false)
    expect(bad('v4', (s) => delete intake(s).limit)).toBe(false)
    expect(bad('v4', (s) => (s.ship.at = 'toRime'))).toBe(true)
    expect(bad('v4', (s) => (s.ship.route = 'round'))).toBe(false)
    expect(bad('v4', (s) => delete s.planets.rime)).toBe(false)
  })
})

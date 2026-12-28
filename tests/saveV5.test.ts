// Save v4 -> v5 (made and used counters) against the real content. The fixtures in tests/fixtures are saves written by
// the last v4 build (commit 27b8170): a fresh game, mid tier 2, and two bot factories mid tier 3 with cargo in the hold.
// Checked: each one loads, keeps playing and round-trips; the counters rebuilt from its stock-only flow samples carry
// the same net flow; and the first offline catch-up after upgrading gives what the v4 build gave.

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DEFS } from '../src/content/index.ts'
import { parseSave, serialize } from '../src/persist/save.ts'
import { SHIELD_UNITS_PER_POINT } from '../src/sim/constants.ts'
import { stateHash } from '../src/sim/hash.ts'
import { applyOffline } from '../src/sim/offline.ts'
import { runTicks } from '../src/sim/tick.ts'
import type { GameState } from '../src/sim/types.ts'
import { PLANET_IDS } from '../src/sim/types.ts'

const DIR = join(dirname(resolve(fileURLToPath(import.meta.url))), 'fixtures')
const EIGHT_HOURS = 8 * 36_000

/** `today`: what the v4 build's 8 h catch-up offered and stopped on for the same file. */
const FIXTURES = [
  { name: 'fresh', offered: {}, ranOut: null },
  { name: 'mid-tier2', offered: {}, ranOut: null },
  { name: 'mid-tier3', offered: { censer: 18, reliquary: 4 }, ranOut: { planet: 'ember', item: 'cloth', ticks: 8590 } },
  { name: 'mid-tier3-casual', offered: { reliquary: 61 }, ranOut: { planet: 'ember', item: 'shroud', ticks: 28500 } },
]

const read = (name: string): string => readFileSync(join(DIR, `${name}.v4.json`), 'utf8')

function load(text: string): GameState {
  const r = parseSave(text)
  if (!r.ok) throw new Error(r.reason)
  return r.state
}

describe('real v4 saves', () => {
  for (const { name, offered, ranOut } of FIXTURES) {
    it(`${name} migrates, round-trips and keeps playing`, () => {
      const old = JSON.parse(read(name)).state
      const s = load(read(name))
      expect(old.version).toBe(4)
      expect(s.version).toBe(5)
      expect(s.tribute).toEqual(old.tribute)
      expect(s.ship).toEqual(old.ship)
      for (const id of PLANET_IDS) {
        const p = s.planets[id]
        expect(p.stock).toEqual(old.planets[id].stock)
        const first = p.flow[0]
        const last = p.flow[p.flow.length - 1]
        if (first === undefined || last === undefined) continue
        expect(p.made).toEqual(last.made)
        expect(p.used).toEqual(last.used)
        for (const item of DEFS.itemOrder) {
          const net = (last.made[item] ?? 0) - (first.made[item] ?? 0) - (last.used[item] ?? 0) + (first.used[item] ?? 0)
          expect(net).toBe((last.stock[item] ?? 0) - (first.stock[item] ?? 0))
        }
      }
      expect(stateHash(load(serialize(s)))).toBe(stateHash(s))
      const later = runTicks(s, DEFS, 6600)
      expect(load(serialize(later)).tick).toBe(s.tick + 6600)
    })

    it(`${name} catches up after upgrading as the v4 build did`, () => {
      const { state, report } = applyOffline(load(read(name)), DEFS, EIGHT_HOURS)
      expect(report.offered).toEqual(offered)
      expect(report.ranOut).toEqual(ranOut)
      expect(parseSave(serialize(state)).ok).toBe(true)
    })
  }

  // Every automatic stock change is counted: with no commands (and no Assessors' cut), stock plus hold over all
  // planets moves by exactly made - used.
  it.each(['mid-tier2', 'mid-tier3', 'mid-tier3-casual'])('%s: the counters account for every stock change', (name) => {
    const before = load(read(name))
    const after = runTicks(before, DEFS, 18_000)
    expect(after.shield.units).toBeGreaterThan(25 * SHIELD_UNITS_PER_POINT)
    const total = (s: GameState, item: string): number =>
      PLANET_IDS.reduce((n, id) => n + (s.planets[id].stock[item] ?? 0), s.ship.cargo[item] ?? 0)
    const counted = (s: GameState, item: string): number =>
      PLANET_IDS.reduce((n, id) => n + (s.planets[id].made[item] ?? 0) - (s.planets[id].used[item] ?? 0), 0)
    for (const item of DEFS.itemOrder) expect([item, total(after, item) - total(before, item)]).toEqual([item, counted(after, item) - counted(before, item)])
  })

  it('refuses a v4 save that already holds v5 fields, and bad v5 counters', () => {
    const bad = (version: 4 | 5, edit: (s: Record<string, any>) => void): boolean => {
      const env = JSON.parse(version === 5 ? serialize(load(read('mid-tier3'))) : read('mid-tier3'))
      edit(env.state)
      return parseSave(JSON.stringify(env)).ok
    }
    expect(bad(4, (s) => (s.planets.ember.made = {}))).toBe(false)
    expect(bad(4, (s) => (s.planets.ember.flow[0].used = {}))).toBe(false)
    expect(bad(4, (s) => delete s.planets.ember.flow[0].stock)).toBe(false)
    expect(bad(5, () => {})).toBe(true)
    expect(bad(5, (s) => delete s.planets.ember.used)).toBe(false)
    expect(bad(5, (s) => delete s.planets.ember.flow[0].made)).toBe(false)
    expect(bad(5, (s) => (s.planets.ember.made.coal = -1))).toBe(false)
  })
})

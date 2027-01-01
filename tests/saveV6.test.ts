// Save v5 -> v6 (the Burrow) against the real content. The fixtures are saves written by the last v5 build
// (commit d202163): the four v4 fixtures, each played 6600 ticks on. Checked: each loads unchanged apart from the
// version, round-trips, keeps playing and catches up offline as the v5 build did; Burrow ends round-trip.

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DEFS } from '../src/content/index.ts'
import { LAYOUTS, LAYOUT_SETUP } from '../src/content/layouts.ts'
import { parseSave, serialize } from '../src/persist/save.ts'
import { createGame } from '../src/sim/game.ts'
import { stateHash } from '../src/sim/hash.ts'
import { applyLayout } from '../src/sim/layout.ts'
import { applyOffline } from '../src/sim/offline.ts'
import { runTicks } from '../src/sim/tick.ts'
import type { GameState } from '../src/sim/types.ts'

const DIR = join(dirname(resolve(fileURLToPath(import.meta.url))), 'fixtures')
const EIGHT_HOURS = 8 * 36_000

/** What the v5 build's 8 h catch-up offered and stopped on for the same file. */
const FIXTURES = [
  { name: 'fresh', offered: {}, ranOut: null },
  { name: 'mid-tier2', offered: {}, ranOut: null },
  { name: 'mid-tier3', offered: { reliquary: 8 }, ranOut: { planet: 'ember', item: 'cloth', ticks: 2903 } },
  { name: 'mid-tier3-casual', offered: {}, ranOut: { planet: 'ember', item: 'cloth', ticks: 0 } },
]

const read = (name: string): string => readFileSync(join(DIR, `${name}.v5.json`), 'utf8')

function load(text: string): GameState {
  const r = parseSave(text)
  if (!r.ok) throw new Error(r.reason)
  return r.state
}

describe('real v5 saves', () => {
  for (const { name, offered, ranOut } of FIXTURES) {
    it(`${name} migrates, round-trips and catches up as the v5 build did`, () => {
      const old = JSON.parse(read(name)).state
      const s = load(read(name))
      expect(old.version).toBe(5)
      expect(s).toEqual({ ...old, version: 6 })
      expect(stateHash(load(serialize(s)))).toBe(stateHash(s))
      expect(load(serialize(runTicks(s, DEFS, 6600))).tick).toBe(s.tick + 6600)
      const { report } = applyOffline(s, DEFS, EIGHT_HOURS)
      expect(report.offered).toEqual(offered)
      expect(report.ranOut).toEqual(ranOut)
    })
  }

  it('refuses a v5 save that already holds a Burrow, and a Burrow end with bad slots', () => {
    const built = applyLayout(createGame(DEFS, 'b'), DEFS, LAYOUTS.burrowDemo ?? [], LAYOUT_SETUP.burrowDemo).state
    const text = serialize(runTicks(built, DEFS, 200))
    expect(parseSave(text).ok).toBe(true)
    const edited = (edit: (env: Record<string, any>) => void): boolean => {
      const env = JSON.parse(text)
      edit(env)
      return parseSave(JSON.stringify(env)).ok
    }
    expect(edited((e) => (e.version = e.state.version = 5))).toBe(false)
    const end = (e: Record<string, any>) => e.state.planets.ember.buildings.find((b: { kind: string }) => b.kind === 'burrowExit')
    expect(edited((e) => end(e).slots.pop())).toBe(false)
    expect(edited((e) => delete end(e).stalled)).toBe(false)
  })
})

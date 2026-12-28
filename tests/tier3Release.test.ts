// Tier 3 release (rime-tier-3 plan, P3-7): a real save that finished tier 2 opens on the third account without
// anything changing under the player, and can be played to tier 3 by commands alone (the scripted player).

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DEFS } from '../src/content/index.ts'
import { runPlayer } from '../src/harness/player.ts'
import { parseSave } from '../src/persist/save.ts'
import { applyCommand } from '../src/sim/commands.ts'
import { SHIELD_UNITS_PER_POINT } from '../src/sim/constants.ts'
import { shieldDrainPerTick, tierProgress } from '../src/sim/shield.ts'
import { runTicks } from '../src/sim/tick.ts'
import type { Command, GameState } from '../src/sim/types.ts'

const FIXTURE = join(dirname(resolve(fileURLToPath(import.meta.url))), 'fixtures', 'tier2-done.v3.json')

function load(): GameState {
  const r = parseSave(readFileSync(FIXTURE, 'utf8'))
  if (!r.ok) throw new Error(r.reason)
  return r.state
}

const run = (s: GameState, cmd: Command): GameState => {
  const out = applyCommand(s, DEFS, cmd)
  expect(out.result).toEqual({ ok: true })
  return out.state
}

const perMinute = (s: GameState): number => (shieldDrainPerTick(s, DEFS) * 600) / SHIELD_UNITS_PER_POINT

describe('a save that finished tier 2', () => {
  it('opens at 0 / 30 reliquaries with the drain still 1.5/min, and nothing grows by itself', () => {
    const s = load()
    expect(tierProgress(s, DEFS)).toEqual({ good: 'reliquary', offered: 0, needed: 30 })
    expect(perMinute(s)).toBe(1.5)
    const later = runTicks(s, DEFS, 12000)
    expect(later.tribute.tier).toBe(3)
    expect(later.tribute.given.reliquary).toBeUndefined()
    expect(later.planets.rime.unlocked).toBe(false)
    expect(later.creatures).toHaveLength(s.creatures.length)
    for (const id of ['ember', 'mire', 'rime'] as const) {
      expect(later.planets[id].slots).toBe(s.planets[id].slots)
      expect(later.planets[id].size).toEqual(s.planets[id].size)
      expect(later.planets[id].buildings).toHaveLength(s.planets[id].buildings.length)
    }
    expect(perMinute(later)).toBe(1.5)
  })

  it('does not soft-lock when Rime is reached with no spore bait aboard: the next loop brings it', () => {
    let s = run(load(), { type: 'setRoute', route: 'long' })
    s = runTicks(s, DEFS, 6000)
    expect(s.planets.rime.unlocked).toBe(true)
    expect(perMinute(s)).toBe(2)
    expect(s.planets.rime.stock.spores ?? 0).toBe(0)
    s = run(s, { type: 'setManifest', from: 'mire', item: 'resin', qty: 0 })
    s = run(s, { type: 'setManifest', from: 'mire', item: 'spores', qty: 5 })
    s.planets.mire.stock.spores = 20
    s.planets.ember.stock.fuel = 30
    s = runTicks(s, DEFS, 12000)
    expect(s.planets.rime.stock.spores ?? 0).toBeGreaterThanOrEqual(DEFS.tuning.trap.baitCost)
  })

  it('plays on to tier 3 by commands, from full Ember pens', () => {
    const start = load()
    expect(start.planets.ember.slots).toBe(10)
    expect(start.creatures.filter((c) => c.planet === 'ember')).toHaveLength(10)
    const r = runPlayer(DEFS, { seed: 'tier2-save', minutes: 300, until: 'tier3', start })
    expect(r.stalled).toBeNull()
    expect(r.completed).toBe(true)
    expect(r.rejected).toEqual([])
    expect(r.reliquaries).toBeGreaterThanOrEqual(30)
  }, 120_000)
})

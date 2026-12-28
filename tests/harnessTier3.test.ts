// Harness tier 3 (rime-tier-3 plan, P3-5): the upgrade gate and cost, x2.0 output and 6 input batches, the
// feed tube, the second output, refund and undo, the save round trip and the receipt reward. It spans sim,
// content, save and UI, so it lives in tests/. Tribute tiers 1 to 3 cannot buy it.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../src/content/index.ts'
import { parseSave, serialize } from '../src/persist/save.ts'
import { applyCommand } from '../src/sim/commands.ts'
import { FEED_UNITS_PER_ITEM } from '../src/sim/constants.ts'
import { workPct } from '../src/sim/creatures.ts'
import { createGame } from '../src/sim/game.ts'
import { stateHash } from '../src/sim/hash.ts'
import { acceptHarness, stepHarness } from '../src/sim/harness.ts'
import type { Building, Command, GameState, HarnessTier } from '../src/sim/types.ts'
import { applyGroup, inverseOf } from '../src/ui/undo.ts'

type Harness = Extract<Building, { kind: 'harness' }>

/** The tribute tier once tier 3 has been paid. */
const TIER3_DONE = 4

const at = { planet: 'ember' as const, x: 1, y: 2 }
const upgrade: Command = { type: 'upgradeHarness', ...at }
const max = DEFS.tuning.hunger.feedMaxUnits

const run = (s: GameState, cmd: Command): GameState => {
  const out = applyCommand(s, DEFS, cmd)
  expect(out.result).toEqual({ ok: true })
  return out.state
}

const reason = (s: GameState, cmd: Command): string | null => {
  const out = applyCommand(s, DEFS, cmd)
  return out.result.ok ? null : out.result.reason
}

const harness = (s: GameState): Harness => s.planets.ember.buildings.find((b) => b.x === at.x && b.y === at.y) as Harness

/** An empty harness on a coal seam, with everything both upgrades cost, at the given tribute tier. */
function game(tribute: number = TIER3_DONE): GameState {
  const s = createGame(DEFS, 'tier3')
  s.flags.tier1Complete = tribute > 1
  s.tribute.tier = tribute
  s.essence = 20
  s.planets.ember.stock = { coal: 10, ore: 6, ingot: 8, cloth: 4, censer: 4 }
  return run(s, { type: 'place', kind: 'harness', dir: 1, ...at })
}

const upgraded = (tier: HarnessTier): GameState => {
  let s = game()
  for (let t = 1; t < tier; t += 1) s = run(s, upgrade)
  return s
}

/** A coal mole rigged into the harness with the given feed. */
function rigged(tier: HarnessTier, feed: number): GameState {
  const s = upgraded(tier)
  s.creatures.push({ id: s.nextId, species: 'mole', planet: 'ember', speed: 2, yield: 0, appetite: 5, feed, rig: harness(s).id, dropProgress: 0, dropIndex: 0 })
  harness(s).creatureId = s.nextId
  s.nextId += 1
  return s
}

const step = (s: GameState): void => stepHarness(s, DEFS, s.planets.ember, harness(s), new Set())
const feedOf = (s: GameState): number => s.creatures.find((c) => c.id === harness(s).creatureId)!.feed

describe('harness tier 3 gate', () => {
  it('is out of reach at tribute tiers 1 to 3, as before', () => {
    for (const tribute of [2, 3]) {
      const s = run(game(tribute), upgrade)
      expect(reason(s, upgrade)).toBe('already tier 2')
    }
    expect(reason(game(1), upgrade)).toBe('tier 1 not complete')
  })

  it('charges 4 censers and 10 essence once tribute tier 3 is complete', () => {
    const two = upgraded(2)
    const three = run(two, upgrade)
    expect(harness(three).tier).toBe(3)
    expect([three.essence, three.planets.ember.stock.censer]).toEqual([two.essence - 10, 0])
    expect(reason(three, upgrade)).toBe('already tier 3')
  })

  it('names what is missing', () => {
    const s = upgraded(2)
    s.planets.ember.stock.censer = 1
    expect(reason(s, upgrade)).toBe('need 4 censer')
    s.planets.ember.stock.censer = 4
    s.essence = 9
    expect(reason(s, upgrade)).toBe('need 10 essence')
  })
})

describe('harness tier 3 effects', () => {
  it('feed tube leaves a waiting trap its bait while the creature is fed, and takes it once dormant', () => {
    const bait = DEFS.tuning.trap.baitCost
    for (const [feed, left] of [[FEED_UNITS_PER_ITEM, bait], [0, bait - 1]] as const) {
      const s = rigged(3, feed)
      harness(s).output = []
      const trap = s.planets.ember.buildings.find((b) => b.kind === 'trap')!
      Object.assign(trap, { bait: 'coal', buffer: 0, armed: false })
      s.planets.ember.stock.coal = bait
      step(s)
      expect(s.planets.ember.stock.coal).toBe(left)
    }
  })

  it('works at x2.0 and holds 6 batches', () => {
    expect(workPct({ feed: max }, 3, false, DEFS) * 100).toBe(workPct({ feed: max }, 1, false, DEFS) * 200)
    expect(DEFS.tuning.harness.inputBatches).toEqual([2, 4, 6])
    const s = upgraded(3)
    s.creatures.push({ id: s.nextId, species: 'beetle', planet: 'ember', speed: 1, yield: 0, appetite: 5, feed: max, rig: harness(s).id, dropProgress: 0, dropIndex: 0 })
    const b = harness(s)
    b.creatureId = s.nextId
    b.recipe = 'smelt'
    let taken = 0
    while (acceptHarness(s, DEFS, b, { id: 500 + taken, type: 'ore' }, 3)) taken += 1
    expect(taken).toBe(6 * (DEFS.recipes.smelt!.inputs.ore ?? 0))
  })

  it('feed tube takes one diet item only while a whole item fits, and wakes a dormant creature', () => {
    const s = rigged(3, 0)
    harness(s).output = []
    const coal = s.planets.ember.stock.coal!
    step(s)
    expect([feedOf(s), s.planets.ember.stock.coal]).toEqual([FEED_UNITS_PER_ITEM, coal - 1])
    expect(harness(s).status).toBe('ok')

    const full = rigged(3, max - FEED_UNITS_PER_ITEM + 1)
    step(full)
    expect(full.planets.ember.stock.coal).toBe(coal)

    const dry = rigged(3, 0)
    dry.planets.ember.stock.coal = 0
    step(dry)
    expect([feedOf(dry), harness(dry).status]).toEqual([0, 'dormant'])
  })

  it('tier 2 has no feed tube', () => {
    const s = rigged(2, 0)
    const coal = s.planets.ember.stock.coal
    step(s)
    expect([feedOf(s), s.planets.ember.stock.coal]).toEqual([0, coal])
  })

  it('keeps the second output', () => {
    const rig = rigged(3, max)
    // Facing north, so the side nozzle points east onto open ground.
    harness(rig).dir = 0
    harness(rig).side2 = true
    harness(rig).rr = 1
    harness(rig).output = [{ id: 900, type: 'ore' }]
    const s = run(rig, { type: 'place', planet: 'ember', kind: 'intake', x: 2, y: 2, dir: 1 })
    const ore = s.planets.ember.stock.ore!
    step(s)
    expect([s.planets.ember.stock.ore, harness(s).output]).toEqual([ore + 1, []])
  })
})

describe('harness tier 3 removal, undo and save', () => {
  it('refunds both upgrades and undo buys them back', () => {
    const before = game()
    const three = upgraded(3)
    const inverse = inverseOf(three, { type: 'remove', ...at })
    const gone = run(three, { type: 'remove', ...at })
    const cost = DEFS.buildings.harness.cost.ember
    expect(gone.essence).toBe(before.essence)
    for (const item of ['ingot', 'cloth', 'censer']) expect(gone.planets.ember.stock[item]).toBe(before.planets.ember.stock[item])
    for (const [item, qty] of Object.entries(cost)) expect(gone.planets.ember.stock[item]).toBe((before.planets.ember.stock[item] ?? 0) + qty)
    const back = applyGroup(gone, DEFS, inverse ?? [])
    expect(back.ok).toBe(true)
    expect(harness(back.state).tier).toBe(3)
    expect([back.state.essence, back.state.planets.ember.stock]).toEqual([three.essence, three.planets.ember.stock])
  })

  it('round-trips through the save', () => {
    const s = upgraded(3)
    const r = parseSave(serialize(s))
    expect(r.ok).toBe(true)
    if (r.ok) expect(stateHash(r.state)).toBe(stateHash(s))
  })
})

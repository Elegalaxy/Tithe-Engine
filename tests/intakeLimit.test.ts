// Intake stock limit (rime-tier-3 plan, E2): refusal and resume, a limited Weave line that leaves the
// spores to Cure, and the reasons the Inspector shows. It spans sim, content, save and UI reasons, so it lives in tests/.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../src/content/index.ts'
import { parseSave, serialize } from '../src/persist/save.ts'
import { stateHash } from '../src/sim/hash.ts'
import { applyCommand } from '../src/sim/commands.ts'
import { acceptIntake } from '../src/sim/depot.ts'
import { createGame } from '../src/sim/game.ts'
import { applyLayout } from '../src/sim/layout.ts'
import { runTicks } from '../src/sim/tick.ts'
import type { Building, Command, GameState, PlanetId } from '../src/sim/types.ts'
import { buildingWhy, intakeItems } from '../src/ui/blockReason.ts'

type Intake = Extract<Building, { kind: 'intake' }>

const intakeAt = (s: GameState, planet: PlanetId, x: number, y: number): Intake =>
  s.planets[planet].buildings.find((b) => b.x === x && b.y === y) as Intake

function placed(limit: number | null): GameState {
  let s = createGame(DEFS, 'limit')
  const cmds: Command[] = [{ type: 'place', planet: 'ember', kind: 'intake', x: 5, y: 5, dir: 1 }]
  if (limit !== null) cmds.push({ type: 'configure', planet: 'ember', x: 5, y: 5, limit })
  for (const cmd of cmds) {
    const out = applyCommand(s, DEFS, cmd)
    expect(out.result).toEqual({ ok: true })
    s = out.state
  }
  return s
}

const push = (s: GameState, item: string): boolean =>
  acceptIntake(s, s.planets.ember, intakeAt(s, 'ember', 5, 5), { id: 999, type: item }, 3)

describe('acceptIntake with a limit', () => {
  it('refuses at the limit and resumes below it, per item', () => {
    const s = placed(3)
    s.planets.ember.stock.cloth = 2
    s.planets.ember.stock.coal = 0
    expect(push(s, 'cloth')).toBe(true)
    expect(push(s, 'cloth')).toBe(false)
    expect(s.planets.ember.stock.cloth).toBe(3)
    expect(intakeAt(s, 'ember', 5, 5).status).toBe('blocked')
    expect(push(s, 'coal')).toBe(true)
    s.planets.ember.stock.cloth = 2
    expect(push(s, 'cloth')).toBe(true)
  })

  it('takes everything with no limit', () => {
    const s = placed(null)
    s.planets.ember.stock.cloth = 100000
    expect(push(s, 'cloth')).toBe(true)
    expect(s.planets.ember.stock.cloth).toBe(100001)
  })
})

describe('configure limit', () => {
  it('rejects bad values and other buildings', () => {
    const s = placed(null)
    const reason = (cmd: Command): string | null => {
      const r = applyCommand(s, DEFS, cmd).result
      return r.ok ? null : r.reason
    }
    for (const limit of [0, -1, 1.5, 10000]) {
      expect(reason({ type: 'configure', planet: 'ember', x: 5, y: 5, limit })).toBe('invalid config')
    }
    const trap = s.planets.ember.buildings.find((b) => b.kind === 'trap')!
    expect(reason({ type: 'configure', planet: 'ember', x: trap.x, y: trap.y, limit: 5 })).toBe('wrong kind')
  })
})

describe('a limited Weave line', () => {
  /** Two dispenser -> moth -> intake lines on Mire: Weave at y 5, Cure at y 7. */
  function lines(): GameState {
    const base = createGame(DEFS, 'weave-cure')
    base.tribute.tier = 2
    base.planets.mire.unlocked = true
    const cmds: Command[] = []
    for (const y of [5, 7]) {
      cmds.push(
        { type: 'place', planet: 'mire', kind: 'dispenser', x: 5, y, dir: 1 },
        { type: 'configure', planet: 'mire', x: 5, y, item: 'spores' },
        { type: 'place', planet: 'mire', kind: 'harness', x: 6, y, dir: 1 },
        { type: 'place', planet: 'mire', kind: 'belt', x: 7, y, dir: 1 },
        { type: 'place', planet: 'mire', kind: 'intake', x: 8, y, dir: 1 },
      )
    }
    cmds.push({ type: 'configure', planet: 'mire', x: 8, y: 5, limit: 5 })
    const feed = DEFS.tuning.hunger.feedMaxUnits
    const moth = { species: 'moth', planet: 'mire' as const, speed: 3, yield: 0, appetite: 1, feed }
    const out = applyLayout(base, DEFS, cmds, {
      stock: { mire: { spores: 500, ingot: 100, ore: 100, cloth: 0 } },
      creatures: [
        { ...moth, rig: { x: 6, y: 5 } },
        { ...moth, rig: { x: 6, y: 7 } },
      ],
    })
    expect(out.rejected).toEqual([])
    let s = out.state
    for (const [y, recipe] of [[5, 'weave'], [7, 'cure']] as const) {
      const set = applyCommand(s, DEFS, { type: 'configure', planet: 'mire', x: 6, y, recipe })
      expect(set.result).toEqual({ ok: true })
      s = set.state
    }
    return s
  }

  it('stops at the limit while Cure keeps running on the same spores', () => {
    const full = runTicks(lines(), DEFS, 3000)
    expect(full.planets.mire.stock.cloth).toBe(5)
    const weave = full.planets.mire.buildings.find((b) => b.x === 6 && b.y === 5)!
    expect(weave.status).toBe('blocked')
    const later = runTicks(full, DEFS, 600)
    expect(later.planets.mire.stock.cloth).toBe(5)
    expect(later.planets.mire.stock.resin).toBeGreaterThan(full.planets.mire.stock.resin ?? 0)

    const belt = later.planets.mire.buildings.find((b) => b.x === 7 && b.y === 5)!
    const intake = intakeAt(later, 'mire', 8, 5)
    expect(intakeItems(later, DEFS, 'mire', intake)).toEqual(['cloth'])
    expect(buildingWhy(later, DEFS, 'mire', intake)).toBe('Stock limit reached: 5 cloth.')
    expect(buildingWhy(later, DEFS, 'mire', belt)).toBe('Stock limit reached: 5 cloth.')
    expect(buildingWhy(later, DEFS, 'mire', intakeAt(later, 'mire', 8, 7))).toBeNull()

    later.planets.mire.stock.cloth = 0
    expect(runTicks(later, DEFS, 600).planets.mire.stock.cloth).toBe(5)
  })
})

describe('saving a stock limit', () => {
  it('round-trips', () => {
    const s = placed(25)
    const r = parseSave(serialize(s))
    if (!r.ok) throw new Error(r.reason)
    expect(intakeAt(r.state, 'ember', 5, 5).limit).toBe(25)
    expect(stateHash(r.state)).toBe(stateHash(s))
  })
})

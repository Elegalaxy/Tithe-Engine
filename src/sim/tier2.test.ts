// Harness tier 2 tests (plan Step 14): upgradeHarness rules and costs, ~1.5x output, the second output
// nozzle (right side) alternating with the front by `rr`, fallback when one output is blocked.
// Sim tests may not import content, so this file builds a small Defs fixture.

import { describe, expect, it } from 'vitest'
import { applyCommand } from './commands.ts'
import { createGame } from './game.ts'
import { stateHash } from './hash.ts'
import { side2Dir, stepHarness } from './harness.ts'
import { applyLayout } from './layout.ts'
import { runTicks } from './tick.ts'
import type { BuildingKind, Command, Defs, Dir, GameState } from './types.ts'

const FREE = { ember: {}, mire: {}, rime: {} }
const KINDS: BuildingKind[] = ['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness']
const E: Dir = 1
const S: Dir = 2

const DEFS: Defs = {
  buildings: Object.fromEntries(KINDS.map((kind) => [kind, { kind, name: kind, cost: FREE }])) as Defs['buildings'],
  items: {
    coal: { id: 'coal', name: 'Coal' },
    ingot: { id: 'ingot', name: 'Ingot' },
    cloth: { id: 'cloth', name: 'Cloth' },
  },
  itemOrder: ['coal', 'ingot', 'cloth'],
  species: {
    mole: {
      id: 'mole', name: 'Mole', planet: 'ember', role: 'harvester', diet: 'coal', bait: 'coal',
      feedBaseTenths: 10, recipes: [], penDrops: ['coal'],
    },
  },
  recipes: {},
  harvestTicks: 60,
  planets: {
    ember: {
      id: 'ember', name: 'Ember', width: 12, height: 8, deposits: [{ x: 1, y: 2, item: 'coal' }],
      slots: 8, freeTraps: 0, startStock: {}, startsUnlocked: true,
    },
    rime: { id: 'rime', name: 'Rime', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false },
    mire: {
      id: 'mire', name: 'Mire', width: 12, height: 8, deposits: [],
      slots: 6, freeTraps: 0, startStock: {}, startsUnlocked: true,
    },
  },
  tuning: {
    hunger: {
      feedMaxUnits: 120000, wellFedAboveUnits: 60000, wellFedPct: 120, hungryPct: 50,
      cycleSpeedBase: 9, yieldBonusPctPerPoint: 5,
    },
    traits: { min: 1, max: 10, wildSpeed: [1, 4], wildYield: [1, 4], wildAppetite: [4, 7] },
    harness: {
      outputPct: [100, 150], inputBatches: [2, 4], harvesterOutputCap: 2,
      upgrades: [{ cost: { ingot: 8, cloth: 4 }, essence: 5, completedTier: 1 }],
    },
    logistics: { beltCapacity: 2, beltStepTicks: 3, dispenserIntervalTicks: 3 },
    ship: { defaultManifest: { ember: {}, mire: {}, rime: {} } },
    shield: { startPoints: 100, lockdownWorkPct: 50 },
  } as unknown as Defs['tuning'],
}

const put = (kind: BuildingKind, x: number, y: number, dir: Dir = E): Command => ({
  type: 'place', planet: 'ember', kind, x, y, dir,
})
const upgrade: Command = { type: 'upgradeHarness', planet: 'ember', x: 1, y: 2 }

/** Mole harness at (1,2) facing east on the coal seam, intake at (2,2); mole rigged and well fed. */
function line(extra: Command[] = []): GameState {
  const out = applyLayout(createGame(DEFS, 's'), DEFS, [put('harness', 1, 2), put('intake', 2, 2), ...extra], {
    stock: { ember: { ingot: 8, cloth: 4 } },
    creatures: [{ species: 'mole', planet: 'ember', speed: 1, yield: 0, appetite: 1, feed: 120000, rig: { x: 1, y: 2 } }],
  })
  expect(out.rejected).toEqual([])
  return out.state
}

function harnessOf(s: GameState) {
  const h = s.planets.ember.buildings.find((b) => b.kind === 'harness')
  if (h === undefined || h.kind !== 'harness') throw new Error('no harness')
  return h
}

function unlocked(s: GameState, essence = 5): GameState {
  const c = structuredClone(s)
  c.flags.tier1Complete = true
  c.essence = essence
  return c
}

describe('upgradeHarness', () => {
  it('is rejected before tier 1 is complete, with the state untouched', () => {
    const s = line()
    s.essence = 5
    const before = stateHash(s)
    const out = applyCommand(s, DEFS, upgrade)
    expect(out.result.ok).toBe(false)
    expect(out.result.ok === false && out.result.reason).toBe('tier 1 not complete')
    expect(out.state).toBe(s)
    expect(stateHash(out.state)).toBe(before)
  })

  it('pays items from the planet stock and essence, and sets tier 2', () => {
    const s = unlocked(line())
    const out = applyCommand(s, DEFS, upgrade)
    expect(out.result.ok).toBe(true)
    expect(harnessOf(out.state).tier).toBe(2)
    expect(out.state.planets.ember.stock.ingot).toBe(0)
    expect(out.state.planets.ember.stock.cloth).toBe(0)
    expect(out.state.essence).toBe(0)
    expect(harnessOf(s).tier).toBe(1)
  })

  it('rejects missing resources, a second upgrade, wrong kind and bad targets', () => {
    const noEssence = unlocked(line(), 4)
    expect(applyCommand(noEssence, DEFS, upgrade).result).toMatchObject({ ok: false, reason: 'need 5 essence' })
    const noCloth = unlocked(line())
    noCloth.planets.ember.stock.cloth = 3
    expect(applyCommand(noCloth, DEFS, upgrade).result).toMatchObject({ ok: false, reason: 'need 4 cloth' })
    const noIngot = unlocked(line())
    noIngot.planets.ember.stock.ingot = 7
    expect(applyCommand(noIngot, DEFS, upgrade).result).toMatchObject({ ok: false, reason: 'need 8 ingot' })
    const done = applyCommand(unlocked(line()), DEFS, upgrade).state
    done.essence = 5
    done.planets.ember.stock = { ingot: 8, cloth: 4 }
    expect(applyCommand(done, DEFS, upgrade).result).toMatchObject({ ok: false, reason: 'already tier 2' })
    const s = unlocked(line())
    expect(applyCommand(s, DEFS, { ...upgrade, x: 2 }).result).toMatchObject({ ok: false, reason: 'wrong kind' })
    expect(applyCommand(s, DEFS, { ...upgrade, x: 9 }).result).toMatchObject({ ok: false, reason: 'nothing there' })
    expect(applyCommand(s, DEFS, { ...upgrade, x: 99 }).result).toMatchObject({ ok: false, reason: 'out of bounds' })
    expect(applyCommand(s, DEFS, { ...upgrade, planet: 'moon' as never }).result.ok).toBe(false)
    s.planets.mire.unlocked = false
    expect(applyCommand(s, DEFS, { ...upgrade, planet: 'mire' }).result).toMatchObject({ ok: false, reason: 'planet locked' })
  })
})

describe('tier 2 output', () => {
  it('produces about 1.5x the output of tier 1 over 3000 ticks', () => {
    const t1 = runTicks(unlocked(line()), DEFS, 3000)
    const upgraded = applyCommand(unlocked(line()), DEFS, upgrade).state
    const t2 = runTicks(upgraded, DEFS, 3000)
    const n1 = t1.planets.ember.stock.coal ?? 0
    const n2 = t2.planets.ember.stock.coal ?? 0
    expect(n1).toBeGreaterThan(20)
    expect(n2 / n1).toBeGreaterThan(1.4)
    expect(n2 / n1).toBeLessThan(1.6)
  })
})

describe('second output nozzle', () => {
  it('is on the right-hand side of the harness', () => {
    expect(side2Dir(E)).toBe(S)
    expect(side2Dir(0)).toBe(E)
  })

  /** Harness at (1,2) facing east, tier 2, side2 on; front belt (2,2) east, side belt (1,3) south. */
  function nozzle(): GameState {
    const s = applyCommand(unlocked(line([put('belt', 1, 3, S)])), DEFS, upgrade).state
    const c = applyCommand(s, DEFS, { type: 'configure', planet: 'ember', x: 1, y: 2, side2: true }).state
    // The front is the intake from `line`; give the harness a stocked output to push.
    harnessOf(c).output = [1, 2, 3, 4, 5, 6].map((id) => ({ id: 100 + id, type: 'coal', made: true as const }))
    return c
  }

  it('alternates front and side 50/50 and falls back when one output refuses', () => {
    const s = nozzle()
    const h = harnessOf(s)
    const sideBelt = () => s.planets.ember.buildings.find((b) => b.kind === 'belt' && b.x === 1 && b.y === 3)
    const sideCount = () => {
      const b = sideBelt()
      return b !== undefined && b.kind === 'belt' ? b.slots.filter((x) => x !== null).length : -1
    }
    const planet = s.planets.ember
    const step = () => stepHarness(s, DEFS, planet, h, new Set<number>())
    const stock = () => planet.stock.coal ?? 0
    // rr 0: front (intake) first.
    step()
    expect([stock(), sideCount(), h.rr]).toEqual([1, 0, 1])
    step()
    expect([stock(), sideCount(), h.rr]).toEqual([1, 1, 0])
    step()
    expect([stock(), sideCount(), h.rr]).toEqual([2, 1, 1])
    // The side belt's entry slot is still occupied (belts do not advance here), so the side refuses and the front takes it.
    step()
    expect([stock(), sideCount(), h.rr]).toEqual([3, 1, 1])
    step()
    expect([stock(), sideCount(), h.rr]).toEqual([4, 1, 1])
  })

  it('uses the front only when side2 is off, and tier 1 ignores side2', () => {
    const s = nozzle()
    const planet = s.planets.ember
    const h = harnessOf(s)
    h.side2 = false
    for (let i = 0; i < 4; i += 1) stepHarness(s, DEFS, planet, h, new Set<number>())
    expect(planet.stock.coal).toBe(4)
    const t1 = nozzle()
    const h1 = harnessOf(t1)
    h1.tier = 1
    for (let i = 0; i < 4; i += 1) stepHarness(t1, DEFS, t1.planets.ember, h1, new Set<number>())
    expect(t1.planets.ember.stock.coal).toBe(4)
  })

  it('is deterministic', () => {
    expect(stateHash(runTicks(nozzle(), DEFS, 500))).toBe(stateHash(runTicks(nozzle(), DEFS, 500)))
  })
})

// Situational tips: each condition fires, stays quiet when false, a seen tip never returns, priority.
import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import type { GameState, PlanetState } from '../sim/types.ts'
import { situationalHint, tipsHolding } from './situational.ts'

function game(): GameState {
  return createGame(DEFS, 'sit')
}

function rigged(s: GameState, feed: number): void {
  s.creatures.push({ id: 1, species: 'mole', planet: 'ember', speed: 1, yield: 1, appetite: 1, feed, rig: 5, dropProgress: 0, dropIndex: 0 })
}

/** Replace the planet's trap buildings with the given ones (empty buffers) on the top row. */
function setTraps(p: PlanetState, traps: { bait: string | null; progress: number; armed: boolean }[]): void {
  p.buildings = p.buildings.filter((b) => b.kind !== 'trap')
  p.tiles = p.tiles.map((t) => (t !== null && p.buildings.some((b) => b.id === t) ? t : null))
  traps.forEach((t, i) => {
    const id = 900 + i
    p.buildings.push({ id, kind: 'trap', x: i, y: 0, dir: 1, status: 'idle', bait: t.bait, buffer: 0, progress: t.progress, armed: t.armed })
    p.tiles[i] = id
  })
}

function penFull(s: GameState): void {
  const p = s.planets.ember
  p.slots = 0
  setTraps(p, [{ bait: 'coal', progress: DEFS.tuning.trap.catchTicks, armed: true }])
}

function trapShort(s: GameState): void {
  const p = s.planets.ember
  s.milestones.firstCatch = 1 // past the bait step
  p.stock.coal = DEFS.tuning.trap.baitCost - 1
  setTraps(p, [{ bait: 'coal', progress: 0, armed: false }])
}

function noFuel(s: GameState): void {
  s.ship.repaired = true
  s.ship.at = 'ember'
  s.ship.timer = DEFS.tuning.ship.dockWaitTicks
  s.planets.ember.stock.fuel = 0
}

const ids = (s: GameState) => tipsHolding(s, DEFS).map((t) => t.id)

describe('situationalHint', () => {
  it('is quiet on a fresh game', () => {
    expect(situationalHint(game(), DEFS, [])).toBeNull()
  })

  it('dormant: a rigged creature with feed 0', () => {
    const s = game()
    rigged(s, 0)
    expect(situationalHint(s, DEFS, [])?.id).toBe('dormant')
    const fed = game()
    rigged(fed, 3)
    expect(ids(fed)).toEqual([])
    const penned = game()
    rigged(penned, 0)
    const c = penned.creatures[0]
    if (c !== undefined) c.rig = null
    expect(ids(penned)).toEqual([])
  })

  it('penFull: a trap holds a catch with no free slot', () => {
    const s = game()
    penFull(s)
    expect(situationalHint(s, DEFS, [])?.id).toBe('penFull')
    s.planets.ember.slots = 5
    expect(ids(s)).toEqual([])
  })

  it('trapEmpty: a trap with bait set, unarmed and below the bait cost', () => {
    const s = game()
    trapShort(s)
    const tip = situationalHint(s, DEFS, [])
    expect(tip?.id).toBe('trapEmpty')
    expect(tip?.text).toBe('Trap 1 is out of bait. Select it and press Load bait, or belt bait in.')
    const t = s.planets.ember.buildings.find((b) => b.kind === 'trap')
    if (t?.kind === 'trap') t.buffer = DEFS.tuning.trap.baitCost
    expect(ids(s)).toEqual([])
    if (t?.kind === 'trap') {
      t.buffer = 0
      t.armed = true
    }
    expect(ids(s)).toEqual([])
    setTraps(s.planets.ember, [{ bait: null, progress: 0, armed: false }])
    expect(ids(s)).toEqual([])
  })

  it('trapEmpty stays quiet during the bait step of the guided opening', () => {
    const s = game()
    s.planets.ember.buildings.forEach((b) => {
      if (b.kind === 'trap') b.bait = 'coal'
    })
    expect(ids(s)).toEqual([])
    s.milestones.firstCatch = 1
    expect(ids(s)).toEqual(['trapEmpty'])
  })

  it('a dismissed legacy trapBait counts as seen, and `hold` delays a tip', () => {
    const s = game()
    trapShort(s)
    expect(situationalHint(s, DEFS, ['trapBait'])).toBeNull()
    expect(situationalHint(s, DEFS, [], ['trapEmpty'])).toBeNull()
    expect(situationalHint(s, DEFS, [])?.id).toBe('trapEmpty')
  })

  it('shipFuel: repaired, docked at Ember, ready to leave, fuel short', () => {
    const s = game()
    noFuel(s)
    const tip = situationalHint(s, DEFS, [])
    expect(tip?.id).toBe('shipFuel')
    expect(tip?.text).toContain(`${DEFS.tuning.ship.fuelPerTrip} fuel`)
    s.planets.ember.stock.fuel = DEFS.tuning.ship.fuelPerTrip
    expect(ids(s)).toEqual([])
    const unrepaired = game()
    noFuel(unrepaired)
    unrepaired.ship.repaired = false
    expect(ids(unrepaired)).toEqual([])
  })

  it('a seen tip never returns, and the next holding tip shows instead', () => {
    const s = game()
    rigged(s, 0)
    noFuel(s)
    expect(ids(s)).toEqual(['dormant', 'shipFuel'])
    expect(situationalHint(s, DEFS, [])?.id).toBe('dormant')
    expect(situationalHint(s, DEFS, ['dormant'])?.id).toBe('shipFuel')
    expect(situationalHint(s, DEFS, ['dormant', 'shipFuel'])).toBeNull()
  })

  it('priority order: dormant, penFull, trapEmpty, shipFuel', () => {
    const s = game()
    noFuel(s)
    trapShort(s)
    rigged(s, 0)
    setTraps(s.planets.ember, [{ bait: 'coal', progress: 0, armed: false }, { bait: 'ore', progress: DEFS.tuning.trap.catchTicks, armed: true }])
    s.planets.ember.slots = 0
    expect(ids(s)).toEqual(['dormant', 'penFull', 'trapEmpty', 'shipFuel'])
  })
})

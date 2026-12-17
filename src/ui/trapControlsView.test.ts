// Trap Inspector view-model: Load bait reasons match the sim's own rejections, the plan says what a press
// moves, and the Remove refund line agrees with what the sim really returns.
import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import { applyCommand } from '../sim/commands.ts'
import type { Command, GameState, Trap } from '../sim/types.ts'
import { loadBaitPlan, loadBaitReason, trapHeldBait, trapRefundText } from './trapControlsView.ts'
import { reasonText } from './blockReason.ts'

const cap = DEFS.tuning.trap.bufferCap
const setup = (): { s: GameState; trap: Trap } => {
  const s = createGame(DEFS, 'tcv')
  return { s, trap: s.planets.ember.buildings.find((b): b is Trap => b.kind === 'trap') as Trap }
}
const load = (t: Trap): Command => ({ type: 'loadBait', planet: 'ember', x: t.x, y: t.y })

describe('loadBaitReason', () => {
  it('walks no bait, no stock, full, then null, each equal to the sim reject reason', () => {
    const { s, trap } = setup()
    const simReason = () => {
      const out = applyCommand(s, DEFS, load(trap)).result
      return out.ok ? null : reasonText(out.reason, DEFS)
    }
    expect(loadBaitReason(s, DEFS, 'ember', trap)).toBe('Pick a bait first')
    expect(simReason()).toBe('Pick a bait first')
    trap.bait = 'coal'
    s.planets.ember.stock.coal = 0
    expect(loadBaitReason(s, DEFS, 'ember', trap)).toBe('No coal in stock')
    expect(simReason()).toBe('No coal in stock')
    s.planets.ember.stock.coal = 4
    expect(loadBaitReason(s, DEFS, 'ember', trap)).toBeNull()
    expect(simReason()).toBeNull()
    trap.buffer = cap
    expect(loadBaitReason(s, DEFS, 'ember', trap)).toBe('Bait store is full')
    expect(simReason()).toBe('Bait store is full')
  })
})

describe('loadBaitPlan', () => {
  it('moves the smaller of room and stock, and agrees with the sim', () => {
    const { s, trap } = setup()
    expect(loadBaitPlan(s, DEFS, 'ember', trap)).toEqual({ take: 0, have: 0 })
    trap.bait = 'coal'
    trap.buffer = 2
    s.planets.ember.stock.coal = 3
    expect(loadBaitPlan(s, DEFS, 'ember', trap)).toEqual({ take: 3, have: 3 })
    s.planets.ember.stock.coal = 50
    const plan = loadBaitPlan(s, DEFS, 'ember', trap)
    expect(plan).toEqual({ take: cap - 2, have: 50 })
    const after = applyCommand(s, DEFS, load(trap)).state.planets.ember
    expect(50 - (after.stock.coal ?? 0)).toBe(plan.take)
  })
})

describe('trapRefundText', () => {
  it('free traps refund only the bait; bought ones also refund the ingots; matches a real removal', () => {
    const { s, trap } = setup()
    expect(trapRefundText(s, DEFS, 'ember', trap)).toBe('Refunds nothing')
    trap.bait = 'coal'
    trap.buffer = 4
    trap.armed = true
    expect(trapHeldBait(DEFS, trap)).toBe(4 + DEFS.tuning.trap.baitCost)
    expect(trapRefundText(s, DEFS, 'ember', trap)).toBe(`Refunds ${4 + DEFS.tuning.trap.baitCost} coal`)
    const before = s.planets.ember.stock.coal ?? 0
    const removed = applyCommand(s, DEFS, { type: 'remove', planet: 'ember', x: trap.x, y: trap.y }).state
    expect((removed.planets.ember.stock.coal ?? 0) - before).toBe(trapHeldBait(DEFS, trap))

    // A third trap is bought (above freeTraps): the ingot cost is refunded too.
    const g = createGame(DEFS, 'tcv2')
    g.planets.ember.stock.ingot = 20
    const placed = applyCommand(g, DEFS, { type: 'place', planet: 'ember', kind: 'trap', x: 6, y: 3, dir: 1 }).state
    const bought = placed.planets.ember.buildings.find((b): b is Trap => b.kind === 'trap' && b.x === 6 && b.y === 3) as Trap
    expect(trapRefundText(placed, DEFS, 'ember', bought)).toBe('Refunds 5 ingot')
    bought.bait = 'ore'
    bought.buffer = 2
    expect(trapRefundText(placed, DEFS, 'ember', bought)).toBe('Refunds 5 ingot and 2 ore')
    const ing = placed.planets.ember.stock.ingot ?? 0
    const gone = applyCommand(placed, DEFS, { type: 'remove', planet: 'ember', x: 6, y: 3 }).state
    expect((gone.planets.ember.stock.ingot ?? 0) - ing).toBe(5)
  })
})

// The Burrow against the real content (QoL plan B1): an Intake sees what comes through a tunnel (its stock
// limit and offline caps depend on that), the demo layout crosses two lines, and undo restores the hash.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../src/content/index.ts'
import { LAYOUTS, LAYOUT_SETUP } from '../src/content/layouts.ts'
import { parseSave, serialize } from '../src/persist/save.ts'
import { createGame } from '../src/sim/game.ts'
import { stateHash } from '../src/sim/hash.ts'
import { intakeCaps, intakeItems } from '../src/sim/intake.ts'
import { applyLayout } from '../src/sim/layout.ts'
import { runTicks } from '../src/sim/tick.ts'
import type { Building, Command, GameState } from '../src/sim/types.ts'
import { applyGroup, pushUndo, undoLast, EMPTY_HISTORY } from '../src/ui/undo.ts'

function demo(): GameState {
  const out = applyLayout(createGame(DEFS, 'burrow'), DEFS, LAYOUTS.burrowDemo ?? [], LAYOUT_SETUP.burrowDemo)
  expect(out.rejected).toEqual([])
  return out.state
}
const at = (s: GameState, x: number, y: number): Building => s.planets.ember.buildings.find((b) => b.x === x && b.y === y) as Building

describe('burrow with the real content', () => {
  it('the demo crosses two lines and each Intake gets only its own item', () => {
    const s = runTicks(demo(), DEFS, 600)
    expect(intakeItems(s, DEFS, 'ember', at(s, 10, 3))).toEqual(['coal'])
    expect(intakeItems(s, DEFS, 'ember', at(s, 5, 6))).toEqual(['ore'])
    expect(intakeItems(s, DEFS, 'ember', at(s, 6, 5))).toEqual(['ore'])
    for (const [x, y] of [[4, 3], [8, 3], [5, 1], [5, 5]] as const) expect(at(s, x, y).status).toBe('ok')
    expect(stateHash((parseSave(serialize(s)) as { state: GameState }).state)).toBe(stateHash(s))
  })

  it('a stock limit reaches through the tunnel', () => {
    let s = demo()
    const out = applyGroup(s, DEFS, [{ type: 'configure', planet: 'ember', x: 10, y: 3, limit: 7 }])
    expect(out.ok).toBe(true)
    s = out.state
    expect(intakeCaps(s, DEFS, 'ember').get('coal')).toBe(7)
  })

  it('undoing a placed pair restores the exact hash', () => {
    const before = createGame(DEFS, 'undo')
    const cmds: Command[] = [
      { type: 'place', planet: 'ember', kind: 'burrow', x: 3, y: 4, dir: 1 },
      { type: 'place', planet: 'ember', kind: 'burrowExit', x: 6, y: 4, dir: 1 },
    ]
    const placed = applyGroup(before, DEFS, cmds)
    expect(placed.ok).toBe(true)
    const history = pushUndo(EMPTY_HISTORY, {
      label: 'Place Burrow',
      forward: cmds,
      inverse: placed.ok ? placed.inverse : [],
      idBefore: before.nextId,
      idAfter: placed.state.nextId,
    })
    expect(stateHash(undoLast(placed.state, DEFS, history).state)).toBe(stateHash(before))
  })
})

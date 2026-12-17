// Palette cost line: traps read the sim's placeCost (free allowance, then the real price).

import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { applyCommand } from '../sim/commands.ts'
import { createGame } from '../sim/game.ts'
import { KIND_ICON, paletteCost, paletteKinds } from './palette.ts'

describe('paletteCost', () => {
  it('puts the trap ninth with its own icon', () => {
    expect(paletteKinds(DEFS)[8]).toBe('trap')
    expect(KIND_ICON.trap).toBe('trap')
  })

  it('charges the ingot price once the free traps are placed, with no free note', () => {
    const s = createGame(DEFS, 'palette')
    expect(paletteCost(s, DEFS, 'ember', 'trap')).toEqual({ cost: { ...DEFS.tuning.trap.extraTrapCost }, freeNote: null })
  })

  it('shows how many free traps are left while under the allowance', () => {
    const s = createGame(DEFS, 'palette')
    s.planets.mire.unlocked = true
    const mireTrap = s.planets.mire.buildings.find((b) => b.kind === 'trap')
    expect(mireTrap).toBeDefined()
    const removed = applyCommand(s, DEFS, { type: 'remove', planet: 'mire', x: mireTrap?.x ?? 0, y: mireTrap?.y ?? 0 })
    expect(paletteCost(removed.state, DEFS, 'mire', 'trap')).toEqual({ cost: {}, freeNote: '(1 of 1 left)' })
  })

  it('leaves other kinds at their content price', () => {
    const s = createGame(DEFS, 'palette')
    expect(paletteCost(s, DEFS, 'ember', 'harness')).toEqual({ cost: DEFS.buildings.harness.cost.ember, freeNote: null })
  })
})

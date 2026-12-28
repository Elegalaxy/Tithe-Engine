// Tier-2 goods stay off the UI item lists until the tribute tier unlocks them.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import { itemOrder } from './knownItems.ts'
import { manifestView } from './shipView.ts'

describe('itemOrder', () => {
  it('lists resin and censer only from tier 2, including the manifest "Add item"', () => {
    const s = createGame(DEFS, 'known')
    expect(itemOrder(s, DEFS)).toEqual(['coal', 'ore', 'spores', 'ingot', 'cloth', 'fuel', 'seal'])
    expect(manifestView(s, DEFS, 'mire').addable.map((a) => a.item)).not.toContain('resin')
    s.tribute.tier = 2
    expect(itemOrder(s, DEFS)).toEqual(['coal', 'ore', 'spores', 'ingot', 'cloth', 'resin', 'fuel', 'seal', 'censer'])
    expect(manifestView(s, DEFS, 'mire').addable.map((a) => a.item)).toContain('resin')
  })
})

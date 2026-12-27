import { describe, expect, it } from 'vitest'
import { createGame } from '../sim/game.ts'
import { ASSESSOR_LINES, linesReceived } from './assessors.ts'
import { DEFS } from './index.ts'

describe('linesReceived', () => {
  const at = (tier: number, censer: number) => {
    const s = createGame(DEFS, 'lines')
    s.tribute.tier = tier
    s.tribute.given = { seal: 40, censer }
    return linesReceived(s).map((l) => l.id)
  }

  it('has nothing before tier 1 is done', () => {
    expect(at(1, 0)).toEqual([])
  })

  it('adds a line at 0, 1, 10, 20 and 30 censers', () => {
    expect(at(2, 0)).toEqual(['opened'])
    expect(at(2, 1)).toEqual(['opened', 'smell'])
    expect(at(2, 9)).toHaveLength(2)
    expect(at(2, 10)).toHaveLength(3)
    expect(at(2, 20)).toHaveLength(4)
    expect(at(2, 29)).toHaveLength(4)
    expect(at(3, 30)).toEqual(ASSESSOR_LINES.map((l) => l.id))
  })
})

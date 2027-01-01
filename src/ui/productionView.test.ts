import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import type { FlowSample, GameState } from '../sim/types.ts'
import type { Problem } from './alerts.ts'
import { productionRows, rateText } from './productionView.ts'

const sample = (tick: number, coal: number): FlowSample => ({ tick, stock: {}, offered: {}, made: { coal }, used: { coal: coal / 2 } })

function game(tick: number, made: number, ...flow: FlowSample[]): GameState {
  const state = createGame(DEFS, 'rates')
  state.tick = tick
  state.planets.ember.made = { coal: made }
  state.planets.ember.used = { coal: 10 }
  state.planets.ember.flow = flow
  return state
}

const coal = (state: GameState, starved: Problem[] = []) => productionRows(state, DEFS, 'ember', starved).find((r) => r.item === 'coal')!

describe('productionRows', () => {
  it('measures from the oldest sample of the last 10 minutes', () => {
    // 1800 ticks are 3 minutes: (40 - 10) / 3 made, (10 - 5) / 3 used.
    const row = coal(game(2400, 40, sample(600, 10), sample(1200, 25)))
    expect(row.made).toBe(10)
    expect(row.used).toBeCloseTo(5 / 3)
    const old = coal(game(9000, 100, sample(600, 0), sample(3000, 40)))
    expect(old.made).toBe((100 - 40) / 10)
  })

  it('has no rate without a sample at least a minute old', () => {
    expect(coal(game(100, 5))).toMatchObject({ made: null, used: null })
    expect(coal(game(601, 5, sample(600, 4)))).toMatchObject({ made: null, used: null })
  })

  it('counts the harnesses on this planet starved of the item', () => {
    const starved: Problem[] = [
      { planet: 'ember', id: 1, kind: 'starved', missing: ['coal', 'ore'] },
      { planet: 'ember', id: 2, kind: 'blocked', missing: [] },
      { planet: 'mire', id: 3, kind: 'starved', missing: ['coal'] },
    ]
    expect(coal(game(100, 5), starved).waiting).toBe(1)
  })

  it('formats a rate', () => {
    expect([null, 0, 0.04, 2, 10.25].map(rateText)).toEqual(['—', '0', '0', '2.0', '10.3'])
  })
})

// Depot milestones (sim/depot.ts, tested here because sim tests may not import content): the first made ingot, fuel and
// Altar set passive milestones (once, with a `milestone` event). Unmade items (shipped, pen drops) never do.

import { describe, expect, it } from 'vitest'
import { DEFS } from './index.ts'
import { acceptAltar, acceptIntake } from '../sim/depot.ts'
import { createGame } from '../sim/game.ts'
import type { Building, GameState } from '../sim/types.ts'

function setup(): { s: GameState; intake: Extract<Building, { kind: 'intake' }>; altar: Extract<Building, { kind: 'altar' }> } {
  const s = createGame(DEFS, 'depot')
  const intake = { id: 900, kind: 'intake', x: 1, y: 1, dir: 0, status: 'idle' } as Extract<Building, { kind: 'intake' }>
  const altar = { id: 901, kind: 'altar', x: 3, y: 3, dir: 0, status: 'idle' } as Extract<Building, { kind: 'altar' }>
  return { s, intake, altar }
}

describe('first-made milestones', () => {
  it('marks firstIngot, firstFuel and firstCloth once, only for made items', () => {
    const { s, intake } = setup()
    const p = s.planets.ember
    s.tick = 10
    acceptIntake(s, p, intake, { id: 1, type: 'ingot' }, 2)
    expect(s.milestones.firstIngot).toBeUndefined()
    acceptIntake(s, p, intake, { id: 2, type: 'ingot', made: true }, 2)
    expect(s.milestones.firstIngot).toBe(10)
    s.tick = 20
    acceptIntake(s, p, intake, { id: 3, type: 'ingot', made: true }, 2)
    expect(s.milestones.firstIngot).toBe(10)
    acceptIntake(s, p, intake, { id: 4, type: 'fuel', made: true }, 2)
    acceptIntake(s, p, intake, { id: 5, type: 'cloth', made: true }, 2)
    expect(s.milestones.firstFuel).toBe(20)
    expect(s.milestones.firstCloth).toBe(20)
    expect(s.events.filter((e) => e.type === 'milestone' && e.id === 'firstIngot')).toHaveLength(1)
  })

  it('marks firstSeal when the Altar takes a made seal', () => {
    const { s, altar } = setup()
    s.tick = 30
    acceptAltar(s, DEFS, s.planets.ember, altar, { id: 1, type: 'seal' }, 2)
    expect(s.milestones.firstSeal).toBeUndefined()
    acceptAltar(s, DEFS, s.planets.ember, altar, { id: 2, type: 'seal', made: true }, 2)
    expect(s.milestones.firstSeal).toBe(30)
    expect(s.events.some((e) => e.type === 'milestone' && e.id === 'firstSeal')).toBe(true)
  })
})

import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import type { GameState, Trap } from '../sim/types.ts'
import { guideGhosts, spotlightTarget, spotTile } from './guide.ts'
import type { SpotTarget } from './guide.ts'
import { createUiStore } from './uiState.ts'
import type { SideTab, Tool } from './uiState.ts'

const game = (): GameState => createGame(DEFS, 'spot')
const creature = (rig: number | null) => ({ id: 1, species: 'mole', planet: 'ember', speed: 1, yield: 1, appetite: 1, feed: 1, rig, dropProgress: 0, dropIndex: 0 }) as never
const harnessB = (id: number, x: number, y: number, creatureId: number | null) =>
  ({ id, kind: 'harness', x, y, dir: 1, tier: 1, creatureId, recipe: null, input: {}, output: [], progress: 0, rr: 0, side2: false, status: 'idle' }) as never
const intakeB = { id: 9, kind: 'intake', x: 5, y: 2, dir: 1, status: 'idle' } as never
const spot = (s: GameState, sideTab: SideTab, tool: Tool = null, off = false, selectedId: number | null = null): SpotTarget | null =>
  spotlightTarget(s, { sideTab, tool, selectedId, activePlanet: 'ember' }, off)

/** State at the start of each chapter 1 step. */
function at(step: 'bait' | 'catch' | 'harness' | 'rig' | 'intake' | 'line'): GameState {
  const s = game()
  const i = ['bait', 'catch', 'harness', 'rig', 'intake', 'line'].indexOf(step)
  if (i >= 1) {
    const t = s.planets.ember.buildings[0] as Trap
    t.bait = 'coal'
    t.armed = true
  }
  if (i >= 2) s.milestones.firstCatch = 1
  if (i >= 2) s.creatures.push(creature(null))
  if (i >= 3) s.planets.ember.buildings.push(harnessB(5, 1, 2, null))
  if (i >= 4) s.creatures[0] = creature(5)
  if (i >= 5) s.planets.ember.buildings.push(intakeB)
  return s
}

describe('spotlightTarget', () => {
  it('bait: the trap tile, then the bait select, then Load bait once bait is set and nothing is loaded', () => {
    const s = at('bait')
    const trap = s.planets.ember.buildings[0] as Trap
    for (const t of ['build', 'pen', 'ship'] as const) expect(spot(s, t)).toBe('trap-tile')
    expect(spotTile(s, { sideTab: 'pen', tool: null, selectedId: null, activePlanet: 'ember', hintsOff: false })).toEqual({ x: trap.x, y: trap.y })
    expect(spot(s, 'pen', null, false, trap.id)).toBe('trap-bait')
    trap.bait = 'coal'
    expect(spot(s, 'build', null, false, trap.id)).toBe('trap-load')
    trap.buffer = 3
    expect(spot(s, 'build', null, false, trap.id)).toBeNull()
  })
  it('the tile ring is only for the bait step with no trap selected', () => {
    const ui = { sideTab: 'pen' as const, tool: null, selectedId: null, activePlanet: 'ember' as const, hintsOff: false }
    const s = at('bait')
    expect(spotTile(s, { ...ui, selectedId: s.planets.ember.buildings[0].id })).toBeNull()
    expect(spotTile(s, { ...ui, hintsOff: true })).toBeNull()
    expect(spotTile(at('harness'), ui)).toBeNull()
  })
  it('catch has nothing to press', () => {
    for (const t of ['build', 'pen'] as const) expect(spot(at('catch'), t)).toBeNull()
  })
  it('harness: Build tab, then the Harness palette button, then the tile alone once picked', () => {
    expect(spot(at('harness'), 'pen')).toBe('tab-build')
    expect(spot(at('harness'), 'build')).toBe('pal-harness')
    expect(spot(at('harness'), 'build', 'harness')).toBeNull()
  })
  it('rig: Pen tab, then the Rig button', () => {
    expect(spot(at('rig'), 'build')).toBe('tab-pen')
    expect(spot(at('rig'), 'pen')).toBe('rig-btn')
  })
  it('intake: Build tab, then the Intake palette button', () => {
    expect(spot(at('intake'), 'pen')).toBe('tab-build')
    expect(spot(at('intake'), 'build')).toBe('pal-intake')
    expect(spot(at('intake'), 'build', 'intake')).toBeNull()
  })
  it('line: Build tab, then the Belt palette button', () => {
    expect(spot(at('line'), 'stock')).toBe('tab-build')
    expect(spot(at('line'), 'build')).toBe('pal-belt')
    expect(spot(at('line'), 'build', 'belt')).toBeNull()
  })
  it('is off when hints are off, after chapter 1, and when everything is done', () => {
    expect(spot(at('bait'), 'build', null, true)).toBeNull()
    const s = at('line')
    s.milestones.firstLine = 5
    expect(spot(s, 'build')).toBeNull()
  })
})

describe('guideGhosts', () => {
  const ui = (hintsOff = false, activePlanet: 'ember' | 'mire' = 'ember') => ({ hintsOff, activePlanet })
  it('shows on harness, intake and line only, never on bait, catch or rig', () => {
    expect(guideGhosts(at('bait'), ui())).toEqual([])
    expect(guideGhosts(at('catch'), ui())).toEqual([])
    expect(guideGhosts(at('rig'), ui())).toEqual([])
    expect(guideGhosts(at('harness'), ui()).map((g) => g.kind)).toEqual(['harness', 'belt', 'belt', 'belt', 'intake'])
  })
  it('emphasises the tiles the step asks for', () => {
    const e = (s: GameState) => guideGhosts(s, ui()).filter((g) => g.emphasis).map((g) => g.kind)
    expect(e(at('harness'))).toEqual(['harness'])
    expect(e(at('intake'))).toEqual(['intake'])
    expect(e(at('line'))).toEqual(['belt', 'belt', 'belt'])
  })
  it('is empty with hints off, on Mire, and once the line is first done', () => {
    expect(guideGhosts(at('harness'), ui(true))).toEqual([])
    expect(guideGhosts(at('harness'), ui(false, 'mire'))).toEqual([])
    const s = at('line')
    s.milestones.firstLine = 5
    expect(guideGhosts(s, ui())).toEqual([])
  })
  it('uses the real UI store state shape', () => {
    expect(guideGhosts(at('harness'), createUiStore().get())).toHaveLength(5)
  })
})

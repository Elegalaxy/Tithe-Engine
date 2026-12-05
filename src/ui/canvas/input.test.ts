import { describe, expect, it } from 'vitest'
import { DEFS } from '../../content/index.ts'
import { createGame } from '../../sim/game.ts'
import type { GameState } from '../../sim/types.ts'
import { createUiStore } from '../uiState.ts'
import type { UiState } from '../uiState.ts'
import { computeOverlay, costText, lPath, planBeltDrag, tileAt } from './input.ts'

const game = (): GameState => createGame(DEFS, 'input-test')
const uiWith = (patch: Partial<UiState>): UiState => ({ ...createUiStore().get(), ...patch })

describe('tileAt', () => {
  it('maps pixels to tiles and rejects outside points', () => {
    expect(tileAt(0, 0, 32, 12, 8)).toEqual({ x: 0, y: 0 })
    expect(tileAt(33, 65, 32, 12, 8)).toEqual({ x: 1, y: 2 })
    expect(tileAt(12 * 32, 0, 32, 12, 8)).toBeNull()
    expect(tileAt(-1, 5, 32, 12, 8)).toBeNull()
    expect(tileAt(5, 5, 0, 12, 8)).toBeNull()
    expect(tileAt(Number.NaN, 5, 32, 12, 8)).toBeNull()
  })
})

describe('lPath', () => {
  it('goes horizontal first then vertical, in both directions', () => {
    expect(lPath({ x: 1, y: 1 }, { x: 3, y: 2 })).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 2 },
    ])
    expect(lPath({ x: 3, y: 3 }, { x: 3, y: 1 })).toEqual([
      { x: 3, y: 3 },
      { x: 3, y: 2 },
      { x: 3, y: 1 },
    ])
    expect(lPath({ x: 2, y: 2 }, { x: 2, y: 2 })).toEqual([{ x: 2, y: 2 }])
  })
})

describe('planBeltDrag', () => {
  it('faces each belt at the next, keeps the last facing, and is free', () => {
    const plan = planBeltDrag(game(), DEFS, 'ember', { x: 3, y: 3 }, { x: 5, y: 4 }, 1)
    expect(plan.reason).toBeNull()
    expect(plan.path.map((p) => p.dir)).toEqual([1, 1, 2, 2])
    expect(plan.place).toHaveLength(4)
    expect(costText(DEFS, plan.cost)).toBe('Free')
  })

  it('uses the fallback facing for a single tile', () => {
    const plan = planBeltDrag(game(), DEFS, 'ember', { x: 3, y: 3 }, { x: 3, y: 3 }, 3)
    expect(plan.path).toEqual([{ x: 3, y: 3, dir: 3, skipped: false }])
  })

  it('skips occupied tiles and rejects the whole drag over a deposit', () => {
    const s = game()
    s.planets.ember.tiles[3 * 12 + 4] = 99
    const skipped = planBeltDrag(s, DEFS, 'ember', { x: 3, y: 3 }, { x: 5, y: 3 }, 1)
    expect(skipped.skipped).toEqual([{ x: 4, y: 3 }])
    expect(skipped.place).toHaveLength(2)
    const dep = planBeltDrag(game(), DEFS, 'ember', { x: 1, y: 0 }, { x: 1, y: 2 }, 2)
    expect(dep.reason).toBe('deposit accepts only harness')
  })

  it('reports occupied when nothing can be placed', () => {
    const s = game()
    s.planets.ember.tiles[3 * 12 + 3] = 99
    expect(planBeltDrag(s, DEFS, 'ember', { x: 3, y: 3 }, { x: 3, y: 3 }, 1).reason).toBe('occupied')
  })
})

describe('computeOverlay', () => {
  it('shows an ok ghost with the cost and a bad ghost with the reason text', () => {
    const s = game()
    const ok = computeOverlay(s, DEFS, uiWith({ tool: 'harness', cursor: { x: 5, y: 5 } }))
    expect(ok.ghosts[0].status).toBe('ok')
    expect(ok.label?.text).toBe('✓ 6 ore, 4 coal')
    const bad = computeOverlay(s, DEFS, uiWith({ tool: 'belt', cursor: { x: 1, y: 1 } }))
    expect(bad.ghosts[0].status).toBe('bad')
    expect(bad.label?.text).toBe('✕ Deposits take only a harness')
    s.planets.ember.stock.ore = 1
    const poor = computeOverlay(s, DEFS, uiWith({ tool: 'harness', cursor: { x: 5, y: 5 } }))
    expect(poor.label?.text).toBe('✕ Needs 5 more ore')
  })

  it('shows the drag preview, the key cursor and no ghost in select mode', () => {
    const s = game()
    const drag = computeOverlay(s, DEFS, uiWith({ tool: 'belt', cursor: { x: 5, y: 3 }, drag: { from: { x: 3, y: 3 } } }))
    expect(drag.ghosts).toHaveLength(3)
    expect(drag.label?.text).toBe('✓ 3 belts · Free')
    const sel = computeOverlay(s, DEFS, uiWith({ cursor: { x: 2, y: 2 }, cursorFromKeys: true }))
    expect(sel.ghosts).toHaveLength(0)
    expect(sel.keyCursor).toEqual({ x: 2, y: 2 })
  })

  it('returns an empty overlay for a missing or out-of-bounds cursor', () => {
    expect(computeOverlay(game(), DEFS, uiWith({ tool: 'belt', cursor: null })).ghosts).toHaveLength(0)
    expect(computeOverlay(game(), DEFS, uiWith({ tool: 'belt', cursor: { x: 99, y: 0 } })).ghosts).toHaveLength(0)
  })
})

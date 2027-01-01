// The Burrow in the UI (QoL plan B2): dragging out a pair, placing single ends, "Build another", the reasons,
// the alert, the pairing line and which items show.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import { stateHash } from '../sim/hash.ts'
import type { Building, Dir } from '../sim/types.ts'
import { beginDrag, confirmAction, endDrag, handleHotkey, pickBuilding, placeAt, selectTool, undoAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { problemsNow } from './alerts.ts'
import { buildingWhy, reasonText } from './blockReason.ts'
import { computeOverlay, planBurrowDrag } from './canvas/input.ts'
import { createItemMotion } from './canvas/itemMotion.ts'
import { interpretKey } from './hotkeys.ts'
import { createStore } from './store.ts'
import { createUiStore } from './uiState.ts'

function make(): Ctx {
  const store = createStore(DEFS, createGame(DEFS, 'burrow'), { now: () => 0, setTimer: () => undefined })
  return { store, ui: createUiStore({ setTimer: () => 0 }) }
}

const buildings = (ctx: Ctx): Building[] => ctx.store.getState().planets.ember.buildings.filter((b) => b.kind !== 'trap')
const ends = (ctx: Ctx): string[] => buildings(ctx).map((b) => `${b.kind} ${b.x},${b.y} ${b.dir}`)
const at = (ctx: Ctx, x: number, y: number): Building => buildings(ctx).find((b) => b.x === x && b.y === y) as Building

function drag(ctx: Ctx, from: { x: number; y: number }, to: { x: number; y: number }): boolean {
  beginDrag(ctx, from)
  ctx.ui.setCursor(to, false)
  return endDrag(ctx)
}

describe('the Burrow tool', () => {
  it('is on key 0', () => {
    const ctx = make()
    const action = interpretKey({ key: '0', ctrlKey: false, metaKey: false, altKey: false })
    expect(action).not.toBeNull()
    if (action !== null) handleHotkey(ctx, action, true)
    expect(ctx.ui.get().tool).toBe('burrow')
  })

  it.each<[string, { x: number; y: number }, Dir]>([
    ['north', { x: 5, y: 1 }, 0],
    ['east', { x: 8, y: 4 }, 1],
    ['south', { x: 5, y: 7 }, 2],
    ['west', { x: 2, y: 4 }, 3],
  ])('drags a pair %s as one undo entry', (_name, to, dir) => {
    const ctx = make()
    selectTool(ctx, 'burrow')
    const before = stateHash(ctx.store.getState())
    expect(drag(ctx, { x: 5, y: 4 }, to)).toBe(true)
    expect(ends(ctx)).toEqual([`burrow 5,4 ${dir}`, `burrowExit ${to.x},${to.y} ${dir}`])
    expect(problemsNow(ctx.store.getState(), DEFS)).toEqual([])
    undoAction(ctx)
    expect(stateHash(ctx.store.getState())).toBe(before)
  })

  it('brings a slanted drag into line along the longer axis', () => {
    const plan = planBurrowDrag(make().store.getState(), DEFS, 'ember', { x: 4, y: 4 }, { x: 7, y: 5 })
    expect(plan?.end).toEqual({ x: 7, y: 4 })
    expect(plan?.hidden).toBe(2)
    expect(plan?.reason).toBeNull()
  })

  it('refuses a drag that is too long, blocked or interrupted, placing nothing', () => {
    const ctx = make()
    selectTool(ctx, 'burrow')
    expect(drag(ctx, { x: 4, y: 4 }, { x: 10, y: 4 })).toBe(false)
    expect(ctx.ui.get().toast?.text).toBe(reasonText('burrow too long', DEFS))
    // A deposit under the exit.
    expect(drag(ctx, { x: 4, y: 3 }, { x: 1, y: 3 })).toBe(false)
    expect(ends(ctx)).toEqual([])
    placeAt(ctx, { x: 6, y: 5 })
    expect(drag(ctx, { x: 4, y: 5 }, { x: 8, y: 5 })).toBe(false)
    expect(ctx.ui.get().toast?.text).toBe(reasonText('burrow interrupted', DEFS))
    expect(drag(ctx, { x: 6, y: 5 }, { x: 8, y: 5 })).toBe(false)
    expect(ends(ctx)).toEqual(['burrow 6,5 1'])
  })

  it('a tap or Enter places a mouth, then the exit ahead of it', () => {
    const ctx = make()
    selectTool(ctx, 'burrow')
    drag(ctx, { x: 4, y: 4 }, { x: 4, y: 4 })
    ctx.ui.setCursor({ x: 7, y: 4 }, true)
    const overlay = computeOverlay(ctx.store.getState(), DEFS, ctx.ui.get())
    expect(overlay.ghosts.map((g) => g.kind)).toEqual(['burrowExit'])
    expect(overlay.tunnels).toEqual([{ from: { x: 4, y: 4 }, to: { x: 7, y: 4 } }])
    confirmAction(ctx)
    expect(ends(ctx)).toEqual(['burrow 4,4 1', 'burrowExit 7,4 1'])
    // The mouth has its exit now, so the next one is a mouth again.
    placeAt(ctx, { x: 9, y: 4 })
    expect(at(ctx, 9, 4).kind).toBe('burrow')
  })

  it('Build another on an exit picks the Burrow tool', () => {
    const ctx = make()
    selectTool(ctx, 'burrow')
    drag(ctx, { x: 5, y: 7 }, { x: 5, y: 4 })
    selectTool(ctx, 'belt')
    expect(pickBuilding(ctx, at(ctx, 5, 4))).toBe(true)
    expect(ctx.ui.get().tool).toBe('burrow')
    expect(ctx.ui.get().dir).toBe(0)
  })
})

describe('what the player is told about a Burrow', () => {
  it('an end with no partner has a reason and an alert; a pair is joined by a line when selected', () => {
    const ctx = make()
    selectTool(ctx, 'burrow')
    placeAt(ctx, { x: 4, y: 4 })
    const mouth = at(ctx, 4, 4)
    expect(buildingWhy(ctx.store.getState(), DEFS, 'ember', mouth)).toBe('No exit: place a Burrow ahead of it, facing east, with at most 4 tiles between.')
    expect(problemsNow(ctx.store.getState(), DEFS)).toEqual([{ planet: 'ember', id: mouth.id, kind: 'unpaired', missing: [] }])
    placeAt(ctx, { x: 7, y: 4 })
    expect(buildingWhy(ctx.store.getState(), DEFS, 'ember', at(ctx, 4, 4))).toBeNull()
    expect(problemsNow(ctx.store.getState(), DEFS)).toEqual([])
    ctx.ui.set({ tool: null, selectedId: at(ctx, 7, 4).id })
    expect(computeOverlay(ctx.store.getState(), DEFS, ctx.ui.get()).tunnels).toEqual([{ from: { x: 4, y: 4 }, to: { x: 7, y: 4 } }])
  })

  it('shows items going into a mouth and out of an exit, not underground', () => {
    const ctx = make()
    selectTool(ctx, 'burrow')
    drag(ctx, { x: 4, y: 4 }, { x: 8, y: 4 })
    const planet = structuredClone(ctx.store.getState().planets.ember)
    let id = 100
    for (const b of planet.buildings) if (b.kind === 'burrow' || b.kind === 'burrowExit') b.slots = [{ id: id++, type: 'ore' }, { id: id++, type: 'ore' }]
    const shown = createItemMotion().update(planet, 16, 1, 3)
    expect(shown.map((i) => [i.pos.x, i.pos.y])).toEqual([
      [4.25, 4.5],
      [8.75, 4.5],
    ])
  })
})

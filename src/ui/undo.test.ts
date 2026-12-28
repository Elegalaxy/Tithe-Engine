// Undo / redo against the real sim: undoing a place or a drag restores the exact stateHash.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import { stateHash } from '../sim/hash.ts'
import { runTicks } from '../sim/tick.ts'
import type { Command } from '../sim/types.ts'
import { planBeltDrag } from './canvas/input.ts'
import { createStore } from './store.ts'
import { UNDO_LIMIT, inverseOf, isUndoable, pushUndo, EMPTY_HISTORY } from './undo.ts'

const make = () => createStore(DEFS, createGame(DEFS, 'undo-test'), { now: () => 0, setTimer: () => undefined })
const place = (kind: 'belt' | 'harness' | 'filter' | 'dispenser', x: number, y: number): Command => ({
  type: 'place',
  planet: 'ember',
  kind,
  x,
  y,
  dir: 1,
})

describe('undo of a placement', () => {
  it('restores the exact stateHash for a free building', () => {
    const store = make()
    const before = stateHash(store.getState())
    expect(store.dispatch(place('belt', 4, 4)).ok).toBe(true)
    expect(stateHash(store.getState())).not.toBe(before)
    expect(store.undo().ok).toBe(true)
    expect(stateHash(store.getState())).toBe(before)
  })

  it('restores stock and hash for a paid building (harness) and redo repeats it', () => {
    const store = make()
    const before = stateHash(store.getState())
    expect(store.dispatch(place('harness', 5, 5)).ok).toBe(true)
    const placed = stateHash(store.getState())
    expect(store.getState().planets.ember.stock.ore).toBe(0)
    expect(store.undo().ok).toBe(true)
    expect(stateHash(store.getState())).toBe(before)
    expect(store.getState().planets.ember.stock.ore).toBe(6)
    expect(store.redo().ok).toBe(true)
    expect(stateHash(store.getState())).toBe(placed)
  })
})

describe('undo of a belt drag', () => {
  it('is ONE entry and restores the exact stateHash; redo restores the dragged state', () => {
    const store = make()
    const before = stateHash(store.getState())
    const plan = planBeltDrag(store.getState(), DEFS, 'ember', { x: 3, y: 3 }, { x: 7, y: 5 }, 1)
    expect(plan.reason).toBeNull()
    expect(plan.place).toHaveLength(7)
    expect(store.dispatchGroup(plan.place, 'Place Belt ×7').ok).toBe(true)
    const dragged = stateHash(store.getState())
    expect(store.getSnapshot().undo.undoLabel).toBe('Place Belt ×7')
    expect(store.undo().ok).toBe(true)
    expect(stateHash(store.getState())).toBe(before)
    expect(store.undo().ok).toBe(false) // only one entry existed
    expect(store.redo().ok).toBe(true)
    expect(stateHash(store.getState())).toBe(dragged)
  })

  it('is all-or-nothing: a group with a rejected command leaves the state alone', () => {
    const store = make()
    const before = stateHash(store.getState())
    // (1,1) is a coal seam: only a harness fits there.
    const cmds = [place('belt', 4, 4), place('belt', 1, 1)]
    expect(store.dispatchGroup(cmds, 'bad').ok).toBe(false)
    expect(stateHash(store.getState())).toBe(before)
    expect(store.undo().ok).toBe(false)
  })
})

describe('undo of other build actions', () => {
  it('undoes remove (re-places with its settings), rotate and configure', () => {
    const store = make()
    store.dispatch(place('filter', 2, 6))
    store.dispatch({ type: 'configure', planet: 'ember', x: 2, y: 6, filterItem: 'coal' })
    const configured = stateHash(store.getState())
    store.dispatch({ type: 'rotate', planet: 'ember', x: 2, y: 6 })
    expect(store.undo().ok).toBe(true)
    expect(stateHash(store.getState())).toBe(configured)
    store.dispatch({ type: 'remove', planet: 'ember', x: 2, y: 6 })
    expect(store.undo().ok).toBe(true)
    const f = store.getState().planets.ember.buildings.find((b) => b.x === 2 && b.y === 6)
    expect(f?.kind === 'filter' ? f.filterItem : 'none').toBe('coal')
    expect(store.undo().ok).toBe(true) // configure back
    const f2 = store.getState().planets.ember.buildings.find((b) => b.x === 2 && b.y === 6)
    expect(f2?.kind === 'filter' ? f2.filterItem : 'none').toBeNull()
  })

  it('a new action clears redo, and rejected commands add nothing', () => {
    const store = make()
    store.dispatch(place('belt', 4, 4))
    store.undo()
    store.dispatch(place('belt', 5, 5))
    expect(store.redo().ok).toBe(false)
    const hist = store.dispatch(place('belt', 5, 5)) // occupied
    expect(hist.ok).toBe(false)
    store.undo()
    expect(store.getState().planets.ember.buildings.filter((b) => b.kind !== 'trap')).toHaveLength(0)
    expect(store.undo().ok).toBe(false)
  })

  it('stays safe across ticks: undo of a place after ticks removes it and refunds held items', () => {
    const store = make()
    store.dispatch(place('dispenser', 2, 4))
    store.dispatch({ type: 'configure', planet: 'ember', x: 2, y: 4, item: 'coal' })
    store.dispatch(place('belt', 3, 4))
    store.advance(20)
    const total = (s: ReturnType<typeof store.getState>) =>
      (s.planets.ember.stock.coal ?? 0) +
      s.planets.ember.buildings.flatMap((b) => (b.kind === 'belt' ? b.slots.filter((x) => x !== null) : [])).length
    expect(total(store.getState())).toBe(12)
    store.undo() // belt removed: its items return to stock
    expect(total(store.getState())).toBe(12)
  })

  it('removing a rigged harness has no inverse', () => {
    const store = make()
    store.dispatch(place('harness', 5, 5))
    const s = structuredClone(store.getState())
    expect(inverseOf(s, { type: 'remove', planet: 'ember', x: 5, y: 5 })).not.toBeNull()
    const h = s.planets.ember.buildings.find((b) => b.kind === 'harness')!
    if (h.kind === 'harness') h.creatureId = 7
    expect(inverseOf(s, { type: 'remove', planet: 'ember', x: 5, y: 5 })).toBeNull()
    expect(isUndoable({ type: 'rig', creatureId: 1, x: 0, y: 0 })).toBe(false)
  })
})

describe('history limits', () => {
  it('keeps at most UNDO_LIMIT entries', () => {
    let h = EMPTY_HISTORY
    for (let i = 0; i < UNDO_LIMIT + 5; i += 1) {
      h = pushUndo(h, { label: `e${i}`, forward: [], inverse: [], idBefore: 0, idAfter: 0 })
    }
    expect(h.undo).toHaveLength(UNDO_LIMIT)
    expect(h.undo[0].label).toBe('e5')
  })
  it('runTicks is untouched by history (store.advance equals runTicks)', () => {
    const store = make()
    store.advance(5)
    expect(stateHash(store.getState())).toBe(stateHash(runTicks(createGame(DEFS, 'undo-test'), DEFS, 5)))
  })
})

describe('undo with a trap building', () => {
  it('undoing a remove re-places the trap with its bait; undoing a bait change restores it', () => {
    const store = make()
    const at = { planet: 'ember' as const, x: 2, y: 0 }
    expect(store.dispatch({ type: 'configure', ...at, bait: 'coal' }).ok).toBe(true)
    expect(store.dispatch({ type: 'configure', ...at, bait: 'ore' }).ok).toBe(true)
    expect(store.undo().ok).toBe(true)
    const trap = () => store.getState().planets.ember.buildings.find((b) => b.kind === 'trap' && b.x === 2 && b.y === 0)
    const baitOf = () => {
      const t = trap()
      return t?.kind === 'trap' ? t.bait : undefined
    }
    expect(baitOf()).toBe('coal')
    expect(store.dispatch({ type: 'remove', ...at }).ok).toBe(true)
    expect(trap()).toBeUndefined()
    expect(store.undo().ok).toBe(true)
    expect(baitOf()).toBe('coal')
  })
})

describe('undo of an Intake stock limit', () => {
  it('restores the previous limit, including none', () => {
    const store = make()
    const limitOf = () => {
      const b = store.getState().planets.ember.buildings.find((o) => o.x === 5 && o.y === 5)
      return b?.kind === 'intake' ? b.limit : undefined
    }
    const set = (limit: number | null) => store.dispatch({ type: 'configure', planet: 'ember', x: 5, y: 5, limit })
    expect(store.dispatch({ type: 'place', planet: 'ember', kind: 'intake', x: 5, y: 5, dir: 1 }).ok).toBe(true)
    expect(set(40).ok).toBe(true)
    expect(set(25).ok).toBe(true)
    expect(store.undo().ok).toBe(true)
    expect(limitOf()).toBe(40)
    expect(store.undo().ok).toBe(true)
    expect(limitOf()).toBeNull()
    expect(store.redo().ok).toBe(true)
    expect(limitOf()).toBe(40)
  })

  it('puts the limit back when a removed Intake is restored', () => {
    const store = make()
    store.dispatch({ type: 'place', planet: 'ember', kind: 'intake', x: 5, y: 5, dir: 1 })
    store.dispatch({ type: 'configure', planet: 'ember', x: 5, y: 5, limit: 12 })
    expect(store.dispatch({ type: 'remove', planet: 'ember', x: 5, y: 5 }).ok).toBe(true)
    expect(store.undo().ok).toBe(true)
    const b = store.getState().planets.ember.buildings.find((o) => o.x === 5 && o.y === 5)
    expect(b?.kind === 'intake' ? b.limit : undefined).toBe(12)
  })
})

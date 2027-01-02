// Trap actions (TB5): bait select and Load bait through the real store, with the sim's rejections toasted
// and undo of a bait change.
import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import { depositAt } from '../sim/grid.ts'
import type { Trap } from '../sim/types.ts'
import { confirmAction, endDrag, handleHotkey, hintAction, loadBaitAction, muteAlertAction, persistPrefs, pickAction, pickBuilding, placeAt, removeAt, selectAt, selectTool, setBaitAction, showBuildingAction, showTrapAction, undoAction, unmuteAlertAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { loadPrefs } from './prefs.ts'
import { createStore } from './store.ts'
import { createUiStore } from './uiState.ts'

function make(): { ctx: Ctx; trap: () => Trap; at: { x: number; y: number } } {
  const store = createStore(DEFS, createGame(DEFS, 'act'), { now: () => 0, setTimer: () => undefined })
  const ui = createUiStore({ setTimer: () => 0 })
  const first = store.getState().planets.ember.buildings.find((b) => b.kind === 'trap') as Trap
  const at = { x: first.x, y: first.y }
  const trap = (): Trap => store.getState().planets.ember.buildings.find((b) => b.kind === 'trap' && b.x === at.x && b.y === at.y) as Trap
  return { ctx: { store, ui }, trap, at }
}

describe('belt drag with a Burrow', () => {
  it('builds the pair and belts as one action that one Undo removes', () => {
    const { ctx } = make()
    const p = () => ctx.store.getState().planets.ember
    ctx.store.dispatch({ type: 'place', planet: 'ember', kind: 'intake', x: 5, y: 3, dir: 1 })
    const count = p().buildings.length
    ctx.ui.set({ tool: 'belt', drag: { from: { x: 3, y: 3 } }, cursor: { x: 7, y: 3 } })
    expect(endDrag(ctx)).toBe(true)
    expect(p().buildings.slice(count).map((b) => b.kind)).toEqual(['belt', 'burrow', 'burrowExit', 'belt'])
    expect(ctx.store.getSnapshot().undo.undoLabel).toBe('Place Belt ×2 + Burrow')
    undoAction(ctx)
    expect(p().buildings).toHaveLength(count)
  })
})

describe('alert mutes', () => {
  const memory = () => {
    const data = new Map<string, string>()
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
  }

  it('mutes and unmutes one problem kind', () => {
    const { ctx } = make()
    muteAlertAction(ctx, { planet: 'ember', id: 1, kind: 'blocked' })
    muteAlertAction(ctx, { planet: 'ember', id: 1, kind: 'blocked' })
    expect(ctx.ui.get().mutedAlerts).toEqual(['ember:1:blocked'])
    unmuteAlertAction(ctx, { planet: 'ember', id: 1, kind: 'blocked' })
    expect(ctx.ui.get().mutedAlerts).toEqual([])
  })

  it('leaves the stored mutes alone in a session that does not own them', () => {
    const { ctx } = make()
    const storage = memory()
    ctx.ui.set({ mutedAlerts: ['ember:1:blocked'] })
    persistPrefs(ctx.ui, storage)
    ctx.ui.set({ mutedAlerts: [], mutesPersist: false, itemMarks: false })
    persistPrefs(ctx.ui, storage)
    expect(loadPrefs(storage)).toMatchObject({ itemMarks: false, mutedAlerts: ['ember:1:blocked'] })
  })
})

describe('trap actions', () => {
  it('rejects Load bait with no bait, then sets bait and loads to the cap', () => {
    const { ctx, trap, at } = make()
    expect(loadBaitAction(ctx, at)).toBe(false)
    expect(ctx.ui.get().toast?.text).toBe('Pick a bait first')
    expect(setBaitAction(ctx, at, 'coal')).toBe(true)
    expect(trap().bait).toBe('coal')
    const stock = ctx.store.getState().planets.ember.stock.coal ?? 0
    expect(stock).toBeGreaterThan(0)
    expect(loadBaitAction(ctx, at)).toBe(true)
    const cap = DEFS.tuning.trap.bufferCap
    expect(trap().buffer).toBe(Math.min(cap, stock))
    expect(ctx.store.getState().planets.ember.stock.coal).toBe(stock - trap().buffer)
    expect(ctx.ui.get().toast?.text).toBe(`Bait loaded: +${trap().buffer}`)
  })

  it('rejects when the store is full and when stock is empty', () => {
    const { ctx, trap, at } = make()
    setBaitAction(ctx, at, 'coal')
    ctx.store.getState().planets.ember.stock.coal = 100
    expect(loadBaitAction(ctx, at)).toBe(true)
    expect(trap().buffer).toBe(DEFS.tuning.trap.bufferCap)
    expect(loadBaitAction(ctx, at)).toBe(false)
    expect(ctx.ui.get().toast?.text).toBe('Bait store is full')
    const second = make()
    setBaitAction(second.ctx, second.at, 'coal')
    second.ctx.store.getState().planets.ember.stock.coal = 0
    expect(loadBaitAction(second.ctx, second.at)).toBe(false)
    expect(second.ctx.ui.get().toast?.text).toBe('No coal in stock')
  })

  it('rejects bait the planet does not catch with, and undo of a bait change restores the old bait', () => {
    const { ctx, trap, at } = make()
    expect(setBaitAction(ctx, at, 'spores')).toBe(false)
    expect(setBaitAction(ctx, at, 'coal')).toBe(true)
    expect(setBaitAction(ctx, at, 'ore')).toBe(true)
    expect(ctx.store.undo().ok).toBe(true)
    expect(trap().bait).toBe('coal')
    expect(setBaitAction(ctx, at, null)).toBe(true)
    expect(trap().bait).toBeNull()
  })

  it('Show selects the trap, drops the tool and requests Inspector focus on each click', () => {
    const { ctx, trap } = make()
    ctx.ui.set({ tool: 'belt' })
    showTrapAction(ctx, trap().id)
    expect(ctx.ui.get()).toMatchObject({ selectedId: trap().id, inspectorRequest: { id: trap().id }, tool: null })
    const request = ctx.ui.get().inspectorRequest
    showTrapAction(ctx, trap().id)
    expect(ctx.ui.get().inspectorRequest).not.toBe(request)
  })

  it('the tutorial requests Inspector focus for the first trap', () => {
    const { ctx, trap } = make()
    hintAction(ctx, 'selectTrap', 'ember')
    expect(ctx.ui.get()).toMatchObject({ selectedId: trap().id, inspectorRequest: { id: trap().id } })
  })

  it('grid selection requests Inspector focus by pointer or keyboard, and deselection clears it', () => {
    const { ctx, trap, at } = make()
    selectAt(ctx, at)
    expect(ctx.ui.get()).toMatchObject({ selectedId: trap().id, inspectorRequest: { id: trap().id } })
    ctx.ui.setCursor(at, true)
    confirmAction(ctx)
    expect(ctx.ui.get()).toMatchObject({ selectedId: null, inspectorRequest: null })
    confirmAction(ctx)
    expect(ctx.ui.get()).toMatchObject({ selectedId: trap().id, inspectorRequest: { id: trap().id } })
  })
})

describe('Mire tutorial shortcut', () => {
  it('cannot leave Ember or break building before landing, but can switch after it', () => {
    const { ctx } = make()
    hintAction(ctx, 'switchPlanet', 'mire')
    expect(ctx.ui.get().activePlanet).toBe('ember')
    selectTool(ctx, 'belt')
    expect(placeAt(ctx, { x: 0, y: 1 })).toBe(true)
    ctx.store.getState().planets.mire.unlocked = true
    hintAction(ctx, 'switchPlanet', 'mire')
    expect(ctx.ui.get().activePlanet).toBe('mire')
  })
})

describe('first rig tutorial shortcut', () => {
  it('uses the coal harness by default and clears the active placement tool', () => {
    const { ctx } = make()
    ctx.store.getState().planets.ember.stock = { coal: 20, ore: 20 }
    selectTool(ctx, 'harness')
    expect(placeAt(ctx, { x: 0, y: 1 })).toBe(true)
    const current = ctx.store.getState().planets.ember
    const coal = current.deposits.find((d) => d.item === 'coal')!
    expect(placeAt(ctx, coal)).toBe(true)
    const built = ctx.store.getState().planets.ember.buildings
    const coalHarness = built.find((b) => b.x === coal.x && b.y === coal.y)!
    const otherHarness = built.find((b) => b.x === 0 && b.y === 1)!
    selectTool(ctx, null)
    selectAt(ctx, coalHarness)
    expect(ctx.ui.get().inspectorRequest?.id).toBe(coalHarness.id)
    hintAction(ctx, 'openRig', 'ember')
    expect(ctx.ui.get()).toMatchObject({ sideTab: 'pen', selectedId: coalHarness.id, inspectorRequest: null, tool: null })
    ctx.ui.set({ selectedId: null, tool: 'harness' })
    hintAction(ctx, 'openRig', 'ember')
    expect(ctx.ui.get()).toMatchObject({ sideTab: 'pen', selectedId: coalHarness.id, inspectorRequest: null, tool: null })
    ctx.ui.set({ selectedId: otherHarness.id })
    hintAction(ctx, 'openRig', 'ember')
    expect(ctx.ui.get().selectedId).toBe(otherHarness.id)
  })
})

describe('ore tutorial shortcuts', () => {
  it('uses the coal trap rather than a trap baited for beetles', () => {
    const { ctx, trap } = make()
    const traps = ctx.store.getState().planets.ember.buildings.filter((b) => b.kind === 'trap')
    trap().bait = 'ore'
    const coal = traps[1]
    ctx.ui.set({ tool: 'belt' })
    hintAction(ctx, 'selectMoleTrap', 'ember')
    expect(ctx.ui.get()).toMatchObject({ selectedId: coal.id, tool: null })
    coal.bait = 'coal'
    hintAction(ctx, 'selectMoleTrap', 'ember')
    expect(ctx.ui.get().selectedId).toBe(coal.id)
  })

  it('opens the Pen with the ore harness selected, ignoring the currently selected coal harness', () => {
    const { ctx } = make()
    const ember = ctx.store.getState().planets.ember
    ember.stock = { ...DEFS.buildings.harness!.cost.ember }
    const coal = ember.deposits.find((d) => d.item === 'coal')!
    const ore = ember.deposits.find((d) => d.item === 'ore')!
    selectTool(ctx, 'harness')
    expect(placeAt(ctx, coal)).toBe(true)
    ctx.store.getState().planets.ember.stock = { ...DEFS.buildings.harness!.cost.ember }
    expect(placeAt(ctx, ore)).toBe(true)
    const buildings = ctx.store.getState().planets.ember.buildings
    const coalHarness = buildings.find((b) => b.x === coal.x && b.y === coal.y)!
    const oreHarness = buildings.find((b) => b.x === ore.x && b.y === ore.y)!
    ctx.ui.set({ selectedId: coalHarness.id })
    hintAction(ctx, 'openOreRig', 'ember')
    expect(ctx.ui.get()).toMatchObject({ sideTab: 'pen', selectedId: oreHarness.id, inspectorRequest: null, tool: null })
  })
})

describe('removing a harness mid-batch', () => {
  it('asks for a second Remove, then removes', () => {
    const { ctx } = make()
    const s = ctx.store.getState()
    const id = s.nextId++
    s.planets.ember.buildings.push({ id, kind: 'harness', x: 2, y: 2, dir: 1, status: 'ok', tier: 1, creatureId: 900, recipe: 'smelt', input: {}, output: [], progress: 5, rr: 0, side2: false })
    s.planets.ember.tiles[2 * s.planets.ember.size.width + 2] = id
    s.creatures.push({ id: 900, species: 'beetle', planet: 'ember', speed: 3, yield: 2, appetite: 5, feed: 100, rig: id, dropProgress: 0, dropIndex: 0 })
    const there = (): boolean => ctx.store.getState().planets.ember.buildings.some((b) => b.id === id)
    expect(removeAt(ctx, { x: 2, y: 2 })).toBe(false)
    expect(there()).toBe(true)
    expect(ctx.ui.get().toast?.text).toContain('loses the batch in progress')
    expect(removeAt(ctx, { x: 2, y: 2 })).toBe(true)
    expect(there()).toBe(false)
  })
})

describe('build another', () => {
  function fresh(): Ctx {
    const store = createStore(DEFS, createGame(DEFS, 'pick'), { now: () => 0, setTimer: () => undefined })
    return { store, ui: createUiStore({ setTimer: () => 0 }) }
  }

  /** A bare tile and a north-facing belt placed on it. */
  function withBelt(): { ctx: Ctx; at: { x: number; y: number }; empty: { x: number; y: number } } {
    const ctx = fresh()
    const p = ctx.store.getState().planets.ember
    const free: { x: number; y: number }[] = []
    for (let y = 0; y < p.size.height && free.length < 2; y += 1) {
      for (let x = 0; x < p.size.width && free.length < 2; x += 1) {
        if (p.tiles[y * p.size.width + x] === null && depositAt(p, x, y) === null) free.push({ x, y })
      }
    }
    const [at, empty] = free
    expect(ctx.store.dispatch({ type: 'place', planet: 'ember', kind: 'belt', ...at, dir: 0 }).ok).toBe(true)
    return { ctx, at, empty }
  }

  it('copies the kind and facing of the building under the cursor, and stays on when repeated', () => {
    const { ctx, at } = withBelt()
    ctx.ui.setCursor(at, false)
    expect(handleHotkey(ctx, { type: 'pick' }, false)).toBe(true)
    expect(ctx.ui.get()).toMatchObject({ tool: 'belt', dir: 0, selectedId: null, sideTab: 'build' })
    pickAction(ctx)
    expect(ctx.ui.get().tool).toBe('belt')
  })

  it('falls back to the selected building when nothing is under the cursor', () => {
    const { ctx, at, empty } = withBelt()
    selectAt(ctx, at)
    ctx.ui.setCursor(empty, false)
    pickAction(ctx)
    expect(ctx.ui.get()).toMatchObject({ tool: 'belt', dir: 0, selectedId: null })
  })

  it('leaves the tool on an empty tile, and toasts when there is nothing to copy', () => {
    const { ctx, empty } = withBelt()
    ctx.ui.set({ tool: 'belt' })
    ctx.ui.setCursor(empty, false)
    pickAction(ctx)
    expect(ctx.ui.get().tool).toBeNull()
    expect(ctx.ui.get().toast).toBeNull()
    pickAction(ctx)
    expect(ctx.ui.get().toast?.text).toBe('Point at or select a building to copy')
  })

  it('shows the palette reason for an unaffordable kind and keeps the tool', () => {
    const { ctx, at } = withBelt()
    const belt = ctx.store.getState().planets.ember.buildings.find((b) => b.x === at.x && b.y === at.y)!
    const harness = { id: 999, x: 0, y: 0, dir: 2 as const, status: 'empty' as const, kind: 'harness' as const, tier: 1 as const, creatureId: null, recipe: null, input: {}, output: [], progress: 0, rr: 0 as const, side2: false }
    for (const item of Object.keys(ctx.store.getState().planets.ember.stock)) ctx.store.getState().planets.ember.stock[item] = 0
    expect(pickBuilding(ctx, harness)).toBe(false)
    expect(ctx.ui.get().tool).toBeNull()
    expect(ctx.ui.get().toast?.text).toMatch(/^Harness: Needs \d+ more /)
    expect(pickBuilding(ctx, belt)).toBe(true)
  })
})

describe('jump to a building', () => {
  it('switches planet, selects it and asks for the Inspector; ignores a locked planet', () => {
    const state = createGame(DEFS, 'jump')
    const store = createStore(DEFS, state, { now: () => 0, setTimer: () => undefined })
    const ctx: Ctx = { store, ui: createUiStore({ setTimer: () => 0 }) }
    const ember = store.getState().planets.ember.buildings[0]
    ctx.ui.set({ tool: 'belt' })
    store.getState().planets.mire.unlocked = true
    ctx.ui.setPlanet('mire')
    showBuildingAction(ctx, 'ember', ember.id)
    expect(ctx.ui.get()).toMatchObject({ activePlanet: 'ember', selectedId: ember.id, inspectorRequest: { id: ember.id }, tool: null })
    store.getState().planets.mire.unlocked = false
    showBuildingAction(ctx, 'mire', ember.id)
    expect(ctx.ui.get().activePlanet).toBe('ember')
  })
})

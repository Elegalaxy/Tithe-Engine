// Player actions shared by the mouse, touch and keyboard handlers (plan Step 18). Each one
// reads the stores, dispatches build commands and shows a toast: the sim's reject reason when
// it refuses, or short feedback (placed, removed, undone). No DOM in here, so it is tested with
// a plain game store and ui store.

import { burrowKindFor } from '../sim/burrow.ts'
import { buildingAt, depositAt, inBounds } from '../sim/grid.ts'
import type { Point } from '../sim/grid.ts'
import type { Building, BuildingKind, Command, CommandResult, Dir, ItemId, PlanetId, RecipeId } from '../sim/types.ts'
import { muteKey } from './alerts.ts'
import type { Mute } from './alerts.ts'
import { paletteReason, reasonText } from './blockReason.ts'
import { planBeltDrag, planBurrowDrag, stepTile } from './canvas/input.ts'
import { debugLog } from './debug.ts'
import type { HotkeyAction } from './hotkeys.ts'
import { paletteKinds } from './palette.ts'
import { lostBatch } from './penView.ts'
import { loadPrefs, savePrefs } from './prefs.ts'
import type { PrefsStorage } from './prefs.ts'
import type { GameStore } from './store.ts'
import { emptyOreHarness, oreMoleTrap } from './tutorial.ts'
import type { TutorialAction } from './tutorial.ts'
import type { UiStore } from './uiState.ts'

export type Ctx = { store: GameStore; ui: UiStore }

function planetOf(ctx: Ctx): PlanetId {
  return ctx.ui.get().activePlanet
}

function kindName(ctx: Ctx, kind: BuildingKind): string {
  return ctx.store.defs.buildings[kind]?.name ?? kind
}

/** Toast the rejection (if any) and return whether the command went through. */
export function report(ctx: Ctx, result: CommandResult): boolean {
  if (result.ok) return true
  ctx.ui.showToast(reasonText(result.reason, ctx.store.defs))
  return false
}

/** Pick a tool; picking the active one again goes back to select mode. A disabled one toasts why. */
export function selectTool(ctx: Ctx, tool: BuildingKind | null): void {
  const { ui, store } = ctx
  if (tool === ui.get().tool) {
    ui.set({ tool: null, drag: null })
    return
  }
  if (tool !== null) {
    const why = paletteReason(store.getState(), store.defs, planetOf(ctx), tool)
    if (why !== null) {
      ui.showToast(`${kindName(ctx, tool)}: ${why}`)
      return
    }
  }
  // A tool is picked from the Build tab (or its hotkey): show that tab so the palette is visible.
  ui.set({ tool, drag: null, selectedId: null, ...(tool === null ? {} : { sideTab: 'build' as const }) })
}

/**
 * "Build another": take the tool and facing of `b`. Settings (recipe, filter item) are not copied.
 * Unlike `selectTool` it never toggles off; an unaffordable kind toasts the palette reason.
 */
export function pickBuilding(ctx: Ctx, b: Building): boolean {
  const { ui, store } = ctx
  // An exit has no palette entry: the Burrow tool places both ends.
  const kind = b.kind === 'burrowExit' ? 'burrow' : b.kind
  const why = paletteReason(store.getState(), store.defs, planetOf(ctx), kind)
  if (why !== null) {
    ui.showToast(`${kindName(ctx, kind)}: ${why}`)
    return false
  }
  ui.set({ tool: kind, dir: b.dir, drag: null, selectedId: null, sideTab: 'build' })
  return true
}

/** Q: copy the building under the cursor, else the selected one. On an empty tile it leaves the tool. */
export function pickAction(ctx: Ctx): void {
  const { ui, store } = ctx
  const p = store.getState().planets[planetOf(ctx)]
  const { cursor, selectedId, tool } = ui.get()
  const id = (cursor === null ? null : buildingAt(p, cursor.x, cursor.y)) ?? selectedId
  const b = p.buildings.find((o) => o.id === id)
  if (b !== undefined) pickBuilding(ctx, b)
  else if (tool !== null && cursor !== null) ui.set({ tool: null, drag: null })
  else ui.showToast('Point at or select a building to copy')
}

export function placeAt(ctx: Ctx, at: Point): boolean {
  const { ui, store } = ctx
  const { tool, dir } = ui.get()
  if (tool === null) return false
  const planet = planetOf(ctx)
  // The Burrow tool places the exit when the tile is ahead of a mouth that is looking for one.
  const max = store.defs.tuning.logistics.burrowMaxHidden
  const kind = tool === 'burrow' ? burrowKindFor(store.getState().planets[planet], at.x, at.y, dir, max) : tool
  const ok = report(ctx, store.dispatch({ type: 'place', planet, kind, x: at.x, y: at.y, dir }))
  // Belts are laid in runs (the canvas is the feedback) and repeats of one message are noise.
  const text = `Placed ${kindName(ctx, kind)}`
  if (ok && tool !== 'belt' && ui.get().toast?.text !== text) ui.showToast(text, 'info')
  return ok
}

/**
 * Remove the building at `at`; clears the selection if it was selected. A harness in the middle of a batch needs a
 * second Remove (button, X or right click) within a few seconds, because the batch is lost.
 */
export function removeAt(ctx: Ctx, at: Point): boolean {
  const { ui, store } = ctx
  const planet = planetOf(ctx)
  const p = store.getState().planets[planet]
  const id = buildingAt(p, at.x, at.y)
  if (id === null) {
    ui.showToast(reasonText('nothing there', store.defs))
    return false
  }
  const building = p.buildings.find((b) => b.id === id)
  const kind = building?.kind
  if (building?.kind === 'harness' && ui.get().removeArmed !== id) {
    const creature = store.getState().creatures.find((c) => c.id === building.creatureId)
    const lost = creature === undefined ? null : lostBatch(store.defs, creature, building)
    if (lost !== null) {
      ui.armRemove(id)
      ui.showToast(`Removing now loses the batch in progress: ${lost}. Remove again to confirm.`)
      return false
    }
  }
  if (ui.get().removeArmed !== null) ui.set({ removeArmed: null })
  const ok = report(ctx, store.dispatch({ type: 'remove', planet, x: at.x, y: at.y }))
  if (ok) {
    if (ui.get().selectedId === id) ui.set({ selectedId: null })
    ui.showToast(`Removed ${kind === undefined ? 'building' : kindName(ctx, kind)}`, 'info')
  }
  return ok
}

export function selectAt(ctx: Ctx, at: Point): void {
  const id = buildingAt(ctx.store.getState().planets[planetOf(ctx)], at.x, at.y)
  const selectedId = id === ctx.ui.get().selectedId ? null : id
  ctx.ui.set({ selectedId, inspectorRequest: selectedId === null ? null : { id: selectedId } })
}

/** Click on a tile (not a belt drag): place with a tool, otherwise select. */
export function primaryAt(ctx: Ctx, at: Point): void {
  if (ctx.ui.get().tool === null) selectAt(ctx, at)
  else placeAt(ctx, at)
}

export function beginDrag(ctx: Ctx, from: Point): void {
  ctx.ui.set({ drag: { from } })
}

/** Commit a belt or Burrow drag as ONE action (one undo entry); all-or-nothing. */
export function endDrag(ctx: Ctx): boolean {
  const { ui, store } = ctx
  const drag = ui.get().drag
  const to = ui.get().cursor
  ui.set({ drag: null })
  if (drag === null || to === null) return false
  if (ui.get().tool === 'burrow') {
    const pair = planBurrowDrag(store.getState(), store.defs, planetOf(ctx), drag.from, to)
    // A tap places one end.
    if (pair === null) return placeAt(ctx, drag.from)
    if (pair.reason !== null) {
      ui.showToast(reasonText(pair.reason, store.defs))
      return false
    }
    return report(ctx, store.dispatchGroup(pair.place, 'Place Burrow'))
  }
  const plan = planBeltDrag(store.getState(), store.defs, planetOf(ctx), drag.from, to, ui.get().dir)
  if (plan.reason !== null) {
    ui.showToast(reasonText(plan.reason, store.defs))
    return false
  }
  const n = plan.place.filter((c) => c.kind === 'belt').length
  const belts = n === 0 ? null : n === 1 ? 'Belt' : `Belt ×${n}`
  const h = plan.hops.length
  const burrows = h === 0 ? null : h === 1 ? 'Burrow' : `Burrow ×${h}`
  const label = `Place ${[belts, burrows].filter((part) => part !== null).join(' + ')}`
  // No success toast for belts laid by drag: the belts appearing is the feedback.
  return report(ctx, store.dispatchGroup(plan.place, label))
}

/** The building R / X act on: the selection, else the one under the cursor. */
function targetBuilding(ctx: Ctx): { id: number; at: Point } | null {
  const p = ctx.store.getState().planets[planetOf(ctx)]
  const { selectedId, cursor } = ctx.ui.get()
  if (selectedId !== null) {
    const b = p.buildings.find((o) => o.id === selectedId)
    if (b !== undefined) return { id: b.id, at: { x: b.x, y: b.y } }
  }
  if (cursor !== null) {
    const id = buildingAt(p, cursor.x, cursor.y)
    const b = id === null ? undefined : p.buildings.find((o) => o.id === id)
    if (b !== undefined) return { id: b.id, at: { x: b.x, y: b.y } }
  }
  return null
}

/** Rotate the targeted building (used by the Inspector button). */
export function rotateBuilding(ctx: Ctx): void {
  const target = targetBuilding(ctx)
  if (target === null) {
    ctx.ui.showToast('Select a building to rotate')
    return
  }
  report(ctx, ctx.store.dispatch({ type: 'rotate', planet: planetOf(ctx), x: target.at.x, y: target.at.y }))
}

/** R: rotate the ghost while a tool is active, otherwise the targeted building. */
export function rotateAction(ctx: Ctx): void {
  const { ui } = ctx
  if (ui.get().tool !== null) ui.set({ dir: ((ui.get().dir + 1) % 4) as Dir })
  else rotateBuilding(ctx)
}

/** X / Delete: remove the selection, else the building under the cursor. */
export function removeAction(ctx: Ctx): void {
  const target = targetBuilding(ctx)
  if (target === null) {
    ctx.ui.showToast('Select a building to remove')
    return
  }
  removeAt(ctx, target.at)
}

export function undoAction(ctx: Ctx): void {
  const out = ctx.store.undo()
  if (out.ok) ctx.ui.showToast(`Undid: ${out.label}`, 'info')
  else if (out.reason === 'empty') ctx.ui.showToast('Nothing to undo')
  else ctx.ui.showToast(`Cannot undo ${out.label}: ${reasonText(out.reason, ctx.store.defs)}`)
}

export function redoAction(ctx: Ctx): void {
  const out = ctx.store.redo()
  if (out.ok) ctx.ui.showToast(`Redid: ${out.label}`, 'info')
  else if (out.reason === 'empty') ctx.ui.showToast('Nothing to redo')
  else ctx.ui.showToast(`Cannot redo ${out.label}: ${reasonText(out.reason, ctx.store.defs)}`)
}

/** Esc: cancel the drag, else leave the tool, else deselect. */
export function cancelAction(ctx: Ctx): void {
  const s = ctx.ui.get()
  if (s.drag !== null) ctx.ui.set({ drag: null })
  else if (s.tool !== null) ctx.ui.set({ tool: null })
  else ctx.ui.set({ selectedId: null })
}

export function moveCursor(ctx: Ctx, dx: number, dy: number): void {
  const p = ctx.store.getState().planets[planetOf(ctx)]
  const cur = ctx.ui.get().cursor ?? { x: Math.floor(p.size.width / 2) - dx, y: Math.floor(p.size.height / 2) - dy }
  const next = {
    x: Math.max(0, Math.min(p.size.width - 1, cur.x + dx)),
    y: Math.max(0, Math.min(p.size.height - 1, cur.y + dy)),
  }
  ctx.ui.setCursor(next, true)
}

/** Enter / Space: place at the cursor, or select. Belts advance the cursor. */
export function confirmAction(ctx: Ctx): void {
  const { ui, store } = ctx
  const { cursor, tool, dir } = ui.get()
  const planet = planetOf(ctx)
  if (cursor === null || !inBounds(store.getState().planets[planet], cursor.x, cursor.y)) return
  if (tool === 'belt') {
    if (placeAt(ctx, cursor)) {
      const next = stepTile(store.getState(), planet, cursor, dir)
      if (next !== null) ui.setCursor(next, true)
    }
    return
  }
  primaryAt(ctx, cursor)
}

/** Apply a mapped hotkey. `onGrid` is true when the grid canvas has focus (arrows, Enter). */
export function handleHotkey(ctx: Ctx, action: HotkeyAction, onGrid: boolean): boolean {
  switch (action.type) {
    case 'tool': {
      const kind = paletteKinds(ctx.store.defs)[action.index]
      if (kind === undefined) return false
      selectTool(ctx, kind)
      return true
    }
    case 'rotate':
      rotateAction(ctx)
      return true
    case 'pick':
      pickAction(ctx)
      return true
    case 'marks':
      toggleItemMarksAction(ctx)
      return true
    case 'remove':
      removeAction(ctx)
      return true
    case 'cancel':
      cancelAction(ctx)
      return true
    case 'undo':
      undoAction(ctx)
      return true
    case 'redo':
      redoAction(ctx)
      return true
    case 'move':
      if (!onGrid) return false
      moveCursor(ctx, action.dx, action.dy)
      return true
    case 'confirm':
      if (!onGrid) return false
      confirmAction(ctx)
      return true
    case 'help':
      ctx.ui.set({ helpOpen: !ctx.ui.get().helpOpen })
      return true
    default:
      return false
  }
}

// ---------------------------------------------------------------- creatures, pen, traps (Step 19)

/** Dispatch a creature or pen command; toast the sim's reason on a reject, or `done` on success. */
function creatureCommand(ctx: Ctx, cmd: Command, done: string | null): boolean {
  const ok = report(ctx, ctx.store.dispatch(cmd))
  if (ok && done !== null) ctx.ui.showToast(done, 'good')
  return ok
}

function creatureName(ctx: Ctx, id: number): string {
  const c = ctx.store.getState().creatures.find((o) => o.id === id)
  return c === undefined ? 'Creature' : (ctx.store.defs.species[c.species]?.name ?? c.species)
}

export function buySlotsAction(ctx: Ctx): boolean {
  return creatureCommand(ctx, { type: 'buySlots', planet: planetOf(ctx) }, 'Pen slots bought')
}

/** Set or clear (null) a trap building's bait from the Inspector. Undoable; held bait returns to stock. */
export function setBaitAction(ctx: Ctx, at: Point, bait: ItemId | null): boolean {
  return creatureCommand(ctx, { type: 'configure', planet: planetOf(ctx), x: at.x, y: at.y, bait }, null)
}

/** Fill a trap building's bait store from stock up to its cap (no qty). Not undoable. Toasts what moved. */
export function loadBaitAction(ctx: Ctx, at: Point): boolean {
  const planet = planetOf(ctx)
  const heldOf = (): number => {
    const t = ctx.store.getState().planets[planet].buildings.find((b) => b.kind === 'trap' && b.x === at.x && b.y === at.y)
    return t?.kind === 'trap' ? t.buffer : 0
  }
  const before = heldOf()
  const ok = report(ctx, ctx.store.dispatch({ type: 'loadBait', planet, x: at.x, y: at.y }))
  if (ok) ctx.ui.showToast(`Bait loaded: +${heldOf() - before}`, 'good')
  return ok
}

/** Go to a building on any unlocked planet, select it and bring up the Inspector. */
export function showBuildingAction(ctx: Ctx, planet: PlanetId, id: number): void {
  const p = ctx.store.getState().planets[planet]
  if (!p.unlocked || !p.buildings.some((b) => b.id === id)) {
    debugLog('[ui] inspector', 'ignored missing building', planet, id)
    return
  }
  ctx.ui.setPlanet(planet)
  ctx.ui.set({ selectedId: id, inspectorRequest: { id }, tool: null, drag: null })
}

/** Select a trap from the Pen or tutorial, and bring up its controls in the Inspector. */
export function showTrapAction(ctx: Ctx, id: number): void {
  if (!ctx.store.getState().planets[planetOf(ctx)].buildings.some((b) => b.id === id && b.kind === 'trap')) {
    debugLog('[ui] inspector', 'ignored missing trap', planetOf(ctx), id)
    return
  }
  showBuildingAction(ctx, planetOf(ctx), id)
}

export function breedAction(ctx: Ctx, a: number, b: number): boolean {
  return creatureCommand(ctx, { type: 'breed', a, b }, `Egg laid by ${creatureName(ctx, a)} #${a} and #${b}`)
}

export function rigAction(ctx: Ctx, creatureId: number, at: Point): boolean {
  const name = creatureName(ctx, creatureId)
  return creatureCommand(ctx, { type: 'rig', creatureId, x: at.x, y: at.y }, `${name} #${creatureId} rigged`)
}

export function unrigAction(ctx: Ctx, creatureId: number): boolean {
  return creatureCommand(ctx, { type: 'unrig', creatureId }, `${creatureName(ctx, creatureId)} #${creatureId} back in the pen`)
}

export function upgradeHarnessAction(ctx: Ctx, at: Point): boolean {
  const ok = report(ctx, ctx.store.dispatch({ type: 'upgradeHarness', planet: planetOf(ctx), x: at.x, y: at.y }))
  if (!ok) return ok
  const planet = ctx.store.getSnapshot().state.planets[planetOf(ctx)]
  const id = buildingAt(planet, at.x, at.y)
  const b = planet.buildings.find((x) => x.id === id)
  if (b?.kind === 'harness') ctx.ui.showToast(`Harness upgraded to tier ${b.tier}`, 'good')
  return ok
}

export function setSide2Action(ctx: Ctx, at: Point, side2: boolean): boolean {
  return report(ctx, ctx.store.dispatch({ type: 'configure', planet: planetOf(ctx), x: at.x, y: at.y, side2 }))
}

/** Set or clear (null) an Intake's stock limit. Undoable. */
export function setLimitAction(ctx: Ctx, at: Point, limit: number | null): boolean {
  return report(ctx, ctx.store.dispatch({ type: 'configure', planet: planetOf(ctx), x: at.x, y: at.y, limit }))
}

export function topUpAction(ctx: Ctx, creatureId: number): boolean {
  return creatureCommand(ctx, { type: 'topUp', creatureId }, `${creatureName(ctx, creatureId)} #${creatureId} fed`)
}

export function retireAction(ctx: Ctx, creatureId: number): boolean {
  const name = creatureName(ctx, creatureId)
  const before = ctx.store.getState().essence
  const ok = report(ctx, ctx.store.dispatch({ type: 'retire', creatureId }))
  if (ok) ctx.ui.showToast(`${name} #${creatureId} retired: +${ctx.store.getState().essence - before} essence`, 'good')
  return ok
}

export function setRecipeAction(ctx: Ctx, at: Point, recipe: RecipeId | null): boolean {
  return creatureCommand(ctx, { type: 'configure', planet: planetOf(ctx), x: at.x, y: at.y, recipe }, null)
}

// ---------------------------------------------------------------- ship, manifest, end (Step 20)

export function repairShipAction(ctx: Ctx): boolean {
  return creatureCommand(ctx, { type: 'repairShip' }, 'Ship repaired. It will fly its route by itself.')
}

/** Set the quota of `item` loaded at `from`; the sim's reason is toasted when it refuses. */
export function setManifestAction(ctx: Ctx, from: PlanetId, item: ItemId, qty: number): boolean {
  return creatureCommand(ctx, { type: 'setManifest', from, item, qty }, null)
}

/** Choose the ship's route. Not undoable; the sim's reason is toasted when it refuses. */
export function setRouteAction(ctx: Ctx, route: 'short' | 'long'): boolean {
  return creatureCommand(ctx, { type: 'setRoute', route }, null)
}

/** Continue past the tier-1 end summary. */
export function dismissEndAction(ctx: Ctx): boolean {
  return creatureCommand(ctx, { type: 'dismissEnd' }, null)
}

// ---------------------------------------------------------------- help and hints (Step 22)

/** Write every UI preference from the ui store, so no action drops another's. */
export function persistPrefs(ui: UiStore, storage?: PrefsStorage): void {
  const { hintsOff, tipsSeen, largeGrid, itemMarks, mutedAlerts, mutesPersist } = ui.get()
  // A session whose game is not the stored one must not overwrite the stored mutes.
  const kept = mutesPersist ? mutedAlerts : loadPrefs(storage).mutedAlerts
  savePrefs({ hintsOff, tipsSeen, largeGrid, itemMarks, mutedAlerts: kept }, storage)
}

/** Hide one problem kind on one building from the Alerts list and counts (the grid badge stays). */
export function muteAlertAction(ctx: Ctx, mute: Mute): void {
  const { mutedAlerts } = ctx.ui.get()
  const key = muteKey(mute)
  if (mutedAlerts.includes(key)) return
  ctx.ui.set({ mutedAlerts: [...mutedAlerts, key] })
  persistPrefs(ctx.ui)
}

export function unmuteAlertAction(ctx: Ctx, mute: Mute): void {
  const key = muteKey(mute)
  ctx.ui.set({ mutedAlerts: ctx.ui.get().mutedAlerts.filter((k) => k !== key) })
  persistPrefs(ctx.ui)
}

/** Switch the first-run hints off or on; remembered in the UI-local prefs (not the save). */
export function setHintsOffAction(ctx: Ctx, off: boolean): void {
  ctx.ui.set({ hintsOff: off })
  persistPrefs(ctx.ui)
}

/** Mark a situational tip as seen (dismissed, or its condition cleared); remembered in the prefs. */
export function markTipSeenAction(ctx: Ctx, id: string): void {
  const { tipsSeen } = ctx.ui.get()
  if (tipsSeen.includes(id)) return
  ctx.ui.set({ tipsSeen: [...tipsSeen, id] })
  persistPrefs(ctx.ui)
}

/** Switch the grid between fitted and large tiles; remembered in the prefs. */
export function toggleLargeGridAction(ctx: Ctx): void {
  ctx.ui.set({ largeGrid: !ctx.ui.get().largeGrid })
  persistPrefs(ctx.ui)
}

/** Show or hide the item marks on the grid; remembered in the prefs. */
export function toggleItemMarksAction(ctx: Ctx): void {
  ctx.ui.set({ itemMarks: !ctx.ui.get().itemMarks })
  persistPrefs(ctx.ui)
}

/** Run a hint's button: show the planet and tab it points at, or pick the harness tool. */
export function hintAction(ctx: Ctx, action: TutorialAction, planet?: PlanetId): void {
  if (planet !== undefined) {
    if (!ctx.store.getState().planets[planet].unlocked) {
      debugLog('[ui] tutorial', 'ignored action for locked planet', action, planet)
      return
    }
    ctx.ui.setPlanet(planet)
  }
  switch (action) {
    case 'openPen':
      ctx.ui.set({ sideTab: 'pen' })
      return
    case 'openRig':
    case 'openOreRig': {
      const state = ctx.store.getState()
      const current = state.planets[planetOf(ctx)]
      const empty = current.buildings.filter((b) => b.kind === 'harness' && b.creatureId === null)
      const harness = action === 'openOreRig'
        ? emptyOreHarness(state)
        : empty.find((b) => b.id === ctx.ui.get().selectedId) ?? empty.find((b) => depositAt(current, b.x, b.y) === 'coal') ?? empty[0]
      ctx.ui.set({ sideTab: 'pen', selectedId: harness?.id ?? null, tool: null, drag: null })
      debugLog('[ui] tutorial', 'opened Pen for rigging', harness?.id ?? null)
      return
    }
    case 'selectTrap': {
      const trap = ctx.store.getState().planets[ctx.ui.get().activePlanet].buildings.find((b) => b.kind === 'trap')
      if (trap !== undefined) showTrapAction(ctx, trap.id)
      else ctx.ui.set({ sideTab: 'build' })
      return
    }
    case 'selectMoleTrap': {
      const trap = oreMoleTrap(ctx.store.getState())
      if (trap !== undefined) showTrapAction(ctx, trap.id)
      else ctx.ui.set({ sideTab: 'build' })
      debugLog('[ui] tutorial', 'selected trap for mole', trap?.id ?? null)
      return
    }
    case 'openBuild':
      ctx.ui.set({ sideTab: 'build' })
      return
    case 'openShip':
      ctx.ui.set({ sideTab: 'ship' })
      return
    case 'switchPlanet':
      debugLog('[ui] tutorial', 'opened planet', planet)
      return
    case 'pickHarness':
      if (ctx.ui.get().tool !== 'harness') selectTool(ctx, 'harness')
      else ctx.ui.set({ sideTab: 'build' })
      return
    default:
      return
  }
}

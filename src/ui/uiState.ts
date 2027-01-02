// Ephemeral UI state (plan Steps 17-18): which planet's grid is showing, the active tool,
// ghost rotation, tile cursor, an in-progress belt drag, the selected building and the toast.
// A tiny external store like the game store: the canvas reads `get()` every frame, React
// panels subscribe through `useUi`. `setCursor` ignores moves inside the same tile, so
// hovering does not re-render.

import { useSyncExternalStore } from 'react'
import type { Point } from '../sim/grid.ts'
import type { BuildingKind, Dir, PlanetId } from '../sim/types.ts'
import { NO_ALERTS } from './alerts.ts'
import type { AlertState } from './alerts.ts'
import type { WelcomeView } from './offlineView.ts'
import type { LoadProblem } from './session.ts'

/** A building kind to place, or null (select mode). */
export type Tool = BuildingKind | null
/** Game voice is the warm default; ledger voice is the Assessors' notice (shown longer). */
export type Toast = { id: number; text: string; tone: 'bad' | 'info' | 'good'; voice: 'game' | 'ledger' }

/** Side panel tab (Build and Pen from Step 19; Ship and Stock from Step 20). */
export type SideTab = 'build' | 'pen' | 'ship' | 'stock'

/** What the settings dialog and the save warning show (Step 21). Never part of the game save. */
export type SaveStatus = {
  /** Autosave is running. */
  autosave: boolean
  /** Why it is off (dev session, load problem, no storage), or null while on. */
  offReason: string | null
  /** Epoch ms of the last successful save this session, or null. */
  lastSavedMs: number | null
  /** The last save attempt failed with this reason (cleared by the next success). */
  failure: string | null
}

export const INITIAL_SAVE_STATUS: SaveStatus = { autosave: false, offReason: null, lastSavedMs: null, failure: null }

export type UiState = {
  activePlanet: PlanetId
  tool: Tool
  /** Facing of the ghost (R rotates it). */
  dir: Dir
  cursor: Point | null
  /** True when the cursor was moved by the keyboard (it is drawn even without a tool). */
  cursorFromKeys: boolean
  drag: { from: Point } | null
  selectedId: number | null
  /** An explicit request to focus the Inspector; rigging can select a target without one. */
  inspectorRequest: { id: number } | null
  sideTab: SideTab
  toast: Toast | null
  /** The harness whose Remove waits for a second press (it would lose a running batch). */
  removeArmed: number | null
  /** Help overlay open (Step 22). */
  helpOpen: boolean
  /** First-run hints switched off (loaded from `prefs`, never saved with the game). */
  hintsOff: boolean
  /** Situational tips already seen (loaded from `prefs`, never saved with the game). */
  tipsSeen: string[]
  /** Large grid tiles chosen (loaded from `prefs`, never saved with the game). */
  largeGrid: boolean
  /** The fitted tile is under the large size, so the grid offers it (set by the grid canvas). */
  zoomOffered: boolean
  /** Item marks on the grid (loaded from `prefs`, never saved with the game). */
  itemMarks: boolean
  /** Tracked problems on every planet (alerts.ts), updated as the game is published. */
  alerts: AlertState
  /** Settings and save dialog open (Step 21). */
  settingsOpen: boolean
  /** Muted alert keys, `planet:building:kind` (loaded from `prefs`, never saved with the game). */
  mutedAlerts: string[]
  /** False when this session's game is not the stored one (dev address, unusable save): mutes stay in memory. */
  mutesPersist: boolean
  /** A welcome-back report waiting to be shown (deferred while another dialog is open). */
  welcome: WelcomeView | null
  /** The stored save could not be used; the notice stays until the player picks a way forward. */
  problem: LoadProblem | null
  save: SaveStatus
}

export const TOAST_MS = 3200
export const LEDGER_TOAST_MS = 6000
/** How long an armed Remove waits for its second press. */
export const REMOVE_CONFIRM_MS = 4000

export type UiStore = {
  get(): UiState
  subscribe(listener: () => void): () => void
  set(patch: Partial<UiState>): void
  setCursor(cursor: Point | null, fromKeys: boolean): void
  /** Switch planet; selection, drag and cursor belong to a grid, so they are cleared. */
  setPlanet(planet: PlanetId): void
  showToast(text: string, tone?: Toast['tone'], voice?: Toast['voice']): void
  dismissToast(): void
  /** Arm the Remove confirm for a building; it disarms itself after REMOVE_CONFIRM_MS. */
  armRemove(id: number): void
}

export type UiDeps = { setTimer: (fn: () => void, ms: number) => unknown }

export function createUiStore(deps?: Partial<UiDeps>): UiStore {
  let state: UiState = {
    activePlanet: 'ember',
    tool: null,
    dir: 1,
    cursor: null,
    cursorFromKeys: false,
    drag: null,
    selectedId: null,
    inspectorRequest: null,
    sideTab: 'build',
    toast: null,
    removeArmed: null,
    helpOpen: false,
    hintsOff: false,
    tipsSeen: [],
    largeGrid: false,
    zoomOffered: false,
    itemMarks: true,
    alerts: NO_ALERTS,
    mutedAlerts: [],
    mutesPersist: true,
    settingsOpen: false,
    welcome: null,
    problem: null,
    save: INITIAL_SAVE_STATUS,
  }
  let toastId = 0
  let armCount = 0
  const listeners = new Set<() => void>()
  const setTimer = deps?.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
  const commit = (next: UiState): void => {
    state = next
    for (const l of [...listeners]) l()
  }
  const store: UiStore = {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set(patch) {
      if ('selectedId' in patch && !('inspectorRequest' in patch)) patch = { ...patch, inspectorRequest: null }
      const keys = Object.keys(patch) as (keyof UiState)[]
      if (keys.every((k) => Object.is(state[k], patch[k]))) return
      commit({ ...state, ...patch })
    },
    setCursor(cursor, fromKeys) {
      const prev = state.cursor
      const same = prev === cursor || (prev !== null && cursor !== null && prev.x === cursor.x && prev.y === cursor.y)
      if (same && state.cursorFromKeys === fromKeys) return
      commit({ ...state, cursor, cursorFromKeys: fromKeys })
    },
    setPlanet(planet) {
      if (planet === state.activePlanet) return
      commit({ ...state, activePlanet: planet, selectedId: null, inspectorRequest: null, drag: null, cursor: null, cursorFromKeys: false })
    },
    showToast(text, tone = 'bad', voice = 'game') {
      toastId += 1
      const id = toastId
      commit({ ...state, toast: { id, text, tone, voice } })
      setTimer(() => {
        if (state.toast?.id === id) store.dismissToast()
      }, voice === 'ledger' ? LEDGER_TOAST_MS : TOAST_MS)
    },
    dismissToast() {
      if (state.toast !== null) commit({ ...state, toast: null })
    },
    armRemove(id) {
      armCount += 1
      const n = armCount
      commit({ ...state, removeArmed: id })
      setTimer(() => {
        if (armCount === n && state.removeArmed !== null) commit({ ...state, removeArmed: null })
      }, REMOVE_CONFIRM_MS)
    },
  }
  return store
}

export function useUi(store: UiStore): UiState {
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}

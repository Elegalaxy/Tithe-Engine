// Save session (plan Step 21): autosave, hidden-tab catch-up, import, export and reset, wired to the
// game store and the UI store. Everything the outside world provides is injected (`SessionDeps`:
// the save store, the clock, the timers), so the controller is tested with fakes. Date lives
// here and in `boot.ts` only; the sim never sees a clock.
//
// Autosave: every 30 s, 1 s after an accepted command (debounced), and when the tab is hidden or the
// page is hidden/closed. It is silent. A failed save raises a persistent warning in the save status
// (the top bar and the settings dialog show it) and one toast when the failure starts. While the tab
// is hidden the interval does nothing: the sim is not running, so a later `savedAt` would count time
// that was never played.
//
// Hidden-tab catch-up (D9): hidden for `hiddenCatchUpSeconds` or more (and not paused) -> on return
// `applyOffline` runs once; a welcome-back report is queued in `ui.welcome`.
//
// A load problem turns autosave off (the stored text is left alone) until `resetGame` (new game,
// overwrites the stored save), `applyImport`, or `playWithoutSaving`.

import { DEFS } from '../content/index.ts'
import { exportSave, importSave, SAVE_KEY } from '../persist/save.ts'
import { NO_ALERTS } from './alerts.ts'
import type { SaveStore, StorageLike } from '../persist/save.ts'
import { applyOffline } from '../sim/offline.ts'
import { SHIELD_UNITS_PER_POINT } from '../sim/constants.ts'
import { tierProgress } from '../sim/shield.ts'
import type { GameState } from '../sim/types.ts'
import { clockText } from './format.ts'
import { goodsLabel } from './ledger.ts'
import { mergeWelcome, welcomeView } from './offlineView.ts'
import { loadPrefs, savePrefs } from './prefs.ts'
import type { PrefsStorage } from './prefs.ts'
import type { Startup } from './session.ts'
import { hiddenCatchUpTicks, unknownIds } from './session.ts'
import type { GameStore } from './store.ts'
import type { SaveStatus, UiStore } from './uiState.ts'

export const AUTOSAVE_INTERVAL_MS = 30_000
export const AUTOSAVE_DEBOUNCE_MS = 1_000

export const DEV_OFF_REASON = 'This is a dev session (a ?layout, ?shield or ?planet address), so nothing is loaded or saved.'
export const PROBLEM_OFF_REASON = 'Autosave is paused until you choose how to continue.'
export const OFF_BY_CHOICE_REASON = 'Autosave is off for this session. The stored save was left alone.'
const NO_STORAGE_REASON = 'This browser gives the game no storage, so progress cannot be saved.'

export type Timers = {
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
  setInterval(fn: () => void, ms: number): unknown
  clearInterval(handle: unknown): void
}

export type SessionDeps = {
  store: GameStore
  ui: UiStore
  /** Null in a dev session or when the browser has no storage. */
  saveStore: SaveStore | null
  /** For reading the stored text back (export of a kept save). */
  storage: StorageLike | null
  now: () => number
  timers: Timers
  makeNew: () => GameState
  dev: boolean
  /** Where the UI prefs live; the browser's storage when left out. */
  prefsStorage?: PrefsStorage
}

export type ImportPreview =
  | { ok: true; state: GameState; rows: { label: string; value: string }[] }
  | { ok: false; reason: string }

/** Key facts of a state, for the import confirm and anywhere two saves are compared. */
export function stateSummary(state: GameState): { label: string; value: string }[] {
  const tribute = tierProgress(state, DEFS)
  return [
    { label: 'Game time', value: clockText(state.tick) },
    { label: 'Shield', value: `${Math.round(state.shield.units / SHIELD_UNITS_PER_POINT)} / 100` },
    { label: `${goodsLabel(DEFS, tribute.good)} remitted`, value: String(tribute.offered) },
    { label: 'Creatures', value: String(state.creatures.length) },
  ]
}

export type Session = {
  /** Start the interval and the command hook; returns the stop function. */
  start(): () => void
  /** Save now (the Save now button). Returns false when saving is off or failed. */
  saveNow(): boolean
  /** The tab or page was hidden: save and note the time. */
  onHidden(): void
  /** The tab is visible again: run hidden-tab catch-up when it was long enough. */
  onVisible(): void
  /** The current game as export text. */
  exportText(): string
  /** The raw stored save text (the kept original after a load problem), or null. */
  storedRaw(): string | null
  previewImport(text: string): ImportPreview
  applyImport(state: GameState): void
  /** A fresh game, overwriting the stored save. */
  resetGame(): void
  /** Close the load-problem notice and play on with autosave off. */
  playWithoutSaving(): void
}

export function createSession(deps: SessionDeps, startup: Startup): Session {
  const { store, ui, saveStore, now, timers } = deps
  let enabled = startup.autosave && saveStore !== null && !deps.dev
  let hiddenAt: number | null = null
  let hiddenSpeed = 1
  let debounce: unknown = null

  const offReason = (): string | null => {
    if (enabled) return null
    if (deps.dev) return DEV_OFF_REASON
    if (saveStore === null) return NO_STORAGE_REASON
    if (ui.get().problem !== null) return PROBLEM_OFF_REASON
    return OFF_BY_CHOICE_REASON
  }
  const setStatus = (patch: Partial<SaveStatus>): void => {
    ui.set({ save: { ...ui.get().save, ...patch } })
  }
  const refreshStatus = (): void => setStatus({ autosave: enabled, offReason: offReason() })

  const saveNow = (): boolean => {
    if (!enabled || saveStore === null) return false
    const r = saveStore.save(store.getState(), now())
    if (r.ok) {
      setStatus({ lastSavedMs: now(), failure: null })
      return true
    }
    const first = ui.get().save.failure === null
    setStatus({ failure: r.reason })
    if (first) ui.showToast(`Could not save: ${r.reason}. Export your save from the save menu so nothing is lost.`, 'bad')
    return false
  }

  const resetUi = (): void => {
    ui.setPlanet('ember')
    ui.set({ selectedId: null, tool: null, drag: null, sideTab: 'build', welcome: null, problem: null, alerts: NO_ALERTS })
    // Building ids repeat between games, so a swapped-in game starts with nothing muted.
    ui.set({ mutedAlerts: [], mutesPersist: !deps.dev })
    if (!deps.dev) savePrefs({ ...loadPrefs(deps.prefsStorage), mutedAlerts: [] }, deps.prefsStorage)
  }

  const enableAutosave = (): void => {
    enabled = saveStore !== null && !deps.dev
    refreshStatus()
  }

  const clearDebounce = (): void => {
    if (debounce !== null) timers.clearTimeout(debounce)
    debounce = null
  }

  // Seed the UI store from the startup decision (dialogs, save status).
  ui.set({ problem: startup.problem, welcome: startup.report === null ? null : welcomeView(startup.report, store.defs) })
  refreshStatus()

  return {
    start() {
      const stopCommands = store.subscribeCommands(() => {
        if (!enabled || debounce !== null) return
        debounce = timers.setTimeout(() => {
          debounce = null
          saveNow()
        }, AUTOSAVE_DEBOUNCE_MS)
      })
      const interval = timers.setInterval(() => {
        if (hiddenAt === null) saveNow()
      }, AUTOSAVE_INTERVAL_MS)
      return () => {
        stopCommands()
        timers.clearInterval(interval)
        clearDebounce()
      }
    },
    saveNow,
    onHidden() {
      if (hiddenAt === null) {
        hiddenAt = now()
        hiddenSpeed = store.getSpeed()
      }
      clearDebounce()
      saveNow()
    },
    onVisible() {
      const at = hiddenAt
      hiddenAt = null
      const ticks = hiddenCatchUpTicks(at, now(), store.defs, hiddenSpeed)
      if (ticks === null) return
      const { state, report } = applyOffline(store.getState(), store.defs, ticks)
      if (report.appliedTicks <= 0) return
      store.replaceState(state, store.getSpeed())
      const view = welcomeView(report, store.defs)
      const pending = ui.get().welcome
      ui.set({ welcome: pending === null ? view : mergeWelcome(pending, view) })
      saveNow()
    },
    exportText() {
      return exportSave(store.getState(), now())
    },
    storedRaw() {
      if (deps.storage === null) return null
      try {
        return deps.storage.getItem(SAVE_KEY)
      } catch {
        return null
      }
    },
    previewImport(text) {
      const r = importSave(text)
      if (!r.ok) return { ok: false, reason: r.reason }
      const bad = unknownIds(r.state, store.defs)
      if (bad !== null) return { ok: false, reason: bad }
      return { ok: true, state: r.state, rows: stateSummary(r.state) }
    },
    applyImport(state) {
      const speed = store.getSpeed()
      store.replaceState(state, speed === 0 ? 1 : speed)
      resetUi()
      enableAutosave()
      if (saveNow()) ui.showToast('Save imported.', 'good')
      else ui.showToast('Save imported.', 'info')
    },
    resetGame() {
      store.replaceState(deps.makeNew(), 1)
      resetUi()
      enableAutosave()
      saveNow()
      ui.showToast('New game started.', 'info')
    },
    playWithoutSaving() {
      ui.set({ problem: null })
      enabled = false
      refreshStatus()
    },
  }
}

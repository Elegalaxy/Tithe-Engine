// Browser boot (plan Step 21): the one place that reads `window.localStorage`, `window.location`
// and `Date.now()` to build the game store, the UI store and the save session. Dev sessions
// (`?layout`, `?shield`, `?planet`, `?tier`) skip loading and saving entirely. Not unit-tested (it is
// glue over tested parts: `decideStartup`, `createSession`).

import { DEFS } from '../content/index.ts'
import { CORRUPT_KEY, createSaveStore, SAVE_KEY } from '../persist/save.ts'
import type { StorageLike } from '../persist/save.ts'
import { persistPrefs } from './actions.ts'
import { problemsNow, pruneMutes, trackAlerts } from './alerts.ts'
import { createSession, type Session } from './persistence.ts'
import { loadPrefs } from './prefs.ts'
import { decideStartup, isDevSession } from './session.ts'
import type { Startup } from './session.ts'
import { applyDevPlanet, applyDevShield, applyDevTier, createStore, devPlanetFromUrl, newGameState } from './store.ts'
import type { GameStore } from './store.ts'
import { createUiStore } from './uiState.ts'
import type { UiStore } from './uiState.ts'

export type Boot = { store: GameStore; ui: UiStore; session: Session }

function browserStorage(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function bootBrowser(): Boot {
  const search = window.location.search
  const dev = isDevSession(search)
  const layout = new URLSearchParams(search).get('layout')
  const makeNew = () => newGameState(DEFS, null)
  const storage = dev ? null : browserStorage()
  const saveStore = storage === null ? null : createSaveStore(storage)

  let startup: Startup
  if (dev) {
    const tiered = applyDevTier(newGameState(DEFS, layout), DEFS, search)
    const state = applyDevPlanet(applyDevShield(tiered, search), search)
    startup = { state, report: null, problem: null, autosave: false, resumed: false }
  } else if (saveStore === null) {
    startup = {
      state: makeNew(),
      report: null,
      problem: { kind: 'error', reason: 'storage is not available', kept: false },
      autosave: false,
      resumed: false,
    }
  } else {
    const keepCopy = (): boolean => {
      try {
        const raw = storage?.getItem(SAVE_KEY)
        if (raw === null || raw === undefined) return false
        storage?.setItem(CORRUPT_KEY, raw)
        return true
      } catch {
        return false
      }
    }
    startup = decideStartup(saveStore.load(), DEFS, Date.now(), makeNew, keepCopy)
  }

  const store = createStore(DEFS, startup.state)
  const ui = createUiStore()
  const planet = devPlanetFromUrl(search)
  if (planet !== null) ui.setPlanet(planet)
  const prefs = loadPrefs()
  ui.set({ hintsOff: prefs.hintsOff, tipsSeen: prefs.tipsSeen, largeGrid: prefs.largeGrid, itemMarks: prefs.itemMarks })
  // Mutes name buildings by id, so they only apply to the stored game: a dev address or an unusable save
  // leaves them alone, and a fresh game (ids repeat) starts without any.
  ui.set({ mutesPersist: startup.autosave, mutedAlerts: startup.resumed ? prefs.mutedAlerts : [] })
  const dropGoneMutes = (): void => {
    const { mutedAlerts } = ui.get()
    const kept = pruneMutes(mutedAlerts, store.getState())
    if (kept === mutedAlerts) return
    ui.set({ mutedAlerts: kept })
    persistPrefs(ui)
  }
  if (startup.autosave && !startup.resumed) persistPrefs(ui)
  dropGoneMutes()
  store.subscribe(() => {
    const state = store.getState()
    ui.set({ alerts: trackAlerts(ui.get().alerts, state, problemsNow(state, store.defs)) })
    dropGoneMutes()
  })
  const session = createSession(
    {
      store,
      ui,
      saveStore,
      storage,
      now: () => Date.now(),
      timers: {
        setTimeout: (fn, ms) => window.setTimeout(fn, ms),
        clearTimeout: (h) => window.clearTimeout(h as number),
        setInterval: (fn, ms) => window.setInterval(fn, ms),
        clearInterval: (h) => window.clearInterval(h as number),
      },
      makeNew,
      dev,
    },
    startup,
  )
  return { store, ui, session }
}

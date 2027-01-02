// UI-local preferences (plan Steps 22 and T4): whether the first-run hints are switched off, and
// which situational tips were already seen, whether the grid shows large tiles (phone zoom plan)
// whether it shows item marks, and which alerts are muted (`planet:building:kind` keys). Older files without
// `tipsSeen`, `largeGrid`, `itemMarks` or `mutedAlerts` load fine. Kept under its own localStorage key, never in the game save (`persist` owns that), so it cannot affect the
// save format or the state hash. Storage is injected so the parsing is testable without a DOM;
// every failure (blocked storage, bad JSON) falls back to the defaults.

export const PREFS_KEY = 'tithe-engine.ui.v1'

export type Prefs = { hintsOff: boolean; tipsSeen: string[]; largeGrid: boolean; itemMarks: boolean; mutedAlerts: string[] }

export const DEFAULT_PREFS: Prefs = { hintsOff: false, tipsSeen: [], largeGrid: false, itemMarks: true, mutedAlerts: [] }

export type PrefsStorage = Pick<Storage, 'getItem' | 'setItem'>

export function parsePrefs(raw: string | null): Prefs {
  if (raw === null) return DEFAULT_PREFS
  try {
    const v: unknown = JSON.parse(raw)
    if (typeof v === 'object' && v !== null && 'hintsOff' in v && typeof v.hintsOff === 'boolean') {
      const raw = 'tipsSeen' in v && Array.isArray(v.tipsSeen) ? v.tipsSeen : []
      const largeGrid = 'largeGrid' in v && v.largeGrid === true
      const itemMarks = !('itemMarks' in v) || v.itemMarks !== false
      const muted = 'mutedAlerts' in v && Array.isArray(v.mutedAlerts) ? v.mutedAlerts : []
      const strings = (list: unknown[]) => list.filter((x): x is string => typeof x === 'string')
      return { hintsOff: v.hintsOff, tipsSeen: strings(raw), largeGrid, itemMarks, mutedAlerts: strings(muted) }
    }
  } catch {
    // fall through to the defaults
  }
  return DEFAULT_PREFS
}

function browserStorage(): PrefsStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function loadPrefs(storage: PrefsStorage | null = browserStorage()): Prefs {
  if (storage === null) return DEFAULT_PREFS
  try {
    return parsePrefs(storage.getItem(PREFS_KEY))
  } catch {
    return DEFAULT_PREFS
  }
}

export function savePrefs(prefs: Prefs, storage: PrefsStorage | null = browserStorage()): boolean {
  if (storage === null) return false
  try {
    storage.setItem(PREFS_KEY, JSON.stringify(prefs))
    return true
  } catch {
    return false
  }
}

// Session start and catch-up decisions (plan Step 21), pure: no storage, no clock (callers pass
// `nowMs`), no DOM. Everything here is tested with fake data.
//
// Rules:
// - Dev sessions (`?layout`, `?shield`, `?planet`, `?lockdown`, `?tier`) never load or write the real save.
// - A loaded save is checked against DEFS (species, item and recipe ids); an unknown id is treated
//   as corrupt, because `persist` cannot see the content tables.
// - Elapsed time is `now - savedAtMs` (a clock that went backwards counts as 0), in ticks of 100 ms.
//   Under `hiddenCatchUpSeconds` (60 s, D9) the game simply resumes from the saved tick, as a tab
//   that was hidden for under a minute does. At or over it, `applyOffline` runs ONCE and the
//   welcome-back dialog is offered if it applied any ticks. The loop then ticks on from there, so
//   time is never counted twice.
// - Any load problem keeps the stored text where it is and turns autosave off until the player
//   chooses what to do (start a new game, import, or play without saving).

import type { LoadOutcome } from '../persist/save.ts'
import { applyOffline } from '../sim/offline.ts'
import type { OfflineReport } from '../sim/offline.ts'
import { PLANET_IDS } from '../sim/types.ts'
import type { Defs, GameState } from '../sim/types.ts'
import { TICK_MS } from './loop.ts'

const DEV_PARAMS = ['layout', 'shield', 'planet', 'lockdown', 'tier'] as const

/** True when the URL carries a dev loader parameter; such a session neither loads nor saves. */
export function isDevSession(search: string): boolean {
  const params = new URLSearchParams(search)
  return DEV_PARAMS.some((k) => params.has(k))
}

/** Why a stored save could not be used. `kept` says whether a copy sits under the corrupt key. */
export type LoadProblem = {
  kind: 'corrupt' | 'future' | 'error'
  reason: string
  kept: boolean
}

/** First unknown id in a validated state, as text, or null when every id exists in DEFS. */
export function unknownIds(state: GameState, defs: Defs): string | null {
  const item = (id: string | null, where: string): string | null =>
    id === null || defs.items[id] !== undefined ? null : `unknown item "${id}" (${where})`
  const species = (id: string, where: string): string | null =>
    defs.species[id] !== undefined ? null : `unknown species "${id}" (${where})`
  const counts = (rec: Record<string, number>, where: string): string | null => {
    for (const k of Object.keys(rec)) {
      const bad = item(k, where)
      if (bad !== null) return bad
    }
    return null
  }
  for (const c of state.creatures) {
    const bad = species(c.species, 'creature')
    if (bad !== null) return bad
  }
  for (const pid of PLANET_IDS) {
    const p = state.planets[pid]
    for (const d of p.deposits) {
      const bad = item(d.item, `${pid} deposit`)
      if (bad !== null) return bad
    }
    for (const e of p.eggs) {
      const bad = species(e.species, `${pid} egg`)
      if (bad !== null) return bad
    }
    const stock = counts(p.stock, `${pid} stock`) ?? counts(p.made, `${pid} made`) ?? counts(p.used, `${pid} used`)
    if (stock !== null) return stock
    for (const f of p.flow) {
      const bad = counts(f.stock, `${pid} flow`) ?? counts(f.made, `${pid} flow`) ?? counts(f.used, `${pid} flow`)
      if (bad !== null) return bad
    }
    for (const b of p.buildings) {
      let bad: string | null = null
      switch (b.kind) {
        case 'belt':
        case 'burrow':
        case 'burrowExit':
          for (const s of b.slots) bad = bad ?? item(s?.type ?? null, b.kind)
          break
        case 'splitter':
        case 'merger':
          bad = item(b.buf?.type ?? null, b.kind)
          break
        case 'filter':
          bad = item(b.filterItem, 'filter') ?? item(b.buf?.type ?? null, 'filter')
          break
        case 'dispenser':
          bad = item(b.item, 'dispenser')
          break
        case 'trap':
          bad = item(b.bait, 'trap bait')
          break
        case 'harness':
          if (b.recipe !== null && defs.recipes[b.recipe] === undefined) bad = `unknown recipe "${b.recipe}" (harness)`
          bad = bad ?? counts(b.input, 'harness input')
          for (const o of b.output) bad = bad ?? item(o.type, 'harness output')
          break
        default:
          break
      }
      if (bad !== null) return bad
    }
  }
  const cargo = counts(state.ship.cargo, 'ship cargo')
  if (cargo !== null) return cargo
  for (const pid of PLANET_IDS) {
    const bad = counts(state.ship.manifest[pid], 'ship manifest')
    if (bad !== null) return bad
  }
  return null
}

/** Ticks between the save and now; a missing or future `savedAt` counts as no time. */
export function elapsedTicksSince(savedAtMs: number, nowMs: number): number {
  const ms = nowMs - savedAtMs
  if (!Number.isFinite(ms) || ms <= 0) return 0
  return Math.floor(ms / TICK_MS)
}

/** Ticks needed before an absence gets offline catch-up (and a welcome-back dialog). */
export function catchUpThresholdTicks(defs: Defs): number {
  return Math.ceil((defs.tuning.offline.hiddenCatchUpSeconds * 1000) / TICK_MS)
}

/**
 * Hidden-tab catch-up (D9). Returns the ticks to apply when the tab was hidden at least
 * `hiddenCatchUpSeconds`, else null. A paused game stays paused: no time passes while it was paused.
 */
export function hiddenCatchUpTicks(hiddenAtMs: number | null, nowMs: number, defs: Defs, speed: number): number | null {
  if (hiddenAtMs === null || speed === 0) return null
  const ticks = elapsedTicksSince(hiddenAtMs, nowMs)
  return ticks >= catchUpThresholdTicks(defs) ? ticks : null
}

export type Startup = {
  state: GameState
  /** Set when offline catch-up applied ticks (show the welcome-back dialog). */
  report: OfflineReport | null
  problem: LoadProblem | null
  /** False while a load problem is unresolved: the stored text must not be overwritten. */
  autosave: boolean
  /** True when a stored save was loaded. */
  resumed: boolean
}

function problemOf(reason: string, kept: boolean): LoadProblem {
  return { kind: /newer version/.test(reason) ? 'future' : 'corrupt', reason, kept }
}

/**
 * What the game starts with. `makeNew` builds a fresh game. `onUnknownIds` lets the caller keep a copy
 * of a save that parses but names ids this build does not know.
 */
export function decideStartup(
  outcome: LoadOutcome,
  defs: Defs,
  nowMs: number,
  makeNew: () => GameState,
  onUnknownIds?: () => boolean,
): Startup {
  switch (outcome.status) {
    case 'none':
      return { state: makeNew(), report: null, problem: null, autosave: true, resumed: false }
    case 'error':
      return { state: makeNew(), report: null, problem: { kind: 'error', reason: outcome.reason, kept: false }, autosave: false, resumed: false }
    case 'corrupt':
      return { state: makeNew(), report: null, problem: problemOf(outcome.reason, outcome.kept), autosave: false, resumed: false }
    case 'loaded': {
      const bad = unknownIds(outcome.state, defs)
      if (bad !== null) {
        const kept = onUnknownIds?.() ?? false
        return { state: makeNew(), report: null, problem: { kind: 'corrupt', reason: bad, kept }, autosave: false, resumed: false }
      }
      const ticks = elapsedTicksSince(outcome.savedAtMs, nowMs)
      if (ticks < catchUpThresholdTicks(defs)) {
        return { state: outcome.state, report: null, problem: null, autosave: true, resumed: true }
      }
      const { state, report } = applyOffline(outcome.state, defs, ticks)
      return { state, report: report.appliedTicks > 0 ? report : null, problem: null, autosave: true, resumed: true }
    }
  }
}

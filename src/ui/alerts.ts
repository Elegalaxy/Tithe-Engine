// Problem tracking (QoL plan Q3): which creatures, traps and Burrow ends are stuck, on every unlocked planet. Pure.
//   problemsNow  what is wrong this instant: a dormant, starved, blocked or recipe-less harness, and a trap
//                that is out of bait or holds a catch with the pen full, and a Burrow end with no other end. A harness held back only by an
//                Intake stock limit is doing what it was told, so it is not a problem.
//   trackAlerts  debounces that list: a problem is shown after ALERT_SHOW_TICKS of game time without a
//                break, and a shown one is dropped after ALERT_CLEAR_TICKS clear (a removed building at once).
// The tracker lives in the ui store, never in the save; a load resets it.

import { burrowPartner, isBurrowEnd } from '../sim/burrow.ts'
import { buildingAt, neighbor } from '../sim/grid.ts'
import { side2Dir } from '../sim/harness.ts'
import { riggedOn, waitingItem } from '../sim/intake.ts'
import { leftOf, rightOf } from '../sim/logistics.ts'
import { trapStatus } from '../sim/traps.ts'
import type { Building, Defs, Dir, GameState, ItemId, PlanetId } from '../sim/types.ts'
import { missingInputs } from './blockReason.ts'

/** Game ticks a problem must last before it is shown (10 s). */
export const ALERT_SHOW_TICKS = 100
/** Game ticks a shown problem must stay clear before it is dropped (3 s). */
export const ALERT_CLEAR_TICKS = 30

export type ProblemKind = 'dormant' | 'starved' | 'blocked' | 'noRecipe' | 'penFull' | 'needsBait' | 'unpaired'

/** A row's second line. An unpaired end's why-text already names the problem, so it stands alone. */
export function alertDetail(kind: ProblemKind, word: string, why: string | null): string {
  if (why === null) return word
  return kind === 'unpaired' ? why : `${word}: ${why}`
}

export type Problem = {
  planet: PlanetId
  /** Building id. */
  id: number
  kind: ProblemKind
  /** For `starved`: the inputs the harness lacks. */
  missing: ItemId[]
}

export type TrackedProblem = Problem & { since: number; lastSeen: number; shown: boolean }

export type AlertState = { tick: number; entries: TrackedProblem[] }

export const NO_ALERTS: AlertState = { tick: 0, entries: [] }

/**
 * True when every way the waiting output could leave ends at an Intake that is at its stock limit for it,
 * following belts, splitters, mergers and filters.
 */
function heldByLimit(state: GameState, defs: Defs, planet: PlanetId, b: Extract<Building, { kind: 'harness' }>): boolean {
  const first = b.output[0]?.type
  if (first === undefined) return false
  const p = state.planets[planet]
  const seen = new Set<number>()
  let limited = false
  /** False as soon as one way out is held by something other than a stock limit. */
  const walk = (from: Building, item: ItemId, dirs: Dir[]): boolean => {
    let ways = 0
    for (const dir of dirs) {
      const n = neighbor(from.x, from.y, dir)
      const id = buildingAt(p, n.x, n.y)
      const t = id === null ? undefined : p.buildings.find((o) => o.id === id)
      if (t === undefined) continue
      ways += 1
      if (t.kind === 'intake') {
        if (t.limit === null || (p.stock[item] ?? 0) < t.limit) return false
        limited = true
        continue
      }
      // A tunnel takes items only into its mouth, from behind, and passes them to its exit.
      if (t.kind === 'burrowExit' || (t.kind === 'burrow' && t.dir !== dir)) return false
      if (seen.has(t.id)) continue
      seen.add(t.id)
      if (t.kind === 'burrow') {
        const exit = burrowPartner(p, t, defs.tuning.logistics.burrowMaxHidden)
        if (exit === null || !walk(exit, waitingItem(exit) ?? waitingItem(t) ?? item, [exit.dir])) return false
        continue
      }
      const next = waitingItem(t) ?? item
      const exits =
        t.kind === 'belt' || t.kind === 'merger'
          ? [t.dir]
          : t.kind === 'splitter'
            ? [leftOf(t.dir), rightOf(t.dir)]
            : t.kind === 'filter'
              ? [next === t.filterItem ? leftOf(t.dir) : t.dir]
              : []
      if (!walk(t, next, exits)) return false
    }
    return ways > 0
  }
  const out = b.tier >= 2 && b.side2 ? [b.dir, side2Dir(b.dir)] : [b.dir]
  return walk(b, first, out) && limited
}

function problemOf(state: GameState, defs: Defs, planet: PlanetId, b: Building): Pick<Problem, 'kind' | 'missing'> | null {
  if (b.kind === 'trap') {
    const status = trapStatus(state, defs, planet, b)
    if (status === 'penFull') return { kind: 'penFull', missing: [] }
    // Bait loaded but not ticked yet (a paused game) is not short of bait.
    return status === 'waitingBait' && b.buffer < defs.tuning.trap.baitCost ? { kind: 'needsBait', missing: [] } : null
  }
  if (isBurrowEnd(b)) {
    const other = burrowPartner(state.planets[planet], b, defs.tuning.logistics.burrowMaxHidden)
    return other === null ? { kind: 'unpaired', missing: [] } : null
  }
  if (b.kind !== 'harness') return null
  const creature = riggedOn(state, b)
  if (creature === undefined) return null
  switch (b.status) {
    case 'dormant':
      return { kind: 'dormant', missing: [] }
    case 'noRecipe':
      return { kind: 'noRecipe', missing: [] }
    case 'blocked':
      return heldByLimit(state, defs, planet, b) ? null : { kind: 'blocked', missing: [] }
    case 'idle': {
      const waiting = missingInputs(defs, creature, b)
      return waiting === null ? null : { kind: 'starved', missing: waiting.missing.map((m) => m.item) }
    }
    default:
      return null
  }
}

/** Every problem right now, planet by planet in the order the buildings were placed. */
export function problemsNow(state: GameState, defs: Defs): Problem[] {
  const out: Problem[] = []
  for (const planet of Object.keys(state.planets) as PlanetId[]) {
    const p = state.planets[planet]
    if (!p.unlocked) continue
    for (const b of p.buildings) {
      const problem = problemOf(state, defs, planet, b)
      if (problem !== null) out.push({ planet, id: b.id, ...problem })
    }
  }
  return out
}

/** The next tracker state from what is wrong at `state.tick`. A tick that went backwards starts over. */
export function trackAlerts(prev: AlertState, state: GameState, now: Problem[]): AlertState {
  const tick = state.tick
  const before = tick < prev.tick ? [] : prev.entries
  const keyOf = (p: Problem): string => `${p.planet}:${p.id}`
  const old = new Map(before.map((e) => [keyOf(e), e]))
  const entries: TrackedProblem[] = now.map((p) => {
    const was = old.get(keyOf(p))
    old.delete(keyOf(p))
    const since = was?.since ?? tick
    return { ...p, since, lastSeen: tick, shown: (was?.shown ?? false) || tick - since >= ALERT_SHOW_TICKS }
  })
  // A shown problem that has just cleared stays for a moment; a pending one starts over.
  for (const e of old.values()) {
    if (e.shown && tick - e.lastSeen < ALERT_CLEAR_TICKS && state.planets[e.planet].buildings.some((b) => b.id === e.id)) entries.push(e)
  }
  entries.sort((a, b) => a.id - b.id)
  return { tick, entries }
}

/** A muted alert: one problem kind on one building, as stored in the UI prefs. */
export type Mute = { planet: PlanetId; id: number; kind: ProblemKind }

export function muteKey(p: Mute): string {
  return `${p.planet}:${p.id}:${p.kind}`
}

export function parseMuteKey(key: string): Mute {
  const [planet, id, kind] = key.split(':')
  return { planet: planet as PlanetId, id: Number(id), kind: kind as ProblemKind }
}

/** The problems that are not muted. A different kind of problem on a muted building still passes. */
export function unmuted<T extends Problem>(problems: T[], muted: readonly string[]): T[] {
  return problems.filter((p) => !muted.includes(muteKey(p)))
}

/** Mutes whose building still exists; the same array when nothing is dropped. */
export function pruneMutes(muted: string[], state: GameState): string[] {
  const kept = muted.filter((key) => {
    const m = parseMuteKey(key)
    return state.planets[m.planet]?.buildings.some((b) => b.id === m.id) === true
  })
  return kept.length === muted.length ? muted : kept
}

/** The problems old enough to show. */
export function shownAlerts(alerts: AlertState): TrackedProblem[] {
  return alerts.entries.filter((e) => e.shown)
}

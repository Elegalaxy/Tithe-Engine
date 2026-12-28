// Situational tips (plan T4, GAME_DESIGN 14b), pure. Short one-line hints that sit outside the
// chapter sequence and show when the player hits a known snag: a dormant rigged creature, a full
// pen with a trap waiting, a baited trap that is out of bait, a ship short of fuel. Derived from game state
// only (no save field); which tips were already seen lives in the UI-local prefs. `tipsHolding`
// lists every tip whose condition holds right now, in priority order; `situationalHint` is the
// first one the player has not seen. The Assessors' shield toasts are not repeated here.

import { hungerState } from '../sim/creatures.ts'
import { fuelNeeded, shipStatus } from '../sim/ship.ts'
import { trapStatus } from '../sim/traps.ts'
import type { Defs, GameState, PlanetId, Trap } from '../sim/types.ts'
import { TUTORIAL_STEPS, tutorialView } from './tutorial.ts'

function trapsOf(state: GameState, planet: PlanetId): Trap[] {
  return state.planets[planet].buildings.filter((b): b is Trap => b.kind === 'trap')
}

export type TipId = 'dormant' | 'penFull' | 'trapEmpty' | 'shipFuel'

/** Priority order, highest first. */
export const TIP_IDS: readonly TipId[] = ['dormant', 'penFull', 'trapEmpty', 'shipFuel']

/** Game ticks a trap must stay out of bait before its tip may show (5 s), so a fresh set-bait is quiet. */
export const TRAP_EMPTY_GRACE_TICKS = 50

/** Old seen-set keys that still count for a renamed tip (a player who dismissed `trapBait` is not nagged). */
const LEGACY_KEYS: Partial<Record<TipId, string>> = { trapEmpty: 'trapBait' }

/** True when the tip, or its legacy key, is in the seen set. */
export function tipSeen(id: TipId, seen: readonly string[]): boolean {
  const old = LEGACY_KEYS[id]
  return seen.includes(id) || (old !== undefined && seen.includes(old))
}

export type Tip = { id: TipId; text: string }

export function isTipId(v: unknown): v is TipId {
  return typeof v === 'string' && (TIP_IDS as readonly string[]).includes(v)
}

function itemName(defs: Defs, id: string): string {
  return (defs.items[id]?.name ?? id).toLowerCase()
}

/** Every tip whose condition holds now, highest priority first. */
export function tipsHolding(state: GameState, defs: Defs): Tip[] {
  const out: Tip[] = []
  if (state.creatures.some((c) => c.rig !== null && hungerState(c.feed, defs) === 'dormant')) {
    out.push({
      id: 'dormant',
      text: 'A rigged creature has run out of food, so its harness is stalled and blocks its belt. Press Top up on it in the Pen tab, or belt its food into the harness back or side.',
    })
  }
  const planets = Object.keys(state.planets) as PlanetId[]
  const live = planets.filter((p) => state.planets[p].unlocked)
  if (live.some((p) => trapsOf(state, p).some((t) => trapStatus(state, defs, p, t) === 'penFull'))) {
    out.push({
      id: 'penFull',
      text: 'A trap is holding a catch: the pen is full. Retire a creature for essence, or buy more slots in the Pen tab.',
    })
  }
  // While the bait step of the guided opening is on, its own hint already says this.
  const tutorialStep = tutorialView(state).current
  const inBaitStep = tutorialStep !== null && TUTORIAL_STEPS[tutorialStep]?.id === 'bait'
  const cost = defs.tuning.trap.baitCost
  for (const p of inBaitStep ? [] : live) {
    const traps = trapsOf(state, p)
    const i = traps.findIndex((t) => t.bait !== null && !t.armed && t.buffer < cost)
    if (i >= 0) {
      out.push({ id: 'trapEmpty', text: `Trap ${i + 1} is out of bait. Select it and press Load bait, or belt bait in.` })
      break
    }
  }
  if (shipStatus(state, defs) === 'noFuel') {
    out.push({
      id: 'shipFuel',
      text: `The ship burns ${fuelNeeded(state, 'ember', defs)} ${itemName(defs, defs.tuning.ship.fuelItem)} to leave Ember and stock is short. Put a beetle on Render to make more.`,
    })
  }
  return out
}

/** The highest-priority tip whose condition holds and that is not in `seen` or `hold`, or null. */
export function situationalHint(state: GameState, defs: Defs, seen: readonly string[], hold: readonly TipId[] = []): Tip | null {
  return tipsHolding(state, defs).find((t) => !tipSeen(t.id, seen) && !hold.includes(t.id)) ?? null
}

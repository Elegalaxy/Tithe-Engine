// Situational tips (plan T4, GAME_DESIGN 14b), pure. Short one-line hints that sit outside the
// chapter sequence and show when the player hits a known snag: a dormant rigged creature, a full
// pen with a trap waiting, a trap short of bait, a ship short of fuel. Derived from game state
// only (no save field); which tips were already seen lives in the UI-local prefs. `tipsHolding`
// lists every tip whose condition holds right now, in priority order; `situationalHint` is the
// first one the player has not seen. The Assessors' shield toasts are not repeated here.

import { hungerState } from '../sim/creatures.ts'
import { shipStatus } from '../sim/ship.ts'
import { trapStatus } from '../sim/traps.ts'
import type { Defs, GameState, PlanetId, Trap } from '../sim/types.ts'

function trapsOf(state: GameState, planet: PlanetId): Trap[] {
  return state.planets[planet].buildings.filter((b): b is Trap => b.kind === 'trap')
}

export type TipId = 'dormant' | 'penFull' | 'trapBait' | 'shipFuel'

/** Priority order, highest first. */
export const TIP_IDS: readonly TipId[] = ['dormant', 'penFull', 'trapBait', 'shipFuel']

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
      text: 'A trap is holding a catch because the pen is full. Retire a weak creature for essence, or buy slots in the Pen tab.',
    })
  }
  const cost = defs.tuning.trap.baitCost
  for (const p of live) {
    const trap = trapsOf(state, p).find((t) => t.bait !== null && trapStatus(state, defs, p, t) === 'waitingBait' && t.buffer < cost && (state.planets[p].stock[t.bait ?? ''] ?? 0) < cost)
    if (trap !== undefined) {
      out.push({
        id: 'trapBait',
        text: `Each catch costs ${cost} ${itemName(defs, trap.bait ?? '')} and the trap repeats by itself. It waits until stock has enough, and dispensers that take the same item can delay it.`,
      })
      break
    }
  }
  if (shipStatus(state, defs) === 'noFuel') {
    out.push({
      id: 'shipFuel',
      text: `The ship burns ${defs.tuning.ship.fuelPerTrip} ${itemName(defs, defs.tuning.ship.fuelItem)} to leave Ember and stock is short. Put a beetle on Render to make more.`,
    })
  }
  return out
}

/** The highest-priority tip whose condition holds and that is not in `seen`, or null. */
export function situationalHint(state: GameState, defs: Defs, seen: readonly string[]): Tip | null {
  return tipsHolding(state, defs).find((t) => !seen.includes(t.id)) ?? null
}

// Tier-1 end summary (plan Step 20), pure: when the overlay shows and what it lists. Shown while
// `flags.tier1Complete && !flags.endSeen`; "Continue" sends `dismissEnd`. Step 22 may replace the
// overlay with the full EndScreen; this view is only the data (milestone times, seals, shield).

import type { Defs, GameState } from '../sim/types.ts'
import { clockText } from './format.ts'
import { shieldPoints } from './ledger.ts'

export const MILESTONE_LABEL: Record<string, string> = {
  firstCatch: 'First catch',
  firstLine: 'First line running',
  firstBreed: 'First breed',
  shipRepaired: 'Ship repaired',
  firstLaunch: 'First launch',
  landedOnMire: 'Landed on Mire',
  tier1: 'First tithe received',
}

export function endVisible(state: GameState): boolean {
  return state.flags.tier1Complete && !state.flags.endSeen
}

export type EndView = {
  sealsRemitted: number
  shield: number
  creatures: number
  trips: number
  /** Milestones in the order they were reached, with the game clock text. */
  milestones: { id: string; label: string; time: string }[]
}

export function endView(state: GameState, defs: Defs): EndView {
  void defs
  const milestones = Object.entries(state.milestones)
    .sort((a, b) => a[1] - b[1])
    .map(([id, tick]) => ({ id, label: MILESTONE_LABEL[id] ?? id, time: clockText(tick) }))
  return {
    sealsRemitted: state.tribute.offeredTotal,
    shield: Math.floor(shieldPoints(state)),
    creatures: state.creatures.length,
    trips: state.ship.trips,
    milestones,
  }
}

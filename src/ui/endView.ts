// Tier-1 end summary (plan Step 20), pure: when the overlay shows and what it lists. Shown while
// `tribute.tier - 1 > flags.receiptSeen`; "Keep building" sends `dismissEnd`. This view is only the
// data (milestone times, seals, shield, best traits); Step 22 polished the overlay on top of it.

import type { Defs, GameState } from '../sim/types.ts'
import { clockText } from './format.ts'
import { goodsLabel, shieldPoints } from './ledger.ts'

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
  return state.tribute.tier - 1 > state.flags.receiptSeen
}

export type EndView = {
  /** The tier-1 good: its label ("Seals") and how many have been given. */
  goods: string
  remitted: number
  shield: number
  creatures: number
  trips: number
  /** Milestones in the order they were reached, with the game clock text. */
  milestones: { id: string; label: string; time: string }[]
  /** Best trait of the whole stable: speed and yield highest, appetite lowest (lower is better). */
  best: BestTrait[]
}

export type BestTrait = { trait: 'speed' | 'yield' | 'appetite'; label: string; value: number; who: string }

const TRAITS: { trait: BestTrait['trait']; label: string; better: (a: number, b: number) => boolean }[] = [
  { trait: 'speed', label: 'Speed', better: (a, b) => a > b },
  { trait: 'yield', label: 'Yield', better: (a, b) => a > b },
  { trait: 'appetite', label: 'Appetite (lower is better)', better: (a, b) => a < b },
]

/** Best value per trait over all creatures; ties go to the lowest id. Empty with no creatures. */
export function bestTraits(state: GameState, defs: Defs): BestTrait[] {
  const out: BestTrait[] = []
  for (const t of TRAITS) {
    let pick: GameState['creatures'][number] | null = null
    for (const c of state.creatures) if (pick === null || t.better(c[t.trait], pick[t.trait])) pick = c
    if (pick !== null) out.push({ trait: t.trait, label: t.label, value: pick[t.trait], who: `${defs.species[pick.species]?.name ?? pick.species} #${pick.id}` })
  }
  return out
}

export function endView(state: GameState, defs: Defs): EndView {
  const milestones = Object.entries(state.milestones)
    .sort((a, b) => a[1] - b[1])
    .map(([id, tick]) => ({ id, label: MILESTONE_LABEL[id] ?? id, time: clockText(tick) }))
  const good = defs.tuning.tiers[0]?.good ?? 'seal'
  return {
    goods: goodsLabel(defs, good),
    remitted: state.tribute.given[good] ?? 0,
    shield: Math.floor(shieldPoints(state)),
    creatures: state.creatures.length,
    trips: state.ship.trips,
    milestones,
    best: bestTraits(state, defs),
  }
}

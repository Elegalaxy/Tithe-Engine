// Tribute receipt data (plan Steps 20 and T2-5), pure: when the overlay shows and what it lists. Shown
// while `tribute.tier - 1 > flags.receiptSeen`; it covers tier `receiptSeen + 1`, so two tiers completed
// together give two receipts in order. "Keep building" sends `dismissEnd`. Goods and rewards come from
// the tier entry.

import type { Defs, GameState } from '../sim/types.ts'
import { clockText } from './format.ts'
import { ordinal, tierComplete } from './copy.ts'
import { goodsLabel, goodsName, shieldPoints, tierRewards } from './ledger.ts'

export const MILESTONE_LABEL: Record<string, string> = {
  firstCatch: 'First catch',
  firstLine: 'First line running',
  firstBreed: 'First breed',
  firstIngot: 'First ingot',
  firstFuel: 'First fuel',
  firstCloth: 'First cloth',
  firstSeal: 'First seal',
  firstResin: 'First resin',
  firstCenser: 'First censer',
  firstShroud: 'First shroud',
  firstReliquary: 'First reliquary',
  shipRepaired: 'Ship repaired',
  firstLaunch: 'First launch',
  landedOnMire: 'Landed on Mire',
  landedOnRime: 'Landed on Rime',
  tier1: 'First tithe received',
  tier2: 'Second tithe received',
  tier3: 'Third tithe received',
}

export function endVisible(state: GameState): boolean {
  return state.tribute.tier - 1 > state.flags.receiptSeen
}

export type EndView = {
  /** The tier this receipt covers, its heading ("Second tithe received") and the Assessors' text. */
  tier: number
  title: string
  text: string
  /** What the tier granted, as key-value rows. */
  rewards: { label: string; value: string }[]
  /** That tier's good: its label ("Seals") and how many have been given. */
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

function rewardRows(defs: Defs, tier: number): EndView['rewards'] {
  const r = tierRewards(defs, tier)
  const rows: EndView['rewards'] = []
  if (r.harnessTier !== undefined) rows.push({ label: 'Harness tier permitted', value: String(r.harnessTier) })
  if ((r.penSlots ?? 0) > 0) rows.push({ label: 'Pen slots per world', value: `+${r.penSlots}` })
  if (r.shipCapacity !== undefined) rows.push({ label: 'Ship hold', value: String(r.shipCapacity) })
  const ground = defs.planets.ember.expansion
  if (r.expandGrid === true && ground !== undefined) rows.push({ label: 'Ground on each world', value: `${ground.width} \u00d7 ${ground.height}` })
  return rows
}

export function endView(state: GameState, defs: Defs): EndView {
  const milestones = Object.entries(state.milestones)
    .sort((a, b) => a[1] - b[1])
    .map(([id, tick]) => ({ id, label: MILESTONE_LABEL[id] ?? id, time: clockText(tick) }))
  const tier = Math.min(state.flags.receiptSeen + 1, defs.tuning.tiers.length)
  const entry = defs.tuning.tiers[tier - 1]
  const good = entry?.good ?? 'seal'
  const word = ordinal(tier)
  return {
    tier,
    title: `${word.charAt(0).toUpperCase()}${word.slice(1)} tithe received`,
    text: tierComplete(tier, entry?.needed ?? state.tribute.given[good] ?? 0, tierRewards(defs, tier), goodsName(defs, good)),
    rewards: rewardRows(defs, tier),
    goods: goodsLabel(defs, good),
    remitted: state.tribute.given[good] ?? 0,
    shield: Math.floor(shieldPoints(state)),
    creatures: state.creatures.length,
    trips: state.ship.trips,
    milestones,
    best: bestTraits(state, defs),
  }
}

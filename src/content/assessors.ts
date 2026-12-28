// The Assessors' correspondence (plan T2-5, P3-7): lines, per tier, that hint at the creature-farm past without
// stating it. A line is received once its tribute tier is being paid and `atGiven` of that tier's good
// have been given, or once that tier is behind. Derived from state alone, so there is no save field.

import type { GameState } from '../sim/types.ts'
import { TUNING } from './tuning.ts'

export type AssessorLine = { id: string; tier: number; atGiven: number; text: string }

export const ASSESSOR_LINES: readonly AssessorLine[] = [
  { id: 'opened', tier: 2, atGiven: 0, text: 'The second account is opened. Censers are required. Their use is not a matter for the holding.' },
  { id: 'smell', tier: 2, atGiven: 1, text: 'The first censer burns correctly. It is remembered here, this smell.' },
  { id: 'stables', tier: 2, atGiven: 10, text: 'Earlier holdings were also diligent. Their stables were larger.' },
  { id: 'names', tier: 2, atGiven: 20, text: 'It is noted that the holding names its creatures. This was once discouraged.' },
  { id: 'farm', tier: 2, atGiven: TUNING.tiers[1]?.needed ?? 30, text: 'The account is satisfied. Ember has always been a productive farm.' },
  { id: 'third', tier: 3, atGiven: 0, text: 'The third account is opened. Reliquaries are required. What is placed in them is already accounted for.' },
  { id: 'notEmpty', tier: 3, atGiven: 1, text: 'The first reliquary was not empty. This is as expected.' },
  { id: 'rimeHolding', tier: 3, atGiven: 15, text: 'Rime was a holding once. Its creatures were transferred.' },
  { id: 'kept', tier: 3, atGiven: TUNING.tiers[2]?.needed ?? 30, text: 'The account is satisfied. The holding is reminded that it, too, is kept.' },
]

/** Lines received so far, oldest first. */
export function linesReceived(state: GameState): AssessorLine[] {
  const { tier, given } = state.tribute
  return ASSESSOR_LINES.filter((l) => {
    const good = TUNING.tiers[l.tier - 1]?.good
    return tier > l.tier || (tier === l.tier && good !== undefined && (given[good] ?? 0) >= l.atGiven)
  })
}

// Copy builders (UI_DESIGN section 5). Game voice: warm, plain, second person, no exclamation
// marks. Assessors' voice (ledger toasts): formal, impersonal, passive, no "you", no
// contractions. Step 20 wires these to sim events; here they are pure string builders.

import type { PlanetId } from '../sim/types.ts'

const ORDINAL = ['first', 'second', 'third', 'fourth'] as const
const NUMBER_WORD = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'] as const

export function ordinal(tier: number): string {
  return ORDINAL[tier - 1] ?? `tier ${tier}`
}

function numberWord(n: number): string {
  return NUMBER_WORD[n] ?? String(n)
}

/** Game: a seal was accepted at the altar. */
export function sealOffered(offered: number, needed: number, tier = 1): string {
  return `Seal offered. ${offered} of ${needed} toward the ${ordinal(tier)} tithe.`
}

/** Ledger: first warning (shield reached the notice threshold). */
export function noticeOfArrears(planetName: string, points: number): string {
  return `NOTICE OF ARREARS. The shield over ${planetName} stands at ${points}. Remittance is expected.`
}

/** Ledger: final warning before the levy line. */
export function finalNotice(planetName: string, points: number): string {
  return `FINAL NOTICE. At ${points}, a levy will be taken from the stores of ${planetName}.`
}

/** Ledger: the Cut. `nextIn` is a m:ss clock string. */
export function levyTaken(taken: readonly { qty: number; name: string }[], planetName: string, nextIn: string): string {
  const list = taken.map((t) => `${t.qty} ${t.name.toLowerCase()}`).join(', ')
  return `LEVY TAKEN. ${list} removed from the stores of ${planetName}. Next levy in ${nextIn}.`
}

/** Ledger: lockdown begins. */
export function lockdownOn(endsAtPoints: number): string {
  return `LOCKDOWN. Shield exhausted. All output of the holding is halved until the account reaches ${endsAtPoints}.`
}

/** Ledger: lockdown ends. */
export function lockdownLifted(points: number): string {
  return `LOCKDOWN LIFTED. Account at ${points}. Output restored.`
}

/** What a completed tier grants; an absent (or zero) entry is not mentioned. */
export type TierRewards = { harnessTier?: number; penSlots?: number; shipCapacity?: number; expandGrid?: boolean }

/** Ledger: a tribute tier is complete. */
export function tierComplete(tier: number, remitted: number, rewards: TierRewards, goods = 'seals'): string {
  const parts = [`${ordinal(tier).toUpperCase()} TITHE RECEIVED IN FULL.`, `${remitted} ${goods} remitted.`]
  if (rewards.harnessTier !== undefined) parts.push(`Harness tier ${rewards.harnessTier} is permitted.`)
  if ((rewards.penSlots ?? 0) > 0) parts.push(`${numberWord(rewards.penSlots ?? 0)} pen slots granted per world.`)
  if (rewards.shipCapacity !== undefined) parts.push(`The hold is extended to ${rewards.shipCapacity}.`)
  if (rewards.expandGrid === true) parts.push('Further ground is granted on both worlds.')
  return parts.join(' ')
}

/** Game: the ship reached a planet. */
export function shipLanded(planet: PlanetId, planetName: string): string {
  switch (planet) {
    case 'ember':
      return `The ship is back on ${planetName}. Cargo is in the stores.`
    case 'mire':
      return `The ship has reached ${planetName}. Spore beds are open for harnesses.`
    case 'rime':
      return `The ship has reached ${planetName}. Salt pans are open for harnesses.`
  }
}

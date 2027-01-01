// "Made and used" table (QoL plan Q5), pure. Rates come from the save's per-planet `made` / `used`
// counters (sim/tally.ts): the live counter minus the oldest flow sample of the last 10 minutes, over
// the time since it. With under a minute of history there is no rate, so the panel shows a dash rather
// than a wild first figure. "Waiting" counts the harnesses starved of an item (alerts.ts), which covers
// lines belted straight from harness to harness that the counters never see.

import { TICKS_PER_SECOND } from '../sim/constants.ts'
import type { Defs, FlowSample, GameState, ItemId, PlanetId } from '../sim/types.ts'
import type { Problem } from './alerts.ts'
import { itemOrder } from './knownItems.ts'

const TICKS_PER_MINUTE = TICKS_PER_SECOND * 60
/** The shortest history that gives a rate. */
const MIN_SPAN_TICKS = TICKS_PER_MINUTE

/** The oldest sample inside the window that is old enough to measure from, or null. */
export function rateBase(flow: readonly FlowSample[], tick: number, windowTicks: number): FlowSample | null {
  return flow.find((s) => tick - s.tick <= windowTicks && tick - s.tick >= MIN_SPAN_TICKS) ?? null
}

export type ProductionRow = { item: ItemId; name: string; made: number | null; used: number | null; waiting: number }

/** One row per unlocked item in definition order. `starved` are the shown alerts of any planet. */
export function productionRows(state: GameState, defs: Defs, planet: PlanetId, starved: readonly Problem[]): ProductionRow[] {
  const p = state.planets[planet]
  const base = rateBase(p.flow, state.tick, defs.tuning.offline.flowWindowTicks)
  const rate = (counter: 'made' | 'used', item: ItemId): number | null =>
    base === null ? null : ((p[counter][item] ?? 0) - (base[counter][item] ?? 0)) / ((state.tick - base.tick) / TICKS_PER_MINUTE)
  return itemOrder(state, defs).map((item) => ({
    item,
    name: defs.items[item]?.name ?? item,
    made: rate('made', item),
    used: rate('used', item),
    waiting: starved.filter((a) => a.planet === planet && a.kind === 'starved' && a.missing.includes(item)).length,
  }))
}

/** One decimal, a plain zero, or an em dash when unknown. */
export function rateText(rate: number | null): string {
  if (rate === null) return '—'
  const r = Math.round(rate * 10) / 10
  return r === 0 ? '0' : r.toFixed(1)
}

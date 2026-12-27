// Stock panel logic (plan Step 20), pure: the stock table with a net-per-minute column and the
// Assessors' account lines (shield, drain, tribute, next levy, lockdown). Net per minute reads the
// planet's rolling `flow` samples (filled by Step 15); with fewer than two samples it is null and the
// panel shows a dash instead of a made-up number.

import { TICKS_PER_SECOND } from '../sim/constants.ts'
import type { Defs, FlowSample, GameState, ItemId, PlanetId } from '../sim/types.ts'
import { clockText } from './format.ts'
import { itemOrder } from './knownItems.ts'
import { drainPerMinute, ledgerStage, nextLevyTicks, shieldPoints, tributeProgress } from './ledger.ts'
import type { LedgerStage } from './ledger.ts'

const TICKS_PER_MINUTE = TICKS_PER_SECOND * 60

/** Net change of `item` per minute over the flow window, or null when there is no window yet. */
export function netPerMinute(flow: readonly FlowSample[], item: ItemId): number | null {
  if (flow.length < 2) return null
  const first = flow[0]
  const last = flow[flow.length - 1]
  const span = last.tick - first.tick
  if (span <= 0) return null
  return ((last.stock[item] ?? 0) - (first.stock[item] ?? 0)) / (span / TICKS_PER_MINUTE)
}

export type StockRow = { item: ItemId; name: string; qty: number; net: number | null }

/** One row per unlocked item in definition order, including empty ones so the table keeps its shape within a tier. */
export function stockRows(state: GameState, defs: Defs, planet: PlanetId): StockRow[] {
  const p = state.planets[planet]
  return itemOrder(state, defs).map((item) => ({
    item,
    name: defs.items[item]?.name ?? item,
    qty: p.stock[item] ?? 0,
    net: netPerMinute(p.flow, item),
  }))
}

/** Signed one-decimal rate with an arrow ("▲ +1.5", "▼ -0.4", "0"), or an em dash when unknown. */
export function netText(net: number | null): string {
  if (net === null) return '—'
  const r = Math.round(net * 10) / 10
  if (r === 0) return '0'
  return r > 0 ? `▲ +${r}` : `▼ ${r}`
}

export type AccountView = {
  stage: LedgerStage
  points: number
  /** Points lost per minute (0 during grace). */
  drain: number
  offered: number
  needed: number
  /** The current tier good's plural, e.g. "seals". */
  goods: string
  /** Clock text of the time to the next cut, or null while the shield is at or above the cut line. */
  nextLevy: string | null
  lockdown: boolean
}

export function accountView(state: GameState, defs: Defs): AccountView {
  const { offered, needed, goods } = tributeProgress(state, defs)
  const ticks = nextLevyTicks(state, defs)
  return {
    stage: ledgerStage(state, defs),
    points: Math.floor(shieldPoints(state)),
    drain: drainPerMinute(state, defs),
    offered,
    needed,
    goods,
    nextLevy: ticks === null ? null : clockText(ticks),
    lockdown: state.shield.lockdown,
  }
}

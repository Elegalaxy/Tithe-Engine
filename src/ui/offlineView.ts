// Welcome-back view model (plan Step 21), pure. Turns an `OfflineReport` into the rows the dialog
// draws: time away (with a note when the offline cap applied), stock gained per planet, and the
// Assessors' part (goods offered, shield before and after, lockdown, tier). Game voice for the first
// part, ledger voice for the second. `mergeWelcome` joins two reports when a second absence ends
// before the first dialog was shown.

import { SHIELD_UNITS_PER_POINT, TICKS_PER_SECOND } from '../sim/constants.ts'
import type { OfflineReport } from '../sim/offline.ts'
import { PLANET_IDS } from '../sim/types.ts'
import type { Defs, PlanetId } from '../sim/types.ts'
import { ordinal } from './copy.ts'
import { endVisible } from './endView.ts'
import { goodsLabel } from './ledger.ts'
import type { Snapshot } from './store.ts'
import type { UiState } from './uiState.ts'

export type WelcomeStockRow = { id: string; name: string; delta: number }
export type WelcomePlanet = { planet: PlanetId; name: string; rows: WelcomeStockRow[] }
export type WelcomeOffered = { id: string; label: string; qty: number }
export type WelcomeNote = { id: string; voice: 'game' | 'ledger'; text: string }

export type WelcomeView = {
  /** Time away, e.g. "3 h 12 min". */
  away: string
  /** Time that counted (the offline cap), same format. */
  counted: string
  /** Set when the cap cut the absence short. */
  cappedNote: string | null
  planets: WelcomePlanet[]
  /** One row per tribute good; the tier-1 good is listed with 0 when nothing was offered. */
  offered: WelcomeOffered[]
  /** Shield points, whole numbers. */
  shieldBefore: number
  shieldAfter: number
  drained: number
  gained: number
  notes: WelcomeNote[]
  /** Kept so two views can be merged. */
  source: { elapsedTicks: number; appliedTicks: number; capped: boolean }
}

/** "45 s", "12 min", "3 h 12 min" for a tick count. */
export function durationText(ticks: number): string {
  const total = Math.max(0, Math.floor(ticks / TICKS_PER_SECOND))
  if (total < 60) return `${total} s`
  const minutes = Math.floor(total / 60)
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

export function welcomeView(report: OfflineReport, defs: Defs): WelcomeView {
  const planets: WelcomePlanet[] = []
  for (const planet of PLANET_IDS) {
    const delta = report.stockDelta[planet]
    const rows: WelcomeStockRow[] = []
    for (const id of defs.itemOrder) {
      const d = delta[id] ?? 0
      if (d !== 0) rows.push({ id, name: defs.items[id]?.name ?? id, delta: d })
    }
    // Items outside itemOrder (should not happen) still show, after the ordered ones.
    for (const id of Object.keys(delta)) {
      if (!defs.itemOrder.includes(id) && (delta[id] ?? 0) !== 0) rows.push({ id, name: defs.items[id]?.name ?? id, delta: delta[id] ?? 0 })
    }
    if (rows.length > 0) planets.push({ planet, name: defs.planets[planet].name, rows })
  }
  const notes: WelcomeNote[] = []
  if (report.lockdownStarted) notes.push({ id: 'lockdown', voice: 'ledger', text: 'The shield failed while the account was unattended. Lockdown is in force.' })
  if (report.lockdownEnded) notes.push({ id: 'lockdownEnded', voice: 'ledger', text: 'Remittance restored the shield. Lockdown is lifted.' })
  for (const tier of report.tiersCompleted) {
    notes.push({ id: `tier${tier}`, voice: 'ledger', text: `The ${ordinal(tier)} tithe was completed in your absence. A receipt follows.` })
  }
  if (report.ranOut !== null) {
    const item = defs.items[report.ranOut.item]?.name ?? report.ranOut.item
    notes.push({ id: 'ranOut', voice: 'game', text: `${item} ran out, so some work stopped early.` })
  }
  if (report.metersSetHungry) notes.push({ id: 'hungry', voice: 'game', text: 'The creatures went hungry while you were away. Top up their troughs.' })
  const offered: WelcomeOffered[] = defs.itemOrder
    .filter((id) => (report.offered[id] ?? 0) > 0)
    .map((id) => ({ id, label: goodsLabel(defs, id), qty: report.offered[id] ?? 0 }))
  if (offered.length === 0) {
    const first = defs.tuning.tiers[0]?.good ?? 'seal'
    offered.push({ id: first, label: goodsLabel(defs, first), qty: 0 })
  }
  const cap = durationText(report.appliedTicks)
  return {
    away: durationText(report.elapsedTicks),
    counted: cap,
    cappedNote: report.capped ? `Only the first ${cap} of your absence counted.` : null,
    planets,
    offered,
    shieldBefore: Math.round(report.shieldPointsBefore),
    shieldAfter: Math.round(report.shieldPointsAfter),
    drained: Math.round((report.shieldDrained / SHIELD_UNITS_PER_POINT) * 10) / 10,
    gained: Math.round((report.shieldGained / SHIELD_UNITS_PER_POINT) * 10) / 10,
    notes,
    source: { elapsedTicks: report.elapsedTicks, appliedTicks: report.appliedTicks, capped: report.capped },
  }
}

/** True when the Assessors' block has anything to say (goods offered, a shield change, or a ledger note). */
export function hasLedgerPart(v: WelcomeView): boolean {
  return v.offered.some((o) => o.qty > 0) || v.shieldBefore !== v.shieldAfter || v.drained > 0 || v.gained > 0 || v.notes.some((n) => n.voice === 'ledger')
}

/** Two absences shown as one: times and gains add up, the shield runs from the first "before" to the last "after". */
export function mergeWelcome(a: WelcomeView, b: WelcomeView): WelcomeView {
  const planets: WelcomePlanet[] = []
  for (const planet of PLANET_IDS) {
    const pa = a.planets.find((p) => p.planet === planet)
    const pb = b.planets.find((p) => p.planet === planet)
    if (pa === undefined && pb === undefined) continue
    const rows = new Map<string, WelcomeStockRow>()
    for (const r of [...(pa?.rows ?? []), ...(pb?.rows ?? [])]) {
      const prev = rows.get(r.id)
      rows.set(r.id, { ...r, delta: (prev?.delta ?? 0) + r.delta })
    }
    const merged = [...rows.values()].filter((r) => r.delta !== 0)
    if (merged.length > 0) planets.push({ planet, name: (pa ?? pb)?.name ?? planet, rows: merged })
  }
  const notes = [...a.notes]
  for (const n of b.notes) if (!notes.some((x) => x.id === n.id)) notes.push(n)
  const offered = new Map<string, WelcomeOffered>()
  for (const o of [...a.offered, ...b.offered]) offered.set(o.id, { ...o, qty: (offered.get(o.id)?.qty ?? 0) + o.qty })
  // A zero placeholder row is dropped once a real good is listed.
  const offeredRows = [...offered.values()].filter((o, _i, all) => o.qty > 0 || all.every((x) => x.qty === 0))
  const source = {
    elapsedTicks: a.source.elapsedTicks + b.source.elapsedTicks,
    appliedTicks: a.source.appliedTicks + b.source.appliedTicks,
    capped: a.source.capped || b.source.capped,
  }
  const counted = durationText(source.appliedTicks)
  return {
    away: durationText(source.elapsedTicks),
    counted,
    cappedNote: source.capped ? `Only part of your absence counted (${counted} in all).` : null,
    planets,
    offered: offeredRows,
    shieldBefore: a.shieldBefore,
    shieldAfter: b.shieldAfter,
    drained: Math.round((a.drained + b.drained) * 10) / 10,
    gained: Math.round((a.gained + b.gained) * 10) / 10,
    notes,
    source,
  }
}

/** True when the welcome-back dialog may open now: nothing else modal is showing (it stays queued otherwise). */
export function welcomeReady(snap: Snapshot, ui: UiState): boolean {
  return ui.welcome !== null && ui.problem === null && !ui.helpOpen && !ui.settingsOpen && !endVisible(snap.state)
}

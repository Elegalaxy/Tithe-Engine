// Flow tracking and offline catch-up (plan Step 15, GAME_DESIGN 4 and 15 D6, D7).
// Online all unlocked planets tick fully; the per-line rates below are used ONLY by `applyOffline`, never a tick replay.
//
// Flow samples (`stepFlow`, run each tick after the shield): every flowWindowTicks / (flowSamples - 1) ticks
//   (600) each unlocked planet pushes `{ tick, stock, offered, made, used }` and keeps the last `flowSamples` (11), so
//   the window spans 10 minutes. `offered` is the cumulative `tribute.given` per good (monotonic, keeps counting after
//   a tier ends) on Ember, where the altar lives, and {} elsewhere. `made` and `used` are the planet's cumulative
//   supply and use counters (tally.ts); ship moves are in neither, so cargo in flight is no loss. `stock` is for the
//   UI only. Fewer than 2 samples = zero rate.
//
// applyOffline(state, defs, elapsedTicks) -> { state, report } (pure, no RNG, no Date; the caller passes the ticks):
//   real = min(elapsed, capTicks). effective = min(real, fullRateTicks) + floor(rest x overflowPct / 100).
//   Materials (`planetStops`): each planet's effective ticks end when its first ingredient (rigged recipe inputs and
//   dispenser items) would run out, stock x windowTicks / drain, where drain = used - made over the window. A drain
//   of `drainSlack` items or fewer is noise. An ingredient on a ship manifest is pooled over all planets (and, for
//   what is held now, the hold). A planet that stops also stops those it ships an ingredient to.
//   Each planet: net = floor((made - used over the window) x planetTicks / windowTicks) per item; for a shipped item
//   the surplus planets cover the deficit planets. stock never goes below 0 (a shipped item's shortfall comes out of
//   the other planets' stock), and a gain never lifts it above the Intake stock limit for the item (intake.ts
//   intakeCaps). Each good offered (Ember's ticks) uses the same formula on its cumulative counter and adds that
//   good's own `shieldPerGood` points; tiers are re-checked.
//   Shield: drain = floor(real x shieldDrainPerTick x permille / 1000) for the drain tier (shield.ts `drainTier`) at the start (D7: the
//   per-mille falls by tier so 8 h always drains about 72 points); no drain before landing or when shield is off.
//   Net shield is clamped to 0..100. The Assessors' cut does not run offline (D6); lockdown is checked at the end.
//   Real ticks over hungryAfterTicks set every creature's feed to hungryMeterPct of the meter (D6: <= 2 h unchanged).
//   `state.tick` advances by `real` (eggs mature); flow samples are replaced by one fresh sample per planet
//   because the old window no longer describes the present.

import { SHIELD_MAX_POINTS, SHIELD_UNITS_PER_POINT } from './constants.ts'
import { activeRecipe } from './harness.ts'
import { intakeCaps, riggedOn } from './intake.ts'
import { checkTiers, drainTier, shieldDrainPerTick } from './shield.ts'
import { PLANET_IDS } from './types.ts'
import type { Defs, FlowSample, GameState, ItemId, PlanetId, SimEvent } from './types.ts'

export type OfflineReport = {
  /** Ticks the caller said had passed, and the ticks actually applied (capped). */
  elapsedTicks: number
  appliedTicks: number
  capped: boolean
  /** Ticks counted at the flow rate after the 100% / 50% rule. */
  effectiveTicks: number
  /** The first ingredient to run out before `effectiveTicks`, and the planet it stopped; null when none did. */
  ranOut: { planet: PlanetId; item: ItemId; ticks: number } | null
  /** Net stock change actually applied, per planet and item (zero entries omitted). */
  stockDelta: Record<PlanetId, Record<ItemId, number>>
  /** Goods offered at the altar during the absence, per item (zero entries omitted). */
  offered: Record<ItemId, number>
  shieldBefore: number
  shieldAfter: number
  /** Shield points, for display. */
  shieldPointsBefore: number
  shieldPointsAfter: number
  shieldDrained: number
  shieldGained: number
  lockdownStarted: boolean
  lockdownEnded: boolean
  /** Tier numbers completed by this catch-up, in order. */
  tiersCompleted: number[]
  metersSetHungry: boolean
  /** Always 0: the Assessors' cut does not run offline (D6). Kept so the UI summary has a stable shape. */
  cuts: number
  events: SimEvent[]
}

/** Ticks between flow samples. */
export function flowIntervalTicks(defs: Defs): number {
  const o = defs.tuning.offline
  if (o === undefined) return 0
  return Math.max(1, Math.floor(o.flowWindowTicks / Math.max(1, o.flowSamples - 1)))
}

/** Flow hook, run each tick before `tick` advances. Mutates `state`. */
export function stepFlow(state: GameState, defs: Defs): void {
  const interval = flowIntervalTicks(defs)
  if (interval === 0 || state.tick === 0 || state.tick % interval !== 0) return
  for (const id of PLANET_IDS) pushSample(state, defs, id)
}

function pushSample(state: GameState, defs: Defs, id: PlanetId): void {
  const planet = state.planets[id]
  if (!planet.unlocked) return
  const sample: FlowSample = {
    tick: state.tick,
    stock: { ...planet.stock },
    offered: id === 'ember' ? { ...state.tribute.given } : {},
    made: { ...planet.made },
    used: { ...planet.used },
  }
  planet.flow.push(sample)
  const max = defs.tuning.offline.flowSamples
  while (planet.flow.length > max) planet.flow.shift()
}

/** Effective ticks for `real` offline ticks: full rate up to fullRateTicks, then overflowPct. */
export function effectiveTicks(real: number, defs: Defs): number {
  const o = defs.tuning.offline
  const full = Math.min(real, o.fullRateTicks)
  return full + Math.floor((Math.max(0, real - o.fullRateTicks) * o.overflowPct) / 100)
}

/** Shield units drained offline for `real` capped ticks at the given tribute tier. */
export function offlineShieldDrain(state: GameState, defs: Defs, real: number): number {
  const o = defs.tuning.offline
  if (defs.tuning.shield?.enabled !== true) return 0
  const permille = o.shieldDrainPermille[Math.min(Math.max(drainTier(state, defs), 1), o.shieldDrainPermille.length) - 1] ?? 0
  return Math.floor((real * shieldDrainPerTick(state, defs) * permille) / 1000)
}

/** Items a planet consumes: inputs of the recipes its rigged harnesses run, and what its dispensers pull. */
function ingredientsOf(state: GameState, defs: Defs, id: PlanetId): Set<ItemId> {
  const found = new Set<ItemId>()
  const planet = state.planets[id]
  if (!planet.unlocked) return found
  for (const b of planet.buildings) {
    if (b.kind === 'dispenser' && b.item !== null) found.add(b.item)
    if (b.kind !== 'harness') continue
    const creature = riggedOn(state, b)
    const species = creature === undefined ? undefined : defs.species[creature.species]
    const recipe = species === undefined ? null : activeRecipe(defs, species, b)
    for (const item of Object.keys(recipe?.inputs ?? {})) found.add(item)
  }
  return found
}

type Stop = { ticks: number; item: ItemId }

/** A planet's sample window: its change in made and used per item, over `ticks`. */
type Window = { ticks: number; made: Record<ItemId, number>; used: Record<ItemId, number> }

/** The window of a planet's flow from its first sample at or after `from` to its last; null with fewer than 2 samples. */
function windowOf(flow: readonly FlowSample[], from = 0): Window | null {
  const first = flow.find((s) => s.tick >= from)
  const last = flow[flow.length - 1]
  if (first === undefined || last === undefined || last.tick <= first.tick) return null
  const delta = (a: Record<ItemId, number>, b: Record<ItemId, number>): Record<ItemId, number> =>
    Object.fromEntries(Object.keys(b).map((item) => [item, (b[item] ?? 0) - (a[item] ?? 0)]))
  return { ticks: last.tick - first.tick, made: delta(first.made, last.made), used: delta(first.used, last.used) }
}

/** True when any open planet's manifest carries the item. */
function isShipped(state: GameState, open: readonly PlanetId[], item: ItemId): boolean {
  return open.some((id) => (state.ship.manifest[id][item] ?? 0) > 0)
}

/**
 * Per planet, the effective ticks until its first ingredient runs out (planets that never do are absent).
 * An ingredient on a ship manifest counts as one stock over all planets (and, for what is held now, the hold), with
 * one supply and use, so neither a delivery nor cargo in flight is a drain.
 */
function planetStops(state: GameState, defs: Defs, eff: number): Partial<Record<PlanetId, Stop>> {
  const slack = defs.tuning.offline.drainSlack
  const open = PLANET_IDS.filter((id) => state.planets[id].unlocked)
  const ingredients = { ember: ingredientsOf(state, defs, 'ember'), mire: ingredientsOf(state, defs, 'mire'), rime: ingredientsOf(state, defs, 'rime') }
  const stops: Partial<Record<PlanetId, Stop>> = {}
  const stopAt = (id: PlanetId, stop: Stop): boolean => {
    if (stop.ticks >= (stops[id]?.ticks ?? eff)) return false
    stops[id] = stop
    return true
  }
  for (const id of open) {
    const flow = state.planets[id].flow
    const own = windowOf(flow)
    if (own === null) continue
    const from = flow[0]?.tick ?? 0
    for (const item of defs.itemOrder) {
      if (!ingredients[id].has(item)) continue
      const pooled = isShipped(state, open, item)
      let drain = 0
      let held = pooled ? (state.ship.cargo[item] ?? 0) : 0
      for (const p of pooled ? open : [id]) {
        const w = windowOf(state.planets[p].flow, from)
        drain += (w?.used[item] ?? 0) - (w?.made[item] ?? 0)
        held += state.planets[p].stock[item] ?? 0
      }
      if (drain > slack) stopAt(id, { item, ticks: Math.floor((held * own.ticks) / drain) })
      // Guard: a fall in stock levels stops the planet too (the earlier stop wins). The counters alone over-credit
      // factories whose ship has no launch fuel, or whose line was switched off inside the window.
      let fall = 0
      for (const p of pooled ? open : [id]) {
        const samples = state.planets[p].flow
        fall += (samples.find((s) => s.tick === from)?.stock[item] ?? 0) - (samples[samples.length - 1]?.stock[item] ?? 0)
      }
      if (fall > slack) stopAt(id, { item, ticks: Math.floor((held * own.ticks) / fall) })
    }
  }
  // A stopped planet stops the planets it ships an ingredient to.
  let changed = true
  while (changed) {
    changed = false
    for (const from of open) {
      const stop = stops[from]
      if (stop === undefined) continue
      for (const to of open) {
        if (to === from) continue
        const supplies = [...ingredients[to]].some((item) => (state.ship.manifest[from][item] ?? 0) > 0)
        if (supplies && stopAt(to, stop)) changed = true
      }
    }
  }
  return stops
}

/**
 * Applies each planet's net production (made - used, scaled to its effective ticks) to `draft`'s stock and returns
 * what changed. For a shipped item the surplus planets cover the deficit planets first; what a planet still cannot
 * pay from its own stock comes out of the others'.
 */
function applyStock(
  state: GameState,
  draft: GameState,
  defs: Defs,
  ticksOf: (id: PlanetId) => number,
): OfflineReport['stockDelta'] {
  const open = PLANET_IDS.filter((id) => draft.planets[id].unlocked)
  const windows = open.map((id) => ({ id, w: windowOf(state.planets[id].flow) }))
  const items = new Set(windows.flatMap(({ w }) => (w === null ? [] : [...Object.keys(w.made), ...Object.keys(w.used)])))
  const caps = { ember: intakeCaps(draft, defs, 'ember'), mire: intakeCaps(draft, defs, 'mire'), rime: intakeCaps(draft, defs, 'rime') }
  const delta: OfflineReport['stockDelta'] = { ember: {}, mire: {}, rime: {} }
  for (const item of items) {
    const net = windows.map(({ id, w }) => ({
      id,
      n: w === null ? 0 : Math.floor((((w.made[item] ?? 0) - (w.used[item] ?? 0)) * ticksOf(id)) / w.ticks),
    }))
    const shipped = isShipped(state, open, item)
    if (shipped) {
      for (const short of net) {
        for (const spare of net) {
          const moved = Math.max(0, Math.min(-short.n, spare.n))
          short.n += moved
          spare.n -= moved
        }
      }
    }
    const before = Object.fromEntries(open.map((id) => [id, draft.planets[id].stock[item] ?? 0])) as Record<PlanetId, number>
    let shortfall = 0
    for (const { id, n } of net) {
      // A gain stops at the Intake stock limit; stock already above it stays.
      const cap = caps[id].get(item) ?? Infinity
      const after = n > 0 ? Math.min(before[id] + n, Math.max(before[id], cap)) : before[id] + n
      if (after < 0) shortfall -= after
      if (after !== before[id]) draft.planets[id].stock[item] = Math.max(0, after)
    }
    for (const id of shipped ? open : []) {
      const have = draft.planets[id].stock[item] ?? 0
      const taken = Math.min(have, shortfall)
      if (taken <= 0) continue
      draft.planets[id].stock[item] = have - taken
      shortfall -= taken
    }
    for (const id of open) {
      const change = (draft.planets[id].stock[item] ?? 0) - before[id]
      if (change !== 0) delta[id][item] = change
    }
  }
  return delta
}

export function applyOffline(
  state: GameState,
  defs: Defs,
  elapsedTicks: number,
): { state: GameState; report: OfflineReport } {
  const o = defs.tuning.offline
  const draft = structuredClone(state)
  const elapsed = Number.isFinite(elapsedTicks) ? Math.max(0, Math.floor(elapsedTicks)) : 0
  const real = Math.min(elapsed, o.capTicks)
  const eff = effectiveTicks(real, defs)
  const events: SimEvent[] = []
  const report: OfflineReport = {
    elapsedTicks: elapsed,
    appliedTicks: real,
    capped: elapsed > o.capTicks,
    effectiveTicks: eff,
    ranOut: null,
    stockDelta: { ember: {}, mire: {}, rime: {} },
    offered: {},
    shieldBefore: draft.shield.units,
    shieldAfter: draft.shield.units,
    shieldPointsBefore: draft.shield.units / SHIELD_UNITS_PER_POINT,
    shieldPointsAfter: draft.shield.units / SHIELD_UNITS_PER_POINT,
    shieldDrained: 0,
    shieldGained: 0,
    lockdownStarted: false,
    lockdownEnded: false,
    tiersCompleted: [],
    metersSetHungry: false,
    cuts: 0,
    events,
  }
  if (real <= 0) return { state, report }
  draft.events = []

  const drain = offlineShieldDrain(draft, defs, real)
  let tributeUnits = 0
  const stops = planetStops(state, defs, eff)
  for (const id of PLANET_IDS) {
    const stop = stops[id]
    if (stop !== undefined && stop.ticks < (report.ranOut?.ticks ?? eff)) report.ranOut = { planet: id, ...stop }
  }

  report.stockDelta = applyStock(state, draft, defs, (id) => stops[id]?.ticks ?? eff)
  const altar = draft.planets.ember.flow
  const first = altar[0]
  const last = altar[altar.length - 1]
  if (first !== undefined && last !== undefined && last.tick > first.tick) {
    const ticks = stops.ember?.ticks ?? eff
    for (const good of defs.itemOrder) {
      const n = Math.max(0, Math.floor((((last.offered[good] ?? 0) - (first.offered[good] ?? 0)) * ticks) / (last.tick - first.tick)))
      if (n === 0) continue
      draft.tribute.given[good] = (draft.tribute.given[good] ?? 0) + n
      report.offered[good] = (report.offered[good] ?? 0) + n
      const goodTier = defs.items[good]?.tributeTier ?? 1
      const perGood = defs.tuning.tiers?.[goodTier - 1]?.shieldPerGood ?? defs.tuning.shield?.sealShieldPoints ?? 0
      tributeUnits += n * perGood * SHIELD_UNITS_PER_POINT
    }
  }

  // Shield (before the tier check so the drain uses the tier at the start of the absence).
  const max = SHIELD_MAX_POINTS * SHIELD_UNITS_PER_POINT
  const sh = draft.shield
  if (defs.tuning.shield?.enabled === true) {
    sh.units = Math.min(max, Math.max(0, sh.units - drain + tributeUnits))
    report.shieldDrained = drain
    report.shieldGained = tributeUnits
    const cfg = defs.tuning.shield
    if (!sh.lockdown && sh.units <= 0) {
      sh.lockdown = true
      report.lockdownStarted = true
      events.push({ type: 'lockdown', tick: draft.tick + real, active: true })
    } else if (sh.lockdown && sh.units >= cfg.lockdownEndsAtPoints * SHIELD_UNITS_PER_POINT) {
      sh.lockdown = false
      report.lockdownEnded = true
      events.push({ type: 'lockdown', tick: draft.tick + real, active: false })
    }
  }

  draft.tick += real
  const tierBefore = draft.tribute.tier
  checkTiers(draft, defs)
  for (let n = tierBefore; n < draft.tribute.tier; n += 1) report.tiersCompleted.push(n)
  events.push(...draft.events)

  if (real > o.hungryAfterTicks) {
    const meter = Math.floor((defs.tuning.hunger.feedMaxUnits * o.hungryMeterPct) / 100)
    for (const c of draft.creatures) c.feed = meter
    report.metersSetHungry = true
  }

  for (const id of PLANET_IDS) {
    draft.planets[id].flow = []
    pushSample(draft, defs, id)
  }
  draft.events = events.slice()
  report.shieldAfter = draft.shield.units
  report.shieldPointsAfter = draft.shield.units / SHIELD_UNITS_PER_POINT
  return { state: draft, report }
}

/** Alias used by the UI brief ("catchUp"). */
export const catchUp = applyOffline

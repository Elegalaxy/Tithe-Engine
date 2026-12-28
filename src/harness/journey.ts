// Journey batch runner and report formatting for the scripted player (plan Step 23).
// Pure: no console, no process, no clock. `playerCommand` turns CLI arguments into the lines to
// print plus an exit code, so cli.ts only prints and exits and the whole path is unit-testable.
//   single run : --player --seed <s> [--minutes <n>]   timeline, final stock, shield, diagnostics
//   batch run  : --player --seeds <n> [--seed <base>]  seeds <base>-1 .. <base>-n, percentiles per milestone
//   --json     : one JSON document instead of text lines
//   --policy floor|casual|slow : the perfect bot (default), the casual player with human imperfections, or a much
//                lazier player that lets the shield fall into the cut and lockdown zones
//   every run also reports the stock left unused at the end, per planet and item (overproduction.ts), and the
//   shield pressure (minutes below 50 and 25 points, lockdown, cuts); a batch gives p10/median/p90 of both
//   --until tier1|tier2|tier3 : the tier that ends a run (default tier1); each further tier adds its milestones and
//   the time since the tier before
//   --set path=value : override a tuning number for this run (balance sweeps, plan Step 24)
// Exit codes: 0 every run reached the target tier, 1 bad arguments, 2 at least one run did not finish
// (stalled in a named phase, or ran out of minutes).

import { parsePlayerArgs } from './args.ts'
import type { PlayerCliOptions, Policy, Target } from './args.ts'
import { formatOverBatch, formatOverproduction, overproductionBatch, overproductionReport, targetTier } from './overproduction.ts'
import type { OverBatch } from './overproduction.ts'
import { clock, milestoneIds, phasesFor, runPlayer } from './player.ts'
import type { MilestoneId, PhaseId, PlayerResult } from './player.ts'
import type { Defs, ItemId } from '../sim/types.ts'

/** Pacing targets from GAME_DESIGN section 12 (active human play), shown next to the measured times. */
export const MILESTONE_INFO: Record<MilestoneId, { label: string; target: string }> = {
  firstCatch: { label: 'first catch', target: '~1 min' },
  firstLine: { label: 'first harvest in stock', target: 'first line 5-8 min' },
  firstIngot: { label: 'first ingot', target: '' },
  shipRepaired: { label: 'ship repaired', target: '' },
  firstLaunch: { label: 'first launch', target: '~30 min' },
  landedOnMire: { label: 'landed on Mire', target: '' },
  firstWoven: { label: 'first cloth woven', target: '' },
  clothHome: { label: 'cloth reaches Ember', target: '' },
  firstSeal: { label: 'first seal', target: '~50 min' },
  tier1: { label: 'tier 1 complete', target: '65-75 min' },
  firstResin: { label: 'first resin cured', target: '' },
  resinHome: { label: 'resin reaches Ember', target: '' },
  firstCenser: { label: 'first censer', target: '' },
  tier2: { label: 'tier 2 complete', target: '' },
  landedOnRime: { label: 'landed on Rime', target: '' },
  firstShroud: { label: 'first shroud wrapped', target: '' },
  shroudHome: { label: 'shroud reaches Ember', target: '' },
  firstReliquary: { label: 'first reliquary', target: '' },
  tier3: { label: 'tier 3 complete', target: '' },
}

export type MilestoneSummary = {
  id: MilestoneId
  reached: number
  /** Minutes; null when no run reached it. */
  p10: number | null
  median: number | null
  p90: number | null
}

export type CountSummary = { p10: number; median: number; p90: number }

export type JourneySummary = {
  policy: Policy
  seeds: number
  completed: number
  stalled: { seed: string; phase: PhaseId; reason: string; waitingFor: string[]; inLockdown: boolean; shieldFinal: number }[]
  milestones: MilestoneSummary[]
  shieldMin: { p10: number; median: number; p90: number }
  lockdownMinutesTotal: number
  /** Shield pressure over the seeds (slow policy exercises it; floor and casual normally show zeros). */
  pressure: {
    minutesBelow50: CountSummary
    minutesBelow25: CountSummary
    lockdownMinutes: CountSummary
    cuts: CountSummary
    /** Seeds that entered lockdown, that saw it end again, and that ended the run still in lockdown. */
    lockdownEntered: number
    lockdownRecovered: number
    endedInLockdown: number
  }
  /** End stock per planet and item over the seeds, with the overproduction flags. */
  overproduction: OverBatch
  rejectedTotal: number
  /** Minutes from tier 1 to tier 2 per run that reached both; only for targets past tier 1. */
  tier1To2?: CountSummary
  /** Minutes from tier 2 to tier 3; only for target tier3. */
  tier2To3?: CountSummary
  /** Casual policy only: what the player did per run (null for the floor policy). */
  casualCounts: Record<'breeds' | 'retired' | 'swaps' | 'slotsBought' | 'trapsBought' | 'rejected', CountSummary> | null
}

export type Journey = { results: PlayerResult[]; summary: JourneySummary }

/** Nearest-rank percentile of an ascending list (p in 0..100). */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return Number.NaN
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length))
  return sorted[Math.min(sorted.length, rank) - 1]
}

const minutesOf = (tick: number): number => Math.round((tick / 600) * 10) / 10

const tierGaps = (results: PlayerResult[], from: 'tier1' | 'tier2', to: 'tier2' | 'tier3'): number[] =>
  results.flatMap((r) => {
    const a = r.timeline[from]
    const b = r.timeline[to]
    return a == null || b == null ? [] : [minutesOf(b - a)]
  })

const targetOf = (tier: number): Target => (tier === 3 ? 'tier3' : tier === 2 ? 'tier2' : 'tier1')

function countSummary(values: number[]): CountSummary {
  const sorted = values.slice().sort((a, b) => a - b)
  return { p10: percentile(sorted, 10), median: percentile(sorted, 50), p90: percentile(sorted, 90) }
}

function summarize(results: PlayerResult[], policy: Policy, defs: Defs, until: Target): JourneySummary {
  const milestones: MilestoneSummary[] = milestoneIds(until).map((id) => {
    const times = results
      .map((r) => r.timeline[id])
      .filter((t): t is number => t != null)
      .map(minutesOf)
      .sort((a, b) => a - b)
    return {
      id,
      reached: times.length,
      p10: times.length === 0 ? null : percentile(times, 10),
      median: times.length === 0 ? null : percentile(times, 50),
      p90: times.length === 0 ? null : percentile(times, 90),
    }
  })
  const shields = results.map((r) => Math.round(r.shield.min * 10) / 10).sort((a, b) => a - b)
  const casualCounts =
    policy === 'floor'
      ? null
      : {
          breeds: countSummary(results.map((r) => r.casual?.breeds ?? 0)),
          retired: countSummary(results.map((r) => r.casual?.retired ?? 0)),
          swaps: countSummary(results.map((r) => r.casual?.swaps ?? 0)),
          slotsBought: countSummary(results.map((r) => r.casual?.slotsBought ?? 0)),
          trapsBought: countSummary(results.map((r) => r.casual?.trapsBought ?? 0)),
          rejected: countSummary(results.map((r) => r.rejected.length)),
        }
  const gaps = tierGaps(results, 'tier1', 'tier2')
  const gaps3 = tierGaps(results, 'tier2', 'tier3')
  return {
    ...(until !== 'tier1' && gaps.length > 0 ? { tier1To2: countSummary(gaps) } : {}),
    ...(until === 'tier3' && gaps3.length > 0 ? { tier2To3: countSummary(gaps3) } : {}),
    policy,
    seeds: results.length,
    completed: results.filter((r) => r.completed).length,
    stalled: results.flatMap((r) =>
      r.stalled === null
        ? []
        : [{ seed: r.seed, phase: r.stalled.phase, reason: r.stalled.reason, waitingFor: r.stalled.waitingFor, inLockdown: r.pressure.endedInLockdown, shieldFinal: r.shield.final }],
    ),
    milestones,
    shieldMin: { p10: percentile(shields, 10), median: percentile(shields, 50), p90: percentile(shields, 90) },
    lockdownMinutesTotal: results.reduce((n, r) => n + r.lockdownMinutes, 0),
    pressure: {
      minutesBelow50: countSummary(results.map((r) => r.pressure.minutesBelow50)),
      minutesBelow25: countSummary(results.map((r) => r.pressure.minutesBelow25)),
      lockdownMinutes: countSummary(results.map((r) => r.lockdownMinutes)),
      cuts: countSummary(results.map((r) => r.pressure.cuts)),
      lockdownEntered: results.filter((r) => r.pressure.lockdownEntered).length,
      lockdownRecovered: results.filter((r) => r.pressure.lockdownRecovered).length,
      endedInLockdown: results.filter((r) => r.pressure.endedInLockdown).length,
    },
    overproduction: overproductionBatch(results, defs, percentile),
    rejectedTotal: results.reduce((n, r) => n + r.rejected.length, 0),
    casualCounts,
  }
}

/** Seeds `<base>-1` .. `<base>-<count>`; deterministic, so a batch is reproducible. */
export function journeySeeds(base: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => `${base}-${i + 1}`)
}

export function runJourney(defs: Defs, opts: { seed: string; seeds: number; minutes: number; policy?: Policy; until?: Target }): Journey {
  const policy = opts.policy ?? 'floor'
  const until = opts.until ?? 'tier1'
  const results = journeySeeds(opts.seed, opts.seeds).map((seed) => runPlayer(defs, { seed, minutes: opts.minutes, policy, until }))
  return { results, summary: summarize(results, policy, defs, until) }
}

// ---------------------------------------------------------------- tuning overrides

/**
 * A copy of `defs` with numbers in `defs.tuning` replaced. Each entry is `path=value`, e.g.
 * `shield.sealShieldPoints=3` or `ship.repairCost.ingot=30`; the path must already exist and the
 * value must have the same type (number or boolean). The harness build cost is mirrored into the
 * building definition, as content/buildings.ts does. Throws a readable error on a bad entry.
 */
export function applyOverrides(defs: Defs, sets: readonly string[]): Defs {
  if (sets.length === 0) return defs
  const tuning = structuredClone(defs.tuning)
  for (const entry of sets) {
    const eq = entry.indexOf('=')
    if (eq <= 0) throw new Error(`--set expects path=value, received ${JSON.stringify(entry)}`)
    const path = entry.slice(0, eq).split('.')
    const raw = entry.slice(eq + 1)
    let node: unknown = tuning
    for (const key of path.slice(0, -1)) {
      node = typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[key] : undefined
    }
    const last = path[path.length - 1]
    const holder = node as Record<string, unknown> | undefined
    if (typeof holder !== 'object' || holder === null || !(last in holder)) {
      throw new Error(`--set: no tuning number at ${JSON.stringify(entry.slice(0, eq))}`)
    }
    const current = holder[last]
    if (typeof current === 'boolean') {
      if (raw !== 'true' && raw !== 'false') throw new Error(`--set ${entry.slice(0, eq)}: expected true or false`)
      holder[last] = raw === 'true'
    } else if (typeof current === 'number') {
      const n = Number(raw)
      if (raw.trim() === '' || !Number.isFinite(n)) throw new Error(`--set ${entry.slice(0, eq)}: expected a number, received ${JSON.stringify(raw)}`)
      holder[last] = n
    } else {
      throw new Error(`--set: ${JSON.stringify(entry.slice(0, eq))} is not a number or boolean`)
    }
  }
  const harness = defs.buildings.harness
  return {
    ...defs,
    tuning,
    buildings: {
      ...defs.buildings,
      harness: { ...harness, cost: { ember: { ...tuning.harness.buildCost.ember }, mire: { ...tuning.harness.buildCost.mire }, rime: { ...tuning.harness.buildCost.rime } } },
    },
  }
}

// ---------------------------------------------------------------- formatting

const mm = (tick: number | null): string => (tick === null ? '--:--' : clock(tick))
const fix = (n: number | null, digits = 1): string => (n === null ? '-' : n.toFixed(digits))

function stockText(stock: Record<ItemId, number>, order: ItemId[]): string {
  const ids = [...order.filter((id) => id in stock), ...Object.keys(stock).filter((id) => !order.includes(id)).sort()]
  return `{${ids.map((id) => `${id}:${stock[id]}`).join(',')}}`
}

export function formatPlayer(r: PlayerResult, defs: Defs, minutes: number): string[] {
  const out: string[] = [`[player] policy=${r.policy} seed=${r.seed} cap=${minutes} min, one decision every 2 s of game time`]
  const tier = targetTier(r)
  for (const id of milestoneIds(targetOf(tier))) {
    const info = MILESTONE_INFO[id]
    const t = r.timeline[id] ?? null
    const target = info.target === '' ? '' : `   (design: ${info.target})`
    out.push(`[player] ${mm(t)}  ${info.label}${t === null ? '  NOT REACHED' : ''}${target}`)
  }
  out.push(`[player] stock ember${stockText(r.stock.ember, defs.itemOrder)} mire${stockText(r.stock.mire, defs.itemOrder)} rime${stockText(r.stock.rime, defs.itemOrder)}`)
  out.push(`[player] shield min=${fix(r.shield.min)} avg=${fix(r.shield.avg)} final=${fix(r.shield.final)} lockdown=${fix(r.lockdownMinutes)} min`)
  const p = r.pressure
  const taken = Object.entries(p.cutTaken).map(([item, qty]) => `${qty} ${item}`).join(', ')
  out.push(
    `[player] shield pressure: min=${fix(r.shield.min)} below 50 ${fix(p.minutesBelow50)} min, below 25 ${fix(p.minutesBelow25)} min, lockdown ${fix(r.lockdownMinutes)} min; cuts=${p.cuts}${taken === '' ? '' : ` (took ${taken})`}; lockdown ${p.lockdownEntered ? (p.lockdownRecovered ? 'entered and recovered' : 'entered, not recovered') : 'never entered'}`,
  )
  if (tier >= 2 && r.timeline.tier1 !== null && r.timeline.tier2 != null) {
    out.push(`[player] tier 1 -> tier 2: ${fix(minutesOf(r.timeline.tier2 - r.timeline.tier1))} min`)
  }
  if (tier === 3 && r.timeline.tier2 != null && r.timeline.tier3 != null) {
    out.push(`[player] tier 2 -> tier 3: ${fix(minutesOf(r.timeline.tier3 - r.timeline.tier2))} min`)
  }
  out.push(...formatOverproduction(overproductionReport(r, defs), tier))
  out.push(`[player] seals=${r.seals}${r.censers === undefined ? '' : ` censers=${r.censers}`}${r.reliquaries === undefined ? '' : ` reliquaries=${r.reliquaries}`} trips=${r.trips} creatures=${r.creatures} commands=${r.commands} rejected=${r.rejected.length}`)
  if (r.casual !== null) {
    const c = r.casual
    out.push(`[player] casual: breeds=${c.breeds} retired=${c.retired} swaps=${c.swaps} slotsBought=${c.slotsBought} trapsBought=${c.trapsBought} rejected=${r.rejected.length}`)
  }
  for (const line of r.rejected.slice(0, 10)) out.push(`[player] REJECTED ${line}`)
  const d = r.diagnostics
  const phases = phasesFor(targetOf(tier)).filter((p) => d.phaseMinutes[p.id] > 0).map((p) => `${p.id} ${fix(d.phaseMinutes[p.id])}`)
  out.push(`[player] phase minutes: ${phases.join(', ')}`)
  const h = d.harnessMinutes
  out.push(
    `[player] harness minutes: ok ${fix(h.ok)}, starved ${fix(h.idle)}, blocked ${fix(h.blocked)}, dormant ${fix(h.dormant)}, empty ${fix(h.empty)}`,
  )
  const stations = Object.entries(d.stationMinutes).map(([id, m]) => `${id} ok ${fix(m.ok)}/starved ${fix(m.idle)}/blocked ${fix(m.blocked)}/dormant ${fix(m.dormant)}`)
  out.push(`[player] stations: ${stations.join('; ')}`)
  out.push(
    `[player] idle: ${d.idleSteps}/${d.steps} decision steps without a command; ship without fuel ${fix(d.shipNoFuelMinutes)} min; trap waiting for bait ${fix(d.trapWaitingBaitMinutes)} min; trap waiting for a pen slot ${fix(d.trapPenFullMinutes)} min`,
  )
  if (r.completed) out.push(`[player] RESULT tier ${tier} complete at ${clock(r.endTick)}`)
  else if (r.stalled !== null) {
    const why = r.stalled.reason === 'phaseBudget' ? 'phase time budget exceeded' : 'minutes cap reached'
    out.push(`[player] RESULT STALLED in phase ${r.stalled.phase} at ${clock(r.stalled.atTick)} (${why}); waiting for: ${r.stalled.waitingFor.join('; ') || 'nothing the player could name'}; shield ${fix(r.shield.final)}${r.pressure.endedInLockdown ? ', IN LOCKDOWN' : ''}`)
  }
  out.push(`[player] stateHash=${r.hash}`)
  return out
}

export function formatJourney(j: Journey, opts: { seed: string; minutes: number }): string[] {
  const s = j.summary
  const tier = targetTier(j.results[0])
  const out: string[] = [`[journey] policy=${s.policy} seeds=${s.seeds} base=${opts.seed} cap=${opts.minutes} min: reached tier ${tier} in ${s.completed}/${s.seeds}`]
  out.push('[journey] minutes   milestone                reached   p10   median   p90   design target')
  for (const m of s.milestones) {
    const info = MILESTONE_INFO[m.id]
    out.push(
      `[journey] ${info.label.padEnd(26)}${`${m.reached}/${s.seeds}`.padStart(7)}${fix(m.p10).padStart(8)}${fix(m.median).padStart(8)}${fix(m.p90).padStart(8)}   ${info.target}`,
    )
  }
  if (s.tier1To2 !== undefined) {
    const g = s.tier1To2
    out.push(`[journey] tier 1 -> tier 2 minutes: p10=${fix(g.p10)} median=${fix(g.median)} p90=${fix(g.p90)}`)
  }
  if (s.tier2To3 !== undefined) {
    const g = s.tier2To3
    out.push(`[journey] tier 2 -> tier 3 minutes: p10=${fix(g.p10)} median=${fix(g.median)} p90=${fix(g.p90)}`)
  }
  out.push(`[journey] shield minimum (points): p10=${fix(s.shieldMin.p10)} median=${fix(s.shieldMin.median)} p90=${fix(s.shieldMin.p90)}; lockdown minutes total ${fix(s.lockdownMinutesTotal)}; rejected commands ${s.rejectedTotal}`)
  const pr = s.pressure
  const trio = (c: CountSummary): string => `p10=${fix(c.p10)} median=${fix(c.median)} p90=${fix(c.p90)}`
  out.push(`[journey] minutes below 50 points: ${trio(pr.minutesBelow50)}`)
  out.push(`[journey] minutes below 25 points: ${trio(pr.minutesBelow25)}`)
  out.push(`[journey] minutes in lockdown: ${trio(pr.lockdownMinutes)}`)
  out.push(`[journey] cuts applied: ${trio(pr.cuts)}; lockdown entered in ${pr.lockdownEntered}/${s.seeds}, recovered in ${pr.lockdownRecovered}/${s.seeds}, ended in lockdown ${pr.endedInLockdown}/${s.seeds}`)
  out.push(...formatOverBatch(s.overproduction, tier))
  if (s.casualCounts !== null) {
    for (const [name, c] of Object.entries(s.casualCounts)) {
      out.push(`[journey] casual ${name.padEnd(12)} p10=${fix(c.p10, 0)} median=${fix(c.median, 0)} p90=${fix(c.p90, 0)}`)
    }
  }
  for (const st of s.stalled) {
    out.push(`[journey] STALLED seed=${st.seed} phase=${st.phase} (${st.reason}); shield ${fix(st.shieldFinal)}${st.inLockdown ? ', IN LOCKDOWN' : ''}; waiting for: ${st.waitingFor.join('; ') || 'nothing the player could name'}`)
  }
  return out
}

// ---------------------------------------------------------------- CLI entry (pure)

export type CommandOutput = { lines: string[]; exitCode: number }

/** Runs `--player` mode for the CLI. `argv` is process.argv.slice(2). */
export function playerCommand(argv: readonly string[], defs: Defs): CommandOutput {
  const parsed = parsePlayerArgs(argv, { minutes: defs.tuning.harnessTiers.maxMinutes, seeds: defs.tuning.harnessTiers.journeySeeds })
  if (!parsed.ok) return { lines: [`error: ${parsed.error}`], exitCode: 1 }
  const o: PlayerCliOptions = parsed.options
  let effective: Defs
  try {
    effective = applyOverrides(defs, o.sets)
  } catch (e) {
    return { lines: [`error: ${e instanceof Error ? e.message : String(e)}`], exitCode: 1 }
  }
  if (o.seeds === null) {
    const r = runPlayer(effective, { seed: o.seed, minutes: o.minutes, policy: o.policy, until: o.until })
    const lines = o.json ? [JSON.stringify({ ...r, overproduction: overproductionReport(r, effective) })] : formatPlayer(r, effective, o.minutes)
    return { lines, exitCode: r.completed ? 0 : 2 }
  }
  const j = runJourney(effective, { seed: o.seed, seeds: o.seeds, minutes: o.minutes, policy: o.policy, until: o.until })
  const lines = o.json ? [JSON.stringify({ summary: j.summary, results: j.results })] : formatJourney(j, o)
  return { lines, exitCode: j.summary.completed === j.summary.seeds ? 0 : 2 }
}

// Argument parsing for the harness CLI (plan Step 5). Pure: returns a result instead of
// exiting, so validation is unit-testable. cli.ts prints the error and exits with code 1.
// `--player` mode also takes `--policy floor|casual|slow` (default floor): floor is the perfect bot,
// casual adds human-like imperfections, slow is a much lazier casual player used to exercise the
// shield cut and lockdown (see player.ts). `slow` defaults to a longer minutes cap (SLOW_MINUTES_DEFAULT).
// `--until tier1|tier2|tier3` (default tier1) picks the tribute tier at which a run is finished.

export const USAGE = [
  'usage: npm run sim -- --layout <name> --seed <text> --minutes <1-600>',
  '  --layout   named layout to build (see layouts in content/layouts.ts)',
  '  --seed     any non-empty text; same seed and layout give the same run',
  '  --minutes  simulated minutes to run (a stock line is printed per minute)',
].join('\n')

export const MINUTES_MAX = 600

export type CliOptions = { layout: string; seed: string; minutes: number }

export type ParseResult = { ok: true; options: CliOptions } | { ok: false; error: string }

const bad = (error: string): ParseResult => ({ ok: false, error })

export function parseArgs(argv: readonly string[], layouts: readonly string[]): ParseResult {
  let layout: string | undefined
  let seed: string | undefined
  let minutes: number | undefined
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg !== '--layout' && arg !== '--seed' && arg !== '--minutes') return bad(`unknown flag ${JSON.stringify(arg)}`)
    const value = argv[i + 1]
    if (value === undefined || value.startsWith('--')) return bad(`${arg} requires a value`)
    i += 1
    if (arg === '--layout') {
      if (!layouts.includes(value)) return bad(`unknown layout ${JSON.stringify(value)} (layouts: ${layouts.join(', ')})`)
      layout = value
    } else if (arg === '--seed') {
      if (value.length === 0) return bad('--seed must not be empty')
      seed = value
    } else {
      if (!/^[1-9][0-9]*$/.test(value) || Number(value) > MINUTES_MAX) {
        return bad(`--minutes must be an integer from 1 to ${MINUTES_MAX}, received ${JSON.stringify(value)}`)
      }
      minutes = Number(value)
    }
  }
  if (layout === undefined) return bad('--layout is required')
  if (seed === undefined) return bad('--seed is required')
  if (minutes === undefined) return bad('--minutes is required')
  return { ok: true, options: { layout, seed, minutes } }
}

// ---------------------------------------------------------------- scripted player (plan Step 23)

export const SEEDS_MAX = 200

/** Minutes cap used by `--policy slow` when `--minutes` is not given (the slow player needs far longer than tier 1's usual time). */
export const SLOW_MINUTES_DEFAULT = 240

export const POLICIES = ['floor', 'casual', 'slow'] as const
export type Policy = (typeof POLICIES)[number]

export const TARGETS = ['tier1', 'tier2', 'tier3'] as const
export type Target = (typeof TARGETS)[number]

export type PlayerCliOptions = {
  until: Target
  seed: string
  policy: Policy
  /** null = a single run; a number = batch of that many seeds. */
  seeds: number | null
  minutes: number
  json: boolean
  sets: string[]
}

export type PlayerParseResult = { ok: true; options: PlayerCliOptions } | { ok: false; error: string }

const badPlayer = (error: string): PlayerParseResult => ({ ok: false, error })

/** Parses the arguments of `--player` mode. `defaults` come from tuning.harnessTiers (passed in: this file stays pure). */
export function parsePlayerArgs(argv: readonly string[], defaults: { minutes: number; seeds: number }): PlayerParseResult {
  let seed: string | undefined
  let seeds: number | null = null
  let minutes = defaults.minutes
  let minutesGiven = false
  let json = false
  const sets: string[] = []
  let player = false
  let policy: Policy = 'floor'
  let until: Target = 'tier1'
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--player') {
      player = true
      continue
    }
    if (arg === '--json') {
      json = true
      continue
    }
    if (arg !== '--seed' && arg !== '--seeds' && arg !== '--minutes' && arg !== '--set' && arg !== '--policy' && arg !== '--until') {
      return badPlayer(`unknown flag ${JSON.stringify(arg)} in --player mode`)
    }
    const value = argv[i + 1]
    if (value === undefined || value.startsWith('--')) return badPlayer(`${arg} requires a value`)
    i += 1
    if (arg === '--seed') {
      if (value.length === 0) return badPlayer('--seed must not be empty')
      seed = value
    } else if (arg === '--policy') {
      if (!(POLICIES as readonly string[]).includes(value)) {
        return badPlayer(`--policy must be one of ${POLICIES.join(', ')}, received ${JSON.stringify(value)}`)
      }
      policy = value as Policy
    } else if (arg === '--until') {
      if (!(TARGETS as readonly string[]).includes(value)) {
        return badPlayer(`--until must be one of ${TARGETS.join(', ')}, received ${JSON.stringify(value)}`)
      }
      until = value as Target
    } else if (arg === '--seeds') {
      if (!/^[1-9][0-9]*$/.test(value) || Number(value) > SEEDS_MAX) {
        return badPlayer(`--seeds must be an integer from 1 to ${SEEDS_MAX}, received ${JSON.stringify(value)}`)
      }
      seeds = Number(value)
    } else if (arg === '--minutes') {
      if (!/^[1-9][0-9]*$/.test(value) || Number(value) > MINUTES_MAX) {
        return badPlayer(`--minutes must be an integer from 1 to ${MINUTES_MAX}, received ${JSON.stringify(value)}`)
      }
      minutes = Number(value)
      minutesGiven = true
    } else {
      sets.push(value)
    }
  }
  if (!player) return badPlayer('--player is required')
  if (policy === 'slow' && !minutesGiven) minutes = SLOW_MINUTES_DEFAULT
  if (seed === undefined) {
    if (seeds === null) return badPlayer('--seed is required (or give --seeds for a batch)')
    seed = 'journey'
  }
  return { ok: true, options: { seed, policy, seeds, minutes, json, sets, until } }
}

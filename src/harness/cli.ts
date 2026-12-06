// Headless harness CLI (plan Step 5): runs a named layout for N minutes and prints [sim]
// lines. See USAGE in args.ts. This file only parses arguments and prints; the run logic is
// in run.ts. May import src/sim and src/content only; never src/ui or src/persist.

import { DEFS } from '../content/index.ts'
import { breedStatsCommand } from './breedStats.ts'
import { USAGE, parseArgs } from './args.ts'
import { playerCommand } from './journey.ts'
import { formatRun, layoutNames, runMinutes } from './run.ts'

function fail(message: string): never {
  process.stderr.write(`error: ${message}\n${USAGE}\n`)
  process.exit(1)
}

if (process.argv.includes('--breed-stats')) {
  const out = breedStatsCommand(process.argv.slice(2), DEFS)
  for (const line of out.lines) console.log(line)
  process.exit(out.exitCode)
}

if (process.argv.includes('--player')) {
  const out = playerCommand(process.argv.slice(2), DEFS)
  if (out.exitCode === 1) fail(out.lines.join(' ').replace(/^error: /, ''))
  for (const line of out.lines) console.log(line)
  process.exit(out.exitCode)
}

const parsed = parseArgs(process.argv.slice(2), layoutNames())
if (!parsed.ok) fail(parsed.error)
try {
  for (const line of formatRun(runMinutes(DEFS, parsed.options), DEFS)) console.log(line)
} catch (e) {
  fail(e instanceof Error ? e.message : String(e))
}

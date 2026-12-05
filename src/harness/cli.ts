// Headless harness CLI (plan Step 5): runs a named layout for N minutes and prints [sim]
// lines. See USAGE in args.ts. This file only parses arguments and prints; the run logic is
// in run.ts. May import src/sim and src/content only; never src/ui or src/persist.

import { DEFS } from '../content/index.ts'
import { USAGE, parseArgs } from './args.ts'
import { formatRun, layoutNames, runMinutes } from './run.ts'

function fail(message: string): never {
  process.stderr.write(`error: ${message}\n${USAGE}\n`)
  process.exit(1)
}

const parsed = parseArgs(process.argv.slice(2), layoutNames())
if (!parsed.ok) fail(parsed.error)
try {
  for (const line of formatRun(runMinutes(DEFS, parsed.options), DEFS)) console.log(line)
} catch (e) {
  fail(e instanceof Error ? e.message : String(e))
}

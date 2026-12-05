# Handoff

## Last Updated By
Claude Code, 2026-12-05

## Current Goal
Build the first playable per `doc/plans/2026-12-05-first-playable.md`. Done: Steps 0-10, 17, 18, 18b-1, 18b-2. Remaining: sim track 11-16, UI track 19-22, then 23-25.

## Recent Changes
- `origin/main` at `e21d889`: Step 9 (pen, slots, trough, pen drops, retire), Step 10 (`src/sim/traps.ts`: `stepTraps`, `trapStatus`, `baitItems`, commands `setTrapBait` and `buyTrap`), Step 18b-1 (Living Machine skin, ledger strip, icons, contrast test), Step 18b-2 (procedural canvas drawing in `src/ui/canvas/{draw,layers,visual}.ts`, top bar one row at 1200 px).
- Dev URL params: `?layout=<name>`, `?shield=<points>&lockdown=1`, `?planet=mire`.
- Checks at e21d889: typecheck, lint, build pass; 271 tests in 26 files.

## Active Decisions / Constraints
- GAME_DESIGN is closed out; open items are in section 16 (mostly tuning). D1-D12 in section 15. D7 (tier-scaled offline drain) awaits the user's confirmation.
- A rejected command returns the original state with the event in `result.event` (state hash unchanged).
- Trap status is derived (`trapStatus`), not stored, to keep the initial-state hash. Changing bait on an armed trap disarms it and refunds the bait.
- Style: everything procedural, no images, no new dependencies or fonts. The Assessors' UI uses the cold ledger style; the world uses the organic one.
- Parallel tracks (sim 11-15, UI 19+) touch separate files; use separate worktrees under `../Tithe-Engine-worktrees/`.
- Not yet hand-verified: reduced-motion freeze, belt rib animation, small-caps off Windows, screen-reader behaviour of the ledger bar, side of the tier 2 harness second nozzle (a guess).

## Exact Next Step
Run Step 11 (breeding and eggs; hook after `stepTraps` in `stepPlanet`) on the sim track, and Step 19 (creature inspector, pen panel, trap and breeding UI; needs Steps 10 and 11 APIs) after it.

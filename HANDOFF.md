# Handoff

## Last Updated By
Claude Code, 2026-12-05

## Current Goal
Build the first playable per `doc/plans/2026-12-05-first-playable.md`. Steps 0-8, 17 and 18 are done. The user chose a new look, "Living Machine" (`doc/UI_DESIGN.md`), so Steps 18b-1 and 18b-2 come before Step 19.

## Recent Changes
- Code on `origin/main` (latest `56e1dbd`): scaffold, sim core (types, RNG, hash, grid, commands, tick, belts, depot tiles, splitter/merger/filter), creature helpers, harness rigging, harvesters and processors, harness CLI with layouts (`beltDemo`, `routingDemo`, `coalLine`, `ingotLine`, `fuelLine`), UI store/loop/canvas, build UI (palette, ghost, drag belts, undo, inspector, toasts, keyboard).
- `doc/UI_DESIGN.md`: new art-direction spec (tokens with contrast numbers, layout, canvas language, components, copy). Plan has new Steps 18b-1 (tokens, layout, panels, icons, ledger strip, contrast test) and 18b-2 (canvas drawing); Steps 19-22 carry a "UI style" line.
- Design rule change: a harness accepts a diet item only when a whole item fits (GAME_DESIGN 8.2).
- Checks at 56e1dbd: typecheck, lint, build pass; 143 tests.

## Active Decisions / Constraints
- GAME_DESIGN is closed out; open items are in section 16 (mostly tuning). D1-D12 are in section 15.
- A rejected command returns the original state with the event in `result.event` (state hash unchanged).
- Style: everything procedural, no image files, no new dependencies or font downloads. The Assessors' UI (shield, tribute, cut, lockdown, altar, end screen) uses the cold ledger style; the world uses the organic one.
- Parallel tracks: the sim track (Steps 9-15) and UI track (18b, 19+) touch separate files; use separate worktrees under `../Tithe-Engine-worktrees/`.
- Not yet browser-verified by hand: 375 px layout, filter select, Mire tab unlocked.

## Exact Next Step
Run Step 9 (pen, slots, trough, pen drops, retire, essence) on the sim track and Step 18b-1 on the UI track in parallel worktrees via the implementer, then 18b-2, then Step 10 and Step 19.

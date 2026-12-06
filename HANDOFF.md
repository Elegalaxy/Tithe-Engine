# Handoff

## Last Updated By
Claude Code, 2026-12-06

## Current Goal
First playable per `doc/plans/2026-12-05-first-playable.md`. Steps 0-23 and 25 done (Pages live at https://elegalaxy.github.io/Tithe-Engine/). Step 24 (balance) is in progress: 24a-24c done, only item (e) overproduction remains, plus a decision on the casual-pace gap. Tutorial is being planned elsewhere by the user.

## Recent Changes
- `origin/main` at `4f1018b`: 24a coal relief + bait reserve; 24b ship leaves when quotas met, breeding `mutationPct` 35 (`--breed-stats`); 24c `--policy casual` for the scripted player (`CASUAL` constants in `src/harness/player.ts`).
- Checks: typecheck, lint, build pass; 560 tests in 46 files. Golden hash unchanged.
- Dev URL params: `?layout=<name>` (incl. `emberStarter`), `?shield=<points>&lockdown=1`, `?planet=mire`; any dev param disables load/autosave.

## Pacing numbers (20 seeds, median minutes)
- Floor bot: first launch 10.3, first seal 21.2, tier 1 22.7.
- Casual bot: first launch 20.4, first seal 36.1, tier 1 37.9 (p10 34.3, p90 41.1). Section 12 casual column is 30 / 50 / 65-75, so casual is still ~1.7x too fast.
- Casual bot barely breeds (median 1) because breeding needs essence from retiring and a full pen.

## Active Decisions / Constraints
- GAME_DESIGN closed out; open items in section 16. D7 (offline drain `shieldDrainPermille` [150,100,75]) awaits user confirmation.
- Rejected command returns original state; event in `result.event`.
- Save format strict: new `GameState` field needs `SAVE_VERSION` bump + migration.
- Style: procedural only, no images/deps/fonts. Assessors' UI = cold ledger; world = organic.
- Soft-lock risk (game, not bot): a build order rigging an ore mole before the coal mole drained coal to 0 for 90 min in the casual bot; `stepRelief` only covers the no-producer case.

## Not hand-verified
Reduced-motion, belt ribs, small-caps off Windows, screen readers, 1024/768 px widths, real hidden-tab return, file-picker import/download, hint steps 4-7 live, tier 2 nozzle side.

## Exact Next Step
Decide whether the ~1.7x casual-pace gap needs an economy change (slow or deepen the chain) or a retarget of section 12 to the casual bot; investigate the ore-before-coal soft-lock; then hand-play check for overproduction (e).

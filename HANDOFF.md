# Handoff

## Last Updated By
Claude Code, 2026-12-06

## Current Goal
First playable per `doc/plans/2026-12-05-first-playable.md`. Steps 0-23 and 25 are done (Pages live at https://elegalaxy.github.io/Tithe-Engine/). Only Step 24 (balance pass for the `(T)` numbers) remains. There is also a tutorial draft in the plan, blocked until the base game is finished.

## Recent Changes
- `origin/main` at `a732056`: Steps 10-16 (traps, breeding, ship, shield/tribute/cut/lockdown/tier-1 end, harness tier 2, flow + offline catch-up `applyOffline`, `src/persist/save.ts`), UI Steps 19-22 (pen/creature/trap/breed UI, ship/stock/account panels, event toasts, end receipt, hint bar, help overlay), Step 21 (autosave, welcome-back dialog, hidden-tab catch-up, settings/export/import/reset), Step 23 (scripted player `npm run sim -- --player --seed a`, batch `--seeds n`), Step 25 (Pages deploy workflow).
- Checks at a732056: typecheck, lint, build pass; 546 tests in 44 files.
- Dev URL params: `?layout=<name>` (incl. `emberStarter`), `?shield=<points>&lockdown=1`, `?planet=mire`; any dev param disables load/autosave.

## Active Decisions / Constraints
- GAME_DESIGN is closed out; open items in section 16 (mostly tuning). D1-D12 in section 15. D7 (tier-scaled offline drain, `shieldDrainPermille` [150,100,75]) awaits the user's confirmation.
- A rejected command returns the original state with the event in `result.event` (state hash unchanged).
- Save format is strict: adding any `GameState` field needs a `SAVE_VERSION` bump plus a migration (`MIGRATIONS` in `src/persist/save.ts`), or old saves are rejected.
- Style: everything procedural, no images, no new deps or fonts. Assessors' UI = cold ledger style; world = organic.
- Worktrees under `../Tithe-Engine-worktrees/`; none are open. A stale folder `step-19-creature-ui` may remain on disk (not registered in git; delete by hand).

## Step 24 findings (from the scripted player, 20 seeds)
- A perfect bot reaches tier 1 at about 23.5 game minutes versus the design target of 65-75 (first launch 11 vs ~30, first seal 22 vs ~50).
- Economy overproduces (Ember ends with ~289 coal, ~189 ingot unused); shield never drops below ~91, so cut and lockdown are never exercised.
- Ship is the pacing bottleneck (2 trips for tier 1; default manifest waits the full 60 s dock timer).
- Soft-lock risk: rigging the first mole on an ore vein before a coal mole drains coal to 0. Beetle bait (ore) is drained by smelter dispensers.
- Not modelled by the bot: breeding, retiring, buying slots/traps, human delay.

## Not hand-verified
Reduced-motion, belt ribs, small-caps off Windows, screen readers, 1024/768 px widths, real hidden-tab return, file-picker import and download, hint steps 4-7 live, tier 2 nozzle drawing on the right side.

## Exact Next Step
Step 24: send the pacing gap to the planner (slow the economy, deepen the chain, or retarget section 12), get the user's decision, then tune `src/content` numbers using `--player --seeds`. Then the tutorial plan.

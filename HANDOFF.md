# Handoff

## Last Updated By
Claude Code, 2026-12-27

## Current Goal
First playable per `doc/plans/2026-12-05-first-playable.md` (Pages live at https://elegalaxy.github.io/Tithe-Engine/). Steps 0-23, 25 done; Step 24 (balance) open: item (e) overproduction halved by recipe change (2026-12-18); it and the casual-pace gap still need the user's hand-play. Tutorial T0-T4 done; T5 needs the user's cold play of the first 15 minutes. Traps as grid buildings (`doc/plans/2026-12-18-trap-building.md`) TB0-TB6 done and pushed; TB7 = this handoff plus the user's play.

## Recent Changes
- 2026-12-27: tier 2 harness was unreachable; added Upgrade button and Second output switch (`harnessUpgradeView.ts`, `HarnessControls.tsx`). Removal refunds the upgrade; undo rebuys it.
- 2026-12-27: tablet Inspector sits atop the side column (board keeps size); side tabs stick under the shield bar; loaded-but-unticked trap reads Ready; keyboard cursor announced to screen readers. 684 tests.
- Tier 2 milestone drafted, not approved: `doc/plans/2026-12-27-tribute-tier-2.md`.
- Render takes 6 coal (was 3), Stamp takes 3 ingot (was 1) (user decision 2026-12-18). Casual tier 1 29.3, floor 22.7, slow 182.3 (18/20). Ember end stock / need: floor coal 1.9x, ingot 0.9x; casual coal 2.9x, ingot 1.5x. Slow still piles up (no surplus sink).
- Traps are now buildings (kind `trap`: bait, buffer up to 6, progress, armed). Free ones start placed: Ember (2,0),(3,0), Mire (2,0); extra cost 5 ingot. `loadBait` command and `configure {bait}`; bait enters from belts/dispensers or the Inspector "Load bait" button. D4 replaced.
- Save is v2 (`SAVE_VERSION` 2, key still `tithe-engine.save.v1`); `MIGRATIONS[1]` moves old slot traps onto the first free non-deposit tile. Golden hash changed on purpose (`58bb2e054b354134`).
- UI: palette 9, `drawTrap`, `TrapControls.tsx` Inspector, read-only Pen summary with Show, tutorial `bait` step "Bait a trap" with ring sequence trap-tile / trap-bait / trap-load, tip `trapEmpty` (old `trapBait` key still counts as seen).
- Checks: typecheck, lint, build pass; 660 tests in 55 files.
- Dev URL params: `?layout=<name>` (incl. `emberStarter`), `?shield=<points>&lockdown=1`, `?planet=mire`; any dev param disables load/autosave.

## Pacing (20 seeds, median minutes: launch / seal / tier 1)
- Floor 10.3 / 21.0 / 22.7. Casual 15.3 / 26.4 / 29.3. Slow (cap 240): tier 1 in 18/20 (median 182), lockdown in 6/20 (4 recovered); was 19/20 and 4/20 before traps. GAME_DESIGN 12 casual column (~15/~26/~31) still fits.

## Active Decisions / Constraints
- GAME_DESIGN closed out; open items in section 16. D7 (offline drain `shieldDrainPermille` [150,100,75]) confirmed by the user 2026-12-18. `bufferCap` 6 is PROVISIONAL (fallback 3 if slow lockdowns matter).
- Rejected command returns original state; event in `result.event`. Save format strict: new `GameState` field needs a version bump + migration.
- Style: procedural only. Assessors' UI = cold ledger; world = organic.
- Cut takes 10% of every Ember stack except seals; Ember coal still overproduces (less than before).

## Not hand-verified
Reduced motion (code only), a real screen reader, save download, belt-fed trap live, small pips at 24 px tiles.

## Exact Next Step
User approves or changes the six tier 2 decisions, then build T2-1. Separately, the user cold-plays the first 15 minutes (T5) and hand-plays to close Step 24. Delete untracked `tmp-measure.ts` and `tmp-casual-journey.json` by hand (not mine).

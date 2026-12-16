# Handoff

## Last Updated By
Claude Code, 2026-12-06

## Current Goal
First playable per `doc/plans/2026-12-05-first-playable.md`. Steps 0-23 and 25 done (Pages live at https://elegalaxy.github.io/Tithe-Engine/). Step 24 (balance) is in progress: 24a-24c done, only item (e) overproduction remains, plus a decision on the casual-pace gap. Tutorial plan `doc/plans/2026-12-06-tutorial.md` was taken over by Claude Code on 2026-12-16: T0, T1, T2, T3 (chapter 1 only: suggested coal-line ghosts + spotlight ring, `src/content/guides.ts`, `src/ui/guide.ts`) done; T4 (situational tips: dormant, pen full, trap bait, ship fuel; `src/ui/situational.ts`, `TipStrip.tsx`; seen set in UI prefs) done; T5 browser pass done, only the user cold play of the first 15 minutes remains.

## Recent Changes
- `origin/main` at `0c4270e`: 24a coal relief + bait reserve; 24b ship leaves when quotas met, `mutationPct` 35; 24c `--policy casual`; 24d coal soft-lock fixed (`pen.reliefAmount` 8, relief ignores trough); 24e end-stock (overproduction) report + `--policy slow` (`SLOW` constants); UI: stock chips wrap on phones. Then: harvesters self-feed on their own diet's deposit (GAME_DESIGN 5.2, confirmed 2026-12-07); bot timelines unchanged. Then: the Assessors' cut takes 10% of EVERY Ember stack but seals (user decision 2026-12-07); slow-bot timeline unchanged, so surplus still cushions it. Then: Pen panel shows "Pen drops / min"; coal relief emits a `relief` event and toast.
- Checks: typecheck, lint, build pass; 614 tests in 52 files. Golden hash unchanged.
- Dev URL params: `?layout=<name>` (incl. `emberStarter`), `?shield=<points>&lockdown=1`, `?planet=mire`; any dev param disables load/autosave.

- Tutorial T2 (`1ab8024`): 5 chapters / 18 steps in `src/ui/tutorial.ts`, optional breeding side line, new sim milestones `firstIngot`/`firstFuel`/`firstCloth`/`firstSeal` (no save change, hashes unchanged). Hint bar is 170 px tall on a 375 px phone; consider trimming in T5.

## Pacing numbers (20 seeds, median minutes)
- Floor bot: first launch 10.3, first seal 21.2, tier 1 22.7.
- Casual bot (after the 24d relief fix): first launch 14.9, first seal 26.0, tier 1 30.8 (p10 27.3, p90 32.3). Section 12 was retargeted 2026-12-06 to these casual-bot numbers (old 30 / 50 / 65-75 is now the human upper bound).
- Casual bot barely breeds (median 1) because breeding needs essence from retiring and a full pen.

## Active Decisions / Constraints
- GAME_DESIGN closed out; open items in section 16. D7 (offline drain `shieldDrainPermille` [150,100,75]) awaits user confirmation.
- Rejected command returns original state; event in `result.event`.
- Save format strict: new `GameState` field needs `SAVE_VERSION` bump + migration.
- Style: procedural only, no images/deps/fonts. Assessors' UI = cold ledger; world = organic.
- Opening soft-lock fixed in game (Step 24d): `pen.reliefAmount` 8, relief ignores the trough. The casual bot's order-swap guard (ore mole before coal mole) is now unnecessary but kept so numbers stay comparable.

## Step 24e findings (20 seeds)
- Ember overproduces: unused at tier 1, floor coal 258 / ingot 174 (need 76 / 77), casual coal 348 / ingot 242. Ore fully used; cloth and fuel near need.
- Slow policy (cap 240 min): 19/20 reach tier 1 (median 184 min), shield min median 16.7, cut in 12/20 seeds, lockdown in 4/20 (3 recovered). Cuts take idle coal/ingot stacks, so they cost nothing while overproduction stands.
- Decided 2026-12-07: cut hits every stack. Overproduction itself is untouched (item (e)).

## Not hand-verified
Reduced-motion, belt ribs, small-caps off Windows, screen readers, 1024/768 px widths, real hidden-tab return, file-picker import/download, hint steps 4-7 live, tier 2 nozzle side.

## Exact Next Step
Tutorial: user cold-plays the first 15 minutes (T5), reports where stuck. Separately: user confirms D7 and hand-plays to close Step 24. Untracked `tmp-measure.ts` and `tmp-casual-journey.json` in the repo root belong to the earlier tutorial worker; delete by hand.

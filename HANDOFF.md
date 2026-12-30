# Handoff

## Last Updated By
Claude Code, 2026-12-30

## Current Goal
First playable (`doc/plans/2026-12-05-first-playable.md`, live at https://elegalaxy.github.io/Tithe-Engine/), tribute tier 2 (`doc/plans/2026-12-27-tribute-tier-2.md`) and Rime / tribute tier 3 / easing (`doc/plans/2026-12-28-rime-tier-3.md`) are built and live. Open: Step 24 (balance, needs the user's hand-play), Tutorial T5 (the user's cold play of the first 15 minutes), traps TB7 (the user's play).

## Recent Changes
- Rime: third planet, opt-in ship loop (6 fuel), Salt snail, Pall spider, Wrap, Enshrine, reliquary tier, harness tier 3 (feed tube), tutorial chapter 7, save v4, Intake stock limit.
- Easing: Mire starts with 2 free traps and 6 spores; Cast coal 30.
- P3-8: `tests/offlineTier3.test.ts` (8 h offline drains 72 points at tier 3), docs. No numbers changed. The coordinator ran the browser pass separately.
- Offline catch-up is limited by materials (approved 2026-12-28): `planetStops` in `src/sim/offline.ts`, `offline.drainSlack` 2, a line in Welcome back. No save change.
- Save v5 (approved 2026-12-28): per-planet `made` / `used` counters (`src/sim/tally.ts`), copied into flow samples; offline supply, use and stock gains come from them, not from stock levels. `migrateV4` rebuilds the counters of old samples from their stock. Offline also stops on a fall in stock levels (the earlier of the two), so it is never more generous than before v5.

- Warnings before a running batch is thrown away: recipe change and unrig ask first; removing a harness needs a second Remove.
- Large tiles view (`doc/plans/2026-12-30-phone-grid-zoom.md`, done): 44 px tiles under a fitted size of 44, button `ZoomToggle`, pref `largeGrid`, gesture helpers `src/ui/canvas/view.ts`; touch and pen taps act on release. No sim or save change.
- Phone polish: shield count labelled, long dialogs open at the title, title on one line at 320 px. Tests have a 90 s limit (`vite.config.ts`).

## Pacing (20 seeds, median minutes; all tier 3 numbers are bot-measured only, not hand-played)
- Tier 1: floor 22.1, casual 27.1, slow 152 (18/20 within 240 min).
- Tier 1 -> 2: floor 20.6, casual 23.1.
- Tier 2 -> 3: floor 35.4 (target 22-35), casual 38.6 (target 28-45). Slow: 10/20 at tier 3 within 600 min, all within 13 h.

## Active Decisions / Constraints
- Six tier 2 and seven tier 3 / easing decisions approved 2026-12-28 (plan files). Numbers are [PROVISIONAL].
- **Offline production stops when the first ingredient would run out** [CONFIRMED 2026-12-28], measured as in GAME_DESIGN 4 [PROVISIONAL]. Known limits: cargo in flight can still cut a healthy line short; a ship with no launch fuel or a switched-off line can still over-credit; one missing ingredient stops the whole planet; hunger is not modelled. Removing the stock guard needs fuel and per-line modelling first (user decision). A new automatic stock change in the sim must call `noteMade` / `noteUsed` (a test in `tests/saveV5.test.ts` checks this).
- Rime forwards up to 15 cloth per visit, so a Mire cloth quota of 15 or less leaves Rime none. A tier 2 player's saved quota of 20 leaves 5 per loop (a harness costs 6). Defaults unchanged.
- Rejected command returns original state; event in `result.event`. Save format strict: new `GameState` field needs a version bump + migration (v5 now).
- Style: procedural only. Assessors' UI = cold ledger; world = organic.
- Any dev URL parameter (`?layout`, `?shield`, `?planet`, `?tier`) disables load and autosave.

## Not hand-verified
Tiers 2 and 3 by a human, a real screen reader, a real phone. Checked 2026-12-29 in the desktop browser: phone layout at tier 3 (375 and 320 px), reduced motion on the canvas (forced flag), save export and re-import check (file download stubbed), belt-fed trap. Large tiles checked with simulated touch only: swipe, two-finger move, long press and pen need a real phone.

## Exact Next Step
The user cold-plays the first 15 minutes (T5) and hand-plays to close Step 24. Untracked `tmp-measure.ts` and `tmp-casual-journey.json` in the main root are not ours.

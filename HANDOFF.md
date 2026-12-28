# Handoff

## Last Updated By
Claude Code, 2026-12-28

## Current Goal
First playable (`doc/plans/2026-12-05-first-playable.md`, live at https://elegalaxy.github.io/Tithe-Engine/) plus tribute tier 2 (`doc/plans/2026-12-27-tribute-tier-2.md`, done). Now: Rime, tribute tier 3 and easing (`doc/plans/2026-12-28-rime-tier-3.md`, approved with seven decisions); P3-0, E1, P3-1, E2, P3-2, P3-3 and P3-4 done (tier 3 parts are dark), P3-5 and P3-6 next. Open from the first playable: Step 24 (balance, needs the user's hand-play), Tutorial T5 (the user's cold play of the first 15 minutes), traps TB7 (the user's play).

## Recent Changes
- Tier 2: save v3 (per-good tribute), resin and censer, Cure (moth) and Cast (beetle) recipes, hold 60 and 12x12 planets, per-tier receipt, Censer tutorial chapter, Assessor Correspondence, `?tier=2|3` dev parameter, `--until tier2` in the harness.
- E1: Mire starts with 2 free traps and 6 spores; Cast coal 24 -> 30. GAME_DESIGN updated for tier 3 (planned, not built).

## Pacing (20 seeds, median minutes; bot-measured only, not hand-played)
- Tier 1: floor 22.1, casual 27.1, slow 152 (18/20 within 240 min).
- Tier 1 -> tier 2: floor 20.6 (p10-p90 17-26), casual 23.1 (18-33). Slow: 3/20 reach tier 2 within 240 min, 20/20 within 600.
- The bot stops Weave while cloth is sufficient (3249b7c); Mire resin now piles up instead (median 136-159 vs 30 needed).

## Active Decisions / Constraints
- Six tier 2 and seven tier 3 / easing decisions approved 2026-12-28 (plan files). Their numbers are [PROVISIONAL].
- D7: 8 h offline drains about 72 points; after tier 2 the drain stays 1.5/min (no tier 3 yet). `bufferCap` 6 PROVISIONAL.
- Rejected command returns original state; event in `result.event`. Save format strict: new `GameState` field needs a version bump + migration.
- Style: procedural only. Assessors' UI = cold ledger; world = organic.
- Any dev URL parameter (`?layout`, `?shield`, `?planet`, `?tier`) disables load and autosave.

## Not hand-verified
Tier 2 by a human, reduced motion (code only), a real screen reader, save download, belt-fed trap live, small pips at 24 px tiles.

## Exact Next Step
Build P3-5 (harness tier 3) and P3-6 (tier 3 tutorial and texts), both dark, from the plan. In parallel the user cold-plays the first 15 minutes (T5) and hand-plays to close Step 24. Untracked `tmp-measure.ts` and `tmp-casual-journey.json` in the main root are not ours.

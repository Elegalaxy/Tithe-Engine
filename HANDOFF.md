# Handoff

## Last Updated By
Claude Code, 2026-12-28

## Current Goal
First playable (`doc/plans/2026-12-05-first-playable.md`, live at https://elegalaxy.github.io/Tithe-Engine/) plus tribute tier 2 (`doc/plans/2026-12-27-tribute-tier-2.md`). Tier 2 T2-1..T2-7 are done. Open from the first playable: Step 24 (balance, needs the user's hand-play), Tutorial T5 (the user's cold play of the first 15 minutes), traps TB7 (the user's play).

## Recent Changes
- Tier 2: save v3 (per-good tribute), resin and censer, Cure (moth) and Cast (beetle) recipes, hold 60 and 12x12 planets, per-tier receipt, Censer tutorial chapter, Assessor Correspondence, `?tier=2|3` dev parameter, `--until tier2` in the harness.
- T2-7: Cast coal 12 -> 24 (`src/content/recipes.ts`). GAME_DESIGN 9/11/12/16, `doc/UI_DESIGN.md` 6b, offline drain test in `src/content/tier2.test.ts`.

## Pacing (20 seeds, median minutes; bot-measured only, not hand-played)
- Tier 1 (unchanged): floor 22.7, casual 29.3, slow 182.
- Tier 1 -> tier 2: floor 19.2 (p10-p90 14-34), casual 21.3 (15-25). Slow: 1/20 reach tier 2 within 240 min, 20/20 within 600.
- Mire cloth piles up (median 189 vs 55 needed). Floor long tail: Weave and Cure share the Mire spore stock and the bot never stops Weave.

## Active Decisions / Constraints
- Six tier 2 decisions approved 2026-12-28 (plan file). Tier 2 numbers are [PROVISIONAL].
- D7: 8 h offline drains about 72 points; after tier 2 the drain stays 1.5/min (no tier 3 yet). `bufferCap` 6 PROVISIONAL.
- Rejected command returns original state; event in `result.event`. Save format strict: new `GameState` field needs a version bump + migration.
- Style: procedural only. Assessors' UI = cold ledger; world = organic.
- Any dev URL parameter (`?layout`, `?shield`, `?planet`, `?tier`) disables load and autosave.

## Not hand-verified
Tier 2 by a human, reduced motion (code only), a real screen reader, save download, belt-fed trap live, small pips at 24 px tiles.

## Exact Next Step
User cold-plays the first 15 minutes (T5) and hand-plays to close Step 24 (tier 2 pacing can be judged in the same sitting). Next milestone when wanted: planet 3 and tier 3. Untracked `tmp-measure.ts` and `tmp-casual-journey.json` in the main root are not ours.

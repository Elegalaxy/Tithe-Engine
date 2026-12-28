# Handoff

## Last Updated By
Claude Code, 2026-12-28

## Current Goal
First playable (`doc/plans/2026-12-05-first-playable.md`, live at https://elegalaxy.github.io/Tithe-Engine/), tribute tier 2 (`doc/plans/2026-12-27-tribute-tier-2.md`) and Rime / tribute tier 3 / easing (`doc/plans/2026-12-28-rime-tier-3.md`) are built and live. Open: offline catch-up decision (below), Step 24 (balance, needs the user's hand-play), Tutorial T5 (the user's cold play of the first 15 minutes), traps TB7 (the user's play).

## Recent Changes
- Rime: third planet, opt-in ship loop (6 fuel), Salt snail, Pall spider, Wrap, Enshrine, reliquary tier, harness tier 3 (feed tube), tutorial chapter 7, save v4, Intake stock limit.
- Easing: Mire starts with 2 free traps and 6 spores; Cast coal 30.
- P3-8: `tests/offlineTier3.test.ts` (8 h offline drains 72 points at tier 3), docs. No numbers changed. The coordinator ran the browser pass separately.

## Pacing (20 seeds, median minutes; all tier 3 numbers are bot-measured only, not hand-played)
- Tier 1: floor 22.1, casual 27.1, slow 152 (18/20 within 240 min).
- Tier 1 -> 2: floor 20.6, casual 23.1.
- Tier 2 -> 3: floor 35.4 (target 22-35), casual 38.6 (target 28-45). Slow: 10/20 at tier 3 within 600 min, all within 13 h.

## Active Decisions / Constraints
- Six tier 2 and seven tier 3 / easing decisions approved 2026-12-28 (plan files). Numbers are [PROVISIONAL].
- **Offline catch-up over-credits (needs a user decision).** Offers and stock gains are extrapolated from a 10-minute window without checking inputs: on bot-built loop factories, 8 h offline credited 60-270 reliquaries with no censer in stock and completed tier 3 (left running: 3-29). Same mechanism at all tiers. Nothing is lost. Suggested fix: bound each good's offline offers by the inputs in stock or by when the first draining input runs out.
- Rime forwards up to 15 cloth per visit, so a Mire cloth quota of 15 or less leaves Rime none. A tier 2 player's saved quota of 20 leaves 5 per loop (a harness costs 6). Defaults unchanged.
- Rejected command returns original state; event in `result.event`. Save format strict: new `GameState` field needs a version bump + migration (v4 now).
- Style: procedural only. Assessors' UI = cold ledger; world = organic.
- Any dev URL parameter (`?layout`, `?shield`, `?planet`, `?tier`) disables load and autosave.

## Not hand-verified
Tiers 2 and 3 by a human, reduced motion (code only), a real screen reader, save download, belt-fed trap live, small pips at 24 px tiles.

## Exact Next Step
Ask the user about the offline catch-up fix. The user cold-plays the first 15 minutes (T5) and hand-plays to close Step 24. Untracked `tmp-measure.ts` and `tmp-casual-journey.json` in the main root are not ours.

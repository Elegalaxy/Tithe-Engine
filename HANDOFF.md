# Handoff

## Last Updated By
Claude Code, 2027-01-01

## Current Goal
First playable (`doc/plans/2026-12-05-first-playable.md`, live at https://elegalaxy.github.io/Tithe-Engine/), tribute tier 2 (`doc/plans/2026-12-27-tribute-tier-2.md`) and Rime / tribute tier 3 / easing (`doc/plans/2026-12-28-rime-tier-3.md`) are built and live. Open: Step 24 (balance, needs the user's hand-play), Tutorial T5 (the user's cold play of the first 15 minutes), traps TB7 (the user's play).

## Recent Changes
- Factorio-inspired features (`doc/plans/2027-01-01-factorio-qol.md`, all built): Build another (Q), item marks (M), problem badges and the Alerts list, made and used per minute, and the Burrow (key 0).
- Burrow: kinds `burrow` / `burrowExit`, pairing derived in `src/sim/burrow.ts`, `tuning.logistics.burrowMaxHidden` 4, save v6 (`migrateV5`; v6 will not open in an older build). Dev layout `?layout=burrowDemo`. UI notes in `doc/UI_DESIGN.md` 6d.
- **Open:** `CLAUDE.md` still lists the non-creature tiles without the Burrow pair (approved 2027-01-01, D5); add it.
- Earlier: Rime and tier 3, save v5 offline counters, Large tiles view, phone polish. Tests have a 90 s limit.

## Pacing (20 seeds, median minutes; all tier 3 numbers are bot-measured only, not hand-played)
- Tier 1: floor 22.1, casual 27.1, slow 152 (18/20 within 240 min).
- Tier 1 -> 2: floor 20.6, casual 23.1.
- Tier 2 -> 3: floor 35.4 (target 22-35), casual 38.6 (target 28-45). Slow: 10/20 at tier 3 within 600 min, all within 13 h.

## Active Decisions / Constraints
- Six tier 2 and seven tier 3 / easing decisions approved 2026-12-28 (plan files). Numbers are [PROVISIONAL].
- **Offline production stops when the first ingredient would run out** [CONFIRMED 2026-12-28], measured as in GAME_DESIGN 4 [PROVISIONAL]. Known limits: cargo in flight can still cut a healthy line short; a ship with no launch fuel or a switched-off line can still over-credit; one missing ingredient stops the whole planet; hunger is not modelled. Removing the stock guard needs fuel and per-line modelling first (user decision). A new automatic stock change in the sim must call `noteMade` / `noteUsed` (a test in `tests/saveV5.test.ts` checks this).
- Rime forwards up to 15 cloth per visit, so a Mire cloth quota of 15 or less leaves Rime none. A tier 2 player's saved quota of 20 leaves 5 per loop (a harness costs 6). Defaults unchanged.
- Rejected command returns original state; event in `result.event`. Save format strict: new `GameState` field or building kind needs a version bump + migration (v6 now).
- Style: procedural only. Assessors' UI = cold ledger; world = organic.
- Any dev URL parameter (`?layout`, `?shield`, `?planet`, `?tier`) disables load and autosave.

## Not hand-verified
Burrow: real phone and reduced motion (drag, two fingers and pairing line checked with synthetic touch only). Long reasons are clipped in Alerts rows (60 px rows, since Q4).
Tiers 2 and 3 by a human, a real screen reader, a real phone. Checked 2026-12-29 in the desktop browser: phone layout at tier 3 (375 and 320 px), reduced motion on the canvas (forced flag), save export and re-import check (file download stubbed), belt-fed trap. Large tiles checked with simulated touch only: swipe, two-finger move, long press and pen need a real phone.

## Exact Next Step
The user cold-plays the first 15 minutes (T5) and hand-plays to close Step 24. Untracked `tmp-measure.ts` and `tmp-casual-journey.json` in the main root are not ours.

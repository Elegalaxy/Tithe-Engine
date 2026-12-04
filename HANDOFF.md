# Handoff

## Last Updated By
Claude Code, 2026-12-05

## Current Goal
Design is closed out (user accepted the planner's 8 decisions, 2026-12-05). The first-playable plan is approved: `doc/plans/2026-12-05-first-playable.md` (25 steps, Step 0 done).

## Recent Changes
- `CLAUDE.md`: template placeholders filled (architecture summary, save key `tithe-engine.save.v1`, project-specific rules).
- `doc/GAME_DESIGN.md`: rewritten with the accepted close-out: Ember homeworld, depot tiles, 4 species and recipes, tribute tier 1 (25 seals) ends the first playable, shield grace until first Mire landing, 15% offline drain, lower-is-better appetite, dormant creatures block belts, both planets ticked online. Numbers are `[PROVISIONAL]`; `(T)` ones need harness tuning.
- `../docs/ideas/README.md` and `../docs/ideas/tithe-engine.md`: status `concept` -> `active`. `doc/tithe-engine.md` is a copy of the brief; keep the two identical or remove the copy.
- No code, no `package.json`, no commits yet. Repo exists with `origin` not checked.

## Active Decisions / Constraints
- Brief section 4 decisions are fixed (catch -> feed -> rig -> breed -> launch -> tribute; no death; no game over; one ship, one route; Ember + Mire).
- Stack mirrors Kitchen Line. Copy its grid, belts, build UI and save code as new files; never import across projects.
- Out of scope for the first playable: lore C, more planets, fleets, unlimited idle, active catching.
- Open items are in GAME_DESIGN section 16 (mostly tuning).

## Exact Next Step
Start Step 1 of the plan in a fresh worktree (`../Tithe-Engine-worktrees/<name>`, from `origin/main`) via the implementer agent:  scaffold from Kitchen Line (Vite, TS, React, Vitest, oxlint, `tests/architecture.test.ts`), then the seeded sim core (rng, tick, grid, belts), then creatures and feed. Get the user's OK on the plan before implementing, in a worktree.

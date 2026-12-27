# Tithe Engine: Traps become grid buildings (plan)

Date: 2026-12-18. Status: approved by the user (all ten recommendations, 2026-12-18). Planner pass by Opus; this file is the record. Design source: [../GAME_DESIGN.md](../GAME_DESIGN.md) section 6 and D3/D4.

Rules: one step per pass, Status `todo|done|verified|failed|blocked`, dated Progress line, one commit per step, push to `origin/main` after rebasing. Run stages one at a time unless the global parallel rule holds (different files, at most one touches `src/sim` or `src/content`, at most two at once, each in its own worktree).

## Design (decided)

- Building kind `trap` on open ground, not on a deposit. Fields: `bait: ItemId | null`, `buffer` (bait items held), `progress`, `armed`. `PlanetDef.trapTiles` gives the free traps' start tiles: Ember (2,0), (3,0), Mire (2,0).
- `tuning.trap`: `catchTicks` 600, `baitCost` 3, `extraTrapCost` 5 ingot (now the building price), new `bufferCap: 6`.
- Bait in: `acceptTrap` from all four sides, only the chosen bait, only while `buffer < bufferCap`. Command `loadBait {planet,x,y,qty?}` (partial loads, UI never sends qty; not undoable). `configure` gains `bait` for traps; changing bait returns the held bait to stock.
- Tick: `stepTraps` stays where it is (after the trough, before eggs, before the building loop), over trap buildings in id order: arm from the buffer, catch at `catchTicks` (stream `catch`), re-arm. `trapStatus` stays derived (idle / waitingBait / armed / penFull) and also writes `b.status`.
- Cost: free while the planet has fewer trap buildings than `freeTraps`, then 5 ingot; refund only for the bought ones plus all held bait.
- Bait reserve rule kept; a dispenser whose front tile is a trap is never held back.
- Save: `SAVE_VERSION = 2`; migration of v1 slot traps to buildings on the first free non-deposit tile scanning row by row from (0,0); unarmed traps keep bait with an empty buffer; no free tile drops the trap and returns its armed bait to stock.
- Offline catch-up: no rule change (traps do not catch while away today).
- Pen panel: traps become a read-only summary with a Show button; creatures, eggs, breeding, trough and essence stay.
- Project CLAUDE.md rule on non-creature tiles now lists the Trap (user approved).

## Steps

### TB0: Design doc and plan file
- Status: `done` 2026-12-18 (this commit): GAME_DESIGN sections 6, 14, 14b row, D3, D4; CLAUDE.md rule.

### TB1: Trap building beside the slot traps
- Status: `done` 2026-12-18. Depends on: TB0. Files: `src/sim/{types,traps,transfer,commands,grid,tick}.ts`, `src/content/{buildings,tuning}.ts`, `src/persist/save.ts` (`KINDS += trap`, no version bump). No `trapTiles` yet. Tests in `traps.test.ts`: place cost (free then 5 ingot), refund by count, `acceptTrap` rules, arm/catch/auto-repeat/pen full, `loadBait` partial/qty/reject reasons, configure-bait refund, remove refunds buffer + armed bait, offline leaves traps alone, validator accepts a trap. Done when: typecheck, lint, tests pass and `GOLDEN_HASH` is unchanged.
- Progress 2026-12-18: trap building added beside the slot traps (`TrapBuilding` type, slot type still `Trap`; `acceptTrap`, `stepTrapBuildings`, `loadBait`, configure `bait`, `placeCost`/`removeRefund` in grid.ts, save validator, undo `bait` config). `GOLDEN_HASH` unchanged; floor/casual tier 1 medians 22.7 / 30.8 unchanged.

### TB2: Switch over and save v2
- Status: `done` 2026-12-18. Depends on: TB1. Remove `PlanetState.traps`, the slot loop, `setTrapBait`, `buyTrap`; `game.ts` places `trapTiles`; `version: 2`; migration `MIGRATIONS[1]`; `baitReserved` change; port every caller (`situational.ts`, `tutorial.ts`, `guide.ts`, `session.ts`, a temporary `PenPanel`/`TrapRow` from buildings, `actions.ts`, `src/harness/player.ts` `tendTraps` and casual `buyTrap` to `place trap`, `earlygame.test.ts`, fixtures). Golden hash changes on purpose (name it in the commit). Done when: all pass and floor medians (`npm run sim -- --player --seeds 20`) are within +-0.5 min of 10.3 / 21.2 / 22.7.

- Progress 2026-12-18: slot traps, `setTrapBait` and `buyTrap` removed; building type renamed back to `Trap`; `trapTiles` (Ember (2,0),(3,0), Mire (2,0)) placed by `createGame`; `baitReserved` reads buildings (dispenser facing a trap exempt); `SAVE_VERSION` 2 with `MIGRATIONS[1]`; bots port with `configure` + `loadBait` (only when stock can pay the missing bait) and casual `place trap` at (4,0), (5,0); temporary Pen rows with bait select and Load bait. `GOLDEN_HASH` ce92abee5fb14e7a -> 58bb2e054b354134 (on purpose). Medians over 20 seeds, minutes (launch / seal / tier 1): floor 10.3 / 21.0 / 22.5 (was 10.3 / 21.2 / 22.7); casual 14.9 / 26.0 / 31.4 (was 14.9 / 26.0 / 30.8); slow 97.7 / 182.4 / 180.3, tier 1 reached 16/20 (was 19/20, median 184), lockdown entered 7/20 (was 4/20): the slow bot loads bait at once, TB3 retunes its behaviour.

### TB3: Bot loading behaviour and measurement
- Status: `done`. Depends on: TB2. Files: `src/harness/player.ts`. Casual and slow fill to the cap and notice an empty trap after their notice delay. Record floor, casual and slow medians. If casual tier 1 moves more than 2 min from 30.8, stop and ask the user before touching GAME_DESIGN 12 (fallback `bufferCap: 3`).
- Progress 2026-12-18: casual and slow loaders in `tendTraps` (`src/harness/player.ts`): a just-configured trap is loaded in the same visit; an empty or low (buffer < baitCost, armed or not) trap is noticed after the policy's `noticeSec` (shared `noticed` mechanism, key `load:<planet>:<trap id>`); the load fills to `bufferCap` when stock can spare it, else only the missing bait. Floor unchanged. Medians over 20 seeds, minutes (launch / seal / tier 1): floor 10.3 / 21.0 / 22.5; casual 14.0 / 25.4 / 30.2 (p10 25.7, p90 31.7; was 31.4 after TB2, 30.8 before); slow 96.9 / 179.3 / 182.0, tier 1 reached 18/20 (TB2: 16/20, before: 19/20 median 184), shield minimum median 18.9, cuts median 1 (p90 9), lockdown entered 6/20 (TB2: 7/20, before: 4/20), recovered 4/20, ended in lockdown 2/20. Lockdown target <=5 missed by one seed; content untouched. Tried: delaying configure and load as separate notices (slow 3/20, a second notice delay stalls the Mire setup), loading only on empty traps (lockdown 7/20).

### TB4: Grid art, palette entry, hover
- Status: `done` 2026-12-18. Depends on: TB2. Files: `src/ui/canvas/{draw,input}.ts`, `palette.ts`, `BuildPalette.tsx`, `blockReason.ts` (`paletteReason`, `reasonText`). Procedural snare with bait glyph, progress arc, buffer pips, never colour alone; hotkey 9; cost line "Free (1 of 2 left)" or "5 ingot".
- Progress 2026-12-18: Trap is palette entry 9 (`palette.ts` `paletteCost` from the sim's `placeCost`; `paletteReason` and the ghost label now use `placeCost` too); `drawTrapBody` (cage + hoop, cached structure layer) and `drawTrapState` (dashed ring when no bait, track ring, progress arc, bait glyph, 6 buffer pips, clock / warning badge) in `draw.ts`, pure `trapLook` in `visual.ts`; `tileInfo` hover text for traps. Browser-checked at desktop and 375 px.

### TB5: Inspector and Pen summary
- Status: `done` 2026-12-18. Depends on: TB2 (run after TB4: both touch `blockReason.ts`). New `TrapControls.tsx` (bait select, Load bait with disabled reason, status, next catch, hold), `Inspector.tsx`, `PenPanel.tsx` summary, `penView.ts`, delete `TrapRow.tsx`, `actions.ts`, `undo.ts`, `buildingWhy` trap cases.
- Progress 2026-12-18: `TrapControls.tsx` in the Inspector (status chip, position, bait held n / 6, next catch countdown, catch bar, why line, bait select, primary Load bait with "Moves up to N X from stock (have M)" and a visible reason when blocked); the Remove button's sub-line uses `trapRefundText` (sim `removeRefund` plus held bait) and Rotate is hidden for traps. Pen panel traps are a read-only summary with a 44px Show button (selects the tile; there is no camera, so no centring); `TrapRow.tsx` deleted; empty state "No traps. Place one from the palette (9).". New pure `trapControlsView.ts` (`loadBaitReason`, `loadBaitPlan`, `trapHeldBait`, `trapRefundText`), `penView` `nextCatchText` / `baitOptions`, `reasonText` for `no bait set` / `bait full` / `no X in stock`, `buildingWhy` trap case, `showTrapAction`, `loadBaitAction` toasts what moved. Tutorial minimum: spotlight `trap-bait` now rings the Inspector select once a trap is selected, new `trap-show` rings the first Show button on the Pen tab; the `bait` step text now says to select a trap, set bait in the Inspector and press Load bait (flow and done checks are TB6). Browser-checked at desktop and 375 px.

### TB6: Tutorial, spotlight, tips
- Status: `done` 2026-12-18. Depends on: TB4, TB5. Chapter 1 `bait` / `catch` copy and done checks, `selectTrap` hint action, spotlight on the trap tile / bait select / Load bait, `trapBait` tip renamed `trapEmpty`, `penFull` reads buildings; update GAME_DESIGN 14b and the tutorial plan.
- Progress 2026-12-18: `bait` step is "Bait a trap" (done: any trap armed or buffer > 0, a creature, or `firstCatch`); `catch` copy states 1 catch a minute, 3 bait per catch, store of 6. Hint action `selectTrap` (button "Select trap"). Spotlight: `trap-tile` (canvas ring on the first trap via `Overlay.spotTile`, label "Select this trap") -> `trap-bait` -> `trap-load`; `trap-show` removed. Tip `trapEmpty` (replaces `trapBait`; legacy key still counts as seen; 5 s game-time grace in `TipStrip`; quiet while the bait step is current); `penFull` text updated. Tests: guide, tutorial, situational, prefs, HintBar.

### TB7: Browser pass and handoff
- Status: `done` (2026-12-27; belt-fed trap checked by unit tests only, not live). Depends on: TB3, TB6. Fresh game at 1200 and 375 px: first catch with no feed line (select trap, coal, Load bait) at about 1:00; belt-fed trap; pen-full badge; an old v1 save migrates; keyboard-only. Then `HANDOFF.md`.

## Risks
Opening coal (filling to 6 leaves 6 coal; coal relief covers it), old saves with an unarmed baited trap stop auto-drawing (the `trapEmpty` tip explains), manual Load bait counts as negative flow in the offline window (existing quirk), undo of a bait change refunds instead of restoring.

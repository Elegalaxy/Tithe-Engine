# Tithe Engine: First Playable Implementation Plan

Date: 2026-12-05
Status: approved by the user 2026-12-05 ("Go"). D1-D12 accepted and recorded in GAME_DESIGN section 15; D7 resolved with the tier-scaled offline drain (Step 15 asserts 8 h drains about 72 at every tier).
Design source of truth: [../GAME_DESIGN.md](../GAME_DESIGN.md), section 14 scope. Code to copy from: `D:\Coding\project\Kitchen-Line` (KL), copied in as new files, never imported.

Use: one step per implementer pass, one commit per step. When finished set Status to `done` and add a dated Progress line; the tester or main agent then sets `verified` or `failed`. Allowed: `todo`, `done`, `verified`, `failed`, `blocked`. Plan written by the planner agent; saved here by the main agent.

## 1. Goal

Build the GAME_DESIGN section 14 slice: Ember and Mire, 4 species, bait traps, pen panel with trough, harness tiers 1 and 2, essence and breeding, a 12x8 grid per planet with belts, splitter, merger, filter and depot tiles, one ship and route, the seal tribute (tier 1 ends the slice), capped idle with offline catch-up, save/load, and a headless harness that measures the section 12 pacing.

## 2. Blocking prerequisites (before Step 1)

1. The repo has no commits and `origin` has no refs. Commit the current `CLAUDE.md`, `HANDOFF.md` and `doc/` on `main` and push once (needs the user's OK). After that all work happens in worktrees under `../Tithe-Engine-worktrees/<name>`.
2. Fix stale lines in CLAUDE.md in the same commit: (a) "Offline and background planets use per-line rates" -> online both planets tick fully, rates only for offline; (b) "Belts, splitters and mergers are the only non-creature logistics" -> belts, splitter, merger, filter, and depot tiles Intake, Dispenser, Altar.
3. The user confirms D1-D12 below. After the OK they go into GAME_DESIGN as `[PROVISIONAL]` (design doc first, then code).

## 3. Defaults needing the user's OK

| # | Gap | Proposed default |
| --- | --- | --- |
| D1 | Essence per planet or global? | Global counter (not a stock item) |
| D2 | Mole pen drop | Alternates coal, ore (content list `penDrops`); grub drops spores |
| D3 | Cost of non-belt logistics, refunds | Splitter, merger, filter, intake, dispenser, altar free. Removing a harness refunds 100%, buffers go to stock |
| D4 | Traps | Off-grid in the pen panel; bait setting; auto-repeat while bait in stock and a slot is free |
| D5 | Ship start and manifest | Runs the route itself once repaired. Ember to Mire default coal 10 + ingot 8 (Mire harness costs 4 shipped ingots); Mire to Ember cloth 40 |
| D6 | Offline details | Away <= 2 h: feed meters unchanged. Seals offered offline count toward tier. The Assessors' cut does not run offline. Lockdown checked on return |
| D7 | Tier-2 drain is 1.5/min so 8 h offline drains 108 and a full shield hits 0 | User decision. The 72-drained / wakes-at-28 assertion holds only at tier-1 drain. Step 15 reports the tier-2 figure; user picks a fix (e.g. scale offline factor by tier) or accepts |
| D8 | Mire before first landing | Tab visible but locked |
| D9 | Tab hidden a long time | Hidden > 60 s is treated as offline catch-up on return (content number) |
| D10 | Deposits | Ember: coal seams (1,1),(1,2),(1,3), ore veins (1,5),(1,6). Mire: spore beds (1,1),(1,2),(1,5),(1,6). Only harnesses go on deposits |
| D11 | Soft-lock: coal 0 and every mole dormant | Pen drops ignore hunger, so a dormant penned mole still drops (recovery path). Cutting pen drops removes this net |
| D12 | Parents locked during incubation? | No; egg traits rolled when breeding starts |

## 4. Conventions (every step)

- **Layers** per CLAUDE.md, enforced by `tests/architecture.test.ts`. The sim never imports content: `Defs` is passed in (KL pattern).
- **Purity:** `applyCommand(state, defs, cmd) -> { state, result }` and `runTicks(state, defs, n, onEvents?)` clone once then mutate the clone. A bad command returns `{ ok: false, reason }`, pushes `commandRejected` and leaves state unchanged (it returns the original state object and puts the `commandRejected` event in `result.event`, not `state.events`, so `stateHash` stays unchanged). The sim never throws on bad input.
- **Numbers:** every tunable lives in `src/content/tuning.ts` (exported in `Defs.tuning` so the harness can override). `src/sim/constants.ts` holds only structural values (`TICKS_PER_SECOND = 10`, integer scales). Each number has a comment naming its GAME_DESIGN section.
- **Integer math:** feed `FEED_UNITS_PER_ITEM = 30000`, meter max 120000; drain per tick = `feedBaseTenths x appetite` (mole 10, grub 10, beetle 15, moth 15); well-fed > 60000, hungry 1..60000, dormant 0. `cycleTicks = round(baseTicks x 10 / (9 + speed))`. Work per tick = hungerPct x harnessPct x lockdownPct (well-fed 120, hungry 50, dormant 0; tier 1 = 100, tier 2 = 150; lockdown 50 else 100); cycle completes at `cycleTicks x 1_000_000`. Shield `SHIELD_UNITS_PER_POINT = 1200`, drain per tick by tier [2, 3, 4] (1 / 1.5 / 2 per minute).
- **RNG:** copy KL `rng.ts`; streams `['catch','breed','yield']` fixed in Step 2, only ever appended. Offline uses no RNG.
- **Determinism:** `src/sim/golden.test.ts` (Step 5) asserts one `stateHash` for a fixed command script. Update only on purpose and say so in the commit.
- **Debug:** sim emits typed `state.events`, never prints. UI uses `debugLog('[ui]'|'[store]'|'[save]'|'[canvas]', ...)` (copy KL `debug.ts`). Harness prints `[sim]` lines. Tests print `[DEBUG <area>]` via `writeSync(1, ...)`.
- **UI** follows the global UI/UX guide; copy KL `styles.css` tokens and `.num` class; add `--shield` and `--essence`. Status is icon plus color.
- **Definition of done:** typecheck, test, lint pass (and build from Step 1); the step's harness check passes; Status and Progress updated; `git fetch origin`, rebase onto `origin/main`, one commit, `git push origin HEAD:main`, never force-push. **Repeat this rule in every implementer brief.**
- **Verify tags:** `[headless]` tests/harness output the main agent can check; `[browser]` dev-server check done by the main agent (load, click, no console errors, 1024 and 375 px); `[user]` needs a user decision (never "please playtest").

## 5. Data model sketch (`src/sim/types.ts`, built up from Step 2)

Types: `PlanetId 'ember'|'mire'`, `Dir 0..3`, `Item {id,type}`, `Building` = belt (2 slots, stalled) | splitter/merger (buf, rr) | filter (filterItem, buf) | intake | altar | dispenser (item, cooldown) | harness (tier 1|2, creatureId, recipe, input, output[], progress, rr, side2), each with id, x, y, dir, status (`ok|idle|blocked|dormant|noRecipe|empty`). `Creature` {id, species, planet, speed, yield, appetite, feed, rig, dropProgress, dropIndex}. `Trap` {bait, progress, armed}. `Egg` {id, species, traits, hatchTick}. `PlanetState` {id, unlocked, size, tiles, deposits, buildings, stock, slots, slotBuys, trough, traps, eggs, flow samples}. `ShipState` {repaired, at, timer, cargo, manifest, trips}. `GameState` {version, seed, rng, tick, nextId, planets, creatures, essence, ship, shield {units, lockdown, cutTimer}, tribute {tier, offered, offeredTotal}, flags {landedOnMire, tier1Complete, endSeen}, milestones, events}.

Commands (each with planet where relevant): `place`, `remove`, `rotate`, `configure`, `rig`, `unrig`, `topUp`, `retire`, `breed`, `setTrapBait`, `buyTrap`, `buySlots`, `repairShip`, `setManifest`, `upgradeHarness`, `dismissEnd`.

**Tick order (fixed; changes the hash):** clear events; for each planet [ember, mire]: feed drain, trough and penned feeding, traps, eggs, pen drops, buildings in KL downstream-first order; then ship; shield (drain, cut, lockdown) and tribute check; flow sample; `tick++`.

## 6. Milestones and parallel tracks

- M1 sim runs headless: Steps 1-8. M2 playable Ember: 9-11 and 17-19. M3 Mire and ship: 12 and 20. M4 tribute and offline: 13-16 and 21-22. M5 balance and ship: 23-25.
- After Step 5 the sim track (6-15) and UI track (17-18) touch separate files and can run in two worktrees. Steps 19-22 each need their sim step first. Step 16 (persist) can run alongside 19-22. Step 23 can run alongside 21-22.

## 7. Steps

### Step 0: Bootstrap repo and record defaults (main agent)
- Status: `done`. Progress 2026-12-05: CLAUDE.md fixed, D1-D12 in GAME_DESIGN section 15, first commit pushed. Depends on: user's OK on this plan and D1-D12.
- Do section 2 items; add D1-D12 to GAME_DESIGN as `[PROVISIONAL]`; commit and push. Verify `[user]`; `git ls-remote origin` shows `main`.

### Step 1: Scaffold and architecture test
- Status: `done`. Progress 2026-12-05: scaffold copied from KL, architecture test passes and fails correctly on a Math.random probe; typecheck, test, lint, build pass. Depends on: 0.
- Files: `package.json`, lockfile, `index.html`, `vite.config.ts`, `tsconfig*.json`, `.oxlintrc.json`, `.gitignore`, `.gitattributes`, `src/main.tsx`, `src/ui/App.tsx`, `src/ui/debug.ts`, `src/ui/styles.css`, `src/harness/cli.ts` (stub), `tests/architecture.test.ts`.
- Copy from KL verbatim (same dependency versions, `base: './'`, same scripts incl. `sim`); architecture test renamed to `tithe-engine`, add `fetch` and `node:*` sim bans if missing. App renders "Tithe Engine - dev build".
- Acceptance: install, typecheck, test, lint, build pass; a temporary `src/sim/probe.ts` with `Math.random()` fails the architecture test with file, line, rule (delete afterwards). Verify `[headless]` + `[browser]`.

### Step 2: Sim core types, RNG, hash, content, createGame
- Status: `done`. Progress 2026-12-05: types, rng, hash, createGame, content and tuning added; content and game tests, typecheck, test, lint, build pass. Depends on: 1.
- Files: `src/sim/{types,constants,rng,hash,game}.ts`, `src/content/{items,species,recipes,planets,tuning,index}.ts`, `src/content/content.test.ts`, `src/sim/game.test.ts`.
- Copy KL `rng.ts`, `hash.ts`, the `Defs` pattern. Items in tie order `coal, ore, spores, ingot, cloth, fuel, seal`. Recipes: smelt {ore:2}->ingot 80 ticks, render {coal:3}->fuel 100, stamp {ingot:1,cloth:1}->seal 60, weave {spores:3}->cloth 80, harvest 60. Planets 12x8, D10 deposits, slots Ember 8 / Mire 6, free traps 2 / 1, start stock Ember {coal:12, ore:6}, Mire empty and locked. All other GAME_DESIGN numbers go into `tuning.ts` now. `createGame(defs, seed)`: shield 100 x 1200, essence 0, ship unrepaired at Ember with D5 manifest.
- Acceptance: content test (inputs/outputs exist, diets/baits exist, seal reachable from deposits, costs positive ints); game test (same seed same hash, different seeds differ, input never mutated).

### Step 3: Grid placement and logistics commands
- Status: `done`. Progress 2026-12-05: grid.ts, commands.ts (place/remove/rotate/configure), content/buildings.ts and grid.test.ts added; typecheck, test, lint, build pass. Depends on: 2.
- Files: `src/sim/{grid,commands}.ts`, `src/sim/grid.test.ts`, `src/content/buildings.ts`. Copy KL `grid.ts` (1x1 only) and `commands.ts` structure.
- `place/remove/rotate/configure` for belt, splitter, merger, filter, intake, dispenser, altar, harness per planet; costs from that planet's stock (harness Ember {ore:6, coal:4}, Mire {ingot:4}; rest free); removal refunds 100%. Rejects: out of bounds, occupied, cannot afford (names item), planet locked, altar only Ember, deposits harness-only.
- Acceptance: rejects leave hash unchanged; place/remove round-trips stock; Mire harness with 0 ingots rejected.

### Step 4: Tick loop, belts, intake, dispenser, altar sink
- Status: `done`. Progress 2026-12-05: tick.ts, transfer.ts, order.ts, depot.ts and tick.test.ts added; typecheck, test, lint, build pass. Depends on: 3.
- Files: `src/sim/{tick,transfer,order,depot}.ts`, `src/sim/tick.test.ts`. Copy KL `tick.ts`, `order.ts`, belt part of `transfer.ts` (2 slots, half-tile step every 3 ticks).
- Intake accepts any item from back/left/right into stock. Dispenser every `dispenserIntervalTicks` (3) pulls 1 from stock if front accepts. Altar accepts only items with `tributeTier <=` current tier (seal), counts `tribute.offered`. Events `intake`, `dispensed`, `offered`.
- Acceptance: dispenser -> 5 belts -> intake conserves items, same throughput in all 4 directions; belt never > 2 items; dead end stalls dispenser; altar refuses coal.

### Step 5: Splitter, merger, filter; golden hash; harness CLI skeleton
- Status: `done`. Progress 2026-12-05: logistics.ts, layout.ts, content/layouts.ts (beltDemo, routingDemo), harness cli/args/run, logistics and golden tests added; typecheck, test, lint, build pass. Depends on: 4.
- Files: `src/sim/{logistics,layout}.ts`, `src/sim/logistics.test.ts`, `src/sim/golden.test.ts`, `src/content/layouts.ts`, `src/harness/{cli,args,run}.ts` + tests. Copy KL equivalents.
- Layouts `beltDemo`, `routingDemo`. `npm run sim -- --layout <name> --seed <s> --minutes <n>` prints per-minute `[sim]` stock lines and final `stateHash`; bad args exit 1.
- Acceptance: splitter 50/50 (+-1) and 100% to the free side when one blocked; merger 50/50; filter sends only chosen item; golden test; identical CLI runs print identical output. M1 partial.

### Step 6: Creature model, traits, hunger (no grid)
- Status: `done`. Depends on: 5 (sim track).
- Files: `src/sim/creatures.ts`, `src/sim/creatures.test.ts`. Helpers: `rollWild` (speed/yield 1-4, appetite 4-7, feed max), `cycleTicks`, `hungerState`, `workPct`, `drainFeed` (eats even when blocked), `essenceOf = speed + yield + (11 - appetite)`; numbers from `defs.tuning`.
- Acceptance: mole appetite 5 max to dormant in exactly 4 x 600 ticks; beetle appetite 4 in 4 x 500; cycle ticks match formula for speeds 1..10; wild rolls in range over 1000 draws.
- Progress: 2026-12-05 done. `src/sim/creatures.ts` (+ `PERCENT` in `constants.ts`) and tests added; typecheck, test, lint, build pass.

### Step 7: Harness rigging, harvesters, top-up
- Status: `done`. Depends on: 6.
- Files: `src/sim/harness.ts`, `transfer.ts`, `commands.ts`, `tick.ts`, `harness.test.ts`, `layouts.ts`.
- `rig` (creature penned, same planet, harness empty; harvester only on a deposit it works; processor never on deposit); `unrig` free, buffers to stock. Harvester cycle by `workPct`; output 1 of the deposit item, +1 on a (yield x 5)% roll on `yield` stream; output cap 2. Harness accepts from back/left/right: diet while feed < max (+30000), else refuse (harvester accepts only diet). `topUp` fills from stock; rejected with reason at 0 stock. Statuses `empty/dormant/blocked/ok`. Milestone `firstLine`. Layout `coalLine`.
- Acceptance: `coalLine` output over 1200 ticks matches formula; dormant mole produces nothing; feed belt revives it; top-up with 0 stock rejected.
- Progress: 2026-12-05 done. `src/sim/harness.ts` (+ rig/unrig/topUp in `commands.ts`, `made` flag on Item, `creatures` in LayoutSetup, `coalLine` layout) and `harness.test.ts`; typecheck, test, lint, build pass.

### Step 8: Processors and recipes
- Status: `done`. Depends on: 7.
- `configure {recipe}` on beetle (smelt/render/stamp); moth gets weave. No recipe = `noRecipe`. Input cap per input = qty x batches (tier 1 = 2). Accept order: diet first, then recipe input below cap, else refuse; a dormant creature refuses recipe inputs so the belt stalls. Layouts `ingotLine`, `fuelLine`.
- Acceptance: coal into a below-max render beetle goes to the meter first; dormant beetle stalls its belt, feeding resumes it; `ingotLine` makes the asserted ingots in 3000 ticks. M1 done.
- Progress: 2026-12-05 done. Processor logic in `src/sim/harness.ts` (+ configure/rig rules in `commands.ts`, `recipe` in LayoutCreature), layouts `ingotLine` and `fuelLine`; diet is now accepted only when a whole item fits (GAME_DESIGN 8.2). Typecheck, test, lint, build pass.

### Step 9: Pen, slots, trough, pen drops, retire, essence
- Status: `done`. Depends on: 8.
- Files: `src/sim/pen.ts`, `pen.test.ts`, `commands.ts`, `tick.ts`.
- Population (penned + rigged + eggs) <= slots per planet. `buySlots` +2 for 10, 20, 40 ingots. Trough refills to 10 from stock; each penned creature with feed <= max - 30000 eats 1. Pen drops every 200 ticks for penned harvesters regardless of hunger (D11). `retire` (penned only) adds `essenceOf` to global essence.
- Acceptance: slot cap; trough feeds only penned creatures; soft-lock test (0 coal, dormant penned mole, empty trough: coal > 0 after 200 ticks, then trough revives it); retiring a 2/2/6 creature gives 9.
- Progress: 2026-12-05 - done. `pen.ts` (populationOf, freeSlots, troughItem, stepTrough, stepPenDrops), `buySlots` and `retire` commands, tick hooks, events `slotsBought` and `retired`. Trough stays a per-planet number (one diet item per planet). Trough refills only while a penned creature lives on the planet.

### Step 10: Bait traps and catching
- Status: `done`. Depends on: 9.
- `setTrapBait`; unarmed with bait set and stock >= 3 consumes 3 and arms; after 600 ticks, if a slot is free, `rollWild` on `catch` stream for the bait's species (Ember coal->mole, ore->beetle; Mire coal->grub, spores->moth), re-arm (D4); else status `penFull`. `buyTrap` 5 ingots. Milestone `firstCatch`, event `caught`.
- Acceptance: coal bait at tick 0 catches a mole at tick 600 with 9 coal left; full pen holds the catch; same seed same traits.
- Progress: 2026-12-05 - done. `src/sim/traps.ts` (stepTraps, trapStatus derived so Trap shape and golden hash are unchanged, baitSpecies, baitItems), `setTrapBait` and `buyTrap` commands, tick hook after the trough, tests in `traps.test.ts`. Re-arm happens on the tick after a catch; changing or clearing bait while armed disarms and refunds the consumed bait; a full pen holds the finished catch (status `penFull`). Typecheck, lint, build, test pass.

### Step 11: Breeding and eggs
- Status: `done`. Depends on: 10.
- `breed {a,b}`: same species, both penned, essence >= 8, free slot; pay 8. Each trait on `breed` stream: 50/50 parent, 20% chance of +-1, clamp 1-10. Egg hatches at +900 ticks into a penned creature with full feed; egg holds the slot. Milestone `firstBreed`; events `bred`, `hatched`.
- Acceptance: over 10,000 seeded rolls mutation rate 20% +-1.5% per trait; clamps at 1 and 10; rejects for wrong species, rigged parent, no essence, no slot.
- Progress: 2026-12-05 - done. `src/sim/breeding.ts` (breedTraits, stepEggs), `breed` command, egg hook after stepTraps in stepPlanet, tests in `breeding.test.ts`. Trait roll draws on the `breed` stream per trait in order speed, yield, appetite: parent pick, mutation roll, sign only when mutated. Egg `hatchTick = tick at breed + 900`; it hatches on the tick that brings the clock to it, and the egg id becomes the creature id (no new state fields, golden hash unchanged). Breed also rejects different planets and a == b. Typecheck, lint, build, test pass.

### Step 12: Ship, fuel, route
- Status: `done`. Depends on: 11.
- `repairShip` 40 ingot + 20 coal. Docked: unload all cargo into stock on arrival, load per manifest up to 40; leaves when full or after 600 ticks; leaving Ember burns 4 fuel (else `noFuel`, waits). Travel 1200 ticks. First Mire arrival sets `landedOnMire`, unlocks Mire; `firstLaunch` on first departure. `setManifest` quota 0..40. Layout `emberStarter`.
- Acceptance: round-trip time asserted; fuel drops exactly 4 per trip; no fuel keeps the ship; full cargo leaves before 600 ticks; Mire cloth reaches Ember stock.
- Progress: 2026-12-05 - done. `src/sim/ship.ts` (stepShip, shipStatus, cargoTotal, fuelNeeded), `repairShip` and `setManifest` commands, tick hook after the planets, layout `emberStarter` (coalLine + repaired ship, Mire cloth in stock), tests in `ship.test.ts` and `run.test.ts`. Ship status is derived (`unrepaired|docked|noFuel|traveling`), so ShipState and the golden hash are unchanged. Timing from repair at tick 0: leaves at 599, lands 1799, back at Ember 3599 (3600-tick round trip). `trips` counts completed round trips. Loading runs every docked tick (stock that arrives during the wait is loaded). Milestones `shipRepaired`, `firstLaunch`, `landedOnMire`.

### Step 13: Shield, tribute, Assessors' cut, lockdown, tier-1 end
- Status: `done`. Depends on: 12.
- No drain until `landedOnMire`, then per-tier drain. Each seal adds `sealShield` (2) x 1200, clamped at 100; tribute progress counts even when full. Events at 50 and 25 crossings. Below 25: `cutTimer` 3000 ticks, then take 10% (floor, min 1) of Ember's largest stack (ties by item order, never seals), event `cut`. At 0: `lockdown` (workPct x0.5) until shield >= 10. At 25 seals: `tier1Complete`, +2 slots per planet, harness tier 2 unlocked, tier 2 (drain 1.5), milestone `tier1`. `dismissEnd`. Behind `tuning.shieldEnabled`.
- Acceptance: grace (0 drain before landing); exactly 600 ticks drain 1 point; cut tie-break and seal exclusion; lockdown hysteresis; tier-1 unlocks applied once.
- Progress: 2026-12-06 - done. `src/sim/shield.ts` (stepShield, addTribute, shieldPoints, shieldDrainPerTick, tier1Remaining), altar adds shield via addTribute, `dismissEnd` command, tick hook after the ship. Everything is derived or in existing fields (`cutTimer` counts ticks spent below 25 and resets at 25+), so the golden hash is unchanged. Tier-1 progress = `tribute.offeredTotal` vs `tiers[0].needed`; `offered` is not reset. Warnings, drain, cut and lockdown run only after `landedOnMire` and when `tuning.shield.enabled`; tier completion and tribute counting run regardless. Cut skips any item with a `tributeTier` (seals). Tests in `shield.test.ts`; the grid test for an unimplemented command now uses `upgradeHarness`.

### Step 14: Harness tier 2
- Status: `done`. Progress 2026-12-06: `upgradeHarness` (rejected before `tier1Complete`, needs 8 ingot + 4 cloth from the harness planet's stock and 5 essence), second nozzle on the harness's right side (`side2Dir`), `rr` alternation with fallback; `src/sim/tier2.test.ts` (8 tests); typecheck, lint, build, 326 tests pass. Depends on: 13.
- `upgradeHarness` only after `tier1Complete`; costs 8 ingot + 4 cloth + 5 essence. Tier 2: pct 150, batches 4, `configure {side2}`, output alternates front/side by `rr` with fallback when blocked.
- Acceptance: about 1.5x output over 3000 ticks; round-robin 50/50; rejected before tier 1.

### Step 15: Flow tracking and offline catch-up (cut last if scope slips)
- Status: `done`. Progress 2026-12-06: `src/sim/offline.ts` (`stepFlow`, `applyOffline`/`catchUp`, `OfflineReport`) + tests; D7 built as tier-scaled permille; golden hash unchanged; typecheck, lint, build, 340 tests pass. Depends on: 14.
- Every 600 ticks push `{tick, stock, offered}` per planet, keep 11 samples. `applyOffline(state, defs, elapsedTicks) -> { state, report }`: cap 8 h (288000 ticks); effective ticks = min(t, 72000) + floor(max(0, t - 72000) x 50/100); each stock += floor(windowDelta x effective / windowTicks), floored at 0; offered seals use the same formula; shield -= floor(t x drainPerTick x 15/100) on real capped ticks; if t > 72000 all feed meters set to 30%; <= 2 h meters unchanged (D6); no drain before landing; lockdown checked at the end; fewer than 2 samples = zero rate.
- Hard assertions: (1) broken factory at tier 1, shield 100, 8 h offline ends at 28; (2) 4 h away gives exactly 3 h of flow; (3) stock never negative; (4) away > 2 h sets meters to 36000; (5) rng state unchanged; (6) the 8 h drain is about 72 points at every tier (tier-scaled offline factor, D7).

### Step 16: Save format and validation
- Status: `done`. Depends on: 15. Parallel with 19-22.
- Progress: 2026-12-06: done. `src/persist/save.ts` + `save.test.ts` (106 tests): `serialize`, `parseSave`/`validateSave`, `exportSave`/`importSave`, `createSaveStore(storage)` (`load`/`save`/`clear`), `MIGRATIONS` hook, `SAVE_KEY`, `CORRUPT_KEY`. Exact key sets, hostile keys, id uniqueness across buildings, creatures and eggs, rig consistency, future hatchTick. Round trip keeps `stateHash` for fresh, mid-game, egg, armed trap, ship in flight, lockdown/tier 1 and offline states. Content ids are shape-checked only (persist cannot see Defs). Not wired into the UI (Step 21).
- Files: `src/persist/save.ts`, `save.test.ts`. Copy KL structure (envelope `{version:1, savedAt, state}`, validator, hostile-input caps, never throws). Key `tithe-engine.save.v1` with `.corrupt` copy key. Validate every section 5 field (tile counts, buildings in bounds, rig/creature consistency, trait ranges, integers, rng, enums).
- Acceptance: save/load keeps `stateHash` incl. mid-trip ship, eggs, lockdown; saved-then-loaded run equals unsaved run; 10+ rejection cases, none throw.

### Step 17: Store, loop, canvas renderer, planet tabs
- Status: `done`. Progress 2026-12-05: store, loop, uiState, TopBar, PlanetTabs, GridCanvas, draw, itemMotion, format and tests added; `?layout=routingDemo` shows moving items, pause freezes them, no console errors at 1024 and 375 px; typecheck, test, lint, build pass. Depends on: 5 (UI track, parallel with 6-15).
- Files: `src/ui/{store,loop,uiState,TopBar,PlanetTabs,App}.ts(x)`, `src/ui/canvas/{GridCanvas,draw,itemMotion}.ts(x)`, tests, `styles.css`. Copy KL store (useSyncExternalStore, notify throttled to 5/s), loop, GridCanvas, itemMotion, draw base. Active planet drawn with deposits, harness facing arrows, depot tiles; `default:` branches for unknown building kinds; pause/1x/2x/4x, Space pauses; `?layout=<name>` dev loader.
- Verify `[browser]`: `?layout=routingDemo` shows moving items; pause freezes them.

### Step 18: Build UI
- Status: `done`. Progress 2026-12-05: palette, ghost with reject reason, drag-belt (one undo entry), inspector, undo/redo (inverse commands, exact stateHash for place/drag), toasts, keyboard cursor and hotkeys added; hand-built dispenser -> belts -> intake verified in browser at 1024 and 375 px; typecheck, test, lint, build pass. Depends on: 17 (parallel with sim track).
- Files: `BuildPalette`, `Inspector`, `canvas/input`, `undo`, `hotkeys`, `Toast`, `blockReason` + tests; adapted from KL (drop pantry/station code). Palette: belt, splitter, merger, filter, intake, dispenser, altar (Ember only), harness; costs as item counts, disabled entries name the reason; ghost with reject reason; drag-belt L-path as one undo entry; R rotates, X or right-click removes; inspector for filter/dispenser; keyboard cursor and focus ring.
- Acceptance: undo of place and drag restores hash; hotkey tests. Verify `[browser]`: hand-build dispenser -> belts -> intake.

### Step 18b-1: Art direction, tokens, layout, panels, icons, ledger strip
- Status: `done`. Depends on: 18. Spec: [../UI_DESIGN.md](../UI_DESIGN.md) (user chose "Living Machine" 2026-12-05).
- Files: `src/ui/styles.css` (tokens + aliases, breakpoints 1023/767, component classes), `src/ui/art/shapes.ts`, `src/ui/Icon.tsx`, `src/ui/ledger.ts` + `ledger.test.ts`, `src/ui/ShieldLedger.tsx`, `src/ui/copy.ts`, `src/ui/App.tsx` (`data-planet`, ledger at top of `.side`, lockdown class), `TopBar`, `PlanetTabs`, `BuildPalette`, `Inspector`, `Toast` (swap emoji for `<Icon>`, status spans for `.chip`, toast voice/tone), `uiState.ts`, `palette.ts` (`KIND_ICON`), `format.ts` + test (`compact(n)`), `tests/contrast.test.ts` (moved forward from Step 22).
- Acceptance: typecheck, test, lint, build pass incl. contrast test (every pair in UI_DESIGN section 1, both planets) and `ledger.test.ts` (grace before landing; standing/notice/levy/lockdown at 50/49, 25/24 and lockdown hysteresis); no emoji in `src/ui/*.tsx`; `[browser]` at 1024, 768, 375 px: no horizontal scroll, controls >= 44 px, planet switch changes the palette, ledger strip height constant across stages (dev `?shield=<points>&lockdown=1` param or fixture), no layout shift on toasts, no console errors. Limit the noisy "Placed X" toast.
- Progress: 2026-12-05: done. Tokens, layout, panels, icons, ledger strip, toast voices and contrast test in; contrast pairs all pass with the spec values (no token changes). Dev params `?shield=<points>&lockdown=1` (UI layer, never saved; also marks Mire as reached). Browser-checked at 1024, 768, 375: no horizontal scroll, controls >= 44 px, ledger 120 px (56 px below 768) across stages, no toast layout shift, no console errors.

### Step 18b-2: Canvas drawing language
- Status: `done`. Depends on: 18b-1.
- Files: `src/ui/canvas/draw.ts` (rewrite visuals; keep geometry logic and `default:` branches), `canvas/layers.ts` (static + structure offscreen caches, glow sprite), `canvas/visual.ts` + `visual.test.ts` (`feedSegments`, `hungerVisual`, `beltPhase`, `structureSignature`), `canvas/GridCanvas.tsx` (palette probes, creatures map, `t`, reduced-motion), `styles.css` (remove aliases).
- Acceptance: `visual.test.ts` (segments 4/3/2/1/0 at 120000/90001/60000/1/0; dormant hollow; signature changes on rotate and rig, not on item movement); no emoji `fillText` left; `[browser]` with `?layout=coalLine|ingotLine|routingDemo`: ribs follow flow and freeze when paused or stalled, dormant mole hollow and curled, reduced motion freezes everything but items, Ember and Mire floors differ, frame time under 4 ms at 64 px tiles, no console errors at 1024 and 375 px.
- Progress: 2026-12-05: done. Procedural canvas (no emoji): cached static and structure layers (`layers.ts`), glow sprite, tendon belts with chevron ribs, ganglia nodes, depot tiles, brass harness plates, four creature silhouettes, hunger states (glow, hollow curled dormant, feed arcs, badges), items, overlays; palettes from `.palette-probe` spans; reduced motion. `visual.ts` + `visual.test.ts` (feed segments 4/3/2/1/0, hunger looks, rib phase, structure signature). Extras: top bar stays one row from 1200 px (stock gets its own row below 1200); dev `?planet=mire` unlocks Mire and opens its tab; compatibility aliases removed. Browser-checked at 1200, 1024 and 375 px (Ember and Mire floors differ, dormant beetle hollow with moon badge, hungry mole bowl badge, stalled belts hatched with knot badge); frame time median 0.4 ms, first frame 4.5 ms at 64 px tiles; no console errors.

### Step 19: Creature inspector, pen panel, traps, breeding UI
- UI style: use UI_DESIGN (`.panel`, `.chip`, meter classes, species `<Icon>`s; Retire uses the two-step destructive confirm). The canvas hunger badge is done in 18b-2.
- Status: `done`. Depends on: 11 and 18.
- Files: `PenPanel`, `CreatureCard`, `TrapRow`, `BreedPicker`, `Inspector`, `SidePanel`, `sideTabs`, `penView` + test, `canvas/draw.ts`. Creature card: species glyph, speed/yield/appetite as 1-10 pips with "Appetite (lower is better)", feed meter with state icon and word. Pen panel: slots `5/8`, buy slots, trough `7/10`, trap rows, creature list with Rig/Retire (confirm), Breed picker (cost 8, disabled reason), eggs with countdowns. Harness inspector: card, recipe select, buffer pips, Top up, Unrig. Canvas hunger badge on rigged creatures.
- Verify `[browser]`: catch, rig a mole on a seam, coal reaches the intake.
- Progress: 2026-12-06: done. Side tabs Build|Pen (`SidePanel`, `sideTab` in uiState), `PenPanel`, `TrapRow`, `BreedPicker`, `CreatureCard`, `RetireButton` (two-step confirm), `HarnessControls` in the Inspector, pure `penView.ts` + test; new sim reasons added to `reasonText`. The canvas hunger badge already existed (18b-2), so `draw.ts` is untouched. Browser-checked at 1200 and 375 px: baits, catches, retire, breed, rig, unrig. Not hand-checked: buying slots and traps with ingots, recipe select, Mire tab.

### Step 20: Stock, ship, shield and tribute UI, toasts
- UI style: ShieldBar extends `ShieldLedger` (cut countdown, drain/min); event toasts via `copy.ts` with `voice: 'ledger'` for shield/cut/lockdown/tier; Stock/Ship panels use KV rows, `compact()`, progress meter.
- Status: `done`. Depends on: 13 and 19.
- Files: `StockPanel`, `ShipPanel`, `ShieldBar`, `TopBar`, `toasts`, `format`, `shipView` + tests. Stock table with right-aligned numbers and net per minute from flow; ship panel (location, timer bar, cargo `23/40`, fuel needed vs available, Repair with cost and disabled reason, manifest steppers); shield bar 0-100 with markers at 50, 25, 10, drain per minute, grace badge, lockdown badge, tribute `12/25`; toasts from events (caught, hatched, cut with item and qty, shield warnings, landed, tier 1 complete); Mire tab locked until landing (D8).
- Verify `[browser]` with `?layout=emberStarter`.
- Progress: 2026-12-06: done. Side tabs Build|Pen|Ship|Stock; `ShipPanel` (repair cost and reason, timer bar, cargo, fuel, trips, manifest steppers with an Add item select and warnings), `StockPanel` (stock table, net per minute from `flow`, Assessors' account card), `ShieldLedger` shows drain per minute and the next-levy countdown, `EndOverlay` (tier-1 summary, Continue sends `dismissEnd`), `toasts.ts` (events to toasts, Assessors' voice for shield, cut, lockdown, tier), `store.subscribeEvents` (events of every tick in a batch, since `state.events` keeps only the last tick), pure `shipView`, `stockView`, `endView` with tests. The net column shows a dash until Step 15 fills `flow`. Browser-checked at 1200 and 375 px: repair, quota typing, launch, landing, cut, lockdown, tier-1 overlay. Not hand-checked: a levy toast while the ship toast fires in the same batch (unit-tested only), screen-reader reading of the manifest steppers.

### Step 21: Save/load UI, offline welcome back, settings
- UI style: WelcomeBack is a game-voice `<dialog>`; corrupt-save notice uses the error state.
- Status: `done`. Depends on: 15, 16, 20.
- Files: `persistence`, `session`, `SaveNotice`, `SettingsMenu`, `NewGameConfirm`, `WelcomeBack`, `offlineView` + tests, `main.tsx`. Autosave every 30 s, on command (debounced 1 s), on `visibilitychange` hidden / `pagehide`. On load elapsed = `Date.now() - savedAt` (ui layer only) -> `applyOffline`; WelcomeBack shows away time, gains/losses, shield before -> after, seals, hungry note. Hidden > 60 s same path (D9). Resumes paused. Corrupt save keeps `.corrupt` copy; `?layout=` sessions never save.
- Verify `[browser]`: reload mid-trip resumes; faking `savedAt` 3 h back shows welcome panel with meters at 30%.
- Progress: 2026-12-06: done (UI track). `session.ts` (dev-session check, unknown-id check against DEFS, elapsed ticks, `decideStartup`), `offlineView.ts` (welcome-back view model, merge, `welcomeReady`), `persistence.ts` (`createSession`: autosave every 30 s, 1 s debounce after accepted commands via new `store.subscribeCommands`, on hide/pagehide; no interval save while hidden; hidden-tab catch-up per D9; import, export, reset, load-problem handling), `boot.ts` (the only reader of localStorage, URL and Date.now), `WelcomeBack`, `SettingsMenu`, `SaveNotice`, top-bar save button. Decisions: an absence under hiddenCatchUpSeconds (60 s) resumes from the saved tick with no catch-up and no dialog; at or over it applyOffline runs once and the dialog shows. Dialogs pause the game while open; the welcome waits for the end receipt, help and settings. Import does not apply catch-up. Dev params (?layout, ?shield, ?planet, ?lockdown) never load or save. Any load problem keeps the stored text and turns autosave off until Start new game, import or Play without saving. Browser-checked: reload restores, 3 h and 100 h absence dialogs (1200-ish and 375 px), import round trip with confirm, reset confirm, corrupt save notice (stored text untouched). Not checked: real hidden-tab return, file picker import, clipboard copy, download, a failing-storage warning, screen readers. A paused game still gets catch-up after a reload (speed is not saved).

### Step 22: End summary, onboarding, polish, contrast
- UI style: EndScreen is a ledger-voice `<dialog>`; the contrast test already exists (from 18b-1), so only add new pairs.
- Status: `done`. Depends on: 21.
- Files: `EndScreen`, `GoalTracker`, `tutorial` + test, `canvas/draw.ts`, `tests/contrast.test.ts`, `styles.css`. End summary on `tier1Complete && !endSeen` (milestone times as KV rows, seals, shield, creatures, best traits; primary action "Keep building"). Onboarding checklist (coal bait, rig a mole, belt to intake, catch a beetle, smelt ingots, repair ship). Ghost tiles for recommended layout (GAME_DESIGN 8.2). Empty/overflow states. Contrast test passes; side panel stacks below 1024 px.
- Verify `[browser]` at 1024, 768, 375 px. M4 done.
- Progress: 2026-12-06: done (UI track, built before Step 21). `EndOverlay`/`endView` polished in the ledger style (seals, shield, creatures, trips, best traits, milestones, primary "Keep building"); the game PAUSES while the receipt is open and resumes at the previous speed on dismiss. First-run hints: pure `tutorial.ts` (7 steps from game state: bait, catch, harness, rig and feed, belt to Intake, repair ship, send a seal), `HintBar` under the top bar (step pips, jump button, "Hide hints"), UI-local flag in `prefs.ts` (localStorage key `tithe-engine.ui.v1`, never in the save). `HelpOverlay` ("?" button or key, key list from `KEY_HELP`, hints on/off), skip link, hotkeys ignored while a modal dialog has focus (Space and Enter now work on dialog buttons). No new contrast pairs (existing tokens only). Not done: ghost tiles for the recommended layout, the "Restoring the line..." loading state (belongs to Step 21 with the save), the separate `GoalTracker` checklist (the hint bar replaces it). Browser-checked at 1200 and 375 px: hint steps 1-3 played through, hints persist off across reload, help dialog, end receipt (Space and Esc dismiss, pause and resume), no horizontal scroll, controls 44 px. Not hand-checked: 1024 and 768 px, screen reader reading of the hint bar, touch device.

### Step 23: Harness scripted player, journey and offline modes
- Status: `done` (player, batch and `--set` parts; `offlineCheck.ts` and the tier-2 offline report are not built). Depends on: 15 (parallel with 16-22).
- Files: `src/harness/{player,journey,offlineCheck,args,cli}.ts`, `player.test.ts`, `perf.test.ts`. Player drives the sim only through `applyCommand`; a rejected command is recorded as a failure. `--journey --seeds 20 --max-minutes 150` prints median/p10/p90 per milestone vs section 12; `--offline` runs Step 15 cases and prints tier-1 and tier-2 8 h results (D7); `--set key=value` overrides tuning. Tests: on 3 seeds the player completes tier 1 within 150 min with 0 rejected commands and shield never 0; one 75-min journey under 8 s.
- Progress: 2026-12-06: done. `src/harness/{player,journey}.ts`, args/cli extended, `player.test.ts`, `journey.test.ts` (507 tests total). `npm run sim -- --player --seed <s> [--minutes n] [--json] [--set path=value]` prints the timeline; `--seeds n [--seed base]` runs a batch with p10/median/p90 per milestone. Exit 2 when a run does not reach tier 1 (names the phase and what it waits for). The player is a stock-centric policy (dispensers feed every harness, outputs go through intakes) with 9 named phases and per-phase time budgets. 20 seeds: all reach tier 1, 0 rejected commands, shield min about 91, no lockdown. Medians (min): catch 1.0, first ingot 5.8, ship repaired 10.3, launch 11.3, landed 13.3, cloth home 22.0, first seal 22.1, tier 1 23.5 (p10 22.5, p90 24.4) against design 30 / 50 / 65-75: the economy is about 3x faster than section 12 for a perfect bot. Not modelled: breeding/retiring, buying slots or traps, human reaction delay. Step 24 should decide whether to slow the economy or to re-read section 12 as a casual-pace estimate.

### Step 24: Balance pass for the (T) numbers
- Status: `in progress`. Depends on: 23. 2026-12-06: user chose to RETARGET pace: GAME_DESIGN section 12 now treats the table as casual-player pace and the bot's ~23.5 min tier 1 as the floor (no economy slowdown). Remaining work is the targeted fixes below, not a pacing sweep.
- Remaining: (a) DONE 2026-12-06 opening soft-lock (coal relief, D11); (b) DONE 2026-12-06 beetle bait reserve; (c) DONE 2026-12-06 early ship departure; (d) DONE 2026-12-06 mutation odds measured and raised to 35%; (e) overproduction (~289 coal, ~189 ingot idle) is acceptable only if casual pace consumes it: MEASURED 2026-12-07 (Step 24e, see Measurements), it is not consumed; no tuning done yet.
- Progress: 2026-12-06 Step 24a: (a) root cause: rigged creatures never drop, so a lone mole rigged on ore with 0 coal had no source (penned-drop recovery of D11 needs a penned mole). Fix `stepRelief` in `src/sim/pen.ts` (content `pen.reliefTicks` 20 s): +1 diet item when the planet has a creature, stock and trough hold none and no fed rigged harvester works that deposit. (b) root cause: the trap steps before dispensers but a hungry smelter dispenser takes each ore as it arrives, so stock never reaches 3; fix `baitReserved` (`src/sim/traps.ts`, used in `stepDispenser`): non-diet bait is held while a trap waits and stock <= baitCost. Tests `src/harness/earlygame.test.ts`. Golden hash unchanged; bot medians unchanged within 0.1 min (tier 1 23.5).
- Progress: 2026-12-06 Step 24b: (c) `quotasMet` in `src/sim/ship.ts`: the ship leaves when the hold meets every quota of the manifest for that planet (at least one quota > 0), or is full, or the 60 s timer ends; an empty manifest still waits the timer and leaves empty; unmet quota waits the timer; `shipStatus` reports `noFuel` as soon as quotas are met without fuel. No new state field, no save change. Golden hash unchanged. Tests: `ship.test.ts` (early departure, short stock, empty manifest, noFuel), `run.test.ts` emberStarter fuel 8 -> 4 (a second trip has already left by minute 6). (d) `src/harness/breedStats.ts` (`npm run sim -- --breed-stats [--seeds n] [--set path=value]`, 1000 breeds per seed, real `rollTraits`; `breeding.ts` gained `rollTraits`, same draw order). At 20% the any-trait beat rate is 1 per 5.6 breeds (aim 3-4): changed `tuning.breeding.mutationPct` 20 -> 35 (design section 7 first), now 1 per 3.5. Bot never breeds, so its run changes only through (c). UI copy to follow up: `shipView.ts` label 'Leaves (or when full) in' should say it also leaves once the manifest is loaded.

### Measurements (Step 24b)
- Bot, 20 seeds, tier 1 median (p10/p90) minutes: before 23.5 (22.6/24.4), after 22.7 (21.8/23.4). First launch 11.3 -> 10.3 (the ship waited 60 s after repair), landed 13.3 -> 12.3, cloth home 22.1 -> 21.1, first seal 22.2 -> 21.2. Shield min p10/median/p90 90.9/91.3/91.9, 0 rejected, 0 lockdown.
- Breeding, 20 seeds x 1000 breeds (wild pairs):

| mutationPct | mutated traits/breed | net change/breed | any child trait beats best parent | breeds per beat | lineage breeds per +1 (one trait) |
|---|---|---|---|---|---|
| 20 (before) | 0.60 | 0.056 | 17.9% | 5.58 | 10.84 |
| 30 | 0.89 | 0.101 | 25.6% | 3.91 | 7.40 |
| 35 (now) | 1.04 | 0.075 | 28.9% | 3.46 | 6.53 |
| 40 | 1.20 | 0.103 | 33.0% | 3.03 | 5.79 |

### Casual bot (Step 24c, measurement only; no game numbers changed)
- Progress: 2026-12-06 Step 24c: `npm run sim -- --player --policy casual [--seed s] [--seeds n]` (default `--policy floor`, unchanged: tier 1 median 22.7, golden hash untouched). Casual = same phases plus: acts every 10-30 s, notices a new phase / repair chance / unbaited trap 20-60 s late, 3 min away every ~12 min, builds in swapped order half the time, rigs the best penned creature 70% of the time, buys slots and traps when ingots exceed the price by 10, and (once every station is rigged) catches a surplus creature, retires clearly worse ones, breeds the two best (max 6) and swaps in a clearly better child. All numbers are in the `CASUAL` object in `src/harness/player.ts`. Not modelled: hand-feeding, harness upgrades, reading hints, any command the sim lacks.
- 20 seeds, minutes (p10 / median / p90), 20/20 reached tier 1, 0 rejected commands, 0 lockdown:

| milestone | floor | casual | section 12 casual column |
|---|---|---|---|
| first launch | 9.6 / 10.3 / 10.9 | 16.9 / 20.4 / 26.2 | ~30 |
| landed on Mire | 11.6 / 12.3 / 12.9 | 18.9 / 22.4 / 28.2 | |
| first cloth woven | 14.8 / 15.5 / 16.0 | 25.6 / 29.9 / 34.0 | |
| cloth reaches Ember | 20.1 / 21.1 / 21.6 | 28.8 / 36.0 / 38.4 | |
| first seal | 20.2 / 21.2 / 21.7 | 28.9 / 36.1 / 38.5 | ~50 |
| tier 1 | 21.8 / 22.7 / 23.4 | 34.3 / 37.9 / 41.1 | 65-75 |

- Casual actions per run (p10 / median / p90): breeds 0 / 1 / 2, retired 1 / 2 / 3, rig swaps 1 / 2 / 3, slots bought 2 / 2 / 2, traps bought 2 / 2 / 2, rejected 0 / 0 / 0. Casual shield minimum 85.9 median. Finding: the casual bot is only about 1.7x slower than the perfect bot, so tier 1 lands near 38 min against the 65-75 target; reaction delay is not what separates the columns. Breeding opens only after every station is rigged (about minute 30), too late to matter. Also: a casual swap that rigs an ore mole before the first coal mole soft-locks the opening (reproduced), so the bot never swaps the coal mole.

- Sweep cycle times, feed bases, seal shield value, fuel per trip, offline 2 h / 50% rule, mutation odds (aim +1 every 3-4 breeds). Record before/after tables in a Measurements section here. Change `GAME_DESIGN.md` first, then `tuning.ts`/`species.ts`; update golden hash on purpose. Only `[PROVISIONAL]` numbers change; `[CONFIRMED]` changes (D7, 15% drain) go to the user.
- Acceptance: medians in section 12 bands, offline assertion holds, all tests pass.

### Measurements (Step 24e: end-stock report and slow player; measurement only, no game numbers changed)
- Progress: 2026-12-07 Step 24e: (1) every `--player` run now reports per planet and item the stock left unused at tier 1 (or at the cap), the intake events (made), dispenser events (drawn), and `otherNet` (start + intake - drawn - end: builds, repair, bait, shipping, cuts; negative = also arrived by ship, pen drops or relief), plus the tier 1 need derived from content (`tier1Needs` in `src/harness/overproduction.ts`: 25 seals expanded through recipes, repair cost, harness build costs of the 8 Ember + 3 Mire stations, fuel for `MIN_TIER1_TRIPS` = 2 trips; creature feed not counted) and a flag when end stock > `OVERSTOCK_FACTOR` (2) x need. Batch output gives p10/median/p90 and the number of seeds over. Included in `--json` (`overproduction` on a single run, `summary.overproduction` on a batch). The sim has no production counters and none were added. (2) `--policy slow` (default cap 240 min): the casual machinery with the `SLOW` table (acts every 1.5-5 min, notices 2-10 min late, 15 min away every ~10 min, never buys slots or traps, never breeds or swaps, lets fuel run low) and `SLOW_AFTER_LANDING` (acts every 2-10 min, notices 5-20 min late, 30 min away every ~8 min), because the shield only drains after landing. Every run also reports shield pressure (minutes below 50 and 25 points, lockdown minutes, cuts and what they took, lockdown entered/recovered/ended in). Floor and casual are unchanged (tier 1 medians 22.7 and 30.8, golden hash unchanged). Slow: 0 rejected commands, about 5 s per seed.
- Unused stock at tier 1, 20 seeds, p10 / median / p90 (need = gross tier 1 need; a flag means median > 2 x need):

| planet item | need | floor | casual | slow (at tier 1 or cap 240) |
|---|---|---|---|---|
| ember coal | 76 | 201 / 258 / 319 OVER | 231 / 348 / 464 OVER | 1562 / 2411 / 2930 OVER |
| ember ore | 202 | 0 / 0 / 0 | 0 / 1 / 41 | 0 / 137 / 857 |
| ember ingot | 77 | 138 / 174 / 200 OVER | 182 / 242 / 286 OVER | 1506 / 2152 / 2636 OVER |
| ember cloth | 25 | 10 / 13 / 15 | 0 / 29 / 34 | 1 / 15 / 30 |
| ember fuel | 8 | 9 / 11 / 14 | 9 / 18 / 26 OVER (15/20 seeds) | 4 / 47 / 261 OVER |
| mire spores | 75 | 0 / 5 / 48 | 0 / 48 / 90 | 0 / 450 / 1146 OVER |
| mire cloth | 25 | 34 / 39 / 53 | 36 / 43 / 54 | 27 / 52 / 72 OVER |

- Reading: Ember overproduces coal (3.4x need for the floor bot, 4.6x casual) and ingot (2.3x floor, 3.1x casual); ore is consumed, cloth and fuel are near need. The surplus is idle stock, not a shortage: the economy is fed by dispensers that never stop. Mire coal/ingot (the kit) leftovers are 1-8 and not an issue. "Need" is game-wide, not per planet.
- Slow player, 20 seeds, minutes (p10 / median / p90): landed on Mire 72.3 / 98.2 / 110.6, tier 1 150.7 / 183.8 / 213.1 (19/20 reached; seed journey-18 STALLED in cargoHome at the 240 min cap, shield 0, in lockdown).

| measure | p10 | median | p90 | seeds |
|---|---|---|---|---|
| shield minimum (points) | 0.0 | 16.7 | 48.9 | |
| minutes below 50 points | 0.8 | 34.2 | 68.3 | |
| minutes below 25 points (cut zone) | 0.0 | 8.4 | 42.6 | |
| minutes in lockdown | 0.0 | 0.0 | 17.2 | entered 4/20, recovered 3/20, ended in lockdown 1/20 |
| cuts applied | 0 | 1 | 8 | 12/20 seeds had at least one cut |

- Reading: with a lazy enough player the cut (below 25) appears in most seeds (8 cuts in the worst, taking coal and ingot stacks of hundreds), lockdown appears in 4/20 and recovers by sealing again in 3 of those. Floor and casual never get near it (shield minimum about 91). The cuts hit idle surplus, so they cost the player nothing while the overproduction above stands: a retarget of the cut (or less surplus) is a Step 24 decision, not made here.

### Step 25: Deploy to GitHub Pages
- Status: `verified`. Pages enabled by the user 2026-12-06; the deploy workflow runs green on every push to main and https://elegalaxy.github.io/Tithe-Engine/ serves the build. Depends on: 22 (any time after 17).
- `.github/workflows/deploy.yml` copied from KL (Node 22, `npm ci`, test, build, upload `dist`). User enables Pages (source: GitHub Actions) once. Verify `gh run list` green and Pages URL loads. M5 done.

## 8. Risks

- Hash churn: tests should assert through `defs.tuning` formulas so only the golden file needs updating.
- Parallel tracks: sim types grow while UI 17-18 run; keep `default:` branches, rebase often.
- Mixed-belt deadlock: top-up, Step 8 test, layout ghosts.
- Soft-lock with no coal: D11 and Step 9 test; before cutting pen drops add a replacement (e.g. trough gets 1 coal/min).
- Offline tier-2 drain reaches 0 in 8 h (D7).
- The scripted player is the biggest harness task; may need splitting (Ember half, Mire half).
- Mole pen drop item (D2) changes early pacing; tuned in Step 24.

## 9. Scope cut order (GAME_DESIGN 14) mapped to steps

1. Auto-only ship manifest: drop quota steppers in Step 20 and the `setManifest` UI (D5 default must then include ingots).
2. Offline catch-up last: defer Step 15 and WelcomeBack in Step 21; save still works.
3. Drop Render: remove the recipe, set `tuning.fuelItem = 'coal'` (Steps 8, 12).
4. Drop pen drops (Step 9), but see the soft-lock risk.

Always kept: belts, harnesses, breeding, the altar.

## 10. Optional follow-ups (not in the steps)

Ship hold-at-dock toggle, active-throw catch, diet mutation, per-harness throughput stats, selection copy/paste, auto-rig suggestion.

- 2026-12-06 Step 24d: opening soft-lock fixed in the game (not just avoided by the bot). Cause: relief coal went to the trough and the rigged mole's dispenser, so stock never reached the 7 coal a coal mole needs. `pen.reliefAmount` 8 per relief and relief ignores the trough. Floor timeline unchanged (tier 1 median 22.7); casual median tier 1 30.8 (p10 27.3, p90 32.3), first launch 14.9, first seal 26.0. Regression test in `earlygame.test.ts`.

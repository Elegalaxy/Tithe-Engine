# Tribute tier 2 (Censer)

**Status: approved 2026-12-28** (the user approved all six decisions). Implementers work from this file only. The rules are in `doc/GAME_DESIGN.md` (sections 8.1, 9, 10, 11, 13, 14, 16); all new numbers are [PROVISIONAL] starting values, not measured.

## Decisions (approved 2026-12-28)

| # | Question | Decision | Why |
| --- | --- | --- | --- |
| 1 | Where does spore resin come from? | Spinner moth gets a second recipe on Mire, **Cure: 4 spores -> 1 resin** (8 s) | Both worlds stay needed; no new species or art |
| 2 | Censer recipe | Furnace beetle, on Ember, **Cast: 1 seal + 1 resin + 12 coal -> 1 censer** (10 s), coal replacing "2 fuel" | A harness has 3 input sides; seal, fuel, resin and feed would need 4 |
| 3 | What counts toward tier 2? | Only censers; seals keep +2 shield; old saves start at 0 / 30 | Stockpiled seals must not finish the tier |
| 4 | Larger grid | 12x8 -> 12x12 on both worlds, 2 new deposits each | Wider would shrink phone tiles |
| 5 | Drain after tier 2 (no tier 3 yet) | Stay at 1.5/min | Pressure with nothing to earn is only a penalty |
| 6 | Assessor hint lines | Five short lines hinting at the creature-farm past, never stating it | Keeps Lore C open |

## Order and ownership

T2-1 -> T2-2 -> (T2-3 and T2-4 in parallel) -> (T2-5 and T2-6 in parallel) -> T2-7.

- T2-3 owns `src/sim`, `src/content`, `src/ui/shipView*`, `src/ui/ShipPanel*`. T2-4 owns the other UI files.
- T2-5 owns UI and `src/content/assessors.ts`. T2-6 owns `src/harness` only.
- Every push goes to the live site, so each stage leaves the game playable.

Every stage: typecheck, lint, tests and build pass; one commit; push to `origin/main`.

## T2-1: per-good tribute state, save v3, no gameplay change

Status: done

- `types.ts` / `game.ts`: version 3; `tribute: { tier; given: Record<ItemId, number> }` replaces `offered` and `offeredTotal`; `flags: { landedOnMire; tier1Complete; receiptSeen: number }` replaces `endSeen`; `FlowSample.offered` becomes cumulative per good `Record<ItemId, number>` (`{}` on Mire).
- `shield.ts`: add `givenTotal(state)` and `tierProgress(state, defs) -> { good, offered, needed }`, clamped to the last tier; replace `checkTier1` with `checkTiers` (loop while the current tier exists and `given[good] >= needed`: raise the tier, add bonus slots, push `tierComplete`, milestone `tier<n>`; still set `tier1Complete` at tier 1).
- `depot.ts`: `acceptAltar` increments `given[item.type]`; `firstSeal` only for a seal.
- `offline.ts`: offered rate per good using that good's own `shieldPerGood`; report `offered: Record<ItemId, number>` and `tiersCompleted: number[]` replacing `sealsOffered` and `tier1Completed`.
- `commands.ts`: `dismissEnd` is valid while `tribute.tier - 1 > receiptSeen`; it adds 1.
- `persist/save.ts`: `SAVE_VERSION` 3, key unchanged, `MIGRATIONS[2]`: `given = offeredTotal > 0 ? { seal: offeredTotal } : {}`; `receiptSeen = endSeen ? 1 : 0`; each Ember flow `offered: n` -> `{ seal: n }` (0 -> `{}`), Mire -> `{}`. Update the validator's exact key lists. `migrateV1` keeps writing version 2.
- UI readers: `ledger.ts`, `stockView.ts`, `ShieldLedger.tsx`, `StockPanel.tsx`, `endView.ts`, `EndOverlay.tsx`, `offlineView.ts`, `WelcomeBack.tsx`, `persistence.ts` ("Seals remitted"), `tutorial.ts` (`sealed`). Replace hard-coded "seals" with the current good's lower-case name + "s".
- Harness: `player.ts` stops reading `offeredTotal`.
- Tests: v2 -> v3 for fresh, mid-tier-1 and past-tier-1 (28 seals) saves; v1 -> v3 chain; offline with two goods; a tier completes once.
- Update `GOLDEN_HASH` on purpose (state shape changed). Record floor and casual 20-seed milestone tables (`npm run sim -- --player [--policy casual] --seeds 20`) before and after; they must be identical. Removing an upgraded harness refunds the upgrade (recent change); leave it.

## T2-2: resin, censer, recipe unlocks (sim + content)

Status: done

- Types: `RecipeDef.unlockTier?`, `ItemDef.unlockTier?`, `SpeciesDef.defaultRecipe?`.
- `items.ts` order: coal, ore, spores, ingot, cloth, resin, fuel, seal, censer; resin `unlockTier: 2`; censer `tributeTier: 2`, `unlockTier: 2`.
- Recipes: `cure` (4 spores -> 1 resin, 8 s, moth, Mire), `cast` (1 seal + 1 resin + 12 coal -> 1 censer, 10 s, beetle, Ember), both `unlockTier: 2`.
- Species: moth `recipes: ['weave', 'cure']`, `defaultRecipe: 'weave'`; beetle adds `cast`.
- Tuning: `tiers[1] = { good: 'censer', needed: 30, shieldPerGood: 3, bonusSlotsPerPlanet: 0 }`; `drainUnitsPerTick: [2, 3]`; `shieldDrainPermille: [150, 100]` (lookups clamp, so tier 3 stays 1.5/min; comment that 4 and 75 return with tier 3).
- `harness.ts`: export `unlockedRecipes(state, defs, speciesId)` (`tribute.tier >= unlockTier ?? 1`).
- Commands: `rig` uses `defaultRecipe ?? null` when the harness recipe is null or not runnable (needed: the moth is no longer single-recipe); `configure` rejects a locked recipe (`'recipe locked'`), also on an empty harness; "cannot clear the only recipe" is based on unlocked recipes.
- Depot: resin reaching an Intake sets `firstResin`; `firstCenser` at the altar.
- `penView` `recipeChoices` uses `unlockedRecipes` (pass state). New `src/ui/knownItems.ts`: `itemOrder` filtered by `unlockTier`, used for stock rows, top-bar chips, dispenser and filter selects, and the manifest "Add item".
- Tests: locked before tier 1, open after; a rigged moth defaults to Weave; an old rigged moth still weaves; the altar refuses a censer in tier 1 and takes it for +3 in tier 2; 30 censers complete tier 2, seals do not; tier 3+ drains 1.5/min; a content test reaches the censer from deposits.
- Golden fixture unaffected; no save change; tier-1 journey milestones unchanged.

## T2-3: hold 60 and grid 12x12

Status: done

- Tier entry gains `shipCapacity?: number` and `expandGrid?: boolean`; `PlanetDef.expansion?: { width, height, deposits }`.
- Tier 2: `shipCapacity: 60`, `expandGrid: true`. Expansion is 12x12, new rows at the bottom. New deposits: Ember coal (1,9), ore (1,10); Mire spores (1,9) and (1,10).
- New `src/sim/grow.ts` `growPlanet(planet, expansion)`: skip if already that size; rebuild `tiles` from `buildings`; set size; append missing deposits. Called from `checkTiers` (so offline completion grows too).
- `ship.ts` `shipCapacity(state, defs)` = the base or the largest among completed tiers; use it in `shipStatus`, load, `stepShip`, `setManifest`, `shipView.ts`, `ShipPanel.tsx`. Delete `manifestMax`; the quota limit is the capacity.
- Tests: buildings, items and rigs survive growth; growth runs once; a new deposit takes a harvester; a grown save round-trips; capacity 40 before and 60 after; quota 60 only after.
- No save or hash change.

## T2-4: UI only

Status: done

- `art/shapes.ts`, `canvas/draw.ts`, `styles.css`: resin is a faceted nugget, token `--item-resin: #8fd6c4`; censer is a ledger-ink diamond with a cap and three vents. Add them to `itemIconName`, `itemColor`, the item drawing switch and `Palette`; extend `tests/contrast.test.ts` (3:1 against both belt sheaths).
- `HarnessControls`: show the recipe inputs and output as icon + count under the select; cap buffer pips at 12 segments filled proportionally, keep the exact `n / max`.
- `GridCanvas` sets `--grid-ratio` on the wrapper when the size changes; phone CSS `aspect-ratio: var(--grid-ratio, 12 / 8)`.
- Dev parameter `?tier=2|3` (`store.ts`, `boot.ts`): set `given`, the landing flags, unlock Mire, call `checkTiers`; add `tier` to `isDevSession` so it can never overwrite a real save.
- Browser check at 375, 768, 1024, 1440.

## T2-5: receipt, tutorial chapter, Assessor lines

Status: done

- `copy.ts`, `toasts.ts`, `endView.ts`, `EndOverlay.tsx`: the receipt covers tier `receiptSeen + 1`; goods and rewards come from the tier entry, shown as key-value rows. Tier 2 copy: "SECOND TITHE RECEIVED IN FULL. 30 censers remitted. The hold is extended to 60. Further ground is granted on both worlds." Labels for the new milestones. `offlineView`: one note per completed tier.
- Tutorial: optional `when(state)` on chapters, filtered in `tutorialView`. Chapter 6 "Censer", shown once `tier1Complete`: Cure resin -> Ship resin home (advise cloth 20, resin 20; say that the default 40 cloth quota can fill the hold before any resin loads) -> Cast a censer -> Offer it. Steps also count as done when a later milestone exists.
- New `src/content/assessors.ts`: `{ id, tier, atGiven, text }[]` plus a pure `linesReceived(state)`; no save field. A new line is shown as a ledger toast; received lines are kept in a collapsible "Correspondence" block in the Stock panel account card. Lines:
  - tier 1 done: "The second account is opened. Censers are required. Their use is not a matter for the holding."
  - 1 censer: "The first censer burns correctly. It is remembered here, this smell."
  - 10: "Earlier holdings were also diligent. Their stables were larger."
  - 20: "It is noted that the holding names its creatures. This was once discouraged."
  - 30: "The account is satisfied. Ember has always been a productive farm."
- Tests: both receipts in order; chapter hidden before tier 1; old saves skip done steps; line thresholds. Check 375 and 768, keyboard, reduced motion.

## T2-6: the bot plays tier 2 (`src/harness` only)

Status: done

- Args: `--until tier1|tier2`, default `tier1`. `player.ts` phases `curing`, `resinHome`, `casting`, `tribute2`; milestones `firstResin`, `resinHome`, `firstCenser`, `tier2`.
- Stations on 12x8: `coalMole3` harvester at Ember y1; cast at Ember (10,4) with main input coal, north seal, south resin, sink altar; `grub3` harvester at Mire y6; `moth2` at Mire (10,4) with recipe cure, main input spores, sink intake. Once cast is rigged, replace the altar at (7,4) with an intake; the altar moves to (11,4).
- Mire manifest cloth 20, resin 20. If Mire has under 8 ingot or 6 coal, ship them once. Planned creatures: exactly 10 on Ember, 5 of 8 on Mire; clear stray catches with the existing clutter logic.
- `overproduction.ts` `tier1Needs` -> `tierNeeds(defs, upTo)`; `journey.ts` shows the new milestones.
- Acceptance: floor 20/20 and casual 20/20 reach tier 2 with no rejected commands; slow is reported, not gated; default tier-1 output unchanged.

## T2-7: balance, browser pass, docs

Status: done

- Floor, casual and slow with `--until tier2 --seeds 20`. Starting target for tier 1 -> tier 2: 12-20 min floor, 20-30 min casual. Tune Cast coal first, then Cure spores, then cycle times; design doc first.
- 8 h offline at tier 2 drains about 72 points.
- Browser: complete tier 2, the receipt, board growth on phone and desktop, load a real v2 save.
- Update GAME_DESIGN section 12, `doc/UI_DESIGN.md`, `HANDOFF.md`.

## Later milestones, in order

Planet 3 + tier 3; harness tier 3; planet scanning; diet mutation; bloodline travel / prestige; megaproject and Lore C ending; unlimited idle. Active catch can fill any gap.

## Progress

- 2026-12-28: plan approved and written out in full.
- 2026-12-28: T2-1 done. Save v3, golden hash `58bb2e054b354134` -> `c0b07ae7dd0f2385` (state shape only: the new run converted back to the v2 layout hashes to the old value). Floor and casual 20-seed output identical before and after. Floor median tier 1 22.7 min, casual 29.3 min.
- 2026-12-28: T2-2 done. Resin, censer, Cure and Cast (locked until tribute tier 2), tier-2 entry, drain clamps at 1.5/min. No save or golden-hash change; floor and casual 20-seed output identical before and after. Resin and censer use the fallback art until T2-4. The tier-2 receipt still shows tier-1 copy until T2-5.
- 2026-12-28: T2-4 done. Resin and censer art and `--item-resin`, recipe icon row, buffer pips capped at 12, `--grid-ratio`, `?tier=2|3` (never loads or saves). Browser check at 375/768/1024/1440 not yet done.
- 2026-12-28: T2-3 done. Tier 2 gives hold 60 (also the quota limit) and 12x12 planets with 2 new deposits each (`sim/grow.ts`). `checkTiers` rechecks growth every call, so saves that had already completed tier 2 grow on their first tick or offline catch-up. No save or hash change; floor and casual 20-seed output identical before and after. Not checked in a browser.
- 2026-12-28: T2-5 done. Receipt per tier with rewards as rows (milestones now all labelled), Censer chapter, five Assessor lines with a Correspondence block, nine stock chips on two rows at 375px, and hidden text no longer stretches the page when the Inspector scrolls. No save or hash change. Browser check at 375/768/1024, keyboard and reduced motion not yet done.
- 2026-12-28: T2-6 done. `--until tier1|tier2`; default output byte-identical (floor, casual, slow, text and JSON). 20 seeds, tier 1 -> tier 2 median: floor 18.4 min (p10 13.7, p90 33.5), casual 17.6 (p10 13.0, p90 22.0); tier 2 at median 40.9 / 47.2 min; floor and casual 20/20, no rejected commands. Slow reaches tier 2 in 1/20 at the 240 min cap, 20/20 at 600 (median 113.8 min after tier 1).
- 2026-12-28: T2-7 done. Cast coal 12 -> 24 (only number changed; Cast coal was the only lever needed). 20 seeds, tier 1 -> tier 2 median: floor 18.4 -> 19.2 min (p90 33.5 -> 33.8), casual 17.6 -> 21.3; slow unchanged (1/20 at 240 min). Tier-1 bot output byte-identical. 8 h offline at tier 2 drains 72 points (test). The floor long tail is Weave and Cure sharing Mire spore stock (the bot never stops Weave). Browser pass done by the coordinator. UI_DESIGN, GAME_DESIGN 12 and HANDOFF updated. Not hand-played.

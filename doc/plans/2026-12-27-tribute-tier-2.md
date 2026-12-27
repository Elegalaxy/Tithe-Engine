# Tribute tier 2 (Censer): DRAFT, awaiting the user's decisions

Nothing here is built. New numbers are starting values, not measured. Do not implement until the decisions below are approved; then write them into GAME_DESIGN first.

## Decisions

| # | Question | Recommended | Why |
| --- | --- | --- | --- |
| 1 | Where does spore resin come from? | Spinner moth gets a second recipe on Mire, **Cure: 4 spores -> 1 resin** (8 s) | Both worlds stay needed; no new species or art |
| 2 | Censer recipe | Furnace beetle, on Ember, **Cast: 1 seal + 1 resin + 12 coal -> 1 censer** (10 s), coal replacing "2 fuel" | A harness has 3 input sides; seal, fuel, resin and feed would need 4 |
| 3 | What counts toward tier 2? | Only censers; seals keep +2 shield; old saves start at 0 / 30 | Stockpiled seals must not finish the tier |
| 4 | Larger grid | 12x8 -> 12x12 on both worlds, 2 new deposits each | Wider would shrink phone tiles |
| 5 | Drain after tier 2 (no tier 3 yet) | Stay at 1.5/min | Pressure with nothing to earn is only a penalty |
| 6 | Assessor hint lines | Five short lines hinting at the creature-farm past, never stating it | Keeps Lore C open |

## Stages (T2-1 -> T2-2 -> T2-3 and T2-4 in parallel -> T2-5 and T2-6 in parallel -> T2-7)

| Stage | Content | Save / hash |
| --- | --- | --- |
| T2-1 | Per-good tribute state (`tribute.given`, `flags.receiptSeen`), `checkTiers`, offline rates per good. No gameplay change | Save v3 + `MIGRATIONS[2]`; golden hash changes |
| T2-2 | Resin and censer items, `cure` and `cast` recipes locked until tier 2 (`unlockTier`), moth `defaultRecipe`, tier entry in tuning | none |
| T2-3 | Rewards: hold 60, grid growth (`src/sim/grow.ts`) | none |
| T2-4 | Item art, recipe inputs in the Inspector, taller board on phones, `?tier=` dev parameter (must count as a dev session) | UI only |
| T2-5 | Second receipt, tutorial chapter "Censer", `src/content/assessors.ts` lines | UI + content |
| T2-6 | Bot plays tier 2 (`--until tier2`) | harness only |
| T2-7 | Balance (start target 20-30 min casual from tier 1 to 2), browser pass, docs, tester | |

Note for T2-4: the default Mire quota of 40 cloth can fill the hold before any resin loads, so the tutorial must say to ship cloth 20, resin 20.

## Later milestones, in order

Planet 3 + tier 3; harness tier 3; planet scanning; diet mutation; bloodline travel / prestige; megaproject and Lore C ending; unlimited idle. Active catch can fill any gap.

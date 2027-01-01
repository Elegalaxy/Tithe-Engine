# Tithe Engine — Game Design

Living design document. Source of truth for rules, numbers and first-playable scope. The portfolio brief is [docs/ideas/tithe-engine.md](../../docs/ideas/tithe-engine.md).

Last updated: 2026-12-28

Every rule is tagged:

- **[CONFIRMED]** — decided by the user (brief section 4 on 2026-12-04, and the close-out proposal accepted on 2026-12-05)
- **[PROVISIONAL]** — a default to build and test with; may change after playtesting. Numbers are provisional unless stated; **(T)** marks the ones most in need of harness tuning.
- **[LATER]** — agreed direction, not in the first playable
- **[OPEN]** — undecided; see section 16

## 1. Concept

Your homeworld, **Ember**, is dying. The **Assessors** shield it in exchange for tribute: finished goods no single world can make. You catch and feed wild creatures, rig them into belt lines, breed better ones, and launch a ship to a second planet, **Mire**, to build a second line. Goods travel between planets to make the tribute. **[CONFIRMED]**

Old planets keep running; bloodlines and blueprints travel with you (soft prestige). **[CONFIRMED]** In the first playable creatures stay on their planet; bloodline travel arrives with prestige. **[LATER]**

## 2. Pillars

1. **Every production machine is a creature.** No plain production buildings; belts, splitters, mergers, the Burrow pair (8.1) and the depot tiles in 8.3 only move or store things. **[CONFIRMED]** (the Burrow added by user decision 2027-01-01)
2. **From farm to factory.** Catch, feed, rig, breed, launch, tribute: each step adds one layer. **[CONFIRMED]**
3. **Planets need each other.** Each planet has its own ores, species and diets; tribute needs goods from more than one world. **[CONFIRMED]**
4. **Pressure without game over.** The shield drains slowly; shortfalls escalate in steps. **[CONFIRMED]**
5. **Readable lines.** Visible stats, mutations only at breeding, bottlenecks visible on the grid. **[CONFIRMED]**

## 3. Core loop

1. Set bait traps and catch creatures (the bait decides the species).
2. Pen them and feed them; fed harvesters drop material.
3. Rig creatures into harnesses on the grid; belts carry material and feed.
4. Breed for better traits; retire weak ones for essence.
5. Repair and fuel the ship, run a cargo route to Mire.
6. Pay tribute at the altar to keep the shield up and unlock the next tier. Return after time away to collected output and hungry creatures.

## 4. Time and idle

- Fixed-tick deterministic simulation with pause and speed controls. **[PROVISIONAL: 10 ticks/s at 1×]**
- **Online, both planets are ticked fully.** Per-line rates are used only for offline catch-up. **[CONFIRMED 2026-12-05, replaces "background planets use rates"]**
- Idle cap 8 hours. **[CONFIRMED]** Unlimited idle is **[LATER]**.
- Offline catch-up, per planet: use a rolling 10-minute window of measured supply and use (what automation put into stock minus what it took out; ship moves are neither). The first 2 hours run at 100%, the rest up to the cap at 50%. Stocks floor at 0. If away more than 2 hours, every feed meter is set to 30% (hungry) on return. **[CONFIRMED approach; numbers PROVISIONAL (T)]**
- Offline production is limited by materials: it stops once the first ingredient would run out. **[CONFIRMED 2026-12-28]** How it is measured **[PROVISIONAL]**:
  - A planet's ingredients are the inputs of the recipes its rigged harnesses run and the items its dispensers pull.
  - Each world counts what was made (Intake accepts, pen drops, coal relief) and what was used (dispensers, trough refills, the feed tube, launch fuel). Player spending (building, bait, top-ups) and the Assessors' cut are one-offs and are not counted. Both counters are in every flow sample (save v5).
  - An ingredient runs out after stock x window / drain, where drain is what was used minus what was made over the window, or the fall in stock levels if that stops it sooner. A drain of 2 items or fewer is buffer noise and is ignored.
  - An ingredient on a ship manifest is counted as one stock across all worlds (the hold counts towards what is held now), so a delivery between worlds is no drain. Cargo in flight at the window's end still reads as a fall in stock levels and can stop a healthy line early.
  - A world that runs out stops its stock gains and, on Ember, its offers from that moment. So does every world it supplies with an ingredient by ship.
  - Stock gains are each world's made minus used, scaled to its offline time. For a shipped item, surplus worlds cover deficit worlds. Stocks are used up to that moment and stay at 0 or above. The shield still drains for the whole absence. The Welcome back dialog names the item that ran out.
  - Saves from v4 and earlier hold stock levels only, so their counters are rebuilt from the changes between samples: the first catch-up after upgrading sees the same net flow as before.
  - Known limits: only materials are modelled. Creature hunger, ship capacity and launch fuel are not, so a shipped item is pooled even when the ship could not carry it, and a factory that would stall still earns offline. A line switched off during the window still counts as supply until the window has passed. One missing ingredient stops the whole world, including lines that do not use it.
- Shield offline: drains at 15% of the online rate plus the measured auto-offer rate. At 15%, 8 hours drains about 72 points, so a broken factory wakes just above the cut line. This must become a harness assertion. **[CONFIRMED]**

## 5. Creatures

### 5.1 Traits

- Three traits: **speed**, **yield**, **appetite**, plus a **diet**. **[CONFIRMED]**
- Trait values are integers 1 to 10, shown on the creature card. **[PROVISIONAL]**
- **Appetite is lower-is-better** and the UI says so. Wild speed and yield roll 1 to 4; wild appetite rolls 4 to 7. **[CONFIRMED 2026-12-05]**
- Cycle time = base ÷ (1 + 0.1 × (speed − 1)). Each cycle has a (yield × 5)% chance of +1 output. **[PROVISIONAL]**

### 5.2 Hunger states

| State | Output | Notes |
| --- | --- | --- |
| Well-fed | ×1.2 | Feed meter above 50% **[CONFIRMED: 100% plus a bonus]** |
| Hungry | ×0.5 | Meter 1 to 50% **[CONFIRMED: about 50%]** |
| Dormant | stopped | Meter 0%. Revived by feeding. No death. **[CONFIRMED]** |

- The feed meter holds 4 diet items (25% each). Use per minute = species base × appetite ÷ 5. Bases: mole 1, grub 1, beetle 1.5, moth 1.5. **[PROVISIONAL (T)]**
- **Self-feeding on its own food.** A mole on a coal seam, or a grub on a spore patch, eats from what it digs whenever a whole item fits its meter; only the surplus leaves the harness. On any other deposit it needs a feed line as before. **[CONFIRMED 2026-12-07]**
- Creatures eat continuously, even when blocked. Newly caught creatures arrive well-fed (100%). **[PROVISIONAL]**
- **A dormant creature blocks its belt.** Its harness refuses recipe inputs, so they back up where the player sees them. It always accepts diet items, so feed can revive it. Every rigged creature has a one-shot "Top up from stock" button to break the mixed-belt deadlock. **[CONFIRMED 2026-12-05]**

### 5.3 Harness tiers

Harnesses are an upgrade track that turns a creature half-machine. **[CONFIRMED]**

| Tier | Output | Input buffer | Extra | Cost |
| --- | --- | --- | --- | --- |
| 1 | ×1.0 | 2 batches | output from the front only | Ember: 6 ore + 4 coal. Mire: 4 ingot (shipped) |
| 2 | ×1.5 | 4 batches | second output on one side (round-robin) | 8 ingot + 4 cloth + 5 essence |
| 3 | ×2.0 | 6 batches | feed tube: draws its diet from stock | 4 censers + 10 essence |

Tier 2 is pulled into the first playable as the tier-1 tribute reward. **[CONFIRMED 2026-12-05]** All numbers **[PROVISIONAL]**.

Tier 3 is the reward for completing tribute tier 3 **[CONFIRMED 2026-12-28]** (numbers **[PROVISIONAL]**). The feed tube takes one diet item from planet stock whenever the creature has room for a whole item, which also wakes a dormant creature. The second output works from tier 2 up. Planet scanning is not part of this reward.

### 5.4 Population, pens and essence

- Population is capped by pen slots: penned + rigged + eggs ≤ slots, counted per planet. A rigged creature keeps its slot. **[CONFIRMED]** Start 8 on Ember, 6 on Mire; +2 slots costs 10, 20, then 40 ingots. **[PROVISIONAL]**
- **The pen is an off-grid list panel**, not grid tiles. **[PROVISIONAL]**
- **Trough:** pulls the diet item from planet stock automatically, holds 10, feeds penned creatures only. Rigged creatures are fed by belt plus the manual Top-up. **[PROVISIONAL]**
- Harvesters in the pen drop raw material at 50% efficiency (1 item every 20 s). Processors drop nothing in the pen. **[PROVISIONAL]**
- Breeding and retiring work only on penned creatures. Unrigging is free. **[PROVISIONAL]**
- Retiring gives essence = speed + yield + (11 − appetite), about 10 for a wild creature. **[CONFIRMED: essence exists; formula PROVISIONAL]**

## 6. Catching

- Bait traps first: the bait item decides the species. **[CONFIRMED]** 60 s per catch, 3 bait items. 2 free traps on Ember and 2 on Mire, more cost 5 ingots each. **[PROVISIONAL]** (Mire raised from 1 to 2 **[CONFIRMED 2026-12-28]** to shorten a slow player's opening)
- **Traps are grid buildings** (**[CONFIRMED 2026-12-18]**, replaces D4). A Trap is placed on open ground (never on a deposit), has a bait setting and a bait store of 6 items (two catches; **[PROVISIONAL]**). It takes its bait from belts and dispensers on any side, or from the "Load bait" button in its Inspector, which moves bait from planet stock into the store (partial loads allowed, no automatic pull from stock). While armed or holding 3 bait it catches every 60 s and re-arms from the store, as long as a pen slot is free; a finished catch with the pen full waits on the trap. A catch needs no path or open neighbours. The free traps (2 per planet) start already placed at Ember (2,0), (3,0) and Mire (2,0), (3,0); the player may move them. Removing a trap refunds its price only when it was bought (the count above the free allowance) and all its bait, including an armed load; a catch in progress is lost. **[PROVISIONAL]**
- Bait reserve: a dispenser does not draw a non-diet bait item (ore) from stock while a trap waits for it and stock is at most the bait cost, so a hungry smelter cannot keep a beetle trap from ever arming. Diet items (coal) are never held back. **[PROVISIONAL]** (Step 24a, batch size Step 24d)
- An active throw for rare creatures is **[LATER]**.
- Rime starts with 1 free trap at (2,0); a further one costs 5 cloth **[CONFIRMED 2026-12-28]** (numbers **[PROVISIONAL]**).

## 7. Breeding

- Two creatures of the same species, 8 essence, 90 s incubation; the egg takes a pen slot. **[CONFIRMED: timed incubation; numbers PROVISIONAL (T)]**
- Each trait comes 50/50 from one parent, then has a 35% chance of ±1 (raised from 20% in Step 24 to meet the aim) (equal odds), clamped to 1 to 10. Aim: a +1 in some trait every 3 to 4 breeds. **[CONFIRMED 2026-12-05; odds PROVISIONAL (T)]**
- Mutations happen only at breeding. **[CONFIRMED]**
- Diet does not mutate in the first playable; revisit when a planet has 2 or more feed items. **[LATER]**

## 8. Grid and logistics

### 8.1 Grid and belts

- Top-down square grid with belts, splitter and merger. **[CONFIRMED]** 12 × 8 per planet to start. A belt tile holds at most 2 items. **[PROVISIONAL]**
- Completing tier 2 grows both worlds to 12 × 12, with new rows at the bottom and two new deposits each (Ember: coal (1,9), ore (1,10); Mire: spore beds (1,9), (1,10)). **[CONFIRMED 2026-12-28]** (numbers **[PROVISIONAL]**)
- Grid, belt, build UI, filter tile and save code are copied from Kitchen Line as new files. **[CONFIRMED]**
- **Burrow** (underground belt pair): a mouth and an exit, two non-creature tiles that only move items, so that lines can cross. **[CONFIRMED 2027-01-01]**
  - At most 4 hidden tiles between the two ends. **[PROVISIONAL]**
  - Pairing follows from the grid and is not stored: the nearest end ahead of a mouth that has the same facing decides (an exit pairs, another mouth means no exit). Ends facing other ways are ignored, so tunnels cross. Neither end can stand on a deposit.
  - The mouth takes items from behind only; the exit takes nothing from the surface. An unpaired mouth keeps its items and stalls. Rotating or removing an end returns the items in that end to stock.
  - Each end holds 2 items like a belt tile and nothing is held in between, so crossing takes one belt step at any length and throughput equals a belt. **[PROVISIONAL]**
  - Free, available from the start. **[PROVISIONAL]**

### 8.2 Harness connections

- A harness is a 1×1 tile with a facing. Inputs: any belt pointing into it from the back, left or right. Output: pushed into the tile in front. **[PROVISIONAL]**
- Accepted items, in order: a diet item is accepted only when a whole item fits (feed <= max - 1 item), so no belt feed is wasted **[PROVISIONAL]** (2026-12-05: avoids wasting belt feed; Step 7 finding); otherwise recipe inputs fill the input buffer below its cap (refused while the creature is dormant, so the belt stalls visibly); anything else is refused and blocks the belt. If an item is both diet and input (coal into a beetle on Render), the feed meter fills first.
- Harvester harnesses go only on deposit tiles (coal seam, ore vein, spore bed) and accept only their diet.
- Recommended layout, taught with ghost tiles: feed on a side belt, recipe inputs from the back. The filter tile handles mixed belts.

### 8.3 Planet stock and depot tiles

Each planet has a stock (warehouse) used by bait, build costs, troughs and ship cargo. Three logistics tiles connect the grid to it: **Intake** (belt sink into stock), **Dispenser** (puts one chosen stock item onto a belt) and **Altar** (Ember only, sink for tribute goods). **[CONFIRMED 2026-12-05]**

Stock limit on Intakes: an Intake may carry an optional limit of 1 to 9999. While stock of the arriving item is at or above it, the Intake refuses the item and the belt blocks. No limit is the default. **[CONFIRMED 2026-12-28]** (numbers **[PROVISIONAL]**) Offline catch-up follows it too: a gain does not lift the stock of an item above the highest limit among the Intakes it can reach, unless one of them has no limit. Stock already above it stays. **[PROVISIONAL]**

## 9. Planets, species and production

| Species | Planet | Role | Rigged work | Diet | Bait |
| --- | --- | --- | --- | --- | --- |
| Cinder mole | Ember | harvester | on a coal seam or ore vein: 1 coal or 1 ore per cycle | coal | coal |
| Furnace beetle | Ember | processor | Smelt 2 ore → 1 ingot; Render 6 coal → 1 fuel; Stamp 3 ingot + 1 cloth → 1 seal | coal | ore |
| Spore grub | Mire | harvester | on a spore bed: 1 spore | spores | coal (shipped from Ember) |
| Spinner moth | Mire | processor | Weave 3 spores → 1 cloth | spores | spores |
| Salt snail | Rime | harvester | on a salt deposit: 1 salt | salt | spores |
| Pall spider | Rime | processor | Wrap 4 salt + 2 cloth → 1 shroud | salt | salt |

Base cycles: mole and grub 6 s, smelt 8 s, render 10 s, stamp 6 s, weave 8 s. **[PROVISIONAL (T)]** Tier 2 recipes, locked until tier 1 is complete **[CONFIRMED 2026-12-28]** (numbers **[PROVISIONAL]**):

| Recipe | Worker | Planet | In -> out | Base cycle |
| --- | --- | --- | --- | --- |
| Cure | Spinner moth (second recipe; Weave stays its default) | Mire | 4 spores -> 1 resin | 8 s |
| Cast | Furnace beetle | Ember | 1 seal + 1 resin + 30 coal -> 1 censer | 10 s |

Species list and recipes **[CONFIRMED 2026-12-05]**; Render and Stamp input counts raised from 3 coal and 1 ingot **[CONFIRMED 2026-12-18]** (Step 24e: the economy made 2 to 4 times the coal and ingots tier 1 needs).

Cast coal is 30 (was 24) **[CONFIRMED 2026-12-28]** (number **[PROVISIONAL]**).

Tier 3 production **[CONFIRMED 2026-12-28]** (numbers **[PROVISIONAL]**). Rime is a cold salt world, the third planet. Both recipes stay locked until tier 2 is complete.

| Recipe | Worker | Planet | In -> out | Base cycle |
| --- | --- | --- | --- | --- |
| Wrap | Pall spider | Rime | 4 salt + 2 cloth -> 1 shroud | 8 s |
| Enshrine | Furnace beetle | Ember | 1 censer + 1 shroud -> 1 reliquary | 10 s |

Rime is 12 × 12 with 6 pen slots and empty stock. A harness there costs 6 cloth, so Mire supplies Rime directly. Snail and spider eat salt.

```
Ember: coal seam --mole--> coal --beetle(render)--> fuel ---> ship
       ore vein  --mole--> ore  --beetle(smelt)---> ingot --+
Mire:  spore bed --grub--> spores --moth(weave)--> cloth --ship--> Ember
Ember: ingot + cloth --beetle(stamp)--> SEAL --> Altar
```

Coal feeds every Ember creature and spores every Mire creature. Mire is fixed; scanning a choice of planets is **[LATER]**. Start kit: 12 coal, 6 ore, 0 essence; belts are free. **[PROVISIONAL]** Mire stock starts with 6 spores **[CONFIRMED 2026-12-28]** (number **[PROVISIONAL]**).

## 10. Ship and transport

- One ship, one repeating route; creatures cannot ride it. **[CONFIRMED]**
- Repair before first launch: 40 ingots + 20 coal. Capacity 40 items, 120 s each way. Fuel 4 per round trip, burned when leaving Ember; the ship only refuels on Ember. **[PROVISIONAL (T)]**
- Leaves as soon as the hold meets every quota of the manifest for that planet, when it is full, or after 60 s at the dock, whichever comes first. An empty manifest (no quotas) never counts as met: the ship waits the 60 s and leaves empty. A quota the stock cannot fill waits for the timer. Manifest: per-direction item quotas, default "all cloth" Mire to Ember, plus the bait coal the other way. Loading and unloading go through planet stock. **[PROVISIONAL]**
- Completing tier 2 raises capacity to 60; a manifest quota may then be up to 60. **[CONFIRMED 2026-12-28]** (number **[PROVISIONAL]**)
- Once Rime is charted (tier 2 complete), the Ship panel offers an opt-in loop, Ember → Mire → Rime → Ember, as the alternative to the Ember and Mire route. It is still one ship and one repeating route, with one manifest per world. Everything unloads at every stop and that world's manifest reloads what goes on. The loop costs 6 fuel (the short route keeps 4), burned when leaving Ember. **[CONFIRMED 2026-12-28]** (numbers **[PROVISIONAL]**)
- Fleets and multiple routes are **[LATER]**.

## 11. Tribute and shield

- The shield protects Ember. Meter 0 to 100, starts at 100. Tribute fills it; it drains slowly. **[CONFIRMED]**
- **No drain until the first landing on Mire** (grace period). Then 1 per minute online; the drain rises with tier (1 / 1.5 / 2). **[CONFIRMED 2026-12-05; numbers PROVISIONAL]**
- The rise to 2 per minute starts at the first landing on Rime, not when tier 2 completes. **[CONFIRMED 2026-12-28]** (numbers **[PROVISIONAL]**)
- Tribute is offered automatically when a good reaches the altar. Each good adds to the shield and to tier progress; extras while the shield is full still count. Lower-tier goods stay accepted at their own value. **[PROVISIONAL]**

| Shield | Effect |
| --- | --- |
| Below 50% | Warnings |
| Below 25% | The Assessors' cut: every 5 min, 10% (rounded down, min 1) of every stack in Ember's stock, scarce goods included; never creatures, belt items or seals; one toast lists what was taken |
| 0% | Lockdown: all output ×0.5 until the shield is back to 10 or more |

No game over. Steps **[CONFIRMED]**; cut rule **[CONFIRMED 2026-12-07]** (was: only the largest stack, which fell on idle surplus and cost nothing); thresholds **[PROVISIONAL]**.

| Tier | Good | Needed | Shield per good | Unlocks |
| --- | --- | --- | --- | --- |
| 1 | Seal (ingot + cloth) | 25 | +2 (T) | Harness tier 2, +2 pen slots per planet. **The first playable ends here** with a summary; upkeep continues. |
| 2 | Censer (1 seal + 1 resin + 30 coal) | 30 | +3 | Ship capacity 60, grid 12 × 12 |
| 3 | Reliquary (1 censer + 1 shroud) | 30 | +4 | Harness tier 3 |
| 4+ **[LATER]** | Megaproject segments (one good per planet) | — | — | Lore A ending |

Tier 2 **[CONFIRMED 2026-12-28]** (numbers **[PROVISIONAL]**):

- Only censers count toward tier 2. Seals are still accepted and keep +2 shield, and seals given before tier 2 do not count: every save starts tier 2 at 0 / 30.
- With no tier 3 yet, the drain after tier 2 stays at 1.5 per minute.

Tier 3 **[CONFIRMED 2026-12-28]** (numbers **[PROVISIONAL]**): only reliquaries count, 30 are needed, each gives +4 shield, and completing it unlocks harness tier 3. Planet scanning stays **[LATER]**.

## 12. Pacing target (active play, 1×)

**Retargeted 2026-12-06 (user decision, second pass).** The first table below was a design-review estimate. Two scripted players (`npm run sim -- --player [--policy casual] --seeds 20`) measured the real economy, and we do not slow it to match the old estimate. The targets are now the measured pace of a casual player, with the perfect bot as the floor. **[PROVISIONAL]** Launch, seal and tier-1 rows re-measured 2026-12-28 after Mire got its second free trap and 6 spores (before: floor tier 1 22.7 min, casual 29.3). Casual numbers re-measured before that, after the Step 24d coal-relief fix (it removed a 90-minute opening stall some casual runs hit, which also shortened the median).

| Milestone | Bot floor (`--policy floor`) | Casual target (`--policy casual`, median; p10-p90) |
| --- | --- | --- |
| First catch | ~1 min | ~1 min |
| First line running (first ingot) | ~6 min | 6-8 min |
| First launch | 10-13 min | ~15 min (12-17) |
| First seal | 20-21 min | ~26 min (23-28) |
| Tier-1 tribute complete | 21-23 min | ~27 min (24-29) |

- A run that a sound player can finish below the floor is a bug in the economy.
- The casual bot is still an optimist (it never misreads a panel, and it breeds little). A real first-time human is expected to land 1.5-2.5x above the casual column; the first hand-play session sets whether that is acceptable. The old estimate (first launch ~30, first seal ~50, tier 1 65-75 min) stays as the **human upper bound**, not a target to tune towards.
- First breed: the casual bot breeds late (median 1 breed per run, about minute 30) because essence comes only from retiring creatures. A human is expected to breed by ~15-30 min; **[OPEN]** until hand-play.
- Shield pressure: both bots keep the shield high (floor min ~91, casual min ~91), so the cut and lockdown are not exercised before tier 1. Pressure comes from a slower human, long idle gaps and later tiers. **[OPEN]** whether tier 1 should bite sooner (section 16).

**Tier 2 (measured 2026-12-28, `--until tier2 --seeds 20`, median with p10-p90).** Bot-measured only, not hand-played. **[PROVISIONAL]**

| Milestone | Bot floor | Casual |
| --- | --- | --- |
| Tier 1 complete -> tier 2 complete (target: floor 12-20, casual 20-30 min) | 21 min (17-26) | 23 min (18-33) |
| Tier 2 complete, from the start | 43 min (39-48) | 51 min (45-62) |

- Cast coal is 30 (12, then 24, then 30 **[CONFIRMED 2026-12-28]**). At 24, once the bot stopped Weave, the gap was 15.8 min floor and 16.6 casual. The floor median is now 1 min over its 12-20 target.
- Slow tier 1 median is 152 min (was 182), reached in 18/20 within 240 min; lockdown is entered in 2/20 runs (was 6/20).
- The slow bot reaches tier 2 in 3/20 runs within 240 min and 20/20 within 600 (median 117 min after tier 1).
- The bot stops Weave while cloth is sufficient, so Cure gets the spores; unused cloth no longer piles up. Resin now does on Mire (median 136 floor, 159 casual, against 30 needed). A player can stop Weave by hand or put a stock limit on the cloth Intake (section 8.3). **[OPEN]** until hand-play.

**Tier 3 (measured 2026-12-28, `--until tier3 --seeds 20 --minutes 300`, median with p10-p90).** Bot-measured only, not hand-played. **[PROVISIONAL]**

| Milestone | Bot floor | Casual |
| --- | --- | --- |
| Tier 2 complete -> tier 3 complete (target: floor 22-35, casual 28-45 min) | 35 min (32-39) | 39 min (35-50) |
| Tier 3 complete, from the start | 78 min (71-87) | 91 min (82-107) |

- Both bots reach tier 3 in 20/20 with the shield above 80 and no rejected commands. The floor median is 0.4 min over its target, within noise, so no number was changed.
- The slow bot reaches tier 3 in 10/20 within 600 min; the other 10 finish within 13 h (no soft-lock).
- Surplus at the end of a run: ingots on Ember, resin on Mire and salt on Rime. **[OPEN]** until hand-play.

## 13. Lore

Version A now: the Assessors protect the homeworld for tribute; the final megaproject needs goods from every planet. **[CONFIRMED]** From tier 2, Assessor messages carry hint lines (data in `src/content`): five short lines that hint at the creature-farm past and never state it **[CONFIRMED 2026-12-28]** (thresholds: tier 1 complete, then 1, 10, 20 and 30 censers **[PROVISIONAL]**). The Lore C choice (the homeworld was once a creature farm; keep paying or rebel) is the ending after the megaproject. **[LATER]** Keep shield and tribute something a later flag can turn off. Title: **Tithe Engine**. **[CONFIRMED]**

## 14. First-playable scope

In: Ember and Mire, 4 species, bait traps (grid buildings), pen panel with trough, harnesses tier 1 and 2, essence and breeding, grid with belts/splitter/merger/filter, depot tiles, one ship and route, the seal tribute (tier 1), capped idle with offline catch-up, save and load, headless harness.

Out: lore C, planets beyond Mire, fleets, unlimited idle, active catching, harness tier 3, diet mutation, creature travel, tribute tiers 2+.

After the first playable, tribute tier 2 (censer, resin, hold 60, grid 12 × 12, hint lines) is in scope **[CONFIRMED 2026-12-28]**; plan: `doc/plans/2026-12-27-tribute-tier-2.md`.

Cut order if scope slips: auto-only ship manifest; offline catch-up last; drop the Render recipe (coal as fuel); drop pen drops. Keep belts, harnesses, breeding and the altar.

## 14b. Tutorial (first-run hints)

**[PROVISIONAL]** Rules: state-driven, one hint at a time, never blocks input, never pauses the sim. Progress is derived from game state (milestones, stock, buildings, creatures); there is no save field, so loaded saves skip ahead. The current step is the first one not done. Hints can be hidden (UI prefs only). The Assessors' ledger voice is used only for the shield warning at launch and the first seal.

Chapters and done checks (steps in order). Passive sim milestones `firstIngot`, `firstFuel`, `firstCloth` (first made item reaching an Intake) and `firstSeal` (first made seal at the Altar) back them; they change no rule.

| Chapter | Step | Done when |
| --- | --- | --- |
| 1 First line | bait ("Bait a trap") | any trap is armed or holds bait (buffer > 0), or a creature exists, or `firstCatch`. Merely setting the bait does not count: the player must load it |
| | catch | `firstCatch` or a creature exists |
| | harness | a harness exists |
| | rig | a creature is rigged (a coal mole on coal feeds itself) |
| | intake | an Intake exists or `firstLine` |
| | line | `firstLine` |
| 2 Ingots | ore | a rigged harness on an ore deposit |
| | beetle | a beetle exists |
| | smelt | `firstIngot` |
| 3 Ship | fuel | `firstFuel`, or 4 fuel held (Ember stock + ship cargo), or launched |
| | repair | `shipRepaired` |
| | launch | `firstLaunch` (ledger-voice warning that landing on Mire starts the drain) |
| 4 Mire | land | `landedOnMire` |
| | grub | a grub is rigged |
| | weave | `firstCloth` |
| | home | Ember cloth stock > 0, or a Stamp harness on Ember, or a seal was made |
| 5 Seal | stamp | a Stamp beetle is rigged on Ember, or a seal is in stock |
| | altar | `tribute.offeredTotal > 0` or `tier1Complete` (ledger voice) |

Steps whose evidence can vanish (ore, beetle, smelt, grub, weave, land) also count as done when a later milestone exists, so old saves without the new milestones skip ahead. **Breeding is an optional side line** ("retire a weak creature", then "breed two"), shown as a small secondary line beside chapters 2 to 4 once ingots exist; it never gates a step and is not counted in the progress total. Done: essence > 0 or `firstBreed`; `firstBreed`. **Guided opening (chapter 1 only, plan T3, 2026-12-16).** While hints are on, a pulsing ring (a static outline under reduced motion) marks the one control the current step asks for (bait: the first trap tile on the grid, then the Inspector's bait select, then its Load bait button once bait is set and nothing is loaded; harness, intake, line: Build tab, then the Harness, Intake or Belt button; rig: Pen tab, then the Rig button; catch: nothing). During harness, intake and line the canvas also shows the recommended coal line as faint dashed "suggested" ghosts (harness on the middle coal seam facing east, three belts, an Intake; `src/content/guides.ts`). They are never placed for the player and never block input; the guide is dropped when the layout would be impossible, and follows the player's own coal harness if they put it elsewhere. Guides for smelting, Mire and the seal line are intentionally not built. **Situational tips (plan T4, 2026-12-16).** Outside the chapters, a one-line dismissible "Tip" strip appears once per tip when the player hits a snag: a rigged creature is dormant, a trap holds a catch with the pen full, a baited trap is out of bait (set, unarmed, below the bait cost, for 5 s, and not while the bait step is current), or the repaired ship waits at Ember for fuel. Derived from state; the seen set is UI-local (prefs), not the save; tips follow the hints-off pref and never block input or pause the sim.

## 15. Implementation defaults (accepted 2026-12-05)

Gaps the design left open, accepted with the first-playable plan. All **[PROVISIONAL]**.

- **D1** Essence is a single global counter, not a stock item.
- **D2** A penned mole drops coal and ore alternately (content list `penDrops`); a grub drops spores.
- **D3** Splitter, merger, filter, Burrow, intake, dispenser and altar are free. Removing a harness refunds 100% (a tier 2 harness also gives back its upgrade items and essence) and its buffers go to planet stock. Traps: the first free-allowance traps per planet are free, further ones cost 5 ingots; removal refunds the price only for the bought ones, and the bait held goes back to stock.
- **D4** Replaced 2026-12-18: traps are grid buildings (section 6). Until then they lived in the pen panel as slots. The pen panel keeps creatures, eggs, breeding, the trough and essence, and shows the traps as a read-only summary with a "Show" button.
- **D5** The ship runs its route by itself once repaired. Default manifest Ember to Mire: coal 10 + ingot 8 (a Mire harness costs 4 shipped ingots); Mire to Ember: cloth 40. Rime's default manifest: resin 15, cloth 15, shroud 15 **[CONFIRMED 2026-12-28]** (number **[PROVISIONAL]**); goods left off it stay on Rime. The ship leaves early once every quota is loaded (so the default Ember trip goes with 18 cargo, not after 60 s) **[PROVISIONAL, 2026-12-06]**.
- **D6** Away 2 hours or less: feed meters stay as saved. Seals offered offline count toward tier progress. The Assessors' cut does not run offline. Lockdown is checked on return.
- **D7** Offline shield drain is scaled by tier so 8 hours always drains about 72 points (15% at tier 1, 10% at tier 2, 7.5% at tier 3). Without this, tier-2 drain (1.5/min) would take a full shield to 0 in 8 hours. Recommended by the planning pass; revisit if it feels too forgiving. **[CONFIRMED 2026-12-18]** (15% / 10% / 7.5%). While there is no tier 3, the drain and this share stay at the tier-2 values (1.5/min, 10%) after tier 2 **[CONFIRMED 2026-12-28]**. With tier 3, the 2/min drain and the 7.5% share apply from the first landing on Rime **[CONFIRMED 2026-12-28]**.
- **D8** The Mire tab is visible but locked until the first landing.
- **D9** A tab hidden for more than 60 s is treated as offline catch-up on return (content number).
- **D10** Deposits. Ember: coal seams at (1,1), (1,2), (1,3); ore veins at (1,5), (1,6). Mire: spore beds at (1,1), (1,2), (1,5), (1,6). Rime: salt at (1,1), (1,2), (1,5), (1,6), (1,9), (1,10) **[CONFIRMED 2026-12-28]** (positions **[PROVISIONAL]**). Only harnesses can go on deposits.
- **D11** Pen drops ignore hunger, so a dormant penned harvester still drops. This is the recovery path from "no coal and every mole dormant". It does not help when the only mole is rigged (rigged creatures do not drop), so there is a second net: **coal relief** **[PROVISIONAL]** (Step 24a, batch size Step 24d). On a planet that has a creature, whose stock holds none of its diet item (the trough is ignored: it hoards relief coal and kept the stock at 0) and where no rigged harvester that is still fed works a deposit of that item, `pen.reliefAmount` (8) diet items are added to stock every pen-drop interval (20 s) while that holds, enough for one harness (4) plus trap bait (3), because the rigged mole's own feed dispenser ate a single item at once (Step 24d, found by the casual bot). It stops by itself once a coal (spore) harvester works or stock is above 0. The game says where these items come from: a toast on each relief, and a "Pen drops / min" row in the Pen panel. Never a game over, nothing is taken from the player.
- **D12** Parents are not locked during incubation; the egg's traits are rolled when breeding starts.

## 16. Open questions

- Every `(T)` number needs harness tuning, especially cycle times, feed rates, seal shield value, fuel per trip and the offline 2 h / 50% rule.
- Shield pressure before tier 1 (section 12): bots never drop below ~90, so the cut and lockdown only appear for slow or idle humans. Decide after hand-play whether to raise early drain.
- Tribute tier 2 is decided **[CONFIRMED 2026-12-28]**; its numbers are **[PROVISIONAL]**: the bots have played it (section 12), no human has. Tier 3 is built (**[CONFIRMED 2026-12-28]** rules, **[PROVISIONAL]** numbers): the bots have played it (section 12), no human has. Tiers 4+: sketches only.
- Planet scanning rules (planet 3 is decided: Rime, `doc/plans/2026-12-28-rime-tier-3.md`).
- When creatures and bloodlines may travel by ship.
- Whether diet mutation returns once a planet has two feed items.

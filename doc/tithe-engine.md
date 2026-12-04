# Tithe Engine

- Status: active
- Kind: creature-based factory automation across several planets, with catch-and-breed at the start, idle between sessions
- Working title: Tithe Engine (runner-up: Beast Foundry)
- Project folder: `Tithe-Engine/` (beside `rpg/`)
- Code: none yet (design only)
- Git: one repo per game, created by the user. Do not run `git init` unless asked. The repo exists in `Tithe-Engine/`.
- Detailed design: [Tithe-Engine/doc/GAME_DESIGN.md](../../Tithe-Engine/doc/GAME_DESIGN.md)
- Last updated: 2026-12-05

Maintenance: follow [README.md](README.md). This file is the portfolio brief. Once the project's `doc/GAME_DESIGN.md` exists, mechanics, numbers and first-playable scope live there, and this file stops restating them.

Origin: combines three brainstorm ideas (Prestige Planet, Living Assembly, Idle Logistics) into one game: multi-planet automation where every machine is a living creature.

## 1. High concept

Your homeworld is dying. A higher power, the **Assessors**, shields it, but only in exchange for tribute: finished goods that no single world can make.

You start by catching and feeding wild creatures and find that fed creatures produce material. You pen them, then rig them with harnesses into belt lines until each creature is half animal, half machine. When the starting planet's resources are not enough, you launch a ship to a new world with its own ores and species, build a second line there, and ship goods between planets to build the tribute.

Old planets keep running. Bloodlines and blueprints travel with you.

## 2. Design pillars

### Every machine is a creature

There are no plain buildings for production. A furnace is a furnace beetle in a harness. Creatures need food, have traits, and can be bred for better ones.

### From farm to factory

The game starts as a small catch-and-breed game and slowly turns into factory automation. Each step (catch, feed, rig, breed, launch, tribute) adds one layer.

### Planets need each other

Each planet has its own ores, species and diets. The tribute always needs goods from more than one world, so the ship routes between planets are part of the factory.

### Pressure without game over

The homeworld shield drains slowly. Missing tribute makes things worse in steps, but the game never ends because of it.

### Readable lines

Creature stats are visible, mutations happen only at breeding, and a player should be able to spot the bottleneck by looking at the grid.

## 3. Player role

- Catch creatures with bait traps (the bait decides the species).
- Feed them, rig them into belt lines, and breed better ones.
- Build fuel, launch a ship and run a cargo route between planets.
- Pay tribute to keep the homeworld shield up and unlock the next tier.
- Come back after being away to collected output and hungry creatures.

## 4. Decided direction (from the 2026-12-04 brainstorm)

These are the user's decisions. Numbers are not set yet.

| Topic | Decision |
| --- | --- |
| Old planets | Keep running idle and ship goods along routes. Soft prestige: bloodlines travel. |
| Creatures | Each creature is the machine. Start as catch and breed; harnesses turn them half-machine. Harness tiers are an upgrade track. |
| Progression | Catch → Feed (pens drop material) → Rig (on the grid with belts) → Breed → Launch → Tribute. |
| Upkeep | Feed arrives by belt; diets are planet-specific. States: well-fed (100% plus a bonus), hungry (about 50%), dormant (stopped; revived by feeding). No death. |
| Essence | Retired creatures give essence (blood), used in breeding. |
| Population | Capped by pen slots. |
| Breeding | Simple: 3 traits (speed, yield, appetite) plus a diet; rare small mutations. Incubation timer, short in the first playable. |
| Catching | Bait traps first. An active throw for rare creatures later. |
| Transport | One ship, one repeating route in the first playable: cargo capacity, travel time, and fuel that is itself a factory product. Fleets later. |
| Tribute | Homeworld shield meter, filled by tribute, drains slowly. Low shield escalates: warnings, then the Assessors take a cut of stock, then planets go into lockdown. No game over. The drain pauses or slows while offline. Each tribute paid unlocks a tier. |
| Idle | Capped (for example 8 hours) for now; maybe unlimited later. Both planets are ticked fully while online; offline time uses per-line rates (2026-12-05). |
| Lore | Version A now: the Assessors protect the homeworld for tribute; the final megaproject needs goods from every planet. Written so version C can be added later. |
| Planet 2 | Fixed (Mire) in the first playable; scanning a choice of planets later. |
| Platform | Same web stack as Kitchen Line: TypeScript, React, Vite, Canvas 2D, Vitest, deterministic seeded sim, headless harness CLI. Reuse Kitchen Line's grid, belts, build UI and save code, and Garden of Eden's genetics ideas (copied, never imported). |

## 5. First-playable outline (draft)

- **Ember** (start): heat, ember ore, furnace beetles.
- **Mire** (planet 2): spores, spinner moths.
- 3 or 4 species in total, with bait traps, pens, feed belts and essence.
- Grid with belts, splitter and merger.
- One ship and one route, with fuel made on Ember.
- First tribute: a "seal" made from smelted ember and woven spores.
- Out of scope: lore C, more planets, fleets, unlimited idle, active catching.

## 6. Relationship to the other ideas

- Sibling of Kitchen Line: same grid-and-belts core and stack. Code is copied in as new files, never imported across projects.
- Borrows the genetics thinking of Garden of Eden (traits, breeding, mutation) at a much simpler level.
- Separate from the incremental RPG and the trading simulation.

## 7. Open questions

- Lore C (later): the homeworld was once a creature farm itself; the ending is a choice to keep paying or rebel. When, and how it changes play.
- Numbers still need harness tuning (see GAME_DESIGN section 15).
- Tribute tiers 2+ and planet 3.
- When to start: Kitchen Line is still active.

## 8. Risks

- Large scope: creatures, genetics, factory and multi-planet logistics in one game. The first playable must stay at two planets and one route.
- Offline catch-up must be fair and fast (rate-based, capped).
- Genetics must not make lines hard to read.
- Splitting time with Kitchen Line.

## 9. Changelog

- 2026-12-04: Initial capture from the brainstorm (Prestige Planet + Living Assembly + Idle Logistics). Status `concept`. The user made the decisions in section 4; the title and the four open picks (bait traps, fixed Mire, Tithe Engine, timed incubation) follow Claude's recommendation, which the user accepted.
- 2026-12-05: Started the project: status `active`, `Tithe-Engine/` set up with CLAUDE.md, HANDOFF.md and the first `doc/GAME_DESIGN.md` (brief decisions tagged CONFIRMED, numbers PROVISIONAL). No code yet.
- 2026-12-05: Design close-out accepted by the user: Ember is the homeworld, 4 species, seal chain, tribute tier 1 ends the first playable, dormant creatures block belts, lower-is-better appetite, both planets ticked online, Assessors' cut rule, title kept. Details in `Tithe-Engine/doc/GAME_DESIGN.md`.

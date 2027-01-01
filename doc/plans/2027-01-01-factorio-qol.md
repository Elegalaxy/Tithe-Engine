# Factorio-inspired quality features

**Status: approved 2027-01-01** (all eight recommendations, D1-D8). Q1-Q5 change no sim, content or save code. B1-B3 (underground belts) need D5.

**Goal:** copy a building in one key press, see what every building handles, see what holds a line back, jump to problems on any planet, and let belts cross.

Borrow the design idea only; names and art are Tithe Engine's own.

## Decisions

| # | Question | Recommendation |
|---|---|---|
| D1 | Names and keys | "Build another" on `Q`, "Item marks" on `M` (both free). Not `Alt`: browsers use it for menus. |
| D2 | Item marks always on, or a toggle? | Toggle, on by default, remembered in UI prefs. |
| D3 | Statistics source | The existing v5 counters, no save change. They count stock flow, not every item made. Per-harness counters would need sim and save work; decide before B1 so both share save v6. |
| D4 | What raises an alert? | Creatures: dormant, starved, blocked, no recipe. Traps: pen full, out of bait. Raised after 10 s of game time. A harness held by an Intake stock limit is not an alert. |
| D5 | **Rule change:** allow a Burrow pair as non-creature tiles? | Yes. It only moves items, and belts cannot cross today. Changes `CLAUDE.md` and a [CONFIRMED] line in `GAME_DESIGN.md`. |
| D6 | Longest tunnel | 4 hidden tiles between the ends [PROVISIONAL]. |
| D7 | Items in the tunnel | 2 per end, none in between. Crossing takes one belt step at any length. |
| D8 | Cost and unlock | Free from the start, like belts. |

## Order

`Q1 -> Q2 -> Q3 -> (Q4, Q5) -> B1 -> B2 -> B3`. One commit and push per step; every push deploys.

- Q1-Q3 are serial: they share `hotkeys.ts`, `actions.ts`, `uiState.ts`, `GridCanvas.tsx`, `draw.ts`.
- Q4 and Q5 may run in parallel (Q5 must not edit `styles.css`).
- B1-B3 are serial. Only B1 changes sim, content and save.
- Other work in progress on 2027-01-01: worktree `belt-node-curves` has uncommitted edits to `draw.ts`, `visual.ts`, `visual.test.ts`, `UI_DESIGN.md` (Q2 overlaps); `ux-pen-drop` has uncommitted edits to `styles.css` and the pen panel.

Every step ends with typecheck, tests, lint and build; UI steps also get a browser check at 320, 375 and 1280 px, and a dated Progress line.

## Steps

### Q1. Build another (pipette). Status: done
Files: `actions.ts`, `hotkeys.ts`, `Inspector.tsx`, `GridCanvas.tsx` (aria-label), tests.
1. Hotkey `Q` and a help row.
2. `pickAction`: building under the cursor, else the selected one; empty tile clears the tool; nothing to copy shows a toast.
3. `pickBuilding`: same tool and facing; unaffordable shows the palette reason. Do not use `selectTool` (it toggles off).
4. Inspector button "Build another" for touch.

Verify: tests (facing, stays on, empty tile, unaffordable, Ctrl+Q ignored); 375 px: copy a north belt, next belt faces north. Settings (recipe, filter item) are not copied.

### Q2. Item marks (alt mode). Status: done
Files: `canvas/visual.ts`, `draw.ts`, `GridCanvas.tsx`, `uiState.ts`, `prefs.ts`, `boot.ts`, `actions.ts`, `hotkeys.ts`, new `MarksToggle.tsx`, `App.tsx`, `styles.css`.
1. Pure `itemMark`: harvester shows the deposit item, processor the recipe output, filter its item, Intake its limit number. Dispenser and trap already show theirs.
2. Disc in the bottom-right corner (badge is top-right, held count bottom-left), radius `max(7, tile * 0.2)`, item icon shape, drawn after belt items.
3. Pref `itemMarks`, default true; one helper saves all prefs so none is dropped.
4. Hotkey `M` and a 44 px toggle with On/Off text.

Verify: tests per kind and old prefs; 24, 29, 44, 64 px tiles with no overlap of mark, badge and count.

### Q3. Problem tracking and grid badges. Status: done
Exists already: badges (blocked, dormant, no recipe, empty, hungry, trap), belt hatch, Inspector "Why", tips, toasts. Missing: a starved processor has no badge, nothing tracks other planets.
Files: new `alerts.ts`, `uiState.ts`, `boot.ts`, `blockReason.ts`, `draw.ts`, `GridCanvas.tsx`.
1. Extract `missingInputs` from the "Why" text code.
2. Pure `problemsNow` and `trackAlerts` over unlocked planets: show after 100 ticks, drop after 30 ticks clear, reset on load; skip a harness blocked only by an Intake limit.
3. Starved harness gets the clock badge with the warn ring; badges at least 6 px radius.

Verify: tests per kind and timing; an unfed beetle shows the badge after 10 s. A slow line may flicker in the list; tune the two constants.

### Q4. Alerts list and jump. Status: done
Files: new `AlertsPanel.tsx`, `App.tsx`, `PlanetTabs.tsx`, `actions.ts`, `styles.css`.
1. Generalise `showTrapAction` to `showBuildingAction(planet, id)`.
2. One fixed 44 px "Alerts" button with count in the side column; expands to rows by planet (name and reason), each jumps. Scrolls past 8 rows.
3. Warning icon and count on planet tabs, in reserved space. No toast or live region.

Verify: jump across planets; 320 px with three planets, tabs do not wrap.

### Q5. Made and used per minute. Status: done
Files: new `productionView.ts`, `StockPanel.tsx`, `SidePanel.tsx`.
1. Rate = (live counter - oldest flow sample) / elapsed minutes, up to 10 minutes.
2. "Waiting" column: harnesses starved of that item (from Q3), so direct belt lines are covered.
3. Stock tab switch "Stock" / "Made and used".
4. Caption states what is counted: Intakes, pens and coal relief (made); Dispensers, troughs, feed tubes, launch fuel (used). Items belted straight between harnesses are not counted.

Verify: tests for rates and the empty state; a run of `?layout=ingotLine`; 320 px without sideways scroll.

### B1. Burrow: sim, content, save v6. Status: done
Two kinds, `burrow` (mouth) and `burrowExit`; no way to build them until B2.
- Pairing is derived: the nearest same-facing end ahead within range; an exit pairs, another mouth means none. Other facings are ignored, so tunnels cross. Ends cannot stand on deposits.
- Mouth accepts only from behind; exit refuses surface input. Rotate or remove affects one end; its items go to stock.

Files: `sim/types.ts`, new `sim/burrow.ts`, `tick.ts`, `order.ts`, `transfer.ts`, `logistics.ts`, `intake.ts`, `commands.ts`, `game.ts`, content (`buildings`, `tuning`, `layouts`), `persist/save.ts`, `ui/session.ts`, `ui/tutorial.ts`.
1. Before editing: record v5 fixtures, their 8 h offline results and the bot runs (20 seeds).
2. Build the behaviour with the version still 5; `GOLDEN_HASH` must not change.
3. Then version 6 with `migrateV5`; update the golden hash and say why in the commit.
4. `intake.ts` must follow the tunnel (offline stock limits depend on it); `commands.ts` `heldItems` must cover both kinds or items are lost.

Verify: pairing in 4 facings, at and over max length, crossing; items conserved; throughput equals a belt; undo restores the hash; old saves load; bot output unchanged except hashes.

### B2. Burrow: build, draw, touch. Status: done
1. One palette entry on key `0` (the last free digit); the exit is chosen automatically behind a mouth.
2. Drag places mouth and exit as one undo entry (the main touch gesture); the Large view drag handling covers it. Belt drag is unchanged.
3. Mouth and exit have different shapes; items are hidden underground; a dashed line shows the pair on hover or selection.
4. "Why" text and an `unpaired` alert; Inspector "Tunnel" row.

Verify: drag tests in 4 directions and errors; simulated touch at 375 px in Fit and Large; reduced motion.

### B3. Docs and help. Status: done
`CLAUDE.md` tile list, `GAME_DESIGN.md`, `UI_DESIGN.md`, help overlay, `HANDOFF.md`. No tutorial step.

## Risks
- Save v6 is one-way: it will not open in an older build.
- Swipe and two-finger gestures are only simulated; a real phone is unchecked.
- Burrows make compact layouts easier; the bots will not measure this.
- A deliberately idle harness stays in the alerts list.

## Later, not in these steps
Copy settings with "Build another", a touch "Turn" button, muting an alert, a no-fuel alert, graphs, belt drag that offers a Burrow.

## Progress
- 2027-01-01: plan written from a planner pass (code read only, nothing run).
- 2027-01-01: Q1 done. Checked in the built app at 375 px: a copied north belt, the next belt faces north.
- 2027-01-01: Q2 done. The toggle shares one row with Large tiles. Looked at 24, 28, 44 and 64 px tiles in the built app; no overlap also tested at 24, 29, 44 and 64.
- 2027-01-01: Q3 done. A beetle with its ore belt removed got the clock badge in the built app. The stock limit check follows belts, splitters, mergers and filters. A problem not yet shown starts over if it clears; `persistence.ts` clears the tracker on load.
- 2027-01-01: Q4 done. The alert count sits on a reserved second line of each planet tab. Jumped from Ember to a Mire trap in the built app at 320 px; tabs did not wrap. The list scrolling past eight rows is not checked in a browser.
- 2027-01-01: Q5 done. A rate needs a flow sample at least 1 minute old, so the first minute or two shows dashes. Run on `?layout=ingotLine` in the built app at 320 px with no sideways scroll.
- 2027-01-01: B1 done. Behaviour built at save v5 first: golden hash, the 8 h offline results of the new v5 fixtures and both 20-seed bot runs were unchanged; then v6 (golden hash moved because `version` is in the state; bot output and offline results still the same). Rotating one end sends that end's items to stock. Dev layout `?layout=burrowDemo`; no way to build one before B2.
- 2027-01-01: B2 done. Key 0 picks the Burrow; a slanted drag is brought into line along its longer axis; an unpaired end shows a warning badge at once and an alert after 10 s. In the built app at 375 px, synthetic touch events: drag in Fit and Large, tap for a single mouth, two fingers move the Large view and place nothing; pairing line, Tunnel row and the alert seen; no sideways scroll at 375 or 320 px. Reduced motion was not checked in the browser (the burrow ribs use the same frozen clock as belt ribs), nor was a real phone.
- 2027-01-01: B3 done: `GAME_DESIGN.md`, `UI_DESIGN.md` 6d (Q1-Q5 and the Burrow), help dialog, `HANDOFF.md`. `CLAUDE.md` is not edited yet: the implementing agent may not change it on a relayed approval; the Burrow pair still has to be added to its non-creature tile list.
- 2027-01-01: `CLAUDE.md` tile list updated. Alert rows made taller so two-line reasons show.

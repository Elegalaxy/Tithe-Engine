# Tithe Engine: UI / Art Direction ("Living Machine")

Chosen by the user on 2026-12-05. Replaces the Kitchen Line look copied in Step 17. Spec written by the planner agent; implemented in plan Steps 18b-1 and 18b-2, adopted by Steps 19-22. Contrast figures were computed with the WCAG 2.x formula (the contrast test in 18b-1 re-checks them).

## 0. Principles

1. **The world is warm and organic.** Bone text, chitin panels with uneven corner radii, brass hardware (rivets, collars, plates), belts drawn as tendons, glow means life.
2. **The Assessors are cold and geometric.** Pale gold on near-black, hairline rules, all-small-caps, square corners, no easing, no glow. Everything they own (shield, tribute, the Cut, lockdown, the altar tile, the seal item, the end screen) uses the ledger style.
3. **Meaning is never carried by colour alone.** Every state has a shape, pattern, icon or word too.
4. **Everything is drawn in code.** No image files, no new dependencies, no font downloads. One set of SVG path strings serves HTML icons and the canvas (`Path2D`).

## 1. Design tokens (replace the `:root` block in `src/ui/styles.css`)

In 18b-1 keep the old token names as aliases (last block) so `draw.ts`'s `readPalette` keeps working; 18b-2 removes them.

```css
/* ---- Shared (planet-independent) ---- */
:root {
  color-scheme: dark;
  --text: #efe6d8;  --text-muted: #b8ab98;  --text-faint: #a39582; /* faint: never on surface-3 */
  --good: #7fd98f;  --bad: #ff6f86;  --warn: #f0c24f;  --info: #86c8f2;
  --essence: #d6a2ff;  --focus: #ffd9a0;
  --brass-hi: #e8c877;  --brass: #c9a24a;  --brass-lo: #8a6a2e;
  --item-coal: #2b2422;  --item-coal-rim: #d9cbb3;
  --item-ore: #dc8a52;   --item-spores: #c3e586;
  --item-ingot: #d4bf8e; --item-cloth: #ece2cc;
  --item-fuel: #f2a63c;  --item-seal: var(--ledger-ink);
  --item-outline: #0a0706;
  /* Assessors' ledger (never changes per planet) */
  --ledger-bg: #0a0a0c;  --ledger-bg-2: #141416;
  --ledger-ink: #e8d9a8; --ledger-ink-muted: #a89a70;
  --ledger-rule: #6b5f3e; --ledger-alert: #ff8a7a;
  --ledger-inv-muted: #4a4128;
  --shield: var(--ledger-ink);
  --planet-ember: #ff8f40; --planet-mire: #b5e655;
  /* Fonts: system stacks only */
  --font-body: 'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, Roboto, sans-serif;
  --font-display: 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif;
  --font-ledger: Bahnschrift, 'DIN Alternate', 'DIN Condensed', 'Avenir Next', Futura, 'Century Gothic', ui-sans-serif, sans-serif;
  --font-mono: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  --fs-xs: 0.75rem; --fs-sm: 0.8125rem; --fs-md: 0.875rem; --fs-base: 1rem;
  --fs-lg: 1.25rem; --fs-xl: 1.5rem; --fs-2xl: 2rem;
  --sp-1: 4px; --sp-2: 8px; --sp-3: 12px; --sp-4: 16px; --sp-5: 24px; --sp-6: 32px;
  --r-chitin: 14px 4px 14px 4px; --r-btn: 10px 3px 10px 3px; --r-sm: 6px; --r-ledger: 0;
  --shadow-plate: inset 0 1px 0 rgb(255 240 220 / 0.05), 0 6px 18px rgb(0 0 0 / 0.45);
  --shadow-press: inset 0 2px 4px rgb(0 0 0 / 0.5);
  --dur-fast: 120ms; --dur-med: 220ms; --dur-slow: 480ms; --dur-breathe: 2400ms;
  --ease-organic: cubic-bezier(0.3, 0.7, 0.2, 1);
  --ease-ledger: steps(1, end);
}
/* ---- Per-planet themes: set data-planet on .app ---- */
:root, [data-planet='ember'] {
  --surface-0: #120d0b; --surface-1: #1c1512; --surface-2: #2a201b; --surface-3: #372a23;
  --border: #3a2b23; --border-strong: var(--brass-lo);
  --accent: #ff8f40; --accent-ink: #1a0e06; --glow: #ff9a4d;
  --floor-a: #17110e; --floor-b: #1b1411; --floor-line: #3a2a22; --floor-crack: #ff8f40;
  --belt-sheath: #4a2e24; --belt-edge: #a8654a; --belt-rib: #6b4232;
  --creature-body: #0d0807; --creature-rim: #ffb067;
}
[data-planet='mire'] {
  --surface-0: #081214; --surface-1: #0e1d21; --surface-2: #162c31; --surface-3: #1f3a40;
  --border: #1f3a40; --border-strong: #5f8a7e;
  --accent: #b5e655; --accent-ink: #0b1404; --glow: #a8f070;
  --floor-a: #0b1719; --floor-b: #0d1b1e; --floor-line: #1f3a40; --floor-crack: #b5e655;
  --belt-sheath: #1f4a47; --belt-edge: #4f9c90; --belt-rib: #2d6560;
  --creature-body: #050c0d; --creature-rim: #c9f59a;
}
/* Rime (planet 3): cold violet-grey, pale periwinkle accent; --planet-rime: #bdb2ff in :root */
[data-planet='rime'] {
  --surface-0: #100f16; --surface-1: #191722; --surface-2: #252233; --surface-3: #322e43;
  --border: #322e43; --border-strong: #7f77a8;
  --accent: #bdb2ff; --accent-ink: #120d2a; --glow: #b7aaff;
  --floor-a: #191822; --floor-b: #1d1b27; --floor-line: #38344a; --floor-crack: #d9d5f0;
  --belt-sheath: #383259; --belt-edge: #8d84c2; --belt-rib: #554d80;
  --creature-body: #08070d; --creature-rim: #d6cfff;
}
/* 18b-1 compatibility aliases (18b-2 deletes them) */
:root { --surface: var(--surface-0); --surface-raised: var(--surface-1); --money: var(--brass-hi); }
@media (prefers-reduced-motion: reduce) {
  :root { --dur-fast: 0ms; --dur-med: 0ms; --dur-slow: 0ms; --dur-breathe: 0ms; }
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
```

Use rules: `.num` (tabular-nums) on every number; `--text-faint` never on `--surface-3`; accent fills always carry `--accent-ink` text. Canvas reads `matchMedia('(prefers-reduced-motion: reduce)')` (and its `change` event): belt ribs, glow breathing, wing/segment animation, selection breathing and the dispenser droplet freeze; item movement still runs (it shows game state); hunger stays readable because it never depends on animation.

### Contrast (computed; text needs 4.5, UI/large text 3.0)

| Pair | Ember (s0 / s1 / s2) | Mire (s0 / s1 / s2) |
| --- | --- | --- |
| `--text` | 15.61 / 14.57 / 12.86 | 15.34 / 13.96 / 11.80 |
| `--text-muted` | 8.56 / 7.99 / 7.05 | 8.42 / 7.66 / 6.48 |
| `--text-faint` | 6.60 / 6.16 / 5.43 | 6.49 / 5.90 / 4.99 |
| `--good` | 11.23 / 10.49 / 9.25 | 11.04 / 10.05 / 8.50 |
| `--bad` | 7.23 / 6.75 / 5.96 | 7.11 / 6.47 / 5.47 |
| `--warn` | 11.52 / 10.76 / 9.49 | 11.32 / 10.30 / 8.71 |
| `--info` | 10.62 / 9.92 / 8.75 | 10.44 / 9.50 / 8.03 |
| `--accent` on s1 | 7.94 | 11.85 |
| `--border-strong` on s1 / s2 (3:1) | 3.59 / 3.17 | 4.46 / 3.77 |
| `--accent-ink` on `--accent` | 8.34 | 12.92 |

On `--surface-3`: faint text is 4.73 (Ember) / **4.13 (Mire, fails; hence the rule)**. Ledger: ink on bg 14.06 / on bg-2 13.07; ink-muted 7.08 / 6.59; alert 8.64; rule (UI) 3.14; inverted panel 14.06, `--ledger-inv-muted` on it 7.18. Canvas: `--belt-edge` vs floor 4.12 (Ember) / 5.64 (Mire); items vs belt sheath all >= 3:1; stall hatch `--bad` vs sheath 4.61 / 3.70.

## 2. Layout

`<main className="app" data-planet={active}>`; `.app` background `--surface-0` plus a faint accent vignette.

```
>=1200
+ top bar: [wordmark] [planet tabs] [clock] [stock chips ....] [speed seg] +
+--------------------+--------- grid (canvas) ---------+---- side 340px -----+
| Inspector (if any) |                                 | LEDGER STRIP (sticky)|
|                    |                                 | Build|Pen|Ship|Stock |
+--------------------+---------------------------------+----------------------+
```

- **Top bar** (one row at >= 1200): wordmark in `--font-display` 1.25rem with a brass rivet; planet tabs inline; clock; stock as compact chips (icon, `.num` quantity, item name as visually hidden text and `title`); speed control right. Every chip stays visible: the strip wraps, and from 1200 to 1599 it takes its own row.
- **Side column** 340px, flex column, gap `--sp-3`. The ledger strip is `position: sticky; top: 0`, fixed height 120px so stage changes never shift layout.
- **Inspector:** a nonmodal building panel with its own heading and Close button; absent without a valid selection. The board comes first in keyboard order. Selecting a building to inspect focuses its title; Close or Escape from the panel returns focus to the grid. The rigging shortcut selects its target without moving focus into the Inspector.
- **768–1199:** the Inspector takes the top of the side column (at most 65% of its height, scrollable body) with the ledger (as its 56px compact bar, tap expands) and tabs below it, so the board keeps its full size. Stock chips wrap to a second top-bar row. The side column narrows to 300px below 1024.
- **< 768:** one column. Top bar: wordmark and speed (full width at 375). Stock chips wrap. Ledger becomes a 56px sticky compact bar (stamp icon, stamp word, shield value, tribute count; tap expands). The Inspector sits directly after the canvas and before the side tabs; newly inspected buildings scroll into view below the ledger. Every control >= 44px tall.

### Ledger strip (`ShieldLedger.tsx`, ledger style)

Row 1: small caps "THE ASSESSORS · ACCOUNT OF EMBER". Row 2: shield value (large, tabular) and meter. Row 3: stamp line (icon + words) and tribute `12 / 25 seals`. Stage derived by pure `src/ui/ledger.ts` from `state` and `defs.tuning.shield` (`warnAtPoints`, `cutBelowPoints`, `lockdownEndsAtPoints`) and `SHIELD_UNITS_PER_POINT`; no inline numbers.

| Stage | Condition | Frame (pattern) | Stamp icon + words | Meter |
| --- | --- | --- | --- | --- |
| grace | `!flags.landedOnMire` | single hairline | hourglass, "GRACE - NO LEVY UNTIL MIRE IS REACHED" | plain |
| standing | >= 50 | single hairline | hollow diamond, "IN GOOD STANDING" | plain |
| notice | < 50 | double rule on top edge | half-filled diamond, "NOTICE OF ARREARS" | plain, 50-mark emphasised |
| levy | < 25 | double rule all sides + corner brackets | blade, "LEVY IN FORCE" (+ "next levy m:ss" in Step 20) | fill below 25 hatched |
| lockdown | `shield.lockdown` | inverted panel (ink field, bg-coloured ink), 45-degree hatched 4px border | barred grid, "LOCKDOWN - ALL OUTPUT HALVED UNTIL 10" | hatched, 10-mark emphasised |

In lockdown the canvas frame (`.grid-wrap.is-lockdown`) gets the same hatched border. `--ledger-alert` text only from levy onward; icon, words and pattern carry meaning regardless.

## 3. Canvas drawing language (18b-2)

**Architecture.** Shared paths in `src/ui/art/shapes.ts` (24-unit box); canvas builds cached `Path2D`s and draws with `translate/scale(tile/24)`. No emoji anywhere (delete `EMOJI_FONT`, `glyph()`, `ITEM_GLYPH`, `BUILDING_GLYPH`). Per-planet palettes are read once from two hidden probes (`<span className="palette-probe" data-planet="ember" hidden/>`) into `palettes: Record<PlanetId, Palette>`. `drawScene(ctx, planet, creatures, items, tile, palette, t, reducedMotion)`. Pure helpers in `src/ui/canvas/visual.ts` (unit-tested): `feedSegments(feed, defs)` = `ceil(feed / FEED_UNITS_PER_ITEM)` clamped 0..4; `hungerVisual(state)`; `beltPhase(t, speed, stalled)`; `structureSignature`.

**Layers / performance.** (1) Static offscreen per planet: floor + deposits, key `planet|tile|dpr`. (2) Structure offscreen per planet: belt tubes without ribs, harness rigs (rail, spouts, notches; clamps are per frame), node bulbs, depot tiles; rebuilt only when a signature of `kind,x,y,dir,tier,creatureId,filterItem,item,side2` changes. (3) Per frame: ribs, stall overlays, creature glow and silhouettes, harness clamps, feed rings, badges, items, overlay. (4) Glow via a pre-rendered radial-gradient sprite per planet and tile size (`drawImage` with `globalAlpha`), never `shadowBlur`.

**Floor and deposits.** Ember: basalt plates, deterministic lightness jitter (+-3%) from an x,y hash, about 1 in 3 tiles with a short crack, about 1 in 9 with a static ember fleck. Mire: wet loam, radial gradient per tile, 3-5 spore specks, about 1 in 7 faint ripple. Deposits get brass corner brackets plus a small item icon bottom-right (not colour-only): coal seam = three diagonal strata with an ember top edge; ore vein = 3px zigzag with a bone highlight; spore bed = 5-7 mushroom caps with a soft glow.

**Belts (tendon/conduit).** Tube 0.56 tile wide, square-ended; gradient across the width (sheath at edges, 15% toward edge colour in the centre); 1.5px `--belt-edge` stroke carries the 3:1. Corners use radial gradients. A belt curves when it is fed only from its left or right, including from a splitter side, filter left, merger front, harness spout or dispenser, not only from another belt. A belt drag that starts on a node leaves through an output port, and the first belt faces out of that port. 3 chevron ribs per tile in `--belt-rib` (direction visible when frozen); ribs move with the flow, freeze when paused, stalled or reduced motion. Brass clamp band where belts meet a port. **Stalled:** ribs freeze, tube pinches to 0.4 width at the front, 45-degree `--bad` hatch at 45% alpha, "knot" icon top-right.

**Nodes ("ganglia").** Bulb r 0.30 with a brass collar ring (r 0.34, 2px) and tube stubs to each port. Splitter: Y crease, 1 in / 2 out. Merger: inverted-Y, 3 in / 1 out. Filter: 3-line iris valve, filtered item icon on its side port (dash if unset).

**Depot tiles.** Intake ("maw"): dark circle, 6 brass teeth inward, brass ring, stubs back/left/right. Dispenser ("gland"): bulb with a forward nozzle; droplet travels the nozzle about every 1.2 s; chosen item icon in the bulb. Altar (Ember only): Assessor tech, deliberately alien: square frame with `--ledger-rule` double lines, pale-gold diamond inside, no curves, no glow.

**Harness rig (2026-12-07, replaces the brass plate; user decision: the creature is the main shape, the harness grips it).** No plate: the floor (and the deposit under a harvester) shows through. One shared rig for every species: an open brass rail (rounded square at +-0.40, radius 0.12) with 4 corner rivets; an output spout at the front (trapezoid 0.34 wide from just inside the rail to 0.22 at the tile edge, dark mouth line), always shown; inward-pointing input notches at the middle of the back, left and right rails, always shown. Four brass clamps (two per side, at y -0.12 and +0.16) hinge on the rail and hook inward over the creature's flanks; they are drawn per frame **on top of** the creature so it reads as caught, not boxed. Empty harness: the bare rig with the clamps swung open, plus the "empty" badge. Tier 2 (half-machine): inner second rail, 4 extra mid-rail rivets, brass pipes along both side rails curving into the spout; with `side2` the right notch becomes a second spout.

**Creatures.** Tile-unit coordinates, centred, facing -y (towards the output spout), rotated by `dir`, scaled 0.95. Fill `--creature-body`, a 1.5px `--creature-rim` outline all round at 45% alpha (so the body reads on the bare floor), plus 1px `--creature-rim` on the top-left edges at 40% alpha; glow sprite behind.

| Species | Primitives | Working animation |
| --- | --- | --- |
| Mole | body ellipse rx .26 ry .30 at (0,.04); head circle r .14 at (0,-.24); bone snout triangle to (0,-.42); two claw fans of 3 strokes at (+-.22,-.18) | claws alternate +-12 degrees |
| Beetle | carapace ellipse rx .24 ry .30; seam (0,-.28) to (0,.30); head half-disc r .12; 2 mandible arcs; 6 legs; furnace vent r .06 at (0,.20) in `--glow` | vent pulses alpha .6 to 1 |
| Grub | 4 circles r .15/.14/.12/.10 at y .20/.06/-.08/-.20; two bone dots on the head | segments bob sin(t+i) x .02 |
| Moth | forewings 2 ellipses rx .26 ry .14 at (+-.17,-.05) rotated +-35; hindwings rx .16 ry .10 at (+-.12,.14); body rx .06 ry .24; feathered antennae; eye-spots in `--glow` | wings scaleX 1 to .85 |

**Hunger states (readable without colour).**

| State | Glow | Body | Animation | Feed ring | Badge |
| --- | --- | --- | --- | --- | --- |
| Well-fed | alpha .55, r .55 tile, breathes +-3% over 2.4 s | filled | full rate | 4 arcs, 3-4 filled | none |
| Hungry | alpha .20, r .40, slow irregular dim | filled | half rate | 1-2 filled | empty-bowl icon, `--warn` ring |
| Dormant | none | **hollow** (1.5px `--text-faint` stroke), curled (scale .85, rotate 20 degrees) | none | 0 filled, dashed | moon icon, `--warn` ring |

Feed ring: 4 arc segments with 10-degree gaps, r 0.46 tile, 2.5px; filled in `--glow`, empty in `--floor-line` at 60%. Status badges (top-right circle, `--surface-0` fill, 2px status ring, icon): blocked = knot / `--bad`; dormant = moon / `--warn`; noRecipe = question / `--warn`; empty = empty-cradle / `--text-muted`; `ok` and `idle` draw none.

**Items** (radius 0.18 tile, 1.5px `--item-outline`): coal = irregular pentagon lump with a rim arc; ore = hexagon with 2 facet lines; spores = cluster of 3 circles; ingot = trapezoid bar with a gradient; cloth = rounded square with 2 weave lines; fuel = teardrop; seal = diamond with inner hairline diamond in ledger ink; unknown = square with "?".

**Overlays.** Hover: 1px `--text-muted` outline, plus a bone-tag pill that names the building, its recipe or setting, facing, and the same Why line the Inspector shows when it is stuck. Selection: four brass L-corner brackets (3px) plus a 1.5px `--focus` inner outline (breathing +-1px, static under reduced motion). Ghost placeable: alpha .6, solid `--good` outline, check icon. Ghost rejected: alpha .35, dashed `--bad` outline, cross icon. A splitter, filter or harness ghost also draws a brass triangle on each port: pointing in for an input, out for an output. Label pill shaped like a bone tag with a leading check or cross. Keyboard cursor unchanged.

## 4. Component styling rules

- **Panels (chitin):** `.panel` = `--surface-1`, 1px `--border`, `--r-chitin`, `--shadow-plate`, padding `--sp-3 --sp-4`. `.panel-title`: `--font-body` `--fs-sm`, weight 650, sentence case (uppercase is the ledger's), `--text-muted`, `::before` two brass rivets.
- **Buttons** (all >= 44px, `--r-btn`, transition `--dur-fast` / `--ease-organic`): primary `.btn-primary` (one per section; `--accent` bg, `--accent-ink` text; hover lifts + 3px accent halo; active translateY(1px)); secondary `.btn` (`--surface-2`, `--border-strong`; hover `--surface-3`; active `--shadow-press`); destructive `.btn-danger` (`--bad` text/icon; two-step inline confirm: first press relabels "Confirm retire?" for 4 s); pressed/tool `[aria-pressed=true]` = inset accent ring + 4px left accent bar; focus-visible `outline: 2px solid var(--focus); outline-offset: 2px`; disabled (`:disabled`, `[aria-disabled=true]`) = dashed border, muted text, `cursor: not-allowed`, always with the visible reason line (`.pal-reason` keeps reserved height, warning icon). Ledger buttons `.btn-ledger`: transparent, 1px `--ledger-ink` border, radius 0, `--font-ledger`, all-small-caps, letter-spacing .08em; hover inverts with no transition.
- **Key-value rows** `.kv`/`.kv-row`: `dt` muted `--fs-sm`; `dd` `--text` weight 600 right-aligned `.num`; groups separated by space, not dividers.
- **Status chip** `.chip`: 24px, pill, `--surface-2`, 1px status-colour border, icon + word ("Blocked", "Dormant", "Working"). Replaces colour-only `.status-*` spans.
- **Creature card (Step 19):** 36px glow disc with species icon (dim/hollow by hunger, same rule as canvas), name in `--font-display`, `#id` faint, hunger chip; 3-column trait grid (Speed, Yield, Appetite with sub-label "lower is better"), each a `.num` value plus 10 pips; feed meter.
- **Building Inspector:** header (building icon and name, Close), status chip and KV rows, why-row (3px `--warn` bar + icon), config fields, action row (secondary Rotate, destructive Remove).
- **Meters:** feed = 4 segments, 2px gaps, 10px tall, track `--surface-0` with `--border-strong`, fill `--glow` (hungry `--warn`; dormant dashed border + moon icon), label "3 / 4 - Well-fed" with icon, width eases `--dur-med`. Shield (ledger) = 6px, square ends, track `--ledger-bg-2`, 1px `--ledger-rule`, fill `--shield`, ticks at 50/25/10 labelled in small caps, hatched below the cut line, no transition. Progress (egg, trap, ship) = 4px rounded `--accent` fill with time left as `.num`.
- **Tabs:** planet tabs show a 12px planet disc (`--planet-ember` flame / `--planet-mire` spore cluster; fixed colours since a tab shows its own planet), name, note. Selected = `--surface-1` + 3px `--accent` bottom bar + weight 650. Locked = dashed border, lock icon, "Ship has not landed". Side tabs (Step 19) same pattern at 44px.
- **Toasts:** `Toast` gets `voice: 'game' | 'ledger'` and tone `'good'`; `showToast(text, tone, voice = 'game')`. Game voice: chitin plate, 3px left bar in tone colour, tone icon. Ledger voice: `--ledger-bg`, `--ledger-ink`, hairline double rules top and bottom, square corners, small-caps header "ASSESSORS' NOTICE", shown 6 s instead of 3.2 s. Fixed position (no layout shift), existing `aria-live`. Only one toast at a time; newest replaces. Limit the "Placed X" toast (noisy when laying belts).
- **Modals** (Steps 21-22): native `<dialog>` + `showModal()`, backdrop `rgb(0 0 0 / .6)`, max-width 520px, full-width bottom sheet at 375 px. WelcomeBack = game style; EndScreen = ledger style (receipt with hairline rules, small caps, milestone KV rows, primary `.btn-ledger` "Keep building").
- **States:** empty = muted icon + one sentence naming the next action; loading = skeleton at final height ("Restoring the line..."); error = panel with `--bad` bar, icon, plain sentence, one action; overflow = ellipsis + `title`, `compact(n)` for >= 10,000 ("12.3k") with `min-width` in `ch`, lists > 8 rows scroll inside the panel with a bottom fade mask.
- **Icons** (`src/ui/art/shapes.ts` + `src/ui/Icon.tsx`, `<Icon name size title?>`, 24-unit viewBox, `currentColor`): items (coal, ore, spores, ingot, cloth, fuel, seal); buildings (belt, splitter, merger, filter, intake, dispenser, altar, harness); species (mole, beetle, grub, moth); status (ok, blocked/knot, dormant/moon, noRecipe/question, empty/empty-cradle, hungry/empty-bowl, wellFed/drop); actions (undo, redo, rotate, remove, pause, play, lock, close, plus, minus, topUp, rig, unrig, retire, breed, trap, egg); systems (ship, shield, essence, tribute, clock, warning, info); ledger (grace/hourglass, standing, notice, levy/blade, lockdown/barred grid); planets (planetEmber flame, planetMire spore cluster).

## 5. Copy and tone

- **Game voice** (panels, toasts about your line): warm, plain, terse, second person, verb first. Creatures are beings ("fed", "asleep (dormant)", "rigged"). No exclamation marks; numbers in structured parts, not buried in sentences.
- **Assessors' voice** (ledger, the Cut, warnings, lockdown, end screen): formal, impersonal, passive, never "you" (they say "the holding Ember"), no contractions, no "please". Terms: account, arrears, levy, remitted, standing. Exact figures. Small-caps headers.

Strings (build in `src/ui/copy.ts`; Step 20 wires them to events):
1. Game, tier progress: "Seal offered. 12 of 25 toward the first tithe."
2. Ledger, warning at 50: "NOTICE OF ARREARS. The shield over Ember stands at 50. Remittance is expected."
3. Ledger, warning at 25: "FINAL NOTICE. At 25, a levy will be taken from the stores of Ember."
4. Ledger, the Cut: "LEVY TAKEN. 7 ore removed from the stores of Ember. Next levy in 5:00."
5. Ledger, lockdown on: "LOCKDOWN. Shield exhausted. All output of the holding is halved until the account reaches 10."
6. Ledger, lockdown lifted: "LOCKDOWN LIFTED. Account at 10. Output restored."
7. Ledger, tier complete: "FIRST TITHE RECEIVED IN FULL. 25 seals remitted. Harness tier 2 is permitted. Two pen slots granted per world."
8. Game, landing: "The ship has reached Mire. Spore beds are open for harnesses."

## 6. Rollout (see plan Steps 18b-1 and 18b-2)

Steps 19-22 adopt it: **19** CreatureCard, PenPanel, BreedPicker and TrapRow use `.panel`, `.chip`, meter classes and species `<Icon>`s; Retire uses the two-step confirm. **20** ShieldBar extends `ShieldLedger` (cut countdown, drain per minute); event toasts use `copy.ts` with `voice: 'ledger'` for shield, cut, lockdown and tier events; StockPanel and ShipPanel use KV rows, `compact()` and the progress meter. **21** WelcomeBack is a game-voice `<dialog>`; corrupt-save notice uses the error state. **22** EndScreen is a ledger-voice `<dialog>`; the contrast test already exists, so Step 22 only adds new pairs.

## 6b. Tribute tier 2 (Censer)

**Items.** Both follow the section 3 item rules (shared SVG path in `art/shapes.ts`, canvas drawing, 1.5px `--item-outline`).

| Item | Shape | Colour | Contrast |
| --- | --- | --- | --- |
| Resin | faceted nugget, three facet edges meeting inside | `--item-resin: #8fd6c4` | 3:1 against both belt sheaths (`tests/contrast.test.ts`) |
| Censer | small cap on a diamond body with three vents; Assessor goods, so ledger style | `--ledger-ink` | same pairs as the seal |

Tier-2 goods are hidden from stock rows, top-bar chips, dispenser and filter selects and the manifest until the tier unlocks them (`src/ui/knownItems.ts`).

**Recipe row (Inspector).** Under the recipe select: each input as icon + tabular count, a belt arrow, then the output (`.recipe-io`, wraps when narrow). Names are read out and shown on hover. Buffer pips are capped at 12 segments filled in proportion; the exact `n / max` stays beside them.

**Receipt (`EndOverlay.tsx`, ledger style).** One dialog per tier, covering tier `receiptSeen + 1`; two tiers finished together give two receipts in order. Goods remitted and each reward are key-value rows (tier 2: Ship hold 60, Ground on each world 12 × 12), then shield, creatures, ship trips, best traits and milestone times. The game pauses while it is open. Primary action: "Keep building".

**Correspondence (Stock panel, account card).** The Assessors' five hint lines (`src/content/assessors.ts`). A new line arrives as a ledger toast; received lines are kept in a collapsible "Correspondence (n)" block: a native `<details>` in ledger style, hairline rule between lines, hidden until the first line.

**Board.** The grid grows to 12 × 12 at tier 2; the wrapper takes `--grid-ratio` from the planet size so phones keep square tiles.

## 6c. Rime (planet 3)

**Theme.** Cold violet-grey surfaces with a pale periwinkle accent (`[data-planet='rime']`), kept apart from `--info` blue and Mire green. `tests/contrast.test.ts` checks all three planets.

**Floor and deposit.** A pale cracked salt pan: faint crust per tile, cracks that join across tiles, two grit specks. Salt deposits are a clump of cubic crystals.

**Items.**

| Item | Shape | Colour |
| --- | --- | --- |
| Salt | three cubes, one on two | `--item-salt: #eef3fa` |
| Shroud | folded cloth with a knot | `--item-shroud: #b9a9cf` |
| Reliquary | casket with a pitched lid and diamond window, Assessor goods | `--ledger-ink` |

**Species.** Snail (long foot, coiled shell, two swaying eye stalks); spider (abdomen, head, eight stepping legs, fangs, glow diamond). Icons `snail`, `spider`, `planetRime` (hexagon ring).

**Tabs.** A third planet tab once charted; below 768px the tab row becomes three columns. Dev: `?planet=rime`.

**Route control (Ship panel).** A Route section appears once Rime is charted, between the ship panel and the manifests: a two-option radio group (short route, loop), each with key-value rows Stops, Fuel per round and Flight time per round. Disabled until the ship is repaired, with the reason shown. A fixed hint says everything unloads at every stop and Rime sends on only what its manifest lists. One manifest editor per known planet, headed "Load at X for Y" with Y taken from the chosen route.

**Harness tier 3 (Inspector and canvas).** The tier row shows "Harness tier" with the output multiplier, a "Feed tube" row ("Draws <diet> from stock") and the second-output switch. The upgrade button reads "Upgrade to tier 3" with its cost as the sub-line, appears only once tribute tier 3 is complete, and shows why it is disabled. On the board a tier 3 rig adds a feed tube to the tier 2 rig.

**Reliquary chapter (tutorial).** Chapter 7, shown once tier 2 is complete: route, land on Rime, rig a snail, wrap a shroud, ship it home, enshrine, offer. The offer step uses the ledger voice. The Mire manifest warns when the loop would reach Rime with no creatures and no snail bait. Milestone labels: Landed on Rime, First shroud, First reliquary, Third tithe received.

## 6d. Factorio-inspired quality features (2027-01-01)

Borrowed ideas only; names and art are Tithe Engine's own. Plan: `doc/plans/2027-01-01-factorio-qol.md`.

**Build another (`Q`, or the Inspector button).** Takes the tool and facing of the building under the cursor, else of the selected one. Settings (recipe, filter item) are not copied, and the button says so. On an empty tile it leaves the tool; an unaffordable kind toasts the palette reason. It never toggles a tool off. An exit of a Burrow picks the Burrow tool.

**Item marks (`M`, or the On/Off toggle beside Large tiles; on by default, a UI pref).** A disc bottom-right on a tile (radius `max(7, 0.2 tile)`): a harvester shows its deposit item, a processor its recipe output, a filter its item, an Intake its limit as a number. Dispensers and traps already draw their item. Drawn after belt items. The badge stays top-right and the held count bottom-left.

**Turn.** A third button in the same row rotates the ghost while a build tool is picked (the touch equivalent of `R`) and shows its facing; without a tool it stays, disabled, reading "No tool". The three buttons stack the label over the state so they fit at 320 px.

**Problems and alerts.** A harness waiting for inputs gets the clock badge with a `--warn` ring. One fixed 44px "Alerts" button with a count sits in the side column and expands to rows grouped by planet (name, tile, reason); a row jumps to the building and opens the Inspector; past 8 rows the list scrolls. Unlocked planet tabs keep a second line for a warning icon and count, so they never change size. Nothing is toasted or announced. A problem shows after 10 s of game time and clears after 3 s.

**Mute.** Each row has its own "Mute" button beside the jump button. It hides that building's current kind of problem from the Alerts count and the planet tabs (another kind on the same building still alerts, and the mute stays if the problem clears and returns); the grid badge stays. Muted ones are listed under "Muted (n)" with "Unmute". Kept in the UI prefs, not the save: dropped when the building goes, cleared on a new game or import, and left untouched by dev addresses.

**Made and used (Stock tab).** A two-way switch, "Stock" and "Made and used". The table has made and used per minute over the last 10 minutes (a dash until there is a minute of history) and "Waiting", the harnesses starved of that item. The caption says what is counted; items belted straight between harnesses are not.

**Burrow (key `0`, one palette entry).**

- **Building:** drag from the mouth to the exit (one undo entry); a slanted drag is brought into line along its longer axis. A tap or Enter places one end, the exit when the tile is ahead of a mouth that has none, else a mouth. The cursor label says which ("Mouth · Free", "Exit · Free") or why not. In the Large view one finger drags it and two move the view, as for belts.
- **Shapes (not colour only):** half a belt tube that goes underground. The mouth is a round arch over the front half; the exit a flat-sided mound over the back half; each has a dark opening toward its tube. Ribs run on the visible half and freeze with belt ribs.
- **Offered by a belt drag:** a run of 1 to `burrowMaxHidden` blocked tiles (a building, a belt piece facing another way, a deposit) on a straight part of the L-path, with a free path tile on both sides, becomes a mouth and an exit. A belt piece already facing the drag's way is left as before; so are a gap that is too long, at the corner or at an end of the drag, and any case that would change an existing end's partner. Two obstacles with one free tile between share one tunnel when it is short enough, else only the first is hopped. The preview shows the ends and the dashed line, and the label adds "+ Burrow (2 tiles under)". One Undo removes the whole drag.
- **Items** show going into a mouth's back and out of an exit's front, never underground.
- **Pairing line:** a dashed `--brass-hi` line on a `--surface-0` underlay joins the pair when an end is hovered or selected, and while placing an exit or dragging. It does not animate.
- **Unpaired:** warning badge at once, a "Why" line, and a "Not paired" alert after 10 s. The Inspector has a "Tunnel" row: the other end and the hidden tile count, or "Not paired".

## 7. Risks and open points

1. Mire accent is yellow-green (`#b5e655`) so it is not confused with `--good` (`#7fd98f`).
2. Ember orange vs `--bad` pink-red stay apart only because `--bad` always comes with an icon or pattern; keep that strict.
3. `--shield` is ledger gold rather than the plan's cold blue, to keep the Assessors monochrome.
4. Bahnschrift exists only on Windows 10+; other systems fall back to DIN Alternate / Avenir Next; synthesized small caps are acceptable.
5. The ledger strip uses real state (`shield`, `tribute`) and shows "grace" until Step 12 sets `landedOnMire`.
6. Optional follow-ups: ember/spore particle drift, a ledger "snap" animation on stage change, a planet-following `theme-color`, runtime per-planet favicon.

# Zoom and pan on the phone grid

**Status: approved 2026-12-30.**

**Problem:** on a phone the whole grid is fitted to the screen, so a tile is 29 px at 375 px wide and 24 px at 320 px. That is below the 44 px touch target, and the badges on creatures are very small.

**Goal:** a player can switch to 44 px tiles, move around the grid, and still tap, place and drag belts without accidents.

**Not in scope:** sim, content, save format, new colours, pinch zoom, free zoom levels.

## Approach

Two views, **Fit** (today) and **Large** (44 px tiles), switched by one button on the grid. In Large, the grid frame scrolls; it already has `overflow: auto`. The button appears only when the fitted tile is under 44 px, so wide desktop screens do not change. The choice is kept in UI prefs, not in the save. Default: Fit.

One-finger drag:

| State | One finger | Two fingers |
|---|---|---|
| Large, no Belt tool | Moves the view (native scroll) | Moves the view |
| Large, Belt tool | Lays belts; the view scrolls when the finger nears an edge | Moves the view and cancels the drag |
| Fit | As today | As today |

## Steps

| Step | Work | Status |
|---|---|---|
| Z1 | **Touch taps act on release.** Today `onPointerDown` places or selects at once, so a swipe would build something. For touch and pen only, act on `pointerup` if the finger moved less than 10 px; `pointercancel` (the browser started scrolling) does nothing. Mouse unchanged. The tap rule is a pure helper with tests. Check that the tile label after a tap still shows. | done |
| Z2 | **Large view.** `ZOOM_TILE = 44` in `draw.ts`; the frame loop uses it instead of `fitTile` when Large. Toggle button (44 x 44, text label, `aria-pressed`) that does not move the canvas. `touch-action: pan-x pan-y` in Large without the Belt tool, `none` otherwise. Pref with a test. | done |
| Z3 | **Belt tool in Large.** Second finger cancels the drag and moves the view. Edge auto-scroll during a drag (scroll amount is a pure helper with tests). | done |
| Z4 | **Keep the target in view.** Scroll to the keyboard cursor when it moves, to the selected tile when the Inspector opens, and to the trap when "Show" is pressed. Switching views keeps the selected tile, or else the middle of the view, on screen. | done |
| Z5 | **Checks.** Typecheck, tests, lint, build. Browser at 320 and 375 px on a 12 x 12 grid: no horizontal page overflow, correct tile under a tap after scrolling, desktop unchanged. Update `doc/ARCHITECTURE.md` if it describes grid input. | done |

One commit and push per step.

## Risks

- The browser pane sends mouse events, so touch is checked with synthetic pointer events. Native swipe scrolling and two-finger movement need a real phone.
- In Large on a phone, a swipe that starts on the grid moves the grid first and the page only at the grid's edge.

## Progress

- 2026-12-30: plan written.
- 2026-12-30: approved. Z1 done: touch and pen taps act on release (`src/ui/canvas/view.ts`); a long press no longer also taps.
- 2026-12-30: Z2 done: Large view and toggle. The button is under the grid on phones and at the top of the side column from 768 px, so it never moves the canvas.
- 2026-12-30: Z3 done: two-finger move and edge auto-scroll with the Belt tool. Auto-scroll starts only once the finger has moved 10 px, so a tap near an edge stays one belt.
- 2026-12-30: Z4 done: the frame follows the keyboard cursor, the selected or shown building, and keeps the same spot across a tile size change.
- 2026-12-30: Z5 done: typecheck, tests, lint and build pass. Browser at 320 and 375 px on 12 x 12 with synthetic touch events: no page overflow, the right tile under a tap after scrolling, desktop size and mouse input as before. No `doc/ARCHITECTURE.md` exists. Native swipe and two-finger movement still need a real phone.

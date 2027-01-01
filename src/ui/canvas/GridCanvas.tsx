// The grid canvas. React renders only the container and the <canvas>; everything else is
// imperative: each animation frame reads store.getState(), eases item positions and
// redraws, so ticks never trigger React renders. The tile size is derived from the
// container size (ResizeObserver) and applied in the frame, so a resize cannot make
// items jump (item positions are in tile units). Step 18 adds pointer input (hover cursor,
// click to place or select, drag to lay belts, right-click to remove) and the overlay.
// A touch tap with no tool keeps the cursor for TAP_NOTE_MS, so the tile-name label
// stays readable after the finger lifts (touch has no hover). Touch and pen place or select on
// release, not on press (view.ts), so a swipe does nothing; the mouse acts on press. When the
// fitted tile is under ZOOM_TILE the player may switch to large tiles; the frame then scrolls.
// There, with the Belt or Burrow tool, one finger drags (the view follows near an edge) and a second
// finger cancels the drag and moves the view. The frame also scrolls to keep the keyboard
// cursor, a newly selected building and, across a tile size change, the same spot in view.

import { useEffect, useMemo, useRef } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { beginDrag, endDrag, primaryAt, removeAt } from '../actions.ts'
import type { Ctx } from '../actions.ts'
import { debugLog } from '../debug.ts'
import type { GameStore } from '../store.ts'
import { useUi } from '../uiState.ts'
import type { UiStore } from '../uiState.ts'
import { drawOverlay, drawScene, fitTile, readPalettes, ZOOM_TILE } from './draw.ts'
import { computeOverlay, cursorAnnouncement, isDragTool, tileAt, tileInfo } from './input.ts'
import { createItemMotion } from './itemMotion.ts'
import { LayerCache } from './layers.ts'
import type { ItemMotion } from './itemMotion.ts'
import { centerDelta, edgeSpeed, gridTouchAction, middleTile, midpoint, pastSlop, revealDelta } from './view.ts'
import type { Spot } from './view.ts'
import type { Point } from '../../sim/grid.ts'
import type { Creature, PlanetId } from '../../sim/types.ts'

const TICK_MS = 100
const TAP_NOTE_MS = 3000

// Its text is read only when the cursor, tool or planet changes, never per tick, so a trap's
// countdown is not announced every second.
function CursorStatus({ store, ui }: { store: GameStore; ui: UiStore }) {
  const { cursor, cursorFromKeys, tool, dir, activePlanet } = useUi(ui)
  const text = useMemo(
    () => cursorAnnouncement(store.getState(), store.defs, { ...ui.get(), cursor, cursorFromKeys, tool, dir, activePlanet }),
    [store, ui, cursor, cursorFromKeys, tool, dir, activePlanet],
  )
  return (
    <p className="visually-hidden" role="status">
      {text}
    </p>
  )
}

export default function GridCanvas({ store, ui, className }: { store: GameStore; ui: UiStore; className?: string }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const tapTimer = useRef<number | null>(null)
  /** A touch or pen press that becomes a tap if it is released near where it went down. */
  const press = useRef<{ id: number; from: Spot; tile: Point } | null>(null)
  /** Whether the large view is showing (set by the frame loop). */
  const largeView = useRef(false)
  /** A finger or pen laying a belt; `moved` once it has left the tap distance. */
  const beltFinger = useRef<{ id: number; from: Spot; at: Spot; moved: boolean } | null>(null)
  /** Touch pointers down on the grid, and their midpoint while two of them move the view. */
  const fingers = useRef(new Map<number, Spot>())
  const panFrom = useRef<Spot | null>(null)

  const clearTapTimer = (): void => {
    if (tapTimer.current !== null) window.clearTimeout(tapTimer.current)
    tapTimer.current = null
  }

  useEffect(() => clearTapTimer, [])

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (wrap === null || canvas === null) return
    const ctx = canvas.getContext('2d')
    if (ctx === null) {
      console.error('[canvas] 2D context unavailable')
      return
    }
    const palettes = readPalettes(wrap)
    const layers = new LayerCache()
    // Reduced motion freezes ribs, glow breathing, creature and droplet animation and the
    // selection pulse; item movement keeps running because it shows game state.
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    let reduced = mq.matches
    const onMotionPref = (): void => {
      reduced = mq.matches
    }
    mq.addEventListener('change', onMotionPref)
    let clock = 0
    let flowClock = 0
    // One motion map per planet, so switching tabs never eases items across planets.
    const motions: Partial<Record<PlanetId, ItemMotion>> = {}
    const creatures = new Map<number, Creature>()
    const starved = new Set<number>()
    // The room inside the frame's border, scrollbars included, so that the large view's own
    // scrollbars cannot change what the fitted size would be.
    const measure = () => ({ w: wrap.offsetWidth - 2 * wrap.clientLeft, h: wrap.offsetHeight - 2 * wrap.clientTop })
    let box = measure()
    const ro = new ResizeObserver(() => {
      box = measure()
    })
    ro.observe(wrap)

    let applied = { tile: 0, cols: 0, rows: 0, dpr: 0 }
    // What the view last scrolled for (see below).
    let seen = { cursor: ui.get().cursor, selectedId: ui.get().selectedId, request: ui.get().inspectorRequest }
    /** Where the canvas starts inside the frame's visible area (negative once scrolled). */
    const canvasOffset = (): Spot => {
      const frameRect = wrap.getBoundingClientRect()
      const rect = canvas.getBoundingClientRect()
      return { x: rect.left - frameRect.left - wrap.clientLeft, y: rect.top - frameRect.top - wrap.clientTop }
    }
    let raf = 0
    let last: number | null = null
    const frame = (t: number): void => {
      const dt = last === null ? 0 : Math.min(t - last, 100)
      last = t
      clock += dt
      flowClock += dt * store.getSpeed()
      const state = store.getState()
      const wanted = ui.get().activePlanet
      const id: PlanetId = state.planets[wanted].unlocked ? wanted : 'ember'
      const planet = state.planets[id]
      const { width, height } = planet.size
      const fitted = fitTile(box.w, box.h, width, height)
      const offered = fitted < ZOOM_TILE
      ui.set({ zoomOffered: offered })
      const large = offered && ui.get().largeGrid
      const tile = large ? ZOOM_TILE : fitted
      const touchAction = gridTouchAction(large, isDragTool(ui.get().tool))
      if (canvas.style.touchAction !== touchAction) canvas.style.touchAction = touchAction
      largeView.current = large
      const dpr = window.devicePixelRatio || 1
      const chosen = ui.get().selectedId
      const selected = chosen === null ? undefined : planet.buildings.find((b) => b.id === chosen)
      // A new tile size keeps the selected building, or else the middle of the view, on screen.
      let keep: Spot | null = null
      if (applied.tile !== 0 && applied.tile !== tile && applied.cols === width && applied.rows === height) {
        const offset = canvasOffset()
        keep =
          selected !== undefined
            ? { x: selected.x + 0.5, y: selected.y + 0.5 }
            : { x: middleTile(offset.x, applied.tile, wrap.clientWidth), y: middleTile(offset.y, applied.tile, wrap.clientHeight) }
      }
      if (applied.tile !== tile || applied.cols !== width || applied.rows !== height || applied.dpr !== dpr) {
        applied = { tile, cols: width, rows: height, dpr }
        canvas.width = Math.round(width * tile * dpr)
        canvas.height = Math.round(height * tile * dpr)
        canvas.style.width = `${width * tile}px`
        canvas.style.height = `${height * tile}px`
        // The phone layout sizes the wrapper from this (styles.css aspect-ratio).
        wrap.style.setProperty('--grid-ratio', `${width} / ${height}`)
        debugLog('[canvas]', `tile=${tile} grid=${width}x${height}`)
      }
      if (keep !== null) {
        const offset = canvasOffset()
        wrap.scrollLeft += centerDelta(offset.x, keep.x, tile, wrap.clientWidth)
        wrap.scrollTop += centerDelta(offset.y, keep.y, tile, wrap.clientHeight)
      }
      // Scroll to the keyboard cursor when it moves, and to a building when it is selected or
      // shown (the Inspector opens). No scroll happens when the tile already shows.
      const now = ui.get()
      const targets: Point[] = []
      if (selected !== undefined && (seen.selectedId !== chosen || seen.request !== now.inspectorRequest)) targets.push(selected)
      if (now.cursorFromKeys && now.cursor !== null && seen.cursor !== now.cursor) targets.push(now.cursor)
      seen = { cursor: now.cursor, selectedId: chosen, request: now.inspectorRequest }
      for (const target of targets) {
        const offset = canvasOffset()
        wrap.scrollLeft += revealDelta(offset.x, target.x, tile, wrap.clientWidth)
        wrap.scrollTop += revealDelta(offset.y, target.y, tile, wrap.clientHeight)
      }
      const finger = beltFinger.current
      if (large && finger !== null && finger.moved && ui.get().drag !== null) {
        // Scroll the view under a belt-dragging finger near the edge of what is on screen.
        const frameRect = wrap.getBoundingClientRect()
        const left = frameRect.left + wrap.clientLeft
        const top = frameRect.top + wrap.clientTop
        const vx = edgeSpeed(finger.at.x, Math.max(left, 0), Math.min(left + wrap.clientWidth, window.innerWidth))
        const vy = edgeSpeed(finger.at.y, Math.max(top, 0), Math.min(top + wrap.clientHeight, window.innerHeight))
        if (vx !== 0 || vy !== 0) {
          // Whole pixels, so a slow scroll is not rounded away.
          wrap.scrollLeft += Math.sign(vx) * Math.ceil((Math.abs(vx) * dt) / 1000)
          wrap.scrollTop += Math.sign(vy) * Math.ceil((Math.abs(vy) * dt) / 1000)
          const rect = canvas.getBoundingClientRect()
          const under = tileAt(finger.at.x - rect.left, finger.at.y - rect.top, rect.width / width, width, height)
          if (under !== null) ui.setCursor(under, false)
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const motion = (motions[id] ??= createItemMotion())
      const items = motion.update(planet, dt, store.getSpeed(), store.defs.tuning.logistics.beltStepTicks)
      const palette = palettes[id]
      creatures.clear()
      for (const c of state.creatures) if (c.planet === id && c.rig !== null) creatures.set(c.id, c)
      starved.clear()
      for (const a of ui.get().alerts.entries) if (a.planet === id && a.kind === 'starved' && a.shown) starved.add(a.id)
      drawScene(ctx, planet, creatures, items, tile, palette, clock, reduced, {
        defs: store.defs,
        layers,
        flowMs: flowClock,
        beltPeriodMs: store.defs.tuning.logistics.beltStepTicks * TICK_MS,
        marks: ui.get().itemMarks,
        starved,
      })
      const uiState = ui.get()
      drawOverlay(ctx, planet, computeOverlay(state, store.defs, { ...uiState, activePlanet: id }), tile, palette, clock, reduced)
      canvas.style.cursor = uiState.tool !== null ? 'crosshair' : uiState.cursor !== null && planet.tiles[uiState.cursor.y * width + uiState.cursor.x] !== null ? 'pointer' : 'default'
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      mq.removeEventListener('change', onMotionPref)
    }
  }, [store, ui])

  const ctx: Ctx = { store, ui }

  /** Tile under a mouse or pointer event, using the canvas's current on-screen size. */
  const tileOf = (e: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current
    if (canvas === null) return null
    const rect = canvas.getBoundingClientRect()
    const { width, height } = store.getState().planets[ui.get().activePlanet].size
    return tileAt(e.clientX - rect.left, e.clientY - rect.top, rect.width / width, width, height)
  }

  /** Two fingers move the view: scroll the frame by how far their midpoint travelled. */
  const panView = (): void => {
    const wrap = wrapRef.current
    if (wrap === null || panFrom.current === null || fingers.current.size < 2) return
    const to = midpoint([...fingers.current.values()])
    wrap.scrollLeft -= to.x - panFrom.current.x
    wrap.scrollTop -= to.y - panFrom.current.y
    panFrom.current = to
  }

  /** A finger or pen left the grid; true when it was part of a two-finger move. */
  const liftFinger = (pointerId: number): boolean => {
    if (beltFinger.current?.id === pointerId) beltFinger.current = null
    if (!fingers.current.delete(pointerId) || panFrom.current === null) return false
    const left = [...fingers.current.values()]
    if (left.length === 0) panFrom.current = null
    else if (left.length > 1) panFrom.current = midpoint(left)
    return true
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
    const at = { x: e.clientX, y: e.clientY }
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, at)
    if (panFrom.current !== null && e.pointerType === 'touch') {
      panView()
      return
    }
    const finger = beltFinger.current
    if (finger !== null && finger.id === e.pointerId) {
      finger.at = at
      if (pastSlop(finger.from, at)) finger.moved = true
    }
    const p = press.current
    if (p !== null && p.id === e.pointerId) {
      if (pastSlop(p.from, { x: e.clientX, y: e.clientY })) press.current = null
      return
    }
    const t = tileOf(e)
    if (t !== null) ui.setCursor(t, false)
  }

  /** A click or tap on a tile: focus the grid, then place or select (or start a belt drag). */
  const actAt = (t: Point, pointerId: number, pointerType: string): void => {
    clearTapTimer()
    canvasRef.current?.focus({ preventScroll: true })
    ui.setCursor(t, false)
    if (ui.get().tool === null) debugLog('[canvas]', `tile ${t.x},${t.y} (${pointerType}): ${tileInfo(store.getState(), store.defs, ui.get().activePlanet, t.x, t.y) ?? 'none'}`)
    if (isDragTool(ui.get().tool)) {
      canvasRef.current?.setPointerCapture(pointerId)
      beginDrag(ctx, t)
    } else primaryAt(ctx, t)
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
    // A second finger is never part of a tap.
    press.current = null
    if (e.button !== 0) return
    if (e.pointerType === 'touch') {
      // A first finger starts a new gesture, so nothing stale can be left over.
      if (e.isPrimary) {
        fingers.current.clear()
        panFrom.current = null
      }
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (fingers.current.size > 1 && largeView.current && isDragTool(ui.get().tool)) {
        beltFinger.current = null
        ui.set({ drag: null })
        panFrom.current = midpoint([...fingers.current.values()])
        return
      }
    }
    const t = tileOf(e)
    if (t === null) return
    // Native pointer focus can take focus back from the Inspector after selection.
    if (ui.get().tool === null) e.preventDefault()
    // A belt or Burrow drag already commits on release, so it starts at once for every pointer.
    if (e.pointerType === 'mouse' || isDragTool(ui.get().tool)) {
      if (e.pointerType !== 'mouse') {
        const from = { x: e.clientX, y: e.clientY }
        beltFinger.current = { id: e.pointerId, from, at: from, moved: false }
      }
      actAt(t, e.pointerId, e.pointerType)
    } else if (e.isPrimary) press.current = { id: e.pointerId, from: { x: e.clientX, y: e.clientY }, tile: t }
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (liftFinger(e.pointerId)) return
    const p = press.current
    if (p !== null && p.id === e.pointerId) {
      press.current = null
      if (!pastSlop(p.from, { x: e.clientX, y: e.clientY })) actAt(p.tile, e.pointerId, e.pointerType)
      return
    }
    if (ui.get().drag === null) return
    const t = tileOf(e)
    if (t !== null) ui.setCursor(t, false)
    endDrag(ctx)
  }

  /** The browser took the touch over (it started scrolling): nothing is placed or selected. */
  const onPointerCancel = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
    liftFinger(e.pointerId)
    press.current = null
    ui.set({ drag: null })
  }

  const onContextMenu = (e: ReactMouseEvent<HTMLCanvasElement>): void => {
    e.preventDefault()
    // A long press has done its own thing; releasing it must not also tap.
    press.current = null
    if (ui.get().drag !== null) {
      ui.set({ drag: null })
      return
    }
    const t = tileOf(e)
    if (t === null) return
    const planet = store.getState().planets[ui.get().activePlanet]
    if (planet.tiles[t.y * planet.size.width + t.x] !== null) removeAt(ctx, t)
    else if (ui.get().tool !== null) ui.set({ tool: null })
  }

  return (
    <div className={className === undefined ? 'grid-wrap' : `grid-wrap ${className}`} ref={wrapRef}>
      <span className="palette-probe" data-planet="ember" hidden />
      <span className="palette-probe" data-planet="mire" hidden />
      <span className="palette-probe" data-planet="rime" hidden />
      <canvas
        ref={canvasRef}
        className="grid-canvas"
        tabIndex={0}
        role="application"
        aria-label="Planet grid. Arrow keys move the cursor, Enter places or selects, R rotates, Q builds another, M toggles item marks, X removes, Escape cancels."
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerLeave={(e) => {
          if (ui.get().drag !== null || ui.get().cursorFromKeys) return
          if (e.pointerType === 'touch' && ui.get().tool === null) {
            clearTapTimer()
            tapTimer.current = window.setTimeout(() => {
              tapTimer.current = null
              if (!ui.get().cursorFromKeys) ui.setCursor(null, false)
            }, TAP_NOTE_MS)
          } else ui.setCursor(null, false)
        }}
        onContextMenu={onContextMenu}
      />
      <CursorStatus store={store} ui={ui} />
    </div>
  )
}

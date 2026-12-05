// The grid canvas. React renders only the container and the <canvas>; everything else is
// imperative: each animation frame reads store.getState(), eases item positions and
// redraws, so ticks never trigger React renders. The tile size is derived from the
// container size (ResizeObserver) and applied in the frame, so a resize cannot make
// items jump (item positions are in tile units). Read-only in Step 17 (no input yet).

import { useEffect, useRef } from 'react'
import { debugLog } from '../debug.ts'
import type { GameStore } from '../store.ts'
import type { UiStore } from '../uiState.ts'
import { drawScene, fitTile, readPalette } from './draw.ts'
import { createItemMotion } from './itemMotion.ts'
import type { ItemMotion } from './itemMotion.ts'
import type { PlanetId } from '../../sim/types.ts'

export default function GridCanvas({ store, ui }: { store: GameStore; ui: UiStore }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (wrap === null || canvas === null) return
    const ctx = canvas.getContext('2d')
    if (ctx === null) {
      console.error('[canvas] 2D context unavailable')
      return
    }
    const palette = readPalette()
    // One motion map per planet, so switching tabs never eases items across planets.
    const motions: Partial<Record<PlanetId, ItemMotion>> = {}
    const box = { w: wrap.clientWidth, h: wrap.clientHeight }
    const ro = new ResizeObserver(() => {
      box.w = wrap.clientWidth
      box.h = wrap.clientHeight
    })
    ro.observe(wrap)

    let applied = { tile: 0, cols: 0, rows: 0, dpr: 0 }
    let raf = 0
    let last: number | null = null
    const frame = (t: number): void => {
      const dt = last === null ? 0 : Math.min(t - last, 100)
      last = t
      const state = store.getState()
      const wanted = ui.get().activePlanet
      const id: PlanetId = state.planets[wanted].unlocked ? wanted : 'ember'
      const planet = state.planets[id]
      const { width, height } = planet.size
      const tile = fitTile(box.w, box.h, width, height)
      const dpr = window.devicePixelRatio || 1
      if (applied.tile !== tile || applied.cols !== width || applied.rows !== height || applied.dpr !== dpr) {
        applied = { tile, cols: width, rows: height, dpr }
        canvas.width = Math.round(width * tile * dpr)
        canvas.height = Math.round(height * tile * dpr)
        canvas.style.width = `${width * tile}px`
        canvas.style.height = `${height * tile}px`
        debugLog('[canvas]', `tile=${tile} grid=${width}x${height}`)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const motion = (motions[id] ??= createItemMotion())
      const items = motion.update(planet, dt, store.getSpeed(), store.defs.tuning.logistics.beltStepTicks)
      drawScene(ctx, planet, items, tile, palette)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [store, ui])

  return (
    <div className="grid-wrap" ref={wrapRef}>
      <canvas ref={canvasRef} className="grid-canvas" role="img" aria-label="Planet grid: belts, logistics buildings and resource deposits." />
    </div>
  )
}

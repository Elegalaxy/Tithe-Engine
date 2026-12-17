// Guided opening (plan T3), pure: which control the spotlight ring points at for each chapter 1
// step (`spotlightTarget`), and which suggested ghost tiles the canvas paints (`guideGhosts`).
// Both are visual only: nothing here places, focuses or blocks anything. They are off when hints are
// off, outside chapter 1, and after the step moves on. `catch` has nothing to press, so no ring. The bait step rings the first trap tile on the grid
// (`spotTile`), then the Inspector's bait select, then its Load bait button.

import { missingGuideTiles } from '../content/guides.ts'
import type { GuideTile } from '../content/guides.ts'
import type { BuildingKind, GameState } from '../sim/types.ts'
import type { UiState } from './uiState.ts'
import { hintsVisible, TUTORIAL_STEPS, tutorialView } from './tutorial.ts'

export type SpotTarget = 'tab-pen' | 'tab-build' | 'trap-tile' | 'trap-bait' | 'trap-load' | 'pal-harness' | 'pal-intake' | 'pal-belt' | 'rig-btn'

/** Current step id when it belongs to chapter 1 and hints are showing, else null. */
function chapterOneStep(state: GameState, hintsOff: boolean): string | null {
  const view = tutorialView(state)
  if (!hintsVisible(view, hintsOff) || view.current === null || view.chapter?.number !== 1) return null
  return TUTORIAL_STEPS[view.current]?.id ?? null
}

/** The one control to ring for the current step, given which side tab is open. Null: no ring. */
export function spotlightTarget(state: GameState, ui: Pick<UiState, 'sideTab' | 'tool' | 'selectedId' | 'activePlanet'>, hintsOff: boolean): SpotTarget | null {
  const step = chapterOneStep(state, hintsOff)
  switch (step) {
    case 'bait': {
      // Ring the first trap tile on the grid; once a trap is selected its Inspector shows the bait
      // select, then (bait set, nothing loaded) the Load bait button.
      const sel = ui.selectedId === null ? undefined : state.planets[ui.activePlanet].buildings.find((o) => o.id === ui.selectedId)
      if (sel?.kind !== 'trap') return 'trap-tile'
      return sel.bait === null ? 'trap-bait' : sel.buffer === 0 && !sel.armed ? 'trap-load' : null
    }
    case 'rig':
      return ui.sideTab === 'pen' ? 'rig-btn' : 'tab-pen'
    case 'harness':
      return ui.tool === 'harness' ? null : ui.sideTab === 'build' ? 'pal-harness' : 'tab-build'
    case 'intake':
      return ui.tool === 'intake' ? null : ui.sideTab === 'build' ? 'pal-intake' : 'tab-build'
    case 'line':
      return ui.tool === 'belt' ? null : ui.sideTab === 'build' ? 'pal-belt' : 'tab-build'
    default:
      return null
  }
}

/** Tile of the first trap on the active planet while the spotlight asks for it (the canvas rings it). */
export function spotTile(state: GameState, ui: Pick<UiState, 'sideTab' | 'tool' | 'selectedId' | 'activePlanet' | 'hintsOff'>): { x: number; y: number } | null {
  if (spotlightTarget(state, ui, ui.hintsOff) !== 'trap-tile') return null
  const t = state.planets[ui.activePlanet].buildings.find((b) => b.kind === 'trap')
  return t === undefined ? null : { x: t.x, y: t.y }
}

export type GuideGhost = GuideTile & {
  /** The tile the current step asks for: drawn with a ring and a text label. */
  emphasis: boolean
}

const STEP_KIND: Record<string, BuildingKind> = { harness: 'harness', intake: 'intake', line: 'belt' }

/** Suggested ghost tiles for the active planet: only on the harness, intake and line steps. */
export function guideGhosts(state: GameState, ui: Pick<UiState, 'activePlanet' | 'hintsOff'>): GuideGhost[] {
  const step = chapterOneStep(state, ui.hintsOff)
  const kind = step === null ? undefined : STEP_KIND[step]
  if (kind === undefined || ui.activePlanet !== 'ember') return []
  return missingGuideTiles(state.planets.ember).map((t) => ({ ...t, emphasis: t.kind === kind }))
}

/** Text of the label pinned to the emphasised ghost (not colour-only: shape, outline and words). */
export function guideLabel(kind: BuildingKind): string {
  return kind === 'harness' ? 'Suggested: harness on this seam' : kind === 'intake' ? 'Suggested: Intake here' : 'Suggested: belts to the Intake'
}

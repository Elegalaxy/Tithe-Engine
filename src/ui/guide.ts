// Guided opening (plan T3), pure: which control the spotlight ring points at for each chapter 1
// step (`spotlightTarget`), and which suggested ghost tiles the canvas paints (`guideGhosts`).
// Both are visual only: nothing here places, focuses or blocks anything. They are off when hints are
// off, outside chapter 1, and after the step moves on. `catch` has nothing to press, so no ring.

import { missingGuideTiles } from '../content/guides.ts'
import type { GuideTile } from '../content/guides.ts'
import type { BuildingKind, GameState } from '../sim/types.ts'
import type { UiState } from './uiState.ts'
import { hintsVisible, TUTORIAL_STEPS, tutorialView } from './tutorial.ts'

export type SpotTarget = 'tab-pen' | 'tab-build' | 'trap-bait' | 'trap-show' | 'pal-harness' | 'pal-intake' | 'pal-belt' | 'rig-btn'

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
      // The bait select lives in the Inspector once a trap is selected; the Pen tab's Show button selects one.
      const sel = ui.selectedId === null ? undefined : state.planets[ui.activePlanet].buildings.find((o) => o.id === ui.selectedId)
      if (sel?.kind === 'trap') return 'trap-bait'
      return ui.sideTab === 'pen' ? 'trap-show' : 'tab-pen'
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

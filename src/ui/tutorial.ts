// First-run hints (plan Step 22), pure. The steps follow the first minutes of play: bait a trap,
// catch, place a harness, rig and feed a creature, belt its output to the Intake, repair the ship,
// make fuel so it can leave, send the first seal. Each step is "done" from game state alone (never
// a timer), so a loaded save or a quick player skips ahead on its own. The current step is the
// first one not done; when all are done the hints are over. Game voice: warm, plain, second person, verb first.

import { DEFS } from '../content/index.ts'
import type { GameState } from '../sim/types.ts'

export type TutorialId = 'bait' | 'catch' | 'harness' | 'rig' | 'line' | 'ship' | 'fuel' | 'tribute'
/** What the step's optional button does (wired in HintBar). */
export type TutorialAction = 'openPen' | 'pickHarness' | 'openBuild' | 'openShip'

export type TutorialStep = {
  id: TutorialId
  title: string
  text: string
  action: { type: TutorialAction; label: string } | null
  done: (state: GameState) => boolean
}

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    id: 'bait',
    title: 'Set bait',
    text: 'Open the Pen tab and set coal as bait in a trap. Creatures come to bait.',
    action: { type: 'openPen', label: 'Open Pen' },
    done: (s) => s.milestones.firstCatch !== undefined || s.creatures.length > 0 || Object.values(s.planets).some((p) => p.traps.some((t) => t.bait !== null)),
  },
  {
    id: 'catch',
    title: 'Wait for a catch',
    text: 'The trap needs a little time. A creature that arrives shows up in the Pen tab.',
    action: null,
    done: (s) => s.milestones.firstCatch !== undefined || s.creatures.length > 0,
  },
  {
    id: 'harness',
    title: 'Place a harness',
    text: 'Put a harness on a coal seam. A creature in it does the work.',
    action: { type: 'pickHarness', label: 'Pick harness' },
    done: (s) => Object.values(s.planets).some((p) => p.buildings.some((b) => b.kind === 'harness')),
  },
  {
    id: 'rig',
    title: 'Rig and feed a creature',
    text: 'Rig a penned creature into the harness. On coal it feeds itself. Elsewhere, send coal into its back or side, or use Top up.',
    action: { type: 'openPen', label: 'Open Pen' },
    done: (s) => s.creatures.some((c) => c.rig !== null),
  },
  {
    id: 'line',
    title: 'Belt it to an Intake',
    text: 'Pick Intake in the Build tab and place it a few tiles from the harness. Then drag belts from the harness front (its arrow) into the Intake.',
    action: { type: 'openBuild', label: 'Open Build' },
    done: (s) => s.milestones.firstLine !== undefined,
  },
  {
    id: 'ship',
    title: 'Repair the ship',
    text: 'Gather what the repair needs, then repair the ship in the Ship tab. It flies its route by itself.',
    action: { type: 'openShip', label: 'Open Ship' },
    done: (s) => s.ship.repaired || s.milestones.shipRepaired !== undefined,
  },
  {
    id: 'fuel',
    title: 'Make fuel',
    text: 'The ship burns 4 fuel each time it leaves Ember. Catch a furnace beetle with ore bait, rig it on open ground, and set its recipe to Render. Belt 3 coal in; 1 fuel comes out the spout. Send that fuel into an Intake.',
    action: { type: 'openBuild', label: 'Open Build' },
    done: (s) => {
      if (s.milestones.firstLaunch !== undefined || s.ship.trips > 0) return true
      const item = DEFS.tuning.ship.fuelItem
      const held = (s.planets.ember.stock[item] ?? 0) + (s.ship.cargo[item] ?? 0)
      return held >= DEFS.tuning.ship.fuelPerTrip
    },
  },
  {
    id: 'tribute',
    title: 'Send a seal',
    text: 'Make a seal and deliver it to the Altar. The shield drains until the tithe is paid.',
    action: null,
    done: (s) => s.tribute.offeredTotal > 0 || s.flags.tier1Complete,
  },
]

export type TutorialView = {
  steps: { id: TutorialId; title: string; done: boolean }[]
  /** Index of the first step not done, or null when all are done. */
  current: number | null
  doneCount: number
  total: number
}

export function tutorialView(state: GameState, steps: readonly TutorialStep[] = TUTORIAL_STEPS): TutorialView {
  const rows = steps.map((s) => ({ id: s.id, title: s.title, done: s.done(state) }))
  const first = rows.findIndex((r) => !r.done)
  return { steps: rows, current: first === -1 ? null : first, doneCount: rows.filter((r) => r.done).length, total: rows.length }
}

/** Whether the hint bar shows: hints are on and a step is left. */
export function hintsVisible(view: TutorialView, hintsOff: boolean): boolean {
  return !hintsOff && view.current !== null
}

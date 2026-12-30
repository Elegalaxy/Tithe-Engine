// First-run hint bar (plan Steps 22 and T2): one strip under the top bar showing the current onboarding
// step (see `tutorial.ts`), a button that takes the player to the right place, and "Hide hints"
// (remembered in the UI-local prefs). Driven by game state, so it moves on by itself. Progress is
// "Chapter 2: Ingots, step 1 of 3" in text plus pips, never colour alone. An optional breeding line
// ("Optional: ...") sits in a reserved row so the bar never resizes between steps.
// Reserved height: it does not resize between steps.

import { useEffect, useRef } from 'react'
import type { PlanetId } from '../sim/types.ts'
import { hintAction, setHintsOffAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { debugLog } from './debug.ts'
import Icon from './Icon.tsx'
import { secondsText } from './penView.ts'
import { shipTimer } from './shipView.ts'
import type { Snapshot } from './store.ts'
import { firstHarnessCoalHint, hintsVisible, newlyDone, oreStepHint, TUTORIAL_STEPS, tutorialView } from './tutorial.ts'
import type { TutorialActionDef, TutorialView } from './tutorial.ts'

export default function HintBar({ ctx, snap, hintsOff, planet }: { ctx: Ctx; snap: Snapshot; hintsOff: boolean; planet: PlanetId }) {
  const view = tutorialView(snap.state)
  const step = view.current === null ? undefined : TUTORIAL_STEPS[view.current]
  const coal = !hintsOff && step?.id === 'harness' ? firstHarnessCoalHint(snap.state) : null
  const coalBlocked = coal !== null
  const ore = !hintsOff && step?.id === 'ore' ? oreStepHint(snap.state) : null
  const orePhase = ore?.phase
  const oreAction = ore?.action?.type
  const prev = useRef<TutorialView | null>(null)
  useEffect(() => {
    if (prev.current !== null) {
      const d = newlyDone(prev.current, view)
      for (const id of d.steps) debugLog('[ui] tutorial', 'step done', id)
      for (const name of d.chapters) debugLog('[ui] tutorial', 'chapter done', name)
    }
    prev.current = view
  })
  useEffect(() => {
    if (coalBlocked) debugLog('[ui] tutorial', 'first harness blocked by coal')
  }, [coalBlocked])
  useEffect(() => {
    if (orePhase !== undefined) debugLog('[ui] tutorial', 'ore phase', orePhase, oreAction ?? 'no shortcut')
  }, [orePhase, oreAction])
  if (!hintsVisible(view, hintsOff) || step === undefined || view.chapter === null) return null
  const ch = view.chapter
  const side = view.side
  // The first harness on a newly landed world: send the player there first.
  const world = step.id === 'grub' ? 'mire' : step.id === 'snail' ? 'rime' : null
  const visit = world !== null && planet !== world && snap.state.planets[world].unlocked ? world : null
  const visitName = visit === null ? '' : ctx.store.defs.planets[visit].name
  const flight = step.id === 'land' ? 'toMire' : step.id === 'rimeLand' ? 'toRime' : null
  const arrival = flight !== null && snap.state.ship.at === flight ? shipTimer(snap.state, ctx.store.defs) : null
  const action: TutorialActionDef | null = visit !== null
    ? { type: 'switchPlanet', label: `Go to ${visitName}`, planet: visit }
    : ore === null ? step.action : ore.action
  return (
    <section className="hint-bar" aria-label="Getting started">
      <div className="hint-main">
        <p className="hint-step">
          <span className="num">
            Chapter {ch.number}: {ch.name},{' '}
            <span className="hint-count">
              step {ch.step} of {ch.stepCount}
            </span>
          </span>
          <span className="hint-pips" aria-hidden="true">
            {ch.pips.map((done, i) => (
              <span key={i} className={`hint-pip${done ? ' is-done' : ''}${i === ch.step - 1 ? ' is-current' : ''}`} />
            ))}
          </span>
        </p>
        <p className="hint-text">
          <strong>{visit !== null ? `${visitName} is open` : step.title}.</strong>{' '}
          {coal !== null ? <><strong className="num">{coal.have} / {coal.need} coal in stock.</strong> {coal.recovery}</>
            : visit !== null ? `Open the ${visitName} grid and check its stock for the ${visit === 'mire' ? 'coal and ingots' : 'spores and cloth'} you shipped.`
            : ore?.text ?? step.text}
          {arrival?.secondsLeft != null && <> <span className="num">Arrival in {secondsText(arrival.secondsLeft)}.</span></>}
        </p>
        <p className="hint-side" title={side === null ? undefined : side.text}>
          {side !== null && `Optional: ${side.text}`}
        </p>
      </div>
      <div className="hint-actions">
        {action !== null && (
          <button type="button" className="btn btn-primary" onClick={() => hintAction(ctx, action.type, action.planet)}>
            {action.label}
          </button>
        )}
        <button type="button" className="btn" onClick={() => setHintsOffAction(ctx, true)}>
          <span className="btn-main">
            <Icon name="close" size={14} /> Hide hints
          </span>
        </button>
      </div>
    </section>
  )
}

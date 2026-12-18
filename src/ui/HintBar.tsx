// First-run hint bar (plan Steps 22 and T2): one strip under the top bar showing the current onboarding
// step (see `tutorial.ts`), a button that takes the player to the right place, and "Hide hints"
// (remembered in the UI-local prefs). Driven by game state, so it moves on by itself. Progress is
// "Chapter 2: Ingots, step 1 of 3" in text plus pips, never colour alone. An optional breeding line
// ("Optional: ...") sits in a reserved row so the bar never resizes between steps.
// Reserved height: it does not resize between steps.

import { useEffect, useRef } from 'react'
import { hintAction, setHintsOffAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { debugLog } from './debug.ts'
import Icon from './Icon.tsx'
import type { Snapshot } from './store.ts'
import { firstHarnessCoalHint, hintsVisible, newlyDone, TUTORIAL_STEPS, tutorialView } from './tutorial.ts'
import type { TutorialView } from './tutorial.ts'

export default function HintBar({ ctx, snap, hintsOff }: { ctx: Ctx; snap: Snapshot; hintsOff: boolean }) {
  const view = tutorialView(snap.state)
  const step = view.current === null ? undefined : TUTORIAL_STEPS[view.current]
  const coal = !hintsOff && step?.id === 'harness' ? firstHarnessCoalHint(snap.state) : null
  const coalBlocked = coal !== null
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
  if (!hintsVisible(view, hintsOff) || step === undefined || view.chapter === null) return null
  const ch = view.chapter
  const side = view.side
  return (
    <section className="hint-bar" aria-label="Getting started">
      <div className="hint-main">
        <p className="hint-step">
          <span className="num">
            Chapter {ch.number}: {ch.name}, step {ch.step} of {ch.stepCount}
          </span>
          <span className="hint-pips" aria-hidden="true">
            {ch.pips.map((done, i) => (
              <span key={i} className={`hint-pip${done ? ' is-done' : ''}${i === ch.step - 1 ? ' is-current' : ''}`} />
            ))}
          </span>
        </p>
        <p className="hint-text">
          <strong>{step.title}.</strong>{' '}
          {coal === null ? step.text : <><strong className="num">{coal.have} / {coal.need} coal in stock.</strong> {coal.recovery}</>}
        </p>
        <p className="hint-side" title={side === null ? undefined : side.text}>
          {side !== null && `Optional: ${side.text}`}
        </p>
      </div>
      <div className="hint-actions">
        {step.action !== null && (
          <button type="button" className="btn btn-primary" onClick={() => hintAction(ctx, step.action?.type ?? 'openBuild', step.action?.planet)}>
            {step.action.label}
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

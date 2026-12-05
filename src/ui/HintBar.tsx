// First-run hint bar (plan Step 22): one strip under the top bar showing the current onboarding
// step (see `tutorial.ts`), a button that takes the player to the right place, and "Hide hints"
// (remembered in the UI-local prefs). Driven by game state, so it moves on by itself. Progress is
// "Step 3 of 7" in text plus pips, never colour alone. Reserved height: it does not resize between steps.

import { hintAction, setHintsOffAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import Icon from './Icon.tsx'
import type { Snapshot } from './store.ts'
import { hintsVisible, TUTORIAL_STEPS, tutorialView } from './tutorial.ts'

export default function HintBar({ ctx, snap, hintsOff }: { ctx: Ctx; snap: Snapshot; hintsOff: boolean }) {
  const view = tutorialView(snap.state)
  if (!hintsVisible(view, hintsOff) || view.current === null) return null
  const step = TUTORIAL_STEPS[view.current]
  if (step === undefined) return null
  return (
    <section className="hint-bar" aria-label="Getting started">
      <div className="hint-main">
        <p className="hint-step">
          <span className="num">
            Step {view.current + 1} of {view.total}
          </span>
          <span className="hint-pips" aria-hidden="true">
            {view.steps.map((r, i) => (
              <span key={r.id} className={`hint-pip${r.done ? ' is-done' : ''}${i === view.current ? ' is-current' : ''}`} />
            ))}
          </span>
        </p>
        <p className="hint-text">
          <strong>{step.title}.</strong> {step.text}
        </p>
      </div>
      <div className="hint-actions">
        {step.action !== null && (
          <button type="button" className="btn btn-primary" onClick={() => hintAction(ctx, step.action?.type ?? 'openBuild')}>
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

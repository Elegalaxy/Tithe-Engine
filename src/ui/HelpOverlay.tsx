// Help and keys (plan Step 22): a game-voice modal <dialog> opened by the "?" button or the ? key.
// Lists the keyboard map (`KEY_HELP`), the aim in two sentences, and the on/off switch for the
// first-run hints. Always mounted; Esc or the backdrop closes it and focus returns to the opener.

import { useEffect, useRef } from 'react'
import { setHintsOffAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { KEY_HELP } from './hotkeys.ts'
import Icon from './Icon.tsx'
import type { UiState } from './uiState.ts'

export default function HelpOverlay({ ctx, ui }: { ctx: Ctx; ui: UiState }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d === null) return
    if (ui.helpOpen && !d.open) {
      d.showModal()
      d.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true })
      // The button sits at the end: a long dialog on a phone must still open at its title.
      d.scrollTop = 0
    }
    else if (!ui.helpOpen && d.open) d.close()
  }, [ui.helpOpen])
  const close = (): void => ctx.ui.set({ helpOpen: false })
  return (
    <dialog
      ref={ref}
      className="help-dialog"
      aria-labelledby="help-title"
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <h2 id="help-title" className="help-title">
        <Icon name="info" size={18} /> Help and keys
      </h2>
      <p className="help-text">
        Catch creatures, rig them into harnesses, and belt what they make to the Intake. Send finished goods to the Altar to pay the Assessors and keep the shield up.
      </p>
      <dl className="kv help-keys">
        {KEY_HELP.map((k) => (
          <div key={k.keys} className="kv-row">
            <dt>
              <kbd>{k.keys}</kbd>
            </dt>
            <dd>{k.does}</dd>
          </div>
        ))}
      </dl>
      <p className="help-text">
        A Burrow carries items under other tiles, so lines can cross: drag from its mouth to its exit, with at most {ctx.store.defs.tuning.logistics.burrowMaxHidden} tiles between.
      </p>
      <p className="help-text">On a touch screen, tap a tool then tap or drag on the grid. Tap a building to select it.</p>
      <div className="help-actions">
        <button type="button" className="btn" aria-pressed={!ui.hintsOff} onClick={() => setHintsOffAction(ctx, !ui.hintsOff)}>
          <span className="btn-main">
            <Icon name={ui.hintsOff ? 'plus' : 'close'} size={14} /> {ui.hintsOff ? 'Show hints' : 'Hide hints'}
          </span>
          <span className="btn-sub">{ui.hintsOff ? 'Hints are off' : 'Hints are on'}</span>
        </button>
        <button type="button" className="btn btn-primary" data-autofocus onClick={close}>
          Close
        </button>
      </div>
    </dialog>
  )
}

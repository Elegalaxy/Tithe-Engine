// Save notice (plan Step 21): a modal <dialog> for a stored save that could not be used at start
// (corrupt, from a newer version, unknown ids, or storage unavailable). Error state, game voice.
// The stored text is never touched until the player picks: export it (copy or download), start a
// new game (a two-step confirm, it overwrites the stored save) or play without saving. Autosave
// stays off meanwhile. Esc does not dismiss it: a choice is required.

import { useEffect, useRef, useState } from 'react'
import Icon from './Icon.tsx'
import { createPauseGuard } from './pauseGuard.ts'
import type { Session } from './persistence.ts'
import { copyText, downloadText, saveFileName } from './saveFiles.ts'
import type { LoadProblem } from './session.ts'
import type { GameStore } from './store.ts'
import type { UiState } from './uiState.ts'

const TITLE: Record<LoadProblem['kind'], string> = {
  corrupt: 'Your saved game could not be read',
  future: 'This save is from a newer version',
  error: 'This browser is not letting the game save',
}

function explain(p: LoadProblem): string {
  switch (p.kind) {
    case 'future':
      return 'It was written by a newer build of the game, so this build will not touch it. Open the newer build to keep playing it, or export it now to keep a copy.'
    case 'error':
      return 'Storage is blocked or unavailable, so progress cannot be saved here. You can still play; export a save from the menu now and then.'
    default:
      return p.kept
        ? 'The stored save is untouched and a copy was set aside. Export it to keep it, or start a new game.'
        : 'The stored save is untouched, but a spare copy could not be made. Export it before starting a new game.'
  }
}

export default function SaveNotice({ store, session, ui }: { store: GameStore; session: Session; ui: UiState }) {
  const ref = useRef<HTMLDialogElement>(null)
  const guard = useRef(createPauseGuard(store))
  const [confirming, setConfirming] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const problem = ui.problem
  const visible = problem !== null
  useEffect(() => {
    const d = ref.current
    if (visible && d !== null && !d.open) d.showModal()
    d?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }, [visible, confirming])
  useEffect(() => {
    const g = guard.current
    if (visible) g.engage()
    return () => g.release()
  }, [visible])
  if (problem === null) return null
  const raw = problem.kind === 'error' ? null : session.storedRaw()
  return (
    <dialog
      ref={ref}
      className="help-dialog save-notice"
      aria-labelledby="notice-title"
      aria-describedby="notice-text"
      onCancel={(e) => e.preventDefault()}
    >
      <h2 id="notice-title" className="help-title save-notice-title">
        <Icon name="warning" size={18} /> {TITLE[problem.kind]}
      </h2>
      <p id="notice-text" className="help-text">
        {explain(problem)}
      </p>
      <dl className="kv">
        <div className="kv-row">
          <dt>Reason</dt>
          <dd className="save-notice-reason">{problem.reason}</dd>
        </div>
      </dl>
      {raw !== null && (
        <div className="settings-row">
          <button
            type="button"
            className="btn"
            onClick={async () => setNote((await copyText(raw)) ? 'Stored save copied.' : 'Copy was blocked. Use Download file.')}
          >
            <span className="btn-main">Export: copy</span>
            <span className="btn-sub">The stored save, as it is</span>
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setNote(downloadText(raw, saveFileName(new Date())) ? 'Stored save downloaded.' : 'The download did not start.')}
          >
            <span className="btn-main">Export: download</span>
            <span className="btn-sub">As a .json file</span>
          </button>
        </div>
      )}
      {note !== null && (
        <p className="settings-note settings-note-good" role="status">
          <Icon name="ok" size={14} /> {note}
        </p>
      )}
      {confirming ? (
        <>
          <p className="settings-warn" role="alert">
            Start a new game? The stored save is overwritten by the new run{problem.kept ? ' (the set-aside copy stays)' : ''}.
          </p>
          <div className="help-actions">
            <button type="button" className="btn" data-autofocus onClick={() => setConfirming(false)}>
              Go back
            </button>
            <button type="button" className="btn btn-danger" onClick={() => session.resetGame()}>
              <span className="btn-main">Start new game</span>
            </button>
          </div>
        </>
      ) : (
        <div className="help-actions">
          {problem.kind !== 'error' && (
            <button type="button" className="btn btn-danger" onClick={() => setConfirming(true)}>
              <span className="btn-main">Start new game</span>
              <span className="btn-sub">Replaces the stored save</span>
            </button>
          )}
          <button type="button" className="btn btn-primary" data-autofocus onClick={() => session.playWithoutSaving()}>
            <span className="btn-main">{problem.kind === 'error' ? 'Play anyway' : 'Play without saving'}</span>
            {problem.kind !== 'error' && <span className="btn-sub">Leaves the stored save alone</span>}
          </button>
        </div>
      )}
    </dialog>
  )
}

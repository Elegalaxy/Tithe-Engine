// Save and settings (plan Step 21): a game-voice modal <dialog> opened from the top bar. Autosave
// status and last-saved time as key-value rows, Save now, Export (copy or download), Import (paste or
// file, checked first, then a confirm that shows what will be replaced), and Reset game (a destructive
// confirm). Confirms are inline steps inside the same dialog, so dialogs never stack. The game is
// paused while it is open. The hints switch lives in the help dialog.

import { useEffect, useRef, useState } from 'react'
import { stateSummary } from './persistence.ts'
import type { ImportPreview, Session } from './persistence.ts'
import { createPauseGuard } from './pauseGuard.ts'
import { copyText, downloadText, readFileText, saveFileName } from './saveFiles.ts'
import type { GameStore } from './store.ts'
import type { UiState, UiStore } from './uiState.ts'
import Icon from './Icon.tsx'

type View = 'main' | 'importConfirm' | 'resetConfirm'

function clockOfDay(ms: number): string {
  const d = new Date(ms)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export default function SettingsMenu({
  store,
  uiStore,
  session,
  ui,
}: {
  store: GameStore
  uiStore: UiStore
  session: Session
  ui: UiState
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const guard = useRef(createPauseGuard(store))
  const [view, setView] = useState<View>('main')
  const [text, setText] = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const [preview, setPreview] = useState<Extract<ImportPreview, { ok: true }> | null>(null)
  const open = ui.settingsOpen
  useEffect(() => {
    const d = ref.current
    if (d === null) return undefined
    if (open && !d.open) {
      d.showModal()
      guard.current.engage()
    } else if (!open && d.open) d.close()
    if (open) {
      d.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true })
      // The button sits at the end: a long dialog on a phone must still open at its title.
      d.scrollTop = 0
    }
    return undefined
  }, [open, view])
  useEffect(() => {
    const g = guard.current
    return () => g.release()
  }, [])
  const close = (): void => {
    guard.current.release()
    setView('main')
    setImportError(null)
    setPreview(null)
    setText('')
    uiStore.set({ settingsOpen: false })
  }
  const status = ui.save
  const [note, setNote] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)

  const doCopy = async (): Promise<void> => {
    const ok = await copyText(session.exportText())
    setNote(ok ? { tone: 'good', text: 'Save copied to the clipboard.' } : { tone: 'bad', text: 'Copy was blocked. Use Download file instead.' })
  }
  const doDownload = (): void => {
    const ok = downloadText(session.exportText(), saveFileName(new Date()))
    setNote(ok ? { tone: 'good', text: 'Save file downloaded.' } : { tone: 'bad', text: 'The download did not start.' })
  }
  const check = (t: string): void => {
    const p = session.previewImport(t)
    if (!p.ok) {
      setImportError(p.reason)
      setPreview(null)
      return
    }
    setImportError(null)
    setPreview(p)
    setView('importConfirm')
  }
  const onFile = async (file: File | undefined): Promise<void> => {
    if (file === undefined) return
    const r = await readFileText(file)
    if (!r.ok) {
      setImportError(r.reason)
      return
    }
    setText(r.text)
    check(r.text)
  }

  const saveReason = status.autosave ? null : (status.offReason ?? 'Saving is off.')
  return (
    <dialog
      ref={ref}
      className="help-dialog settings-dialog"
      aria-labelledby="settings-title"
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <h2 id="settings-title" className="help-title">
        <Icon name="save" size={18} /> Save and settings
      </h2>

      {view === 'main' && (
        <>
          <section className="settings-section" aria-labelledby="settings-save">
            <h3 id="settings-save" className="welcome-sub">
              Autosave
            </h3>
            <dl className="kv">
              <div className="kv-row">
                <dt>Status</dt>
                <dd>
                  {status.autosave ? (
                    <span className="chip chip-good">
                      <Icon name="ok" size={14} /> On
                    </span>
                  ) : (
                    <span className="chip chip-warn">
                      <Icon name="warning" size={14} /> Off
                    </span>
                  )}
                </dd>
              </div>
              <div className="kv-row">
                <dt>Last saved</dt>
                <dd>
                  <span className="num">{status.lastSavedMs === null ? 'not yet' : clockOfDay(status.lastSavedMs)}</span>
                </dd>
              </div>
            </dl>
            {saveReason !== null && <p className="settings-warn">{saveReason}</p>}
            {status.failure !== null && (
              <p className="settings-warn" role="alert">
                <Icon name="warning" size={14} /> The last save failed: {status.failure}. Export your save below so nothing is lost.
              </p>
            )}
            <button
              type="button"
              className="btn"
              aria-disabled={saveReason !== null}
              onClick={() => {
                if (saveReason !== null) return
                const ok = session.saveNow()
                setNote(ok ? { tone: 'good', text: 'Saved.' } : { tone: 'bad', text: 'The save failed. See the warning above.' })
              }}
            >
              <span className="btn-main">
                <Icon name="save" size={14} /> Save now
              </span>
              <span className="btn-sub">{saveReason ?? 'Autosave also runs every 30 seconds'}</span>
            </button>
          </section>

          <section className="settings-section" aria-labelledby="settings-backup">
            <h3 id="settings-backup" className="welcome-sub">
              Backup
            </h3>
            <div className="settings-row">
              <button type="button" className="btn" onClick={() => void doCopy()}>
                <span className="btn-main">Export: copy</span>
                <span className="btn-sub">To the clipboard</span>
              </button>
              <button type="button" className="btn" onClick={doDownload}>
                <span className="btn-main">Export: download</span>
                <span className="btn-sub">As a .json file</span>
              </button>
            </div>
            <label className="settings-label" htmlFor="import-text">
              Import: paste a save, or choose a file
            </label>
            <textarea
              id="import-text"
              className="settings-text"
              rows={3}
              spellCheck={false}
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                setImportError(null)
              }}
              aria-describedby={importError === null ? undefined : 'import-error'}
              aria-invalid={importError !== null}
            />
            {importError !== null && (
              <p id="import-error" className="settings-warn" role="alert">
                <Icon name="warning" size={14} /> That save cannot be used: {importError}.
              </p>
            )}
            <div className="settings-row">
              <label className="btn settings-file">
                <span className="btn-main">Choose file</span>
                <span className="btn-sub">.json save</span>
                <input
                  type="file"
                  accept=".json,application/json,text/plain"
                  className="visually-hidden"
                  onChange={(e) => {
                    void onFile(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </label>
              <button type="button" className="btn" aria-disabled={text.trim() === ''} onClick={() => text.trim() !== '' && check(text)}>
                <span className="btn-main">Check save</span>
                <span className="btn-sub">{text.trim() === '' ? 'Paste or choose a save first' : 'Nothing changes yet'}</span>
              </button>
            </div>
          </section>

          <section className="settings-section" aria-labelledby="settings-danger">
            <h3 id="settings-danger" className="welcome-sub">
              Danger zone
            </h3>
            <button type="button" className="btn btn-danger" onClick={() => setView('resetConfirm')}>
              <span className="btn-main">
                <Icon name="remove" size={14} /> Reset game
              </span>
              <span className="btn-sub">Start over from the beginning</span>
            </button>
          </section>

          {note !== null && (
            <p className={`settings-note settings-note-${note.tone}`} role="status">
              <Icon name={note.tone === 'good' ? 'ok' : 'warning'} size={14} /> {note.text}
            </p>
          )}
          <div className="help-actions">
            <span />
            <button type="button" className="btn btn-primary" data-autofocus onClick={close}>
              Close
            </button>
          </div>
        </>
      )}

      {view === 'importConfirm' && preview !== null && (
        <>
          <p className="help-text">Replace the current game with this save? The current game is overwritten and cannot be brought back unless you exported it.</p>
          <div className="settings-compare">
            <section aria-label="Current game">
              <h3 className="welcome-sub">Current game</h3>
              <dl className="kv">
                {stateSummary(store.getState()).map((r) => (
                  <div key={r.label} className="kv-row">
                    <dt>{r.label}</dt>
                    <dd>
                      <span className="num">{r.value}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
            <section aria-label="Imported save">
              <h3 className="welcome-sub">Imported save</h3>
              <dl className="kv">
                {preview.rows.map((r) => (
                  <div key={r.label} className="kv-row">
                    <dt>{r.label}</dt>
                    <dd>
                      <span className="num">{r.value}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
          <div className="help-actions">
            <button
              type="button"
              className="btn"
              data-autofocus
              onClick={() => {
                setView('main')
                setPreview(null)
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                session.applyImport(preview.state)
                close()
              }}
            >
              <span className="btn-main">Replace my game</span>
            </button>
          </div>
        </>
      )}

      {view === 'resetConfirm' && (
        <>
          <p className="help-text">
            Reset the game? Every building, creature and stock is deleted and a new run starts. The stored save is overwritten. Export a backup first if you might want it.
          </p>
          <div className="help-actions">
            <button type="button" className="btn" data-autofocus onClick={() => setView('main')}>
              Keep my game
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                session.resetGame()
                close()
              }}
            >
              <span className="btn-main">
                <Icon name="remove" size={14} /> Reset game
              </span>
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}

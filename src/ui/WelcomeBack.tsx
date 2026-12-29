// Welcome back (plan Step 21): a modal <dialog> shown after offline or hidden-tab catch-up. Game voice
// for the time away, the stock gained and the hungry note; the Assessors' part (goods offered, shield before
// and after, lockdown, tier) sits in a ledger-style block. Deferred while the end receipt, the load
// notice, help or settings are open (it stays queued in `ui.welcome`). The game is paused while it is
// open and resumes at the previous speed on "Back to work".

import { useEffect, useRef } from 'react'
import Icon from './Icon.tsx'
import { hasLedgerPart, welcomeReady } from './offlineView.ts'
import { createPauseGuard } from './pauseGuard.ts'
import type { GameStore, Snapshot } from './store.ts'
import type { UiState, UiStore } from './uiState.ts'

function signed(n: number): string {
  return n > 0 ? `+${n.toLocaleString('en-US')}` : `\u2212${Math.abs(n).toLocaleString('en-US')}`
}

export default function WelcomeBack({ store, uiStore, snap, ui }: { store: GameStore; uiStore: UiStore; snap: Snapshot; ui: UiState }) {
  const ready = welcomeReady(snap, ui)
  const ref = useRef<HTMLDialogElement>(null)
  const guard = useRef(createPauseGuard(store))
  useEffect(() => {
    const d = ref.current
    if (!ready || d === null) return undefined
    if (!d.open) d.showModal()
    d.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true })
    // The button sits at the end: a long dialog on a phone must still open at its title.
    d.scrollTop = 0
    const g = guard.current
    g.engage()
    // Another dialog took over (or this one closed): hand the speed back.
    return () => g.release()
  }, [ready])
  const v = ui.welcome
  if (!ready || v === null) return null
  const close = (): void => uiStore.set({ welcome: null })
  const ledgerNotes = v.notes.filter((n) => n.voice === 'ledger')
  const gameNotes = v.notes.filter((n) => n.voice === 'game')
  const delta = v.shieldAfter - v.shieldBefore
  return (
    <dialog
      ref={ref}
      className="help-dialog welcome-dialog"
      aria-labelledby="welcome-title"
      aria-describedby="welcome-text"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <h2 id="welcome-title" className="help-title">
        <Icon name="clock" size={18} /> Welcome back
      </h2>
      <dl className="kv">
        <div className="kv-row">
          <dt>Time away</dt>
          <dd>
            <span className="num">{v.away}</span>
          </dd>
        </div>
        {v.cappedNote !== null && (
          <div className="kv-row">
            <dt>Counted</dt>
            <dd>
              <span className="num">{v.counted}</span>
            </dd>
          </div>
        )}
      </dl>
      <p id="welcome-text" className="help-text">
        {v.cappedNote ?? 'The creatures kept working at a slower pace while you were gone.'}
      </p>
      {v.planets.length === 0 ? (
        <p className="help-text">Nothing new reached the stores.</p>
      ) : (
        v.planets.map((p) => (
          <section key={p.planet} className="welcome-planet" aria-label={`${p.name} stock gained`}>
            <h3 className="welcome-sub">{p.name}</h3>
            <dl className="kv">
              {p.rows.map((r) => (
                <div key={r.id} className="kv-row">
                  <dt>{r.name}</dt>
                  <dd>
                    <span className={`num ${r.delta > 0 ? 'welcome-up' : 'welcome-down'}`}>
                      {r.delta > 0 ? '\u25B2' : '\u25BC'} {signed(r.delta)}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))
      )}
      {gameNotes.map((n) => (
        <p key={n.id} className="welcome-note">
          <Icon name={n.id === 'ranOut' ? 'warning' : 'hungry'} size={16} /> {n.text}
        </p>
      ))}
      {hasLedgerPart(v) && (
        <section className="welcome-ledger" aria-label="The Assessors' account">
          <p className="welcome-ledger-head">The Assessors &middot; Account</p>
          <dl className="kv">
            {v.offered.map((o) => (
              <div key={o.id} className="kv-row">
                <dt>{o.label} offered</dt>
                <dd>
                  <span className="num">{o.qty}</span>
                </dd>
              </div>
            ))}
            <div className="kv-row">
              <dt>Shield</dt>
              <dd>
                <span className="num">
                  {v.shieldBefore} &rarr; {v.shieldAfter}
                </span>{' '}
                <span className="num welcome-delta">
                  {delta === 0 ? '(no change)' : `(${delta > 0 ? '\u25B2' : '\u25BC'} ${signed(delta)})`}
                </span>
              </dd>
            </div>
            <div className="kv-row">
              <dt>Drained</dt>
              <dd>
                <span className="num">{v.drained > 0 ? `\u2212${v.drained}` : '0'}</span>
              </dd>
            </div>
            <div className="kv-row">
              <dt>Remitted</dt>
              <dd>
                <span className="num">{v.gained > 0 ? `+${v.gained}` : '0'}</span>
              </dd>
            </div>
          </dl>
          {ledgerNotes.map((n) => (
            <p key={n.id} className="welcome-ledger-note">
              <Icon name="warning" size={14} /> {n.text}
            </p>
          ))}
        </section>
      )}
      <div className="help-actions">
        <button type="button" className="btn btn-primary" data-autofocus onClick={close}>
          Back to work
        </button>
      </div>
    </dialog>
  )
}

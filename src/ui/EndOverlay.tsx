// Tribute receipt (plan Steps 22 and T2-5), the Assessors' receipt in ledger style: a native modal
// <dialog> shown while `tribute.tier - 1 > flags.receiptSeen`, covering tier `receiptSeen + 1`. Goods,
// rewards, shield, creatures, best traits and the milestone times are key-value rows; "Keep building"
// sends `dismissEnd`. Esc does the same. Decision (Step 22): the game PAUSES while the receipt is open,
// so the shield does not drain while the player reads, and resumes at the previous speed once no
// receipt is left. A second unseen receipt replaces the first in the same dialog.

import { useEffect, useRef } from 'react'
import { dismissEndAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { endView, endVisible } from './endView.ts'
import Icon from './Icon.tsx'
import type { Snapshot } from './store.ts'

export default function EndOverlay({ ctx, snap }: { ctx: Ctx; snap: Snapshot }) {
  const visible = endVisible(snap.state)
  const ref = useRef<HTMLDialogElement>(null)
  const pausedByUs = useRef(false)
  const { store } = ctx
  const receipt = snap.state.flags.receiptSeen
  useEffect(() => {
    const d = ref.current
    if (!visible || d === null) return
    if (!d.open) {
      d.showModal()
      if (store.getSnapshot().speed !== 0) {
        store.togglePause()
        pausedByUs.current = true
      }
    }
    d.scrollTop = 0
    d.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true })
    // The button sits at the end: a long dialog on a phone must still open at its title.
    d.scrollTop = 0
  }, [visible, receipt, store])
  if (!visible) return null
  const { defs } = store
  const v = endView(snap.state, defs)
  const keepBuilding = (): void => {
    dismissEndAction(ctx)
    if (endVisible(store.getState())) return
    if (pausedByUs.current && store.getSnapshot().speed === 0) store.togglePause()
    pausedByUs.current = false
  }
  return (
    <dialog
      ref={ref}
      className="end-dialog"
      aria-labelledby="end-title"
      aria-describedby="end-text"
      onCancel={(e) => {
        e.preventDefault()
        keepBuilding()
      }}
    >
      <p className="end-head">The Assessors &middot; Receipt</p>
      <h2 id="end-title" className="end-title">
        <Icon name="tribute" size={20} /> {v.title}
      </h2>
      <p id="end-text" className="end-text">
        {v.text}
      </p>
      <dl className="kv end-kv">
        <div className="kv-row">
          <dt>{v.goods} remitted</dt>
          <dd>
            <span className="num">{v.remitted}</span>
          </dd>
        </div>
        {v.rewards.map((r) => (
          <div key={r.label} className="kv-row">
            <dt>{r.label}</dt>
            <dd>
              <span className="num">{r.value}</span>
            </dd>
          </div>
        ))}
        <div className="kv-row">
          <dt>Shield</dt>
          <dd>
            <span className="num">{v.shield}</span> / 100
          </dd>
        </div>
        <div className="kv-row">
          <dt>Creatures</dt>
          <dd>
            <span className="num">{v.creatures}</span>
          </dd>
        </div>
        <div className="kv-row">
          <dt>Ship round trips</dt>
          <dd>
            <span className="num">{v.trips}</span>
          </dd>
        </div>
      </dl>
      {v.best.length > 0 && (
        <>
          <h3 className="end-sub">Best of the stable</h3>
          <dl className="kv end-kv">
            {v.best.map((b) => (
              <div key={b.trait} className="kv-row">
                <dt>{b.label}</dt>
                <dd>
                  <span className="num">{b.value}</span> <span className="end-who">{b.who}</span>
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <h3 className="end-sub">Milestones</h3>
      <dl className="kv end-kv">
        {v.milestones.map((m) => (
          <div key={m.id} className="kv-row">
            <dt>{m.label}</dt>
            <dd>
              <span className="num">{m.time}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="end-note">The account continues. The shield still drains and the levy still applies. The game is paused until the account is acknowledged.</p>
      <button type="button" className="btn btn-ledger" data-autofocus onClick={keepBuilding}>
        Keep building
      </button>
    </dialog>
  )
}

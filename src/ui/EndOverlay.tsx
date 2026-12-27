// Tier-1 end summary (plan Steps 20 and 22), the Assessors' receipt in ledger style: a native modal
// <dialog> shown while `tribute.tier - 1 > flags.receiptSeen`. Seals, shield, creatures, best
// traits and the milestone times are key-value rows; "Keep building" sends `dismissEnd`. Esc does
// the same. Decision (Step 22): the game PAUSES while the receipt is open, so the shield does not
// drain while the player reads, and resumes at the previous speed on "Keep building". It
// is only mounted while visible, so it opens once per run.

import { useEffect, useRef } from 'react'
import { dismissEndAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { tierComplete } from './copy.ts'
import { endView, endVisible } from './endView.ts'
import Icon from './Icon.tsx'
import type { Snapshot } from './store.ts'

export default function EndOverlay({ ctx, snap }: { ctx: Ctx; snap: Snapshot }) {
  const visible = endVisible(snap.state)
  const ref = useRef<HTMLDialogElement>(null)
  const pausedByUs = useRef(false)
  const { store } = ctx
  useEffect(() => {
    const d = ref.current
    if (visible && d !== null && !d.open) {
      d.showModal()
      d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
      if (store.getSnapshot().speed !== 0) {
        store.togglePause()
        pausedByUs.current = true
      }
    }
  }, [visible, store])
  if (!visible) return null
  const { defs } = store
  const v = endView(snap.state, defs)
  const tier = defs.tuning.tiers[0]
  const keepBuilding = (): void => {
    if (pausedByUs.current && store.getSnapshot().speed === 0) store.togglePause()
    pausedByUs.current = false
    dismissEndAction(ctx)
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
        <Icon name="tribute" size={20} /> First tithe received
      </h2>
      <p id="end-text" className="end-text">
        {tierComplete(1, tier?.needed ?? v.remitted, 2, tier?.bonusSlotsPerPlanet ?? 0, v.goods.toLowerCase())}
      </p>
      <dl className="kv end-kv">
        <div className="kv-row">
          <dt>{v.goods} remitted</dt>
          <dd>
            <span className="num">{v.remitted}</span>
          </dd>
        </div>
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

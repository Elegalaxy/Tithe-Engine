// Tier-1 end summary overlay (plan Step 20), ledger style: a native modal <dialog> shown while
// `flags.tier1Complete && !flags.endSeen`. Seals, shield, creatures and the milestone times are
// key-value rows; "Continue" sends `dismissEnd` and the game goes on (upkeep continues). Escape does the
// same. The dialog is only mounted while visible, so it opens once per run.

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
  useEffect(() => {
    const d = ref.current
    if (visible && d !== null && !d.open) d.showModal()
  }, [visible])
  if (!visible) return null
  const { defs } = ctx.store
  const v = endView(snap.state, defs)
  const tier = defs.tuning.tiers[0]
  return (
    <dialog
      ref={ref}
      className="end-dialog"
      aria-labelledby="end-title"
      onCancel={(e) => {
        e.preventDefault()
        dismissEndAction(ctx)
      }}
    >
      <p className="end-head">The Assessors &middot; Receipt</p>
      <h2 id="end-title" className="end-title">
        <Icon name="tribute" size={20} /> First tithe received
      </h2>
      <p className="end-text">{tierComplete(1, tier?.needed ?? v.sealsRemitted, 2, tier?.bonusSlotsPerPlanet ?? 0)}</p>
      <dl className="kv end-kv">
        <div className="kv-row">
          <dt>Seals remitted</dt>
          <dd>
            <span className="num">{v.sealsRemitted}</span>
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
      <p className="end-note">The account continues. The shield still drains and the levy still applies.</p>
      <button type="button" className="btn btn-ledger" autoFocus onClick={() => dismissEndAction(ctx)}>
        Continue
      </button>
    </dialog>
  )
}

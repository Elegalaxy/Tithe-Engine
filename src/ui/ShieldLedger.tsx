// The Assessors' ledger strip (UI_DESIGN section 2), Assessor style: cold, geometric, small
// caps, square corners. Real state: shield points, `flags.landedOnMire` and tribute progress.
// Stage logic lives in `ledger.ts`. Fixed height (120 px; 56 px compact bar below 768 px, tap
// to expand into an overlay) so a stage change never shifts the layout. Meaning is carried by
// the stamp icon, the words and the frame pattern, never by colour alone.

import { useState } from 'react'
import type { IconName } from './art/shapes.ts'
import Icon from './Icon.tsx'
import { drainPerMinute, drainText, ledgerStage, nextLevyTicks, noticeBelowPoints, shieldPoints, stampShort, stampText, tributeProgress } from './ledger.ts'
import { clockText } from './format.ts'
import type { LedgerStage } from './ledger.ts'
import type { GameStore, Snapshot } from './store.ts'

const STAMP_ICON: Record<LedgerStage, IconName> = {
  grace: 'grace',
  standing: 'standing',
  notice: 'notice',
  levy: 'levy',
  lockdown: 'lockdown',
}

export default function ShieldLedger({ store, snap, planetName }: { store: GameStore; snap: Snapshot; planetName: string }) {
  const [open, setOpen] = useState(false)
  const { defs } = store
  const state = snap.state
  const stage = ledgerStage(state, defs)
  const exact = shieldPoints(state)
  const points = Math.floor(exact)
  const fill = Math.max(0, Math.min(100, exact))
  const cut = defs.tuning.shield.cutBelowPoints
  const notice = noticeBelowPoints(defs)
  const lockEnd = defs.tuning.shield.lockdownEndsAtPoints
  const { offered, needed, goods } = tributeProgress(state, defs)
  const levyTicks = nextLevyTicks(state, defs)
  const nextLevy = levyTicks === null ? null : clockText(levyTicks)
  const drain = drainText(drainPerMinute(state, defs))
  const hatchTo = stage === 'lockdown' ? lockEnd : stage === 'levy' ? cut : 0
  const ticks = [notice, cut, lockEnd]
  const emphasised = stage === 'notice' ? notice : stage === 'lockdown' ? lockEnd : stage === 'levy' ? cut : null

  return (
    <section
      className={`ledger ledger-${stage}${open ? ' is-open' : ''}`}
      aria-label="The Assessors' ledger"
      data-stage={stage}
    >
      <button
        type="button"
        className="ledger-compact"
        aria-expanded={open}
        aria-controls="ledger-body"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name={STAMP_ICON[stage]} size={20} />
        <span className="ledger-compact-stamp">{stampShort(stage)}</span>
        <span className="num ledger-compact-shield">{points}</span>
        <span className="num ledger-compact-tribute">
          {offered}/{needed} {goods}
        </span>
      </button>
      <div className="ledger-body" id="ledger-body">
        <p className="ledger-head">
          <span className="ledger-title">The Assessors &middot; Account of {planetName}</span>
          <span className="ledger-drain num" title="Shield points lost per minute">
            {drain}
          </span>
        </p>
        <div className="ledger-row">
          <span className="ledger-value num">{points}</span>
          <div className="ledger-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={points} aria-label="Shield">
            <div className="ledger-track">
              <div className="ledger-fill" style={{ width: `${fill}%` }} />
              {hatchTo > 0 && <div className="ledger-hatch" style={{ width: `${Math.min(fill, hatchTo)}%` }} />}
              {ticks.map((t) => (
                <span key={t} className={`ledger-tick${emphasised === t ? ' is-emphasised' : ''}`} style={{ left: `${t}%` }} />
              ))}
            </div>
            <div className="ledger-scale" aria-hidden="true">
              {ticks.map((t) => (
                <span key={t} className="num" style={{ left: `${t}%` }}>
                  {t}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="ledger-foot">
          <span className="ledger-stamp">
            <Icon name={STAMP_ICON[stage]} size={16} />
            <span>{stampText(stage, defs, nextLevy)}</span>
          </span>
          <span className="ledger-tribute num">
            {offered} / {needed} {goods}
          </span>
        </div>
      </div>
    </section>
  )
}

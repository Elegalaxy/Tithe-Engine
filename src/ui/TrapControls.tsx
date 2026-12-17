// Trap controls in the Inspector (TB5): status chip, bait select, Load bait with its reason, bait held,
// next catch countdown and the catch progress bar. The Remove refund line lives on the Inspector's
// Remove button (`trapRefundText`). Reads the throttled snapshot; sim rules decide everything.

import type { PlanetId, Trap } from '../sim/types.ts'
import { loadBaitAction, setBaitAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import ActionButton from './ActionButton.tsx'
import { itemIconName } from './art/shapes.ts'
import Icon from './Icon.tsx'
import type { SpotTarget } from './guide.ts'
import { baitOptions, nextCatchText, trapView } from './penView.ts'
import type { Snapshot } from './store.ts'
import { loadBaitPlan, loadBaitReason } from './trapControlsView.ts'

export default function TrapControls({ ctx, snap, b, planet, why: status, spot = null }: { ctx: Ctx; snap: Snapshot; b: Trap; planet: PlanetId; why: string | null; spot?: SpotTarget | null }) {
  const { defs } = ctx.store
  const cfg = defs.tuning.trap
  const v = trapView(snap.state, defs, planet, b, 0)
  const loadWhy = loadBaitReason(snap.state, defs, planet, b)
  const plan = loadBaitPlan(snap.state, defs, planet, b)
  const at = { x: b.x, y: b.y }
  const sub = loadWhy === null && b.bait !== null ? `Moves up to ${plan.take} ${defs.items[b.bait]?.name ?? b.bait} from stock (have ${plan.have})` : undefined
  const pct = Math.round(v.progress * 100)
  return (
    <>
      <dl className="kv">
        <div className="kv-row">
          <dt>Status</dt>
          <dd>
            <span className={`chip chip-${v.tone}`}>
              <Icon name={v.icon} size={14} />
              {v.word}
            </span>
          </dd>
        </div>
        <div className="kv-row">
          <dt>Position</dt>
          <dd>
            <span className="num">
              {b.x}, {b.y}
            </span>
          </dd>
        </div>
        <div className="kv-row">
          <dt>Bait held</dt>
          <dd>
            {b.bait !== null && <Icon name={itemIconName(b.bait)} size={14} />}{' '}
            <span className="num">
              {b.buffer} / {cfg.bufferCap}
            </span>
          </dd>
        </div>
        <div className="kv-row">
          <dt>Next catch</dt>
          <dd>
            <span className="num">{nextCatchText(v)}</span>
          </dd>
        </div>
      </dl>
      {status !== null && (
        <p className="why">
          <Icon name="warning" size={14} />
          {status}
        </p>
      )}
      <div className="progress" role="progressbar" aria-label="Catch progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span className="progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <label className="field trap-field" htmlFor="trap-bait-select">
        <span className="field-label">
          Bait (uses <span className="num">{cfg.baitCost}</span> per catch)
        </span>
        <select
          id="trap-bait-select"
          className={spot === 'trap-bait' ? 'select is-spot' : 'select'}
          value={b.bait ?? ''}
          onChange={(e) => setBaitAction(ctx, at, e.target.value === '' ? null : e.target.value)}
        >
          <option value="">None</option>
          {baitOptions(defs, planet).map((o) => (
            <option key={o.item} value={o.item}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <div className="trap-load">
        <ActionButton ctx={ctx} icon={b.bait === null ? 'trap' : itemIconName(b.bait)} label="Load bait" sub={sub} reason={loadWhy} primary spot={spot === 'trap-load'} onAct={() => loadBaitAction(ctx, at)} />
      </div>
      {loadWhy !== null && b.bait !== null && (
        <p className="pal-reason">
          <Icon name="warning" size={14} /> {loadWhy}
        </p>
      )}
    </>
  )
}

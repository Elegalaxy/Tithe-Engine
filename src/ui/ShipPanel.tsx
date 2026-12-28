// Ship panel (plan Step 20): status chip and place, the repair cost with a reason (before the first
// repair), then timer bar, cargo `n / cap`, fuel check and trips as key-value rows, and one manifest
// editor per origin planet (quota steppers, an "Add item" select, warnings for quotas that draw on
// stock). Once Rime is charted, a Route section picks the short route or the loop. Rules are in `shipView.ts` and the sim; the sim's reject reasons are toasted by the actions.

import { repairShipAction, setManifestAction, setRouteAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import ActionButton from './ActionButton.tsx'
import { itemIconName } from './art/shapes.ts'
import type { IconName } from './art/shapes.ts'
import Icon from './Icon.tsx'
import { knownPlanets } from './knownPlanets.ts'
import { secondsText } from './penView.ts'
import { cargoView, fuelView, manifestView, parseQuota, repairReason, repairRows, routeView, shipHead, shipTimer, stepQuota } from './shipView.ts'
import type { ManifestView, RouteView } from './shipView.ts'
import type { Snapshot } from './store.ts'

const STATUS_CHIP: Record<string, { tone: string; icon: IconName }> = {
  unrepaired: { tone: 'warn', icon: 'warning' },
  traveling: { tone: 'info', icon: 'ship' },
  noFuel: { tone: 'bad', icon: 'blocked' },
  docked: { tone: 'good', icon: 'ok' },
}

function Meter({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = max <= 0 ? 0 : Math.round((Math.max(0, Math.min(max, value)) / max) * 100)
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <span className="progress-fill" style={{ width: `${pct}%` }} />
    </div>
  )
}

function RoutePicker({ ctx, view }: { ctx: Ctx; view: RouteView }) {
  return (
    <section className="panel" aria-label="Route">
      <h2 className="panel-title">Route</h2>
      <div role="radiogroup" aria-label="Ship route">
        {view.options.map((o) => (
          <div key={o.route}>
            <label className="check-row">
              <input
                type="radio"
                name="ship-route"
                checked={o.selected}
                disabled={view.why !== null}
                onChange={() => setRouteAction(ctx, o.route)}
              />
              {o.name}
            </label>
            <dl className="kv">
              <div className="kv-row">
                <dt>Stops</dt>
                <dd>{o.stops}</dd>
              </div>
              <div className="kv-row">
                <dt>Fuel per round</dt>
                <dd>
                  <span className="num">{o.fuel}</span>
                </dd>
              </div>
              <div className="kv-row">
                <dt>Flight time per round</dt>
                <dd>
                  <span className="num">{secondsText(o.flightSeconds)}</span>
                </dd>
              </div>
            </dl>
          </div>
        ))}
      </div>
      {view.why !== null && (
        <p className="why">
          <Icon name="warning" size={14} /> {view.why}
        </p>
      )}
      <p className="hint">Everything unloads at every stop. Rime sends on only what its manifest lists.</p>
    </section>
  )
}

function Manifest({ ctx, view }: { ctx: Ctx; view: ManifestView }) {
  const { defs } = ctx.store
  const max = view.capacity
  const fromName = defs.planets[view.from]?.name ?? view.from
  const toName = defs.planets[view.to]?.name ?? view.to
  const set = (item: string, qty: number): void => {
    setManifestAction(ctx, view.from, item, qty)
  }
  return (
    <section className="panel" aria-label={`Manifest from ${fromName}`}>
      <h2 className="panel-title">
        Load at {fromName} <span className="manifest-route">for {toName}</span>
        <span className="num panel-count" title="Quota total / hold capacity">
          {view.total} / {view.capacity}
        </span>
      </h2>
      {view.rows.length === 0 ? (
        <p className="empty-note">Nothing is loaded here. Add an item to send it to {toName}.</p>
      ) : (
        <ul className="quota-list">
          {view.rows.map((r) => (
            <li key={r.item} className="quota-row">
              <span className="quota-name">
                <Icon name={itemIconName(r.item)} size={18} />
                <span className="quota-label">
                  {r.name}
                  <span className="quota-stock">
                    in stock <span className="num">{r.stock}</span>
                  </span>
                </span>
              </span>
              <span className="stepper" role="group" aria-label={`${r.name} quota`}>
                <button
                  type="button"
                  className="stepper-btn"
                  aria-label={`Decrease ${r.name.toLowerCase()} quota`}
                  onClick={() => set(r.item, stepQuota(r.qty, -1, max))}
                >
                  <Icon name="minus" size={16} />
                </button>
                <input
                  key={r.qty}
                  className="stepper-input num"
                  type="text"
                  inputMode="numeric"
                  aria-label={`${r.name} quota, 0 to ${max}`}
                  defaultValue={r.qty}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                  }}
                  onBlur={(e) => {
                    const q = parseQuota(e.currentTarget.value, max)
                    if (q === null) e.currentTarget.value = String(r.qty)
                    else if (q !== r.qty) set(r.item, q)
                  }}
                />
                <button
                  type="button"
                  className="stepper-btn"
                  aria-label={`Increase ${r.name.toLowerCase()} quota`}
                  disabled={r.qty >= max}
                  onClick={() => set(r.item, stepQuota(r.qty, 1, max))}
                >
                  <Icon name="plus" size={16} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {view.addable.length > 0 && (
        <label className="field" htmlFor={`quota-add-${view.from}`}>
          <span className="field-label">Add an item to load</span>
          <select
            id={`quota-add-${view.from}`}
            className="select"
            value=""
            onChange={(e) => {
              if (e.target.value !== '') set(e.target.value, 1)
            }}
          >
            <option value="">Choose an item</option>
            {view.addable.map((a) => (
              <option key={a.item} value={a.item}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {view.warnings.map((w) => (
        <p key={w} className="why">
          <Icon name="warning" size={14} /> {w}
        </p>
      ))}
    </section>
  )
}

export default function ShipPanel({ ctx, snap }: { ctx: Ctx; snap: Snapshot }) {
  const { defs } = ctx.store
  const s = snap.state
  const head = shipHead(s, defs)
  const chip = STATUS_CHIP[head.status] ?? STATUS_CHIP.docked
  const timer = shipTimer(s, defs)
  const cargo = cargoView(s, defs)
  const fuel = fuelView(s, defs)
  const why = repairReason(s, defs)
  const planets = knownPlanets(s, defs)
  const route = routeView(s, defs)
  return (
    <>
      <section className="panel" aria-label="Ship">
        <h2 className="panel-title">
          Ship
          <span className={`chip chip-${chip.tone} ship-chip`}>
            <Icon name={chip.icon} size={14} />
            {head.word}
          </span>
        </h2>
        <p className="ship-where">{head.where}</p>
        {!s.ship.repaired ? (
          <>
            <p className="hint">Repair it once. After that it flies Ember and Mire by itself.</p>
            <ul className="cost-grid" aria-label="Repair cost">
              {repairRows(s, defs).map((r) => {
                const short = r.have < r.need
                return (
                  <li key={r.item} className="cost-cell">
                    <Icon name={itemIconName(r.item)} size={18} />
                    <span className="cost-name">{r.name}</span>
                    <span className="num cost-qty">
                      {r.have} / {r.need}
                    </span>
                    <span className={short ? 'cost-flag is-short' : 'cost-flag'}>
                      <Icon name={short ? 'warning' : 'ok'} size={12} />
                      {short ? `${r.need - r.have} short` : 'Enough'}
                    </span>
                  </li>
                )
              })}
            </ul>
            <ActionButton
              ctx={ctx}
              icon="ship"
              label="Repair ship"
              sub={repairRows(s, defs).map((r) => `${r.need} ${r.name.toLowerCase()}`).join(', ')}
              reason={why}
              primary
              onAct={() => repairShipAction(ctx)}
            />
            <p className="pal-reason">
              {why !== null && (
                <>
                  <Icon name="warning" size={14} /> {why}
                </>
              )}
            </p>
          </>
        ) : (
          <>
            {timer !== null && (
              <div className="ship-timer">
                <dl className="kv">
                  <div className="kv-row">
                    <dt>{timer.label}</dt>
                    <dd>
                      <span className="num ship-time">{timer.secondsLeft === null ? '' : secondsText(timer.secondsLeft)}</span>
                    </dd>
                  </div>
                </dl>
                <Meter label={timer.label} value={timer.progress} max={1} />
              </div>
            )}
            <dl className="kv ship-kv">
              <div className="kv-row">
                <dt>Cargo</dt>
                <dd>
                  <span className="num">
                    {cargo.total} / {cargo.capacity}
                  </span>
                </dd>
              </div>
              <div className="kv-row">
                <dt>
                  {`Ember stock ${fuel.name.toLowerCase()} to leave`}
                </dt>
                <dd>
                  <Icon name={fuel.enough ? 'ok' : 'warning'} size={14} />{' '}
                  <span className="num">
                    {fuel.have} / {fuel.need}
                  </span>
                  <span className="visually-hidden">{fuel.enough ? ' enough' : ' not enough'}</span>
                </dd>
              </div>
              <div className="kv-row">
                <dt>Round trips</dt>
                <dd>
                  <span className="num">{s.ship.trips}</span>
                </dd>
              </div>
            </dl>
            <Meter label="Cargo hold" value={cargo.total} max={cargo.capacity} />
            <p className="ship-hold">
              {cargo.items.length === 0 ? (
                <span className="hint">Hold is empty.</span>
              ) : (
                cargo.items.map((c) => (
                  <span key={c.item} className="held-item" title={c.item === fuel.item ? `${c.name} cargo` : c.name}>
                    <Icon name={itemIconName(c.item)} size={14} />
                    <span className="num">{c.qty}</span>
                    <span className="visually-hidden">{c.item === fuel.item ? `${c.name} cargo` : c.name}</span>
                  </span>
                ))
              )}
            </p>
            <p className="hint">Loaded fuel is cargo. Cargo does not power the ship.</p>
            {head.status === 'noFuel' && (
              <p className="why">
                <Icon name="warning" size={14} /> Not enough {fuel.name.toLowerCase()} on {defs.planets.ember.name} to leave: needs {fuel.need - fuel.have} more.
              </p>
            )}
          </>
        )}
      </section>
      {route !== null && <RoutePicker ctx={ctx} view={route} />}
      {planets.map((p) => (
        <Manifest key={p} ctx={ctx} view={manifestView(s, defs, p)} />
      ))}
    </>
  )
}

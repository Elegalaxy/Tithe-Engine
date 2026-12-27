// Stock panel (plan Step 20): the active planet's stock as a table (item, quantity, net per minute;
// numbers right-aligned and tabular), essence, then the Assessors' account in the cold ledger style:
// shield, drain per minute, tribute `x / 25`, time to the next levy below the cut line, lockdown.
// Quantities use `compact()` above 10,000 and keep the exact value in the title.

import { linesReceived } from '../content/assessors.ts'
import type { PlanetId } from '../sim/types.ts'
import { itemIconName } from './art/shapes.ts'
import { compact } from './format.ts'
import Icon from './Icon.tsx'
import { drainText, stampShort } from './ledger.ts'
import type { Snapshot } from './store.ts'
import { accountView, netText, stockRows } from './stockView.ts'
import type { GameStore } from './store.ts'

export default function StockPanel({ store, snap, planet }: { store: GameStore; snap: Snapshot; planet: PlanetId }) {
  const { defs } = store
  const s = snap.state
  const rows = stockRows(s, defs, planet)
  const acct = accountView(s, defs)
  const planetName = defs.planets[planet].name
  const lines = linesReceived(s)
  return (
    <>
      <section className="panel" aria-label="Stock">
        <h2 className="panel-title">Stock on {planetName}</h2>
        <table className="stock-table">
          <caption className="visually-hidden">Items in stock on {planetName}, with net change per minute</caption>
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col" className="num-col">
                Stock
              </th>
              <th scope="col" className="num-col" title="Change per minute over the last 10 minutes">
                Net / min
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.item} className={r.qty === 0 ? 'is-empty' : undefined}>
                <th scope="row">
                  <Icon name={itemIconName(r.item)} size={16} /> {r.name}
                </th>
                <td className="num num-col" title={String(r.qty)}>
                  {compact(r.qty)}
                </td>
                <td className={`num num-col net${r.net !== null && r.net < 0 ? ' is-neg' : ''}`}>{netText(r.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="kv stock-kv">
          <div className="kv-row">
            <dt>Essence</dt>
            <dd>
              <Icon name="essence" size={14} /> <span className="num">{compact(s.essence)}</span>
            </dd>
          </div>
        </dl>
      </section>

      <section className="panel ledger-card" aria-label="The Assessors' account" data-stage={acct.stage}>
        <h2 className="ledger-card-title">The Assessors &middot; Account</h2>
        <dl className="kv">
          <div className="kv-row">
            <dt>Standing</dt>
            <dd>
              <span className="ledger-flag">{stampShort(acct.stage)}</span>
            </dd>
          </div>
          <div className="kv-row">
            <dt>Shield</dt>
            <dd>
              <span className="num">{acct.points}</span> / 100
            </dd>
          </div>
          <div className="kv-row">
            <dt>Drain</dt>
            <dd>
              <span className="num">{drainText(acct.drain)}</span>
            </dd>
          </div>
          <div className="kv-row">
            <dt>Tribute</dt>
            <dd>
              <span className="num">
                {acct.offered} / {acct.needed}
              </span>{' '}
              {acct.goods}
            </dd>
          </div>
          <div className="kv-row">
            <dt>Next levy</dt>
            <dd>
              <span className="num">{acct.nextLevy ?? 'none due'}</span>
            </dd>
          </div>
          <div className="kv-row">
            <dt>Lockdown</dt>
            <dd>
              <Icon name={acct.lockdown ? 'lockdown' : 'standing'} size={14} /> {acct.lockdown ? 'In force' : 'None'}
            </dd>
          </div>
        </dl>
        {lines.length > 0 && (
          <details className="correspondence">
            <summary>
              Correspondence <span className="num">({lines.length})</span>
            </summary>
            <ol>
              {lines.map((l) => (
                <li key={l.id}>{l.text}</li>
              ))}
            </ol>
          </details>
        )}
      </section>
    </>
  )
}

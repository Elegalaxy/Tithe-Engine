// Stock panel (plan Step 20): the active planet's stock as a table (item, quantity, net per minute;
// numbers right-aligned and tabular), essence, then the Assessors' account in the cold ledger style:
// shield, drain per minute, tribute `x / 25`, time to the next levy below the cut line, lockdown.
// Quantities use `compact()` above 10,000 and keep the exact value in the title. A switch swaps the
// stock table for what was made and used per minute (productionView.ts).

import { useState } from 'react'
import { linesReceived } from '../content/assessors.ts'
import type { PlanetId } from '../sim/types.ts'
import type { Problem } from './alerts.ts'
import { itemIconName } from './art/shapes.ts'
import { compact } from './format.ts'
import Icon from './Icon.tsx'
import { drainText, stampShort } from './ledger.ts'
import { productionRows, rateText } from './productionView.ts'
import type { Snapshot } from './store.ts'
import { accountView, netText, stockRows } from './stockView.ts'
import type { GameStore } from './store.ts'

function Rates({ rows, planetName }: { rows: ReturnType<typeof productionRows>; planetName: string }) {
  return (
    <>
      <table className="stock-table">
        <caption className="visually-hidden">Items made and used per minute on {planetName}, and harnesses waiting for each</caption>
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col" className="num-col" title="Made per minute">
              Made
            </th>
            <th scope="col" className="num-col" title="Used per minute">
              Used
            </th>
            <th scope="col" className="num-col" title="Harnesses waiting for this item">
              Waiting
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.item}>
              <th scope="row">
                <Icon name={itemIconName(r.item)} size={16} /> {r.name}
              </th>
              <td className="num num-col">{rateText(r.made)}</td>
              <td className="num num-col">{rateText(r.used)}</td>
              <td className="num num-col">{r.waiting}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.every((r) => r.made === null) && <p className="empty-note">No rates yet. They appear after a minute or two of play.</p>}
      <p className="empty-note">
        Made and Used are per minute, over up to 10 minutes. Made counts Intakes, pens and coal relief. Used counts Dispensers, troughs, feed tubes and
        launch fuel. Items belted straight between harnesses are not counted. Waiting is the number of harnesses short of that item.
      </p>
    </>
  )
}

export default function StockPanel({ store, snap, planet, alerts }: { store: GameStore; snap: Snapshot; planet: PlanetId; alerts: Problem[] }) {
  const [view, setView] = useState<'stock' | 'rates'>('stock')
  const { defs } = store
  const s = snap.state
  const rows = stockRows(s, defs, planet)
  const acct = accountView(s, defs)
  const planetName = defs.planets[planet].name
  const lines = linesReceived(s)
  return (
    <>
      <section className="panel" aria-label="Stock">
        <h2 className="panel-title">{view === 'stock' ? 'Stock' : 'Made and used'} on {planetName}</h2>
        <div className="segmented" role="group" aria-label="Stock view">
          <button type="button" className="seg-btn" aria-pressed={view === 'stock'} onClick={() => setView('stock')}>
            Stock
          </button>
          <button type="button" className="seg-btn" aria-pressed={view === 'rates'} onClick={() => setView('rates')}>
            Made and used
          </button>
        </div>
        {view === 'stock' ? (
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
        ) : (
          <Rates rows={productionRows(s, defs, planet, alerts)} planetName={planetName} />
        )}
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

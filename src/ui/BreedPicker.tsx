// Breed picker (plan Step 19, GAME_DESIGN 7): pick two penned creatures of one species, see the
// essence cost and the reason when breeding is not possible, then lay an egg. The second list only
// offers the first creature's species. The reason line has reserved height so nothing shifts.

import { useState } from 'react'
import type { Creature, PlanetId } from '../sim/types.ts'
import { breedAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import Icon from './Icon.tsx'
import { breedReason, pennedOf, speciesName } from './penView.ts'
import type { Snapshot } from './store.ts'

function label(ctx: Ctx, c: Creature): string {
  return `${speciesName(ctx.store.defs, c.species)} #${c.id} (S${c.speed} Y${c.yield} A${c.appetite})`
}

export default function BreedPicker({ ctx, snap, planet }: { ctx: Ctx; snap: Snapshot; planet: PlanetId }) {
  const { defs } = ctx.store
  const [aRaw, setA] = useState('')
  const [bRaw, setB] = useState('')
  const penned = pennedOf(snap.state, planet)
  const a = penned.find((c) => String(c.id) === aRaw)
  const bOptions = penned.filter((c) => c.id !== a?.id && (a === undefined || c.species === a.species))
  const b = bOptions.find((c) => String(c.id) === bRaw)
  const reason = breedReason(snap.state, defs, a, b)
  const cost = defs.tuning.breeding.essenceCost
  return (
    <section className="panel" aria-label="Breeding">
      <h2 className="panel-title">Breeding</h2>
      <dl className="kv">
        <div className="kv-row">
          <dt>Cost</dt>
          <dd>
            <Icon name="essence" size={14} /> <span className="num">{cost}</span> essence
          </dd>
        </div>
        <div className="kv-row">
          <dt>You have</dt>
          <dd>
            <span className="num">{snap.state.essence}</span> essence
          </dd>
        </div>
      </dl>
      {penned.length < 2 ? (
        <p className="empty-note">Breeding needs two penned creatures of one species. Catch more with a trap.</p>
      ) : (
        <>
          <label className="field">
            <span className="field-label">First parent</span>
            <select
              className="select"
              value={a === undefined ? '' : aRaw}
              onChange={(e) => {
                setA(e.target.value)
                setB('')
              }}
            >
              <option value="">Pick a creature</option>
              {penned.map((c) => (
                <option key={c.id} value={c.id}>
                  {label(ctx, c)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Second parent (same species)</span>
            <select className="select" value={b === undefined ? '' : bRaw} onChange={(e) => setB(e.target.value)}>
              <option value="">Pick a creature</option>
              {bOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {label(ctx, c)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn btn-primary"
            aria-disabled={reason !== null}
            aria-describedby="breed-reason"
            onClick={() => {
              if (reason !== null) ctx.ui.showToast(reason)
              else if (a !== undefined && b !== undefined) breedAction(ctx, a.id, b.id)
            }}
          >
            <span className="btn-main">
              <Icon name="breed" /> Breed
            </span>
          </button>
          <p className="pal-reason" id="breed-reason">
            {reason !== null && (
              <>
                <Icon name="warning" size={14} /> {reason}
              </>
            )}
          </p>
        </>
      )}
    </section>
  )
}

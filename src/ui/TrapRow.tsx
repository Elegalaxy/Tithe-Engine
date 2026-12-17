// One trap building, temporary read-out in the Pen panel (TB2; TB5 replaces it with the inspector):
// position, bait select (each option says what it catches), Load bait, status chip, catch progress
// with a countdown, bait held, and one line saying what the trap waits for.

import { baitItems, baitSpecies } from '../sim/traps.ts'
import type { PlanetId, Trap } from '../sim/types.ts'
import { loadBaitAction, setBaitAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import Icon from './Icon.tsx'
import { secondsText, speciesName, trapView } from './penView.ts'
import type { Snapshot } from './store.ts'

export default function TrapRow({ ctx, snap, planet, trap, index, spot = false }: { ctx: Ctx; snap: Snapshot; planet: PlanetId; trap: Trap; index: number; spot?: boolean }) {
  const { defs } = ctx.store
  const v = trapView(snap.state, defs, planet, trap, index)
  const stockHave = trap.bait === null ? 0 : (snap.state.planets[planet].stock[trap.bait] ?? 0)
  const loadWhy =
    trap.bait === null ? 'Set a bait first' : trap.buffer >= defs.tuning.trap.bufferCap ? 'Bait is full' : stockHave <= 0 ? `No ${defs.items[trap.bait]?.name ?? trap.bait} in stock` : null
  const selectId = `trap-bait-${planet}-${index}`
  return (
    <li className="trap">
      <div className="trap-head">
        <span className="trap-title">
          <Icon name="trap" size={18} /> Trap <span className="num">{index + 1}</span> <span className="num">({trap.x}, {trap.y})</span>
        </span>
        <span className={`chip chip-${v.tone}`}>
          <Icon name={v.icon} size={14} />
          {v.word}
        </span>
      </div>
      <label className="field" htmlFor={selectId}>
        <span className="field-label">Bait (uses {defs.tuning.trap.baitCost} per catch)</span>
        <select
          id={selectId}
          className={spot ? 'select is-spot' : 'select'}
          value={trap.bait ?? ''}
          onChange={(e) => setBaitAction(ctx, { x: trap.x, y: trap.y }, e.target.value === '' ? null : e.target.value)}
        >
          <option value="">No bait</option>
          {baitItems(planet, defs).map((item) => {
            const sp = baitSpecies(planet, item, defs)
            return (
              <option key={item} value={item}>
                {defs.items[item]?.name ?? item}
                {sp === null ? '' : ` (catches ${speciesName(defs, sp)})`}
              </option>
            )
          })}
        </select>
      </label>
      <p className="trap-note">
        <span>
          Bait held <span className="num">{trap.buffer}</span> / <span className="num">{defs.tuning.trap.bufferCap}</span>
        </span>
        <button type="button" className="btn" aria-disabled={loadWhy !== null} title={loadWhy ?? undefined} onClick={() => (loadWhy === null ? loadBaitAction(ctx, { x: trap.x, y: trap.y }) : ctx.ui.showToast(loadWhy))}>
          Load bait
        </button>
      </p>
      <div className="progress" role="progressbar" aria-label={`Trap ${index + 1} catch progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v.progress * 100)}>
        <span className="progress-fill" style={{ width: `${Math.round(v.progress * 100)}%` }} />
      </div>
      <p className="trap-note">
        <span>{v.note}</span>
        <span className="num trap-time">{v.secondsLeft === null ? '' : secondsText(v.secondsLeft)}</span>
      </p>
    </li>
  )
}

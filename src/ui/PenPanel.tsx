// Pen panel (plan Step 19): slots `used / total` with Buy slots, trough `have / cap`, essence, the
// read-only trap summary (TB5; the controls are in the Inspector), the creature list (Rig / Top up / Retire, or Unrig / Top up when rigged),
// the Breed picker and the eggs with countdowns. Rig from here uses the empty harness currently
// selected on the grid; the harness Inspector offers the same from the other side.

import type { Building, Creature, PlanetId, Trap } from '../sim/types.ts'
import { buySlotsAction, retireAction, rigAction, showTrapAction, topUpAction, unrigAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { itemIconName } from './art/shapes.ts'
import ActionButton from './ActionButton.tsx'
import BreedPicker from './BreedPicker.tsx'
import CreatureCard from './CreatureCard.tsx'
import Icon from './Icon.tsx'
import { creaturesOf, eggView, nextCatchText, penDropRates, retireEssence, rigReason, secondsText, slotsView, topUpItems, topUpReason, trapView, troughView } from './penView.ts'
import type { SpotTarget } from './guide.ts'
import RetireButton from './RetireButton.tsx'
import type { Snapshot } from './store.ts'

function PenCreature({ ctx, snap, c, harness, spot }: { ctx: Ctx; snap: Snapshot; c: Creature; harness: Building | undefined; spot: boolean }) {
  const { defs } = ctx.store
  const rigged = c.rig !== null
  const rigWhy = rigReason(snap.state, defs, c, harness)
  const feedWhy = topUpReason(snap.state, defs, c)
  const diet = defs.species[c.species]?.diet ?? ''
  const rigPlace = rigged ? snap.state.planets[c.planet].buildings.find((b) => b.id === c.rig) : undefined
  return (
    <li className="pen-item">
      <CreatureCard defs={defs} creature={c}>
        <p className="creature-where">
          <Icon name={rigged ? 'rig' : 'empty'} size={14} />
          {rigged ? (
            <>
              Rigged at <span className="num">{rigPlace === undefined ? '?' : `${rigPlace.x}, ${rigPlace.y}`}</span>
            </>
          ) : (
            'In the pen'
          )}
        </p>
        <div className="creature-btns">
          {rigged ? (
            <ActionButton ctx={ctx} icon="unrig" label="Unrig" reason={null} onAct={() => unrigAction(ctx, c.id)} />
          ) : (
            <ActionButton
              ctx={ctx}
              icon="rig"
              label="Rig"
              sub={rigWhy === null && harness !== undefined ? `Into ${harness.x}, ${harness.y}` : undefined}
              reason={rigWhy}
              spot={spot}
              onAct={() => harness !== undefined && rigAction(ctx, c.id, { x: harness.x, y: harness.y })}
            />
          )}
          <ActionButton
            ctx={ctx}
            icon="topUp"
            label="Top up"
            sub={feedWhy === null ? `${topUpItems(c.feed, defs)} ${defs.items[diet]?.name.toLowerCase() ?? diet}` : undefined}
            reason={feedWhy}
            onAct={() => topUpAction(ctx, c.id)}
          />
          <RetireButton
            essence={retireEssence(c, defs)}
            reason={rigged ? 'Unrig the creature first' : null}
            onConfirm={() => retireAction(ctx, c.id)}
          />
        </div>
        {(rigWhy !== null && !rigged) || feedWhy !== null ? (
          <p className="pal-reason">
            <Icon name="warning" size={14} /> {[!rigged ? rigWhy : null, feedWhy].filter((x) => x !== null).join(' · ')}
          </p>
        ) : null}
      </CreatureCard>
    </li>
  )
}

function TrapSummary({ ctx, snap, planet, trap, index, selected, spot }: { ctx: Ctx; snap: Snapshot; planet: PlanetId; trap: Trap; index: number; selected: boolean; spot: boolean }) {
  const { defs } = ctx.store
  const v = trapView(snap.state, defs, planet, trap, index)
  return (
    <li className={selected ? 'trap trap-sum is-selected' : 'trap trap-sum'}>
      <div className="trap-head">
        <span className="trap-title">
          <Icon name="trap" size={18} /> Trap <span className="num">{index + 1}</span> <span className="num">({trap.x}, {trap.y})</span>
        </span>
        <span className={`chip chip-${v.tone}`}>
          <Icon name={v.icon} size={14} />
          {v.word}
        </span>
      </div>
      <dl className="kv trap-sum-kv">
        <div className="kv-row">
          <dt>Bait</dt>
          <dd>
            {trap.bait === null ? (
              'None'
            ) : (
              <>
                <Icon name={itemIconName(trap.bait)} size={14} /> {defs.items[trap.bait]?.name ?? trap.bait}
              </>
            )}
          </dd>
        </div>
        <div className="kv-row">
          <dt>Held</dt>
          <dd>
            <span className="num">
              {trap.buffer} / {defs.tuning.trap.bufferCap}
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
      <button
        type="button"
        className={spot ? 'btn is-spot' : 'btn'}
        aria-pressed={selected}
        onClick={() => {
          showTrapAction(ctx, trap.id)
          document.querySelector('[aria-label="Inspector"]')?.scrollIntoView({ block: 'nearest' })
        }}
      >
        <span className="btn-main">
          <Icon name="rig" /> {selected ? 'Shown in Inspector' : 'Show'}
        </span>
      </button>
    </li>
  )
}

export default function PenPanel({ ctx, snap, planet, selectedId, spot = null }: { ctx: Ctx; snap: Snapshot; planet: PlanetId; selectedId: number | null; spot?: SpotTarget | null }) {
  const { defs } = ctx.store
  const p = snap.state.planets[planet]
  const slots = slotsView(snap.state, defs, planet)
  const trough = troughView(snap.state, defs, planet)
  const drops = penDropRates(snap.state, defs, planet)
  const traps = p.buildings.filter((b): b is Trap => b.kind === 'trap').sort((a, b) => a.id - b.id)
  const creatures = creaturesOf(snap.state, planet)
  const harness = selectedId === null ? undefined : p.buildings.find((b) => b.id === selectedId)
  const firstUnrigged = creatures.find((c) => c.rig === null)
  const eggs = p.eggs.map((e) => eggView(snap.state, defs, e))
  return (
    <>
      <section className="panel" aria-label="Pen">
        <h2 className="panel-title">Pen</h2>
        <dl className="kv">
          <div className="kv-row">
            <dt>Slots used</dt>
            <dd>
              <span className="num">
                {slots.used} / {slots.total}
              </span>
            </dd>
          </div>
          <div className="kv-row">
            <dt>Trough</dt>
            <dd>
              {trough.item !== null && <Icon name={itemIconName(trough.item)} size={14} />}{' '}
              <span className="num">
                {trough.have} / {trough.cap}
              </span>
            </dd>
          </div>
          <div className="kv-row">
            <dt title="Idle harvesters in the pen add these to stock, even when hungry">Pen drops / min</dt>
            <dd>
              {drops.length === 0 ? (
                'None'
              ) : (
                drops.map((d) => (
                  <span key={d.item} className="drop-rate">
                    <Icon name={itemIconName(d.item)} size={14} /> <span className="num">+{d.perMinute.toFixed(1)}</span> {defs.items[d.item]?.name.toLowerCase() ?? d.item}
                  </span>
                ))
              )}
            </dd>
          </div>
          <div className="kv-row">
            <dt>Essence</dt>
            <dd>
              <Icon name="essence" size={14} /> <span className="num">{snap.state.essence}</span>
            </dd>
          </div>
        </dl>
        <ActionButton
          ctx={ctx}
          icon="plus"
          label={slots.next === null ? 'Buy slots' : `Buy ${slots.next.amount} slots`}
          sub={slots.next === null ? undefined : `${slots.next.cost} ${defs.items[slots.next.item]?.name.toLowerCase() ?? slots.next.item}`}
          reason={slots.reason}
          onAct={() => buySlotsAction(ctx)}
        />
        <p className="pal-reason">
          {slots.reason !== null && (
            <>
              <Icon name="warning" size={14} /> {slots.reason}
            </>
          )}
        </p>
      </section>

      <section className="panel" aria-label="Traps">
        <h2 className="panel-title">Traps</h2>
        <ul className="trap-list">
          {traps.map((t, i) => (
            <TrapSummary key={t.id} ctx={ctx} snap={snap} planet={planet} trap={t} index={i} selected={selectedId === t.id} spot={spot === 'trap-show' && i === 0} />
          ))}
        </ul>
        {traps.length === 0 && <p className="empty-note">No traps. Place one from the palette (9).</p>}
      </section>

      <section className="panel" aria-label="Creatures">
        <h2 className="panel-title">
          Creatures <span className="num panel-count">{creatures.length}</span>
        </h2>
        {creatures.length === 0 ? (
          <p className="empty-note">No creatures yet. Set bait in a trap and wait for a catch.</p>
        ) : (
          <ul className="pen-list">
            {creatures.map((c) => (
              <PenCreature key={c.id} ctx={ctx} snap={snap} c={c} harness={harness} spot={spot === 'rig-btn' && c.id === firstUnrigged?.id} />
            ))}
          </ul>
        )}
      </section>

      <BreedPicker ctx={ctx} snap={snap} planet={planet} />

      <section className="panel" aria-label="Eggs">
        <h2 className="panel-title">
          Eggs <span className="num panel-count">{eggs.length}</span>
        </h2>
        {eggs.length === 0 ? (
          <p className="empty-note">No eggs. Breed two creatures to lay one.</p>
        ) : (
          <ul className="egg-list">
            {eggs.map((e) => (
              <li key={e.id} className="egg">
                <div className="trap-head">
                  <span className="trap-title">
                    <Icon name="egg" size={18} /> {e.species} egg
                  </span>
                  <span className="num egg-time">{secondsText(e.secondsLeft)}</span>
                </div>
                <div className="progress" role="progressbar" aria-label={`${e.species} egg hatching`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(e.progress * 100)}>
                  <span className="progress-fill" style={{ width: `${Math.round(e.progress * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

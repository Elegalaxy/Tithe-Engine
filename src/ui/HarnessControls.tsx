// Harness part of the Inspector (plan Step 19): the rigged creature's card, the recipe select for
// species with a choice, buffer pips (inputs and output), Top up and Unrig. An empty harness lists
// the penned creatures that can work it, each with a Rig button.

import { useState } from 'react'
import type { Building, Defs, PlanetId, RecipeDef } from '../sim/types.ts'
import { rigAction, setRecipeAction, setSide2Action, topUpAction, unrigAction, upgradeHarnessAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import ActionButton from './ActionButton.tsx'
import { itemIconName } from './art/shapes.ts'
import CreatureCard from './CreatureCard.tsx'
import { dirName } from './format.ts'
import { upgradeView } from './harnessUpgradeView.ts'
import Icon from './Icon.tsx'
import { hungerView, bufferPips, lostBatch, pennedOf, recipeChoices, rigCandidates, speciesIcon, speciesName, topUpItems, topUpReason } from './penView.ts'
import type { Snapshot } from './store.ts'
import { side2Dir } from '../sim/harness.ts'

type Harness = Extract<Building, { kind: 'harness' }>

function BufferRow({ label, icon, have, max }: { label: string; icon: ReturnType<typeof itemIconName>; have: number; max: number }) {
  return (
    <div className="kv-row">
      <dt>
        <Icon name={icon} size={14} /> {label}
      </dt>
      <dd>
        <span className="pips" aria-hidden="true">
          {bufferPips(have, max).map((on, i) => (
            <span key={i} className={on ? 'pip pip-wide is-on' : 'pip pip-wide'} />
          ))}
        </span>{' '}
        <span className="num">
          {have} / {max}
        </span>
      </dd>
    </div>
  )
}

// The recipe as icon + count: inputs, an arrow, the output (names are read out and shown on hover).
function RecipeIo({ defs, recipe }: { defs: Defs; recipe: RecipeDef }) {
  const part = (item: string, qty: number) => {
    const name = defs.items[item]?.name ?? item
    return (
      <li key={item} title={name}>
        <Icon name={itemIconName(item)} size={16} />
        <span className="num">{qty}</span>
        <span className="visually-hidden"> {name}</span>
      </li>
    )
  }
  return (
    <ul className="recipe-io" aria-label="Recipe inputs and output">
      {Object.entries(recipe.inputs).map(([item, qty]) => part(item, qty))}
      <li className="recipe-arrow">
        <Icon name="belt" size={16} />
        <span className="visually-hidden">makes</span>
      </li>
      {part(recipe.output, 1)}
    </ul>
  )
}

// Tier row: the bought tier with its second-output switch and feed tube, then the next upgrade once permitted.
function TierRow({ ctx, snap, b, planet }: { ctx: Ctx; snap: Snapshot; b: Harness; planet: PlanetId }) {
  const { defs } = ctx.store
  const at = { x: b.x, y: b.y }
  const up = upgradeView(snap.state, defs, planet, b.tier)
  if (b.tier === 1 && up === null) return null
  const creature = b.creatureId === null ? undefined : snap.state.creatures.find((c) => c.id === b.creatureId)
  const diet = creature === undefined ? undefined : defs.species[creature.species]?.diet
  const tubeText = diet === undefined ? 'Draws diet from stock' : `Draws ${defs.items[diet]?.name.toLowerCase() ?? diet} from stock`
  return (
    <div className="harness-tier">
      {b.tier > 1 && (
        <>
          <dl className="kv">
            <div className="kv-row">
              <dt>Harness tier</dt>
              <dd className="num">
                {b.tier} (output x{(defs.tuning.harness.outputPct[b.tier - 1] ?? 100) / 100})
              </dd>
            </div>
            {b.tier === 3 && (
              <div className="kv-row">
                <dt>Feed tube</dt>
                <dd>{tubeText}</dd>
              </div>
            )}
          </dl>
          <label className="check-row">
            <input type="checkbox" checked={b.side2} onChange={(e) => setSide2Action(ctx, at, e.target.checked)} />
            Second output ({dirName(side2Dir(b.dir))})
          </label>
        </>
      )}
      {up !== null && (
        <>
          <ActionButton ctx={ctx} icon="harness" label={`Upgrade to tier ${up.to}`} sub={up.cost} reason={up.reason} onAct={() => upgradeHarnessAction(ctx, at)} />
          {up.reason !== null && (
            <p className="pal-reason">
              <Icon name="warning" size={14} /> {up.reason}
            </p>
          )}
        </>
      )}
    </div>
  )
}

export default function HarnessControls({ ctx, snap, b, planet }: { ctx: Ctx; snap: Snapshot; b: Harness; planet: PlanetId }) {
  const { defs } = ctx.store
  const creature = b.creatureId === null ? undefined : snap.state.creatures.find((c) => c.id === b.creatureId)
  const at = { x: b.x, y: b.y }
  // A change that would throw away a running batch waits for a second press. `to` is absent for Unrig.
  const [pending, setPending] = useState<{ id: number; to?: string | null } | null>(null)
  if (creature === undefined) {
    const candidates = rigCandidates(snap.state, defs, planet, b)
    const pennedCount = pennedOf(snap.state, planet).length
    return (
      <div className="harness-controls">
        <h3 className="sub-title">Rig a creature</h3>
        {candidates.length === 0 ? (
          <p className="empty-note">
            {pennedCount === 0
              ? 'No creatures in the pen. Catch one with a trap (Pen tab).'
              : 'No penned creature can work this tile. Harvesters need a deposit; processors need a plain tile.'}
          </p>
        ) : (
          <ul className="rig-list">
            {candidates.map((c) => {
              const h = hungerView(c.feed, defs)
              return (
                <li key={c.id} className="rig-item">
                  <span className="rig-name">
                    <Icon name={speciesIcon(c.species)} size={18} />
                    <span>
                      {speciesName(defs, c.species)} <span className="creature-id num">#{c.id}</span>
                      <span className="rig-traits num">
                        S{c.speed} Y{c.yield} A{c.appetite} · {h.word}
                      </span>
                    </span>
                  </span>
                  <ActionButton ctx={ctx} icon="rig" label="Rig" reason={null} onAct={() => rigAction(ctx, c.id, at)} />
                </li>
              )
            })}
          </ul>
        )}
        <TierRow ctx={ctx} snap={snap} b={b} planet={planet} />
      </div>
    )
  }
  const species = defs.species[creature.species]
  const recipes = recipeChoices(snap.state, defs, creature)
  const recipe = b.recipe === null ? undefined : defs.recipes[b.recipe]
  const batches = defs.tuning.harness.inputBatches[b.tier - 1] ?? 1
  const cap = defs.tuning.harness.harvesterOutputCap
  const feedWhy = topUpReason(snap.state, defs, creature)
  const diet = species?.diet ?? ''
  const lost = lostBatch(defs, creature, b)
  const asked = pending?.id === b.id ? pending : null
  const changeRecipe = (to: string | null): void => {
    if (to === b.recipe) setPending(null)
    else if (lost !== null) setPending({ id: b.id, to })
    else {
      setPending(null)
      setRecipeAction(ctx, at, to)
    }
  }
  const unrig = (): void => {
    if (lost !== null) setPending({ id: b.id })
    else unrigAction(ctx, creature.id)
  }
  const confirm = (): void => {
    setPending(null)
    if (asked?.to === undefined) unrigAction(ctx, creature.id)
    else setRecipeAction(ctx, at, asked.to)
  }
  const warning = asked !== null && (
    <div className="batch-warn" role="alert">
      <p className="pal-reason">
        <Icon name="warning" size={14} />{' '}
        {lost === null
          ? 'No batch is running now, so nothing is lost.'
          : `${asked.to === undefined ? 'Unrigging' : 'Changing the recipe'} now loses the batch in progress: ${lost}.`}
      </p>
      <div className="creature-btns">
        <button type="button" className="btn btn-danger" onClick={confirm}>
          {asked.to === undefined ? 'Unrig anyway' : 'Change anyway'}
        </button>
        <button type="button" className="btn" onClick={() => setPending(null)}>
          Keep working
        </button>
      </div>
    </div>
  )
  return (
    <div className="harness-controls">
      <CreatureCard defs={defs} creature={creature}>
        <div className="creature-btns">
          <ActionButton
            ctx={ctx}
            icon="topUp"
            label="Top up"
            sub={feedWhy === null ? `${topUpItems(creature.feed, defs)} ${defs.items[diet]?.name.toLowerCase() ?? diet}` : undefined}
            reason={feedWhy}
            onAct={() => topUpAction(ctx, creature.id)}
          />
          <ActionButton ctx={ctx} icon="unrig" label="Unrig" sub="Back to the pen" reason={null} onAct={unrig} />
        </div>
        <p className="pal-reason">
          {feedWhy !== null && (
            <>
              <Icon name="warning" size={14} /> {feedWhy}
            </>
          )}
        </p>
      </CreatureCard>
      {asked?.to === undefined && warning}
      {recipes.length > 1 && (
        <label className="field">
          <span className="field-label">Recipe</span>
          <select
            className="select"
            value={(asked?.to !== undefined ? asked.to : b.recipe) ?? ''}
            onChange={(e) => changeRecipe(e.target.value === '' ? null : e.target.value)}
          >
            <option value="">No recipe</option>
            {recipes.map((id) => (
              <option key={id} value={id}>
                {defs.recipes[id]?.name ?? id}
              </option>
            ))}
          </select>
        </label>
      )}
      {asked?.to !== undefined && warning}
      {recipes.length === 1 && (
        <dl className="kv">
          <div className="kv-row">
            <dt>Recipe</dt>
            <dd>{defs.recipes[recipes[0]]?.name ?? recipes[0]} (automatic)</dd>
          </div>
        </dl>
      )}
      {recipe !== undefined && <RecipeIo defs={defs} recipe={recipe} />}
      {(recipe !== undefined || species?.role === 'harvester') && (
        <dl className="kv" aria-label="Buffers">
          {recipe !== undefined &&
            Object.entries(recipe.inputs).map(([item, qty]) => (
              <BufferRow key={item} label={`In: ${defs.items[item]?.name ?? item}`} icon={itemIconName(item)} have={b.input[item] ?? 0} max={qty * batches} />
            ))}
          <BufferRow label="Output" icon="belt" have={b.output.length} max={cap} />
        </dl>
      )}
      <TierRow ctx={ctx} snap={snap} b={b} planet={planet} />
    </div>
  )
}

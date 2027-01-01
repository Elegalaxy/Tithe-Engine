// Inspector (plan Step 18): details of the selected building as key-value rows (kind, position,
// facing, status as icon plus word, held items, why-row) plus config controls that send
// `configure` commands, and Rotate / Remove buttons. Reads the throttled snapshot, so the
// numbers refresh about 5 times a second. A harness adds the creature card, recipe select, buffers,
// Top up and Unrig (`HarnessControls`, Step 19).

import { useEffect, useRef } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { burrowPartner, isBurrowEnd } from '../sim/burrow.ts'
import type { BurrowEnd } from '../sim/burrow.ts'
import { intakeItems } from '../sim/intake.ts'
import { DEFAULT_INTAKE_LIMIT, MAX_INTAKE_LIMIT } from '../sim/constants.ts'
import type { Building, BuildingStatus, Defs, ItemId, PlanetId } from '../sim/types.ts'
import { pickBuilding, removeAt, report, rotateBuilding, setLimitAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { useUi } from './uiState.ts'
import { buildingWhy, paletteReason } from './blockReason.ts'
import { itemIconName } from './art/shapes.ts'
import { itemOrder } from './knownItems.ts'
import { parseQuota, stepQuota } from './shipView.ts'
import type { IconName } from './art/shapes.ts'
import { costText } from './canvas/input.ts'
import { debugLog } from './debug.ts'
import { DIR_ARROW, dirName } from './format.ts'
import HarnessControls from './HarnessControls.tsx'
import Icon from './Icon.tsx'
import { KIND_ICON } from './palette.ts'
import type { SpotTarget } from './guide.ts'
import type { Snapshot } from './store.ts'
import TrapControls from './TrapControls.tsx'
import { trapRefundText } from './trapControlsView.ts'
import type { UiState } from './uiState.ts'

const STATUS: Record<BuildingStatus, { icon: IconName; text: string; tone: 'good' | 'bad' | 'warn' | 'muted' }> = {
  ok: { icon: 'ok', text: 'Working', tone: 'good' },
  idle: { icon: 'clock', text: 'Idle', tone: 'muted' },
  blocked: { icon: 'blocked', text: 'Blocked', tone: 'bad' },
  dormant: { icon: 'dormant', text: 'Dormant', tone: 'warn' },
  noRecipe: { icon: 'noRecipe', text: 'No recipe', tone: 'warn' },
  empty: { icon: 'empty', text: 'Empty', tone: 'muted' },
}

function heldItems(b: Building): ItemId[] {
  switch (b.kind) {
    case 'belt':
    case 'burrow':
    case 'burrowExit':
      return b.slots.flatMap((s) => (s === null ? [] : [s.type]))
    case 'splitter':
    case 'merger':
    case 'filter':
      return b.buf === null ? [] : [b.buf.type]
    case 'harness': {
      const held = b.output.map((i) => i.type)
      for (const [item, qty] of Object.entries(b.input)) for (let i = 0; i < qty; i += 1) held.push(item)
      return held
    }
    default:
      return []
  }
}

function Held({ defs, items }: { defs: Defs; items: ItemId[] }) {
  if (items.length === 0) return <>Nothing</>
  const counts = new Map<string, number>()
  for (const t of items) counts.set(t, (counts.get(t) ?? 0) + 1)
  return (
    <span className="held">
      {[...counts].map(([t, n]) => (
        <span key={t} className="held-item">
          <Icon name={itemIconName(t)} size={14} />
          {defs.items[t]?.name ?? t}
          {n > 1 && <span className="num">×{n}</span>}
        </span>
      ))}
    </span>
  )
}

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="kv-row">
      <dt>{k}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** Where the other end of this Burrow is. */
function Tunnel({ defs, snap, b, planet }: { defs: Defs; snap: Snapshot; b: BurrowEnd; planet: PlanetId }) {
  const other = burrowPartner(snap.state.planets[planet], b, defs.tuning.logistics.burrowMaxHidden)
  if (other === null) return <>Not paired</>
  const hidden = Math.abs(other.x - b.x) + Math.abs(other.y - b.y) - 1
  return (
    <>
      {b.kind === 'burrow' ? 'Exit' : 'Mouth'} at{' '}
      <span className="num">
        {other.x}, {other.y}
      </span>
      {' · '}
      <span className="num">{hidden}</span> hidden
    </>
  )
}

function ItemSelect({
  label,
  value,
  noneLabel,
  items,
  defs,
  onChange,
}: {
  label: string
  value: ItemId | null
  noneLabel: string
  /** The unlocked items (knownItems.ts). */
  items: ItemId[]
  defs: Defs
  onChange: (item: ItemId | null) => void
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select
        className="select"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
      >
        <option value="">{noneLabel}</option>
        {items.map((id) => (
          <option key={id} value={id}>
            {defs.items[id]?.name ?? id}
          </option>
        ))}
      </select>
    </label>
  )
}

/** Intake stock limit: a switch, a stepper, and stock / limit for each item that can reach it. */
function IntakeControls({ ctx, snap, b, planet }: { ctx: Ctx; snap: Snapshot; b: Extract<Building, { kind: 'intake' }>; planet: PlanetId }) {
  const { defs } = ctx.store
  const limit = b.limit
  const set = (next: number | null): void => {
    setLimitAction(ctx, { x: b.x, y: b.y }, next)
  }
  const clamp = (n: number): number => Math.max(1, n)
  const items = limit === null ? [] : intakeItems(snap.state, defs, planet, b)
  return (
    <div className="intake-controls">
      <label className="check-row">
        <input type="checkbox" checked={limit !== null} onChange={(e) => set(e.target.checked ? DEFAULT_INTAKE_LIMIT : null)} />
        Stop at a stock limit
      </label>
      {limit !== null && (
        <>
          <span className="stepper" role="group" aria-label="Stock limit">
            <button type="button" className="stepper-btn" aria-label="Decrease stock limit" disabled={limit <= 1} onClick={() => set(clamp(stepQuota(limit, -1, MAX_INTAKE_LIMIT)))}>
              <Icon name="minus" size={16} />
            </button>
            <input
              key={limit}
              className="stepper-input num"
              type="text"
              inputMode="numeric"
              aria-label={`Stock limit, 1 to ${MAX_INTAKE_LIMIT}`}
              defaultValue={limit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
              onBlur={(e) => {
                const q = parseQuota(e.currentTarget.value, MAX_INTAKE_LIMIT)
                if (q === null || q < 1) e.currentTarget.value = String(limit)
                else if (q !== limit) set(q)
              }}
            />
            <button type="button" className="stepper-btn" aria-label="Increase stock limit" disabled={limit >= MAX_INTAKE_LIMIT} onClick={() => set(stepQuota(limit, 1, MAX_INTAKE_LIMIT))}>
              <Icon name="plus" size={16} />
            </button>
          </span>
          {items.length === 0 ? (
            <p className="empty-note">The limit applies to each item's own stock. Nothing feeds this Intake yet.</p>
          ) : (
            <dl className="kv" aria-label="Stock against the limit">
              {items.map((id) => (
                <Row key={id} k={defs.items[id]?.name ?? id}>
                  <Icon name={itemIconName(id)} size={14} />{' '}
                  <span className="num">
                    {snap.state.planets[planet].stock[id] ?? 0} / {limit}
                  </span>
                </Row>
              ))}
            </dl>
          )}
        </>
      )}
    </div>
  )
}

export default function Inspector({ ctx, snap, selectedId, focusRequest, planet, spot = null, onClose }: {
  ctx: Ctx
  snap: Snapshot
  selectedId: number | null
  focusRequest: UiState['inspectorRequest']
  planet: PlanetId
  spot?: SpotTarget | null
  onClose: () => void
}) {
  const { defs } = ctx.store
  const b = selectedId === null ? undefined : snap.state.planets[planet].buildings.find((o) => o.id === selectedId)
  const buildingId = b?.id
  const panel = useRef<HTMLElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const handled = useRef<UiState['inspectorRequest']>(null)
  useEffect(() => {
    if (focusRequest === null || focusRequest.id !== buildingId || handled.current === focusRequest) return
    handled.current = focusRequest
    if (body.current !== null) body.current.scrollTop = 0
    title.current?.focus({ preventScroll: true })
    if (window.matchMedia('(max-width: 767px)').matches) panel.current?.scrollIntoView({ block: 'start' })
    debugLog('[ui] inspector', 'focused selection', planet, buildingId)
  }, [buildingId, focusRequest, planet])

  useEffect(() => {
    if (spot === 'trap-bait' || spot === 'trap-load') {
      panel.current?.querySelector('.is-spot')?.scrollIntoView({ block: 'nearest' })
    }
  }, [buildingId, focusRequest, spot])

  const { removeArmed } = useUi(ctx.ui)
  if (b === undefined) return null

  const close = (source: 'button' | 'escape'): void => {
    ctx.ui.set({ selectedId: null })
    onClose()
    debugLog('[ui] inspector', 'closed; returned focus to grid', planet, b.id, source)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLElement>): void => {
    // Let a native select handle Escape, including when its options popup is open.
    if (e.key !== 'Escape' || e.defaultPrevented || e.target instanceof HTMLSelectElement) return
    e.preventDefault()
    e.stopPropagation()
    close('escape')
  }
  const def = defs.buildings[b.kind]
  const st = STATUS[b.status] ?? { icon: 'noRecipe' as IconName, text: b.status, tone: 'muted' as const }
  const why = buildingWhy(snap.state, defs, planet, b)
  const pickReason = paletteReason(snap.state, defs, planet, b.kind === 'burrowExit' ? 'burrow' : b.kind)
  const isTrap = b.kind === 'trap'
  const plainRefund = costText(defs, def?.cost[planet] ?? {})
  const bought = b.kind === 'harness' ? defs.tuning.harness.upgrades.slice(0, b.tier - 1) : []
  const upgradeRefund = bought.map((u) => `, ${costText(defs, u.cost)}, ${u.essence} essence`).join('')
  const refundLine = b.kind === 'trap' ? trapRefundText(snap.state, defs, planet, b) : `Refunds ${plainRefund === 'Free' ? 'nothing' : plainRefund}${upgradeRefund}`
  const configure = (patch: { filterItem?: ItemId | null; item?: ItemId | null }): void => {
    report(ctx, ctx.store.dispatch({ type: 'configure', planet, x: b.x, y: b.y, ...patch }))
  }
  return (
    <section ref={panel} className="panel inspector" aria-labelledby="inspector-label inspector-title" onKeyDown={onKeyDown}>
      <header className="inspector-header">
        <div>
          <p id="inspector-label" className="panel-title">Inspector</p>
          <h2 id="inspector-title" className="inspector-title" ref={title} tabIndex={-1}>
            <Icon name={KIND_ICON[b.kind] ?? 'harness'} size={20} />
            {def?.name ?? b.kind}
          </h2>
        </div>
        <button type="button" className="btn" aria-label="Close Inspector" onClick={() => close('button')}>
          <span className="btn-main">
            <Icon name="close" size={14} /> Close
          </span>
        </button>
      </header>
      <div className="inspector-body" ref={body}>
        {b.kind === 'trap' ? (
          <TrapControls ctx={ctx} snap={snap} b={b} planet={planet} why={why} spot={spot} />
        ) : (
          <dl className="kv">
            <Row k="Status">
              <span className={`chip chip-${st.tone}`}>
                <Icon name={st.icon} size={14} />
                {st.text}
              </span>
            </Row>
            <Row k="Position">
              <span className="num">
                {b.x}, {b.y}
              </span>
            </Row>
            <Row k="Facing">
              <span aria-hidden="true">{DIR_ARROW[b.dir]} </span>
              {dirName(b.dir)}
            </Row>
            {isBurrowEnd(b) && (
              <Row k="Tunnel">
                <Tunnel defs={defs} snap={snap} b={b} planet={planet} />
              </Row>
            )}
            <Row k="Holding">
              <Held defs={defs} items={heldItems(b)} />
            </Row>
          </dl>
        )}
        {why !== null && !isTrap && (
          <p className="why">
            <Icon name="warning" size={14} />
            {why}
          </p>
        )}
        {b.kind === 'filter' && (
          <ItemSelect
            label="Sends left"
            value={b.filterItem}
            noneLabel="Nothing (all items go forward)"
            items={itemOrder(snap.state, defs)}
            defs={defs}
            onChange={(filterItem) => configure({ filterItem })}
          />
        )}
        {b.kind === 'dispenser' && (
          <ItemSelect label="Dispenses" value={b.item} noneLabel="Nothing" items={itemOrder(snap.state, defs)} defs={defs} onChange={(item) => configure({ item })} />
        )}
        {b.kind === 'intake' && <IntakeControls ctx={ctx} snap={snap} b={b} planet={planet} />}
        {b.kind === 'harness' && <HarnessControls ctx={ctx} snap={snap} b={b} planet={planet} />}
        <div className="tool-row">
          {!isTrap && (
            <button type="button" className="btn tool-btn" onClick={() => rotateBuilding(ctx)}>
              <span className="btn-main">
                <Icon name="rotate" /> Rotate <kbd>R</kbd>
              </span>
            </button>
          )}
          <button type="button" className="btn tool-btn btn-danger" onClick={() => removeAt(ctx, { x: b.x, y: b.y })}>
            <span className="btn-main">
              <Icon name="remove" /> {removeArmed === b.id ? 'Confirm remove?' : 'Remove'} <kbd>X</kbd>
            </span>
            <span className="btn-sub">{refundLine}</span>
          </button>
          <button
            type="button"
            className="btn tool-btn is-wide"
            aria-disabled={pickReason !== null}
            onClick={() => {
              if (pickBuilding(ctx, b)) onClose()
            }}
          >
            <span className="btn-main">
              <Icon name="plus" /> Build another <kbd>Q</kbd>
            </span>
            <span className="btn-sub">{pickReason ?? 'Settings are not copied'}</span>
          </button>
        </div>
      </div>
    </section>
  )
}

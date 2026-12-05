// Creature card (UI_DESIGN section 4, plan Step 19): a glow disc with the species glyph (dim when
// hungry, hollow when dormant, the same rule as the canvas), name and #id, a hunger chip, the
// three traits as value plus 10 pips (Appetite says "lower is better") and the 4-segment feed
// meter with state icon and word. Action buttons come in as children so the Inspector and the
// pen list share one card.

import type { ReactNode } from 'react'
import type { Creature, Defs } from '../sim/types.ts'
import Icon from './Icon.tsx'
import { hungerView, pipRow, speciesIcon, speciesName } from './penView.ts'

function Pips({ value, max }: { value: number; max: number }) {
  return (
    <span className="pips" aria-hidden="true">
      {pipRow(value, max).map((on, i) => (
        <span key={i} className={on ? 'pip is-on' : 'pip'} />
      ))}
    </span>
  )
}

export function FeedMeter({ feed, defs }: { feed: number; defs: Defs }) {
  const h = hungerView(feed, defs)
  return (
    <div className={`feed is-${h.state}`} role="img" aria-label={`Feed ${h.segments} of ${h.total}, ${h.word}`}>
      <span className="feed-segs" aria-hidden="true">
        {Array.from({ length: h.total }, (_, i) => (
          <span key={i} className={i < h.segments ? 'feed-seg is-on' : 'feed-seg'} />
        ))}
      </span>
      <span className={`feed-label feed-${h.tone}`}>
        <Icon name={h.icon} size={14} />
        <span className="num">
          {h.segments} / {h.total}
        </span>
        {h.word}
      </span>
    </div>
  )
}

export default function CreatureCard({ defs, creature, children }: { defs: Defs; creature: Creature; children?: ReactNode }) {
  const h = hungerView(creature.feed, defs)
  const traits = [
    { key: 'Speed', value: creature.speed, note: null },
    { key: 'Yield', value: creature.yield, note: null },
    { key: 'Appetite', value: creature.appetite, note: 'lower is better' },
  ]
  const max = defs.tuning.traits.max
  return (
    <article className="creature" aria-label={`${speciesName(defs, creature.species)} #${creature.id}`}>
      <header className="creature-head">
        <span className={`creature-disc is-${h.state}`} aria-hidden="true">
          <Icon name={speciesIcon(creature.species)} size={22} />
        </span>
        <span className="creature-name">
          {speciesName(defs, creature.species)}
          <span className="creature-id num">#{creature.id}</span>
        </span>
        <span className={`chip chip-${h.tone}`}>
          <Icon name={h.icon} size={14} />
          {h.word}
        </span>
      </header>
      <dl className="traits">
        {traits.map((t) => (
          <div key={t.key} className="trait">
            <dt>
              {t.key}
              {t.note !== null && <span className="trait-note"> ({t.note})</span>}
            </dt>
            <dd>
              <span className="num trait-value">{t.value}</span>
              <Pips value={t.value} max={max} />
            </dd>
          </div>
        ))}
      </dl>
      <FeedMeter feed={creature.feed} defs={defs} />
      {children !== undefined && <div className="creature-actions">{children}</div>}
    </article>
  )
}

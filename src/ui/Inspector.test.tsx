// The Inspector only renders an active building; its heading is the focus target.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import type { PlanetId } from '../sim/types.ts'
import type { SpotTarget } from './guide.ts'
import Inspector from './Inspector.tsx'
import { createStore } from './store.ts'
import { createUiStore } from './uiState.ts'

function make() {
  const store = createStore(DEFS, createGame(DEFS, 'inspector'))
  const ctx = { store, ui: createUiStore() }
  const trap = store.getState().planets.ember.buildings.find((b) => b.kind === 'trap')!
  const html = (selectedId: number | null, planet: PlanetId = 'ember', spot: SpotTarget = 'trap-bait') =>
    renderToStaticMarkup(
      <Inspector ctx={ctx} snap={store.getSnapshot()} selectedId={selectedId} focusRequest={null} planet={planet} spot={spot} onClose={() => undefined} />,
    )
  return { html, trap }
}

describe('Inspector', () => {
  it('renders no panel for a cleared, stale, or off-planet selection', () => {
    const { html, trap } = make()
    expect(html(null)).toBe('')
    expect(html(-1)).toBe('')
    expect(html(trap.id, 'mire')).toBe('')
  })

  it('names the nonmodal panel with the selected building and preserves its controls and spotlight', () => {
    const { html, trap } = make()
    const out = html(trap.id)
    expect(out).toContain('aria-labelledby="inspector-label inspector-title"')
    expect(out).toMatch(/<h2[^>]+id="inspector-title"[^>]+tabindex="-1"[^>]*>.*Trap<\/h2>/)
    expect(out).toContain('aria-label="Close Inspector"')
    expect(out).toContain('id="trap-bait-select" class="select is-spot"')
    expect(out).toContain('Load bait')
    expect(out).toContain('Remove')
    const load = html(trap.id, 'ember', 'trap-load')
    expect(load).not.toContain('class="select is-spot"')
    expect(load).toMatch(/class="btn[^"]* is-spot"/)
  })
})

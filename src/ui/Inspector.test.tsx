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

  it('shows why an idle smelter is waiting, using one batch of ore', () => {
    const store = createStore(DEFS, createGame(DEFS, 'inspector-smelt'))
    const ctx = { store, ui: createUiStore() }
    const s = store.getState()
    s.creatures.push({
      id: 20, species: 'beetle', planet: 'ember', speed: 2, yield: 0, appetite: 5,
      feed: DEFS.tuning.hunger.feedMaxUnits, rig: 8, dropProgress: 0, dropIndex: 0,
    })
    s.planets.ember.buildings.push({
      id: 8, kind: 'harness', x: 5, y: 5, dir: 1, tier: 1, creatureId: 20, recipe: 'smelt',
      input: {}, output: [], progress: 0, rr: 0, side2: false, status: 'idle',
    })
    const out = renderToStaticMarkup(
      <Inspector ctx={ctx} snap={store.getSnapshot()} selectedId={8} focusRequest={null} planet="ember" onClose={() => undefined} />,
    )
    expect(out).toContain('Idle')
    expect(out).toContain('Smelt needs 2 ore.')
    expect(out).not.toContain('Smelt needs 4 ore')
  })

  it('offers a stock limit on an Intake and shows the stepper once it is on', () => {
    const store = createStore(DEFS, createGame(DEFS, 'inspector-intake'))
    const ctx = { store, ui: createUiStore() }
    store.dispatch({ type: 'place', planet: 'ember', kind: 'intake', x: 5, y: 5, dir: 1 })
    const html = () => {
      const b = store.getState().planets.ember.buildings.find((o) => o.kind === 'intake')!
      return renderToStaticMarkup(
        <Inspector ctx={ctx} snap={store.getSnapshot()} selectedId={b.id} focusRequest={null} planet="ember" onClose={() => undefined} />,
      )
    }
    expect(html()).toContain('Stop at a stock limit')
    expect(html()).not.toContain('class="stepper"')
    store.dispatch({ type: 'configure', planet: 'ember', x: 5, y: 5, limit: 40 })
    expect(html()).toContain('class="stepper"')
    expect(html()).toContain('value="40"')
  })
})

// TurnButton: disabled without a tool, otherwise shows which way the ghost faces.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Ctx } from './actions.ts'
import TurnButton from './TurnButton.tsx'
import type { UiState } from './uiState.ts'

const ctx = {} as Ctx
const html = (ui: Partial<UiState>) => renderToStaticMarkup(<TurnButton ctx={ctx} ui={ui as UiState} />)

describe('TurnButton', () => {
  it('is disabled without a tool and says why', () => {
    const out = html({ tool: null, dir: 1 })
    expect(out).toContain('disabled=""')
    expect(out).toContain('No tool')
  })

  it('shows the ghost facing while a tool is picked', () => {
    expect(html({ tool: 'belt', dir: 1 })).toContain('east')
    const south = html({ tool: 'belt', dir: 2 })
    expect(south).toContain('south')
    expect(south).not.toContain('disabled=""')
  })
})

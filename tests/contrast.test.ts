import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// WCAG 2.x contrast of the design tokens in src/ui/styles.css (UI_DESIGN section 1), for all
// three planets. Text needs 4.5:1; UI parts (borders, belt edge, ledger rule) need 3:1. The tokens are
// parsed per block: the shared `:root` blocks, `[data-planet='ember']` (also `:root`, so the
// page works with no attribute), and `[data-planet='mire']` and `[data-planet='rime']`, which override
// the planet tokens.

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CSS = readFileSync(join(ROOT, 'src/ui/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

type Tokens = Record<string, string>

function parseBlocks(css: string): { selectors: string[]; decls: Tokens }[] {
  const out: { selectors: string[]; decls: Tokens }[] = []
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (m[1] ?? '').split(',').map((s) => s.trim().replace(/^.*\{/, '').trim())
    const decls: Tokens = {}
    for (const d of (m[2] ?? '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) decls[d[1] ?? ''] = (d[2] ?? '').trim()
    out.push({ selectors, decls })
  }
  return out
}

function tokensFor(planet: 'ember' | 'mire' | 'rime'): Tokens {
  const tokens: Tokens = {}
  const blocks = parseBlocks(CSS)
  // Shared and default (ember) blocks first, then the planet's own block on top.
  for (const b of blocks) if (b.selectors.includes(':root') || b.selectors.includes("[data-planet='ember']")) Object.assign(tokens, b.decls)
  if (planet !== 'ember') for (const b of blocks) if (b.selectors.includes(`[data-planet='${planet}']`)) Object.assign(tokens, b.decls)
  return tokens
}

/** Resolve `var(--x)` (one level deep is enough for these tokens, but allow chains). */
function resolveColor(tokens: Tokens, name: string): string {
  let value = tokens[name]
  for (let i = 0; i < 4 && value !== undefined; i += 1) {
    const ref = /^var\((--[\w-]+)\)$/.exec(value)
    if (ref === null) break
    value = tokens[ref[1] ?? '']
  }
  if (value === undefined || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`token ${name} does not resolve to a #rrggbb colour (got ${value})`)
  return value
}

function luminance(hex: string): number {
  const channel = (i: number): number => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2)
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05)
}

type Pair = [fg: string, bg: string, min: number]

const TEXT = 4.5
const UI = 3.0

const PAIRS: Pair[] = [
  ...['--text', '--text-muted', '--text-faint', '--good', '--bad', '--warn', '--info'].flatMap((fg): Pair[] =>
    ['--surface-0', '--surface-1', '--surface-2'].map((bg): Pair => [fg, bg, TEXT]),
  ),
  ['--accent', '--surface-1', TEXT],
  ['--accent-ink', '--accent', TEXT],
  ['--border-strong', '--surface-1', UI],
  ['--border-strong', '--surface-2', UI],
  // Canvas: belt edge against both floors; items and stall hatch against the belt sheath.
  ['--belt-edge', '--floor-a', UI],
  ['--belt-edge', '--floor-b', UI],
  ['--item-ore', '--belt-sheath', UI],
  ['--item-spores', '--belt-sheath', UI],
  ['--item-ingot', '--belt-sheath', UI],
  ['--item-cloth', '--belt-sheath', UI],
  ['--item-fuel', '--belt-sheath', UI],
  ['--item-resin', '--belt-sheath', UI],
  ['--item-salt', '--belt-sheath', UI],
  ['--item-shroud', '--belt-sheath', UI],
  // The censer and the reliquary are drawn in ledger ink.
  ['--ledger-ink', '--belt-sheath', UI],
  ['--item-coal-rim', '--belt-sheath', UI],
  ['--bad', '--belt-sheath', UI],
  // Assessors' ledger (the same for every planet).
  ['--ledger-ink', '--ledger-bg', TEXT],
  ['--ledger-ink', '--ledger-bg-2', TEXT],
  ['--ledger-ink-muted', '--ledger-bg', TEXT],
  ['--ledger-ink-muted', '--ledger-bg-2', TEXT],
  ['--ledger-alert', '--ledger-bg', TEXT],
  ['--ledger-rule', '--ledger-bg', UI],
  ['--ledger-bg', '--ledger-ink', TEXT],
  ['--ledger-inv-muted', '--ledger-ink', TEXT],
]

describe.each(['ember', 'mire', 'rime'] as const)('contrast (%s)', (planet) => {
  const tokens = tokensFor(planet)

  it.each(PAIRS)('%s on %s is at least %s:1', (fg, bg, min) => {
    expect(ratio(resolveColor(tokens, fg), resolveColor(tokens, bg))).toBeGreaterThanOrEqual(min)
  })
})

describe('--text-faint rule', () => {
  it('is never required on --surface-3 (Mire fails there, so the rule forbids it)', () => {
    expect(PAIRS.some(([fg, bg]) => fg === '--text-faint' && bg === '--surface-3')).toBe(false)
    const mire = tokensFor('mire')
    expect(ratio(resolveColor(mire, '--text-faint'), resolveColor(mire, '--surface-3'))).toBeLessThan(TEXT)
  })
})

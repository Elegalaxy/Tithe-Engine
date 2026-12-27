// Tests for the harness argument parser (plan Step 5): a valid run and every validation
// failure the CLI turns into exit code 1.

import { describe, expect, it } from 'vitest'
import { parseArgs, parsePlayerArgs } from './args.ts'
import { layoutNames } from './run.ts'

const parse = (...argv: string[]) => parseArgs(argv, layoutNames())

function errorOf(...argv: string[]): string {
  const r = parse(...argv)
  if (r.ok) throw new Error(`expected an error for ${argv.join(' ')}`)
  return r.error
}

describe('parseArgs', () => {
  it('parses a full run', () => {
    expect(parse('--layout', 'routingDemo', '--seed', '1', '--minutes', '3')).toEqual({
      ok: true,
      options: { layout: 'routingDemo', seed: '1', minutes: 3 },
    })
  })

  it('rejects an unknown layout', () => {
    expect(errorOf('--layout', 'nope', '--seed', 'a', '--minutes', '1')).toContain('unknown layout')
  })

  it('rejects missing required flags', () => {
    expect(errorOf('--seed', 'a', '--minutes', '1')).toContain('--layout is required')
    expect(errorOf('--layout', 'beltDemo', '--minutes', '1')).toContain('--seed is required')
    expect(errorOf('--layout', 'beltDemo', '--seed', 'a')).toContain('--minutes is required')
    expect(errorOf()).toContain('is required')
  })

  it('rejects a flag without a value', () => {
    expect(errorOf('--layout')).toContain('requires a value')
    expect(errorOf('--layout', '--seed', 'a')).toContain('requires a value')
  })

  it('rejects bad minutes', () => {
    for (const m of ['0', '-1', '1.5', 'abc', '601', '']) {
      expect(errorOf('--layout', 'beltDemo', '--seed', 'a', '--minutes', m)).toContain('--minutes must be')
    }
  })

  it('rejects an empty seed and unknown flags', () => {
    expect(errorOf('--layout', 'beltDemo', '--seed', '', '--minutes', '1')).toContain('--seed must not be empty')
    expect(errorOf('--bogus')).toContain('unknown flag')
  })
})

describe('parsePlayerArgs --policy', () => {
  const D = { minutes: 150, seeds: 20 }
  it('defaults to floor and accepts floor and casual', () => {
    const base = ['--player', '--seed', 's']
    const policyOf = (...extra: string[]) => {
      const r = parsePlayerArgs([...base, ...extra], D)
      if (!r.ok) throw new Error(r.error)
      return r.options.policy
    }
    expect(policyOf()).toBe('floor')
    expect(policyOf('--policy', 'floor')).toBe('floor')
    expect(policyOf('--policy', 'casual')).toBe('casual')
  })
  it('rejects an unknown or missing policy value', () => {
    const err = (...a: string[]) => {
      const r = parsePlayerArgs(['--player', '--seed', 's', ...a], D)
      if (r.ok) throw new Error('expected error')
      return r.error
    }
    expect(err('--policy', 'perfect')).toContain('--policy must be one of floor, casual')
    expect(err('--policy')).toContain('requires a value')
  })
})

describe('parsePlayerArgs --until', () => {
  const D = { minutes: 150, seeds: 20 }
  const parsed = (...extra: string[]) => parsePlayerArgs(['--player', '--seed', 's', ...extra], D)
  it('defaults to tier1 and accepts tier2', () => {
    const base = parsed()
    const two = parsed('--until', 'tier2')
    expect(base.ok && base.options.until).toBe('tier1')
    expect(two.ok && two.options.until).toBe('tier2')
  })
  it('rejects an unknown target', () => {
    const r = parsed('--until', 'tier3')
    expect(!r.ok && r.error).toContain('--until must be one of tier1, tier2')
  })
})

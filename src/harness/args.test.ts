// Tests for the harness argument parser (plan Step 5): a valid run and every validation
// failure the CLI turns into exit code 1.

import { describe, expect, it } from 'vitest'
import { parseArgs } from './args.ts'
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

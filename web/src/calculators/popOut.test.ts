import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { HANDOFF_MAX_AGE_MS, calculatorIdFrom, calculatorsUrl, decodeHandoff, encodeHandoff } from './popOut'

const handoff = { values: { ohmsLaw: { v: 12, r: 8 } }, touched: { ohmsLaw: ['v', 'r'] }, recent: ['ohmsLaw', 'levels'] }

describe('the calculators on a page of their own', () => {
  it('have an address of their own, the open calculator in it, nothing of the app\'s kept', () => {
    const url = calculatorsUrl('http://127.0.0.1:8399/?x=1#top', 'ohmsLaw')
    expect(url).toBe('http://127.0.0.1:8399/?calculators=ohmsLaw')
    expect(calculatorIdFrom(new URL(url).search)).toBe('ohmsLaw')
    expect(calculatorIdFrom(new URL(calculatorsUrl('http://127.0.0.1:8399/', null)).search)).toBeNull()
  })

  it('take the figures typed so far with them, once and only while fresh', () => {
    const stored = encodeHandoff(handoff, 1_000_000)
    expect(decodeHandoff(stored, 1_000_500)).toEqual(handoff)
    expect(decodeHandoff(stored, 1_000_000 + HANDOFF_MAX_AGE_MS + 1)).toBeNull()
    expect(decodeHandoff(null, 0)).toBeNull()
  })

  it('treat a hand-over that is not one as none, never as an error', () => {
    expect(decodeHandoff('not json', 0)).toBeNull()
    expect(decodeHandoff(JSON.stringify({ at: 0, values: [], touched: {}, recent: [] }), 0)).toBeNull()
    expect(decodeHandoff(JSON.stringify({ values: {}, touched: {}, recent: [] }), 0)).toBeNull()
  })

  it('are mounted alone for ?calculators=, as the manual is for ?manual=', () => {
    const main = readFileSync(resolve(import.meta.dirname, '..', 'main.ts'), 'utf8')
    expect(main).toMatch(/query\.has\('calculators'\)[\s\S]{0,200}createApp\(CalculatorsDialog, \{ standalone: true \}\)/)
  })
})

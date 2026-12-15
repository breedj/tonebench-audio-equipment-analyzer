import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { commitFrequencyText, crossingMessage } from './frequency'

describe('commitFrequencyText', () => {
  it('writes what was typed back as a plain number of hertz', () => {
    expect(commitFrequencyText('2.5k', false)).toBe('2500')
    expect(commitFrequencyText('2k5', false)).toBe('2500')
    expect(commitFrequencyText('11k.3', false)).toBe('11300')
    expect(commitFrequencyText('999.02', false)).toBe('999.02')
    expect(commitFrequencyText(' 1.44 kHz ', false)).toBe('1440')
  })

  it('rounds to whole hertz for the .int boxes', () => {
    expect(commitFrequencyText('1k4425', true)).toBe('1443')
    expect(commitFrequencyText('19.6', true)).toBe('20')
  })

  it('refuses what it cannot read, and a minus unless the box is signed', () => {
    expect(commitFrequencyText('abc', false)).toBeNull()
    expect(commitFrequencyText('2kk', false)).toBeNull()
    expect(commitFrequencyText('-20', false)).toBeNull()
    expect(commitFrequencyText('-2k5', false, true)).toBe('-2500')
    expect(commitFrequencyText('−1k', false, true)).toBe('-1000')
    expect(commitFrequencyText('-0', false, true)).toBe('0')
  })
})

/**
 * Every box a frequency is typed into reads "2k5" (Joost, 2026-12-09), and a `type="number"` input
 * cannot hold a k at all — so no input bound to something in hertz may be a number box. Read as text
 * over every component, the way the `min`/`step` audit reads them.
 */
describe('crossingMessage', () => {
  it('refuses an end at or below the start, and a start at or above the end', () => {
    expect(crossingMessage(100, { above: 200 })).toBe('Must be above the start frequency (200 Hz).')
    expect(crossingMessage(200, { above: 200 })).toBe('Must be above the start frequency (200 Hz).')
    expect(crossingMessage(201, { above: 200 })).toBeNull()
    expect(crossingMessage(30000, { below: 20000 })).toBe('Must be below the end frequency (20000 Hz).')
    expect(crossingMessage(19999, { below: 20000 })).toBeNull()
  })

  it('names the other end as the box asks, and bounds nothing without one', () => {
    expect(crossingMessage(5, { above: 60, aboveName: 'the low tone' })).toBe('Must be above the low tone (60 Hz).')
    expect(crossingMessage(5, null)).toBeNull()
    expect(crossingMessage(5, undefined)).toBeNull()
    expect(crossingMessage(5, { above: null, below: Number.NaN })).toBeNull()
  })
})

describe('frequency boxes', () => {
  const dirs = ['../components', '../calculators/bodies']
  const files = dirs.flatMap((d) => {
    const dir = resolve(__dirname, d)
    return readdirSync(dir)
      .filter((f) => f.endsWith('.vue'))
      .map((f) => ({ name: f, text: readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n') }))
  })

  function inputs(text: string): string[] {
    return [...text.matchAll(/<input\b[^>]*>/g)].map((m) => m[0])
  }

  it('none is a number box', () => {
    const offenders = files.flatMap(({ name, text }) =>
      inputs(text)
        .filter((tag) => /type="number"/.test(tag) && /(v-model[.\w]*|:value)="[^"]*(Hz|Freq)\b/.test(tag))
        .map((tag) => `${name}: ${tag.slice(0, 90)}`),
    )
    expect(offenders).toEqual([])
  })

  it('each one carries the directive, and imports it', () => {
    for (const { name, text } of files) {
      const tagged = inputs(text).filter((tag) => /v-frequency/.test(tag))
      if (tagged.length === 0) continue
      for (const tag of tagged) expect(tag, name).toMatch(/type="text"/)
      expect(text, name).toContain("import { vFrequency } from '../directives/frequency'")
    }
  })

  /**
   * A start box and its end box (Joost, 2026-12-15: an end below the start should not be enterable):
   * each one names the other as its bound, so a crossing is refused at the box rather than at Run.
   */
  it('bounds each end of a frequency range by the other', () => {
    const PAIRS: [string, string][] = [
      ['startFreqHz', 'endFreqHz'],
      ['toneLowHz', 'toneHighHz'],
      ['bandLowHz', 'bandHighHz'],
      ['lowHz', 'highHz'],
      ['loHz', 'hiHz'],
      ['freqFromHz', 'freqToHz'],
      ['freqFromHz', 'decayFreqToHz'],
      ['analysisLowHz', 'analysisHighHz'],
      ['bandwidthReferenceLowHz', 'bandwidthReferenceHighHz'],
      ['measurementLoFreqHz', 'measurementHiFreqHz'],
      ['poleZeroXMinHz', 'poleZeroXMaxHz'],
      ['poleZeroYMinHz', 'poleZeroYMaxHz'],
    ]
    const missing: string[] = []
    let seen = 0
    for (const { name, text } of files) {
      for (const tag of inputs(text).filter((t) => /v-frequency/.test(t))) {
        const bound = /(?:v-model[.\w]*|:value)="([\w.]+)"/.exec(tag)?.[1]
        if (!bound) continue
        for (const [lo, hi] of PAIRS) {
          const owner = bound.slice(0, bound.lastIndexOf('.') + 1)
          if (bound.endsWith('.' + lo) || bound === lo) {
            seen++
            // A start may serve two ends (the impulse panel's From, under two views): any bound will do.
            if (!tag.includes(`below: ${owner}`)) missing.push(`${name}: ${bound}`)
            break
          } else if (bound.endsWith('.' + hi) || bound === hi) {
            seen++
            if (!tag.includes(`above: ${owner}${lo}`)) missing.push(`${name}: ${bound}`)
            break
          }
        }
      }
    }
    expect(missing).toEqual([])
    expect(seen).toBeGreaterThanOrEqual(42)
  })

  it('reaches the fifty-odd boxes it was written for', () => {
    const count = files.reduce((n, { text }) => n + inputs(text).filter((tag) => /v-frequency/.test(tag)).length, 0)
    expect(count).toBeGreaterThanOrEqual(58)
  })
})

/**
 * Every chart's frequency window is two typed boxes (Joost, 2026-12-09), not 5 / 10 / 20 …
 * dropdowns: the shared FrequencyRangeBoxes, on every display panel that had them.
 */
describe('chart frequency windows', () => {
  const read = (name: string) => readFileSync(resolve(__dirname, '../components', name), 'utf8')
  const PANELS = [
    'ChartDisplayPanel.vue',
    'SweepDisplayPanel.vue',
    'FrequencyResponseDisplayPanel.vue',
    'ImpedanceDisplayPanel.vue',
    'CrosstalkDisplayPanel.vue',
    'OutputImpedanceDisplayPanel.vue',
  ]

  it('are FrequencyRangeBoxes on every display panel, and no frequency dropdown is left', () => {
    for (const name of PANELS) {
      const text = read(name)
      expect(text, name).toMatch(/<FrequencyRangeBoxes v-model:from="\w+" v-model:to="\w+"/)
      expect(text, name).not.toMatch(/<option v-for="(hz|f|v) in (X_FROM_OPTIONS|X_TO_OPTIONS|fromOptions|toOptions)"/)
    }
  })

  it('refuse a crossing and anything below 1 Hz, in whole hertz', () => {
    const boxes = read('FrequencyRangeBoxes.vue')
    expect(boxes.match(/^\s+v-frequency\.int$/gm)).toHaveLength(2)
    expect(boxes).toContain('From must be below To')
    expect(boxes).toContain('To must be above From')
    expect(boxes).toContain('typed < 1')
  })
})

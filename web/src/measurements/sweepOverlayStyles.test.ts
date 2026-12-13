import { describe, expect, it } from 'vitest'
import { blendToward, drawnOverlayDash, overlayRunIndex, responseOverlayDash, runDash, sweepLineStyle, SWEEP_OVERLAY_DASH } from './sweepOverlayStyles'
import type { OverlayEntry } from '../composables/useMeasurements'

/** The eight TRACES entries from ThdSweepChart.vue, in the same order. */
const TRACES = [
  { key: 'magnitude', color: ['#be185d', '#f472b6'], width: 1 },
  { key: 'thd', color: ['#111827', '#e5e7eb'], width: 1 },
  { key: 'd2', color: ['#1d6fd0', '#60a5fa'], width: 0.8 },
  { key: 'd3', color: ['#e07b16', '#fbbf24'], width: 0.8 },
  { key: 'd4', color: ['#1a7a3c', '#4ade80'], width: 0.8 },
  { key: 'd5', color: ['#c62828', '#f87171'], width: 0.8 },
  { key: 'd6plus', color: ['#6b3fa0', '#c084fc'], width: 0.8 },
  { key: 'noise', color: ['#0d7d84', '#2dd4bf'], width: 0.8 },
] as const

/** Every line the chart can draw at once: 4 runs x 2 channels x 8 traces. */
function everyLine(thickLines: boolean, isDark: boolean) {
  const lines = []
  for (let runIdx = 0; runIdx <= SWEEP_OVERLAY_DASH.length; runIdx++)
    for (const channel of [0, 1])
      for (const trace of TRACES)
        lines.push({
          id: `run${runIdx}-ch${channel}-${trace.key}`,
          ...sweepLineStyle({
            runIdx,
            channel,
            color: trace.color,
            traceWidth: trace.width,
            thickLines,
            isDark,
          }),
        })
  return lines
}

const styleKey = (s: { stroke: string; width: number; dash: number[] | undefined }) =>
  `${s.stroke}|${s.width.toFixed(3)}|${(s.dash ?? []).join(',')}`

describe('sweepLineStyle', () => {
  // The bug this module exists to fix: dash used to encode run *and* channel by concatenation, so
  // the live right channel ([6,3]) and a history run ([20,5], [20,5,6,3]) drew as the same picture.
  it.each([
    ['thin light', false, false],
    ['thin dark', false, true],
    ['thick light', true, false],
    ['thick dark', true, true],
  ])('gives every simultaneously-drawn line a distinct style (%s)', (_name, thickLines, isDark) => {
    const lines = everyLine(thickLines, isDark)
    const seen = new Map<string, string>()

    for (const line of lines) {
      const key = styleKey(line)
      expect(seen.get(key), `${line.id} is indistinguishable from ${seen.get(key)}`).toBeUndefined()
      seen.set(key, line.id)
    }

    expect(seen.size).toBe((SWEEP_OVERLAY_DASH.length + 1) * 2 * TRACES.length)
  })

  it('never draws a line thinner than the sub-pixel floor', () => {
    for (const [thickLines, isDark] of [
      [false, false],
      [false, true],
      [true, false],
      [true, true],
    ] as const)
      for (const line of everyLine(thickLines, isDark)) expect(line.width).toBeGreaterThanOrEqual(0.9)
  })

  it('uses dash for the run and nothing else', () => {
    // Live is solid on both channels; a history run's two channels share one pattern, so dash alone
    // never distinguishes L from R -- that is lightness and width's job.
    expect(sweepLineStyle(base({ runIdx: 0, channel: 0 })).dash).toBeUndefined()
    expect(sweepLineStyle(base({ runIdx: 0, channel: 1 })).dash).toBeUndefined()

    for (let run = 1; run <= SWEEP_OVERLAY_DASH.length; run++) {
      const left = sweepLineStyle(base({ runIdx: run, channel: 0 })).dash
      const right = sweepLineStyle(base({ runIdx: run, channel: 1 })).dash
      expect(left).toEqual(SWEEP_OVERLAY_DASH[run - 1])
      expect(right).toEqual(left)
    }
  })

  it('has eight history patterns, all distinct', () => {
    expect(SWEEP_OVERLAY_DASH).toHaveLength(8)
    expect(new Set(SWEEP_OVERLAY_DASH.map((d) => d.join(',')))).toHaveProperty('size', SWEEP_OVERLAY_DASH.length)
  })

  it('separates the channels by both lightness and width', () => {
    const left = sweepLineStyle(base({ runIdx: 0, channel: 0 }))
    const right = sweepLineStyle(base({ runIdx: 0, channel: 1 }))
    expect(right.stroke).not.toBe(left.stroke)
    expect(right.width).toBeLessThan(left.width)
  })

  // The blend ladder is deliberately not monotonic across runs -- history-left sits *between* the
  // two live channels. Lightness reads within a run; dash is what names the run.
  it('keeps history left darker than live right', () => {
    const liveRight = sweepLineStyle(base({ runIdx: 0, channel: 1 })).stroke
    const historyLeft = sweepLineStyle(base({ runIdx: 1, channel: 0 })).stroke
    expect(luminance(historyLeft)).toBeLessThan(luminance(liveRight))
  })
})

describe('blendToward', () => {
  it('returns the source unchanged at 0 and the target at 1', () => {
    expect(blendToward('#1d6fd0', '#ffffff', 0)).toBe('#1d6fd0')
    expect(blendToward('#1d6fd0', '#ffffff', 1)).toBe('#ffffff')
  })

  it('interpolates channelwise at the midpoint', () => {
    expect(blendToward('#000000', '#ffffff', 0.5)).toBe('#808080')
  })

  it('clamps out-of-range amounts rather than producing invalid hex', () => {
    expect(blendToward('#1d6fd0', '#ffffff', -1)).toBe('#1d6fd0')
    expect(blendToward('#1d6fd0', '#ffffff', 2)).toBe('#ffffff')
  })

  it('leaves a malformed colour alone instead of throwing', () => {
    expect(blendToward('not-a-colour', '#ffffff', 0.5)).toBe('not-a-colour')
  })
})

function base(over: { runIdx: number; channel: number }) {
  return {
    color: ['#1d6fd0', '#60a5fa'] as const,
    traceWidth: 0.8,
    thickLines: true,
    isDark: false,
    ...over,
  }
}

/** Rough perceptual weighting — enough to order two tints of one hue. */
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  return 0.2126 * ((n >> 16) & 0xff) + 0.7152 * ((n >> 8) & 0xff) + 0.0722 * (n & 0xff)
}

describe('runDash', () => {
  // The rule the whole scheme rests on: solid means "the curve to read", not "the live one".
  it('draws run 0 solid, whatever occupies it', () => {
    expect(runDash(0)).toBeNull()
    expect(runDash(-1)).toBeNull()
  })

  it('gives every later run a pattern of its own', () => {
    const dashes = Array.from({ length: SWEEP_OVERLAY_DASH.length }, (_, i) => runDash(i + 1))

    expect(dashes).toEqual(SWEEP_OVERLAY_DASH)
    expect(new Set(dashes.map((d) => d!.join(','))).size).toBe(SWEEP_OVERLAY_DASH.length)
  })
})

describe('overlayRunIndex', () => {
  it('puts the overlays behind a live measurement', () => {
    const slots = SWEEP_OVERLAY_DASH.map((_, slot) => slot)
    expect(slots.map((slot) => overlayRunIndex(slot, true))).toEqual(slots.map((slot) => slot + 1))
    expect(slots.map((slot) => runDash(overlayRunIndex(slot, true)))).toEqual(SWEEP_OVERLAY_DASH)
  })

  // A stored result opened from History, or a report of one: the first overlay is the only curve
  // there is, so it takes run 0 and is drawn solid.
  it('promotes the first overlay when nothing is live', () => {
    expect([0, 1, 2].map((slot) => overlayRunIndex(slot, false))).toEqual([0, 1, 2])
    expect(runDash(overlayRunIndex(0, false))).toBeNull()
    expect(runDash(overlayRunIndex(1, false))).toEqual(SWEEP_OVERLAY_DASH[0])
  })

  it('never gives two drawn runs the same pattern, either way round', () => {
    for (const liveDrawn of [true, false]) {
      const shown = [0, 1, 2].map((slot) => runDash(overlayRunIndex(slot, liveDrawn)))
      const keys = [...(liveDrawn ? ['solid'] : []), ...shown.map((d) => d?.join(',') ?? 'solid')]
      expect(new Set(keys).size).toBe(keys.length)
    }
  })
})

describe('sweepLineStyle', () => {
  // The sweep chart passes a run index rather than a slot, so promotion reaches it by the caller
  // choosing the index — and run 0 is styled as the one being read, not merely un-dashed.
  it('gives run 0 the read-me styling, not merely an absent dash', () => {
    const promoted = sweepLineStyle(base({ runIdx: 0, channel: 0 }))
    const behind = sweepLineStyle(base({ runIdx: 1, channel: 0 }))

    expect(promoted.dash).toBeUndefined()
    expect(behind.dash).toEqual(SWEEP_OVERLAY_DASH[0])
    // Full width and undimmed: a promoted overlay is the curve being read, so it should not also be
    // drawn thinner and paler than the thing it replaced.
    expect(promoted.width).toBeGreaterThan(behind.width)
    expect(promoted.stroke).not.toBe(behind.stroke)
  })
})

describe('drawnOverlayDash', () => {
  // A monitor or pot-tracking run carries no response traces, so the response rule cannot place it:
  // measured in the browser on 2026-12-13, a stored monitor run drew solid beside the live one.
  const entry = (id: number, visible = true) => ({ id, visible, monitor: { stimulus: 'Tone', intervalS: 3, points: [] } }) as unknown as OverlayEntry

  it('gives a stored run that is not response-shaped a dash of its own behind the live run', () => {
    const drawn = [entry(4), entry(9)]
    expect(responseOverlayDash(drawn, 4, true)).toBeNull()
    expect(drawnOverlayDash(drawn, 4, true)).toEqual(SWEEP_OVERLAY_DASH[0])
    expect(drawnOverlayDash(drawn, 9, true)).toEqual(SWEEP_OVERLAY_DASH[1])
  })

  it('counts only the drawn runs, and the first is solid with no live run', () => {
    expect(drawnOverlayDash([entry(4, false), entry(9)], 9, true)).toEqual(SWEEP_OVERLAY_DASH[0])
    expect(drawnOverlayDash([entry(4)], 4, false)).toBeNull()
    expect(drawnOverlayDash([entry(4)], 5, true)).toBeNull()
  })
})

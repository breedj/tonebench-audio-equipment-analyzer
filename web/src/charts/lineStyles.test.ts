import { describe, expect, it } from 'vitest'
import {
  LINE_ROLES,
  cleanLineStyleOverrides,
  cleanLineStyleSettings,
  impulseHarmonicRole,
  lineRoleGroups,
  resolveLineStyle,
  resolvedDashName,
  resultLineKey,
  withEntry,
} from './lineStyles'
import { fftOverlayStyle } from '../measurements/spectrumOverlayColors'
import type { OverlayEntry } from '../composables/useMeasurements'
import { FFT_SPECTRUM_KIND } from '../measurements/kinds'
import { SWEEP_OVERLAY_DASH, curveRunDash, curveRunDashName, drawnOverlayDash, familyRunDash, familyRunDashName, sweepOverlayDash, impedanceRunDash, impedanceRunDashName, sweepLineDash, sweepRunDashName } from '../measurements/sweepOverlayStyles'
import { readFileSync } from 'node:fs'
import { harmonicOrderColor } from '../measurements/harmonicOrders'
import { RESPONSE_HISTORY_COLORS, crosstalkRunDash, crosstalkRunDashName, responseResultPair } from '../measurements/responseOverlayColors'

describe('the built-in defaults', () => {
  // The constants the FFT chart drew with before line styles existed, written out here rather than
  // imported: what is being pinned is that a bench which never opens the page sees no change.
  it('are the spectrum chart’s colours and dashes as they were', () => {
    expect(resolveLineStyle('fft.live.left', false, {})).toEqual({ color: '#1D6FD0', dash: undefined })
    expect(resolveLineStyle('fft.live.right', true, {})).toEqual({ color: '#1D6FD0', dash: [6, 3] })
    expect(resolveLineStyle('fft.peakHold', false, {})).toEqual({ color: '#ca8a04', dash: [2, 2] })
    expect(resolveLineStyle('fft.mean.left', false, {})).toEqual({ color: '#059669', dash: undefined })
    expect(resolveLineStyle('fft.mean.right', false, {})).toEqual({ color: '#059669', dash: [6, 3] })
    expect(['#E07B16', '#1A7A3C', '#C62828', '#7B3FB8', '#0F8B8D', '#8D5524', '#C2185B', '#7A8B1A']).toEqual(
      Array.from({ length: 8 }, (_, i) => resolveLineStyle(`fft.result.${i + 1}`, false, {}).color),
    )
  })

  it('every role is a #rrggbb pair, so a colour input can show it', () => {
    for (const [id, role] of Object.entries(LINE_ROLES)) {
      expect(role.light, id).toMatch(/^#[0-9a-f]{6}$/i)
      expect(role.dark, id).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })

  it('groups every role exactly once, in declaration order', () => {
    const ids = lineRoleGroups().flatMap((g) => g.roles.map((r) => r.id))
    expect(ids).toEqual(Object.keys(LINE_ROLES))
  })
})

describe('resolveLineStyle', () => {
  it('a global setting beats the default, per theme', () => {
    const settings = { 'fft.live.left': { light: '#000000', dark: '#ffffff', dash: 'dotted' as const } }
    expect(resolveLineStyle('fft.live.left', false, settings)).toEqual({ color: '#000000', dash: [2, 2] })
    expect(resolveLineStyle('fft.live.left', true, settings)).toEqual({ color: '#ffffff', dash: [2, 2] })
  })

  it('a global setting of one theme leaves the other on the default', () => {
    const settings = { 'fft.live.left': { light: '#000000' } }
    expect(resolveLineStyle('fft.live.left', true, settings).color).toBe('#1D6FD0')
  })

  it('a measurement override beats both, and is one colour for both themes', () => {
    const settings = { 'fft.live.right': { light: '#000000', dark: '#111111', dash: 'dotted' as const } }
    const overrides = { 'fft.live.right': { color: '#ff0000', dash: 'solid' as const } }
    expect(resolveLineStyle('fft.live.right', false, settings, overrides)).toEqual({ color: '#ff0000', dash: undefined })
    expect(resolveLineStyle('fft.live.right', true, settings, overrides)).toEqual({ color: '#ff0000', dash: undefined })
  })

  it('an override of the colour alone keeps the global style', () => {
    const settings = { 'fft.live.left': { dash: 'dashdot' as const } }
    const overrides = { 'fft.live.left': { color: '#ff0000' } }
    expect(resolveLineStyle('fft.live.left', false, settings, overrides)).toEqual({ color: '#ff0000', dash: [8, 3, 2, 3] })
    expect(resolvedDashName('fft.live.left', settings, overrides)).toBe('dashdot')
  })

  it('ignores a global style on a colour-only role, whose dash the chart decides', () => {
    expect(resolveLineStyle('fft.result.1', false, { 'fft.result.1': { dash: 'dotted' } }).dash).toBeUndefined()
  })

  it('hands back a fresh dash array, so a caller may keep or change it', () => {
    const a = resolveLineStyle('fft.live.right', false, {})
    a.dash!.push(99)
    expect(resolveLineStyle('fft.live.right', false, {}).dash).toEqual([6, 3])
  })

  it('throws on a role nobody declared, rather than drawing something', () => {
    expect(() => resolveLineStyle('fft.nope', false, {})).toThrow()
  })
})

describe('a stored result on the spectrum', () => {
  const entry = (id: number, visible = true) =>
    ({ id, visible, detail: { kind: FFT_SPECTRUM_KIND, name: `r${id}` } }) as unknown as OverlayEntry
  const overlays = [entry(10), entry(11, false), entry(12)]

  it('takes its colour from its place among the drawn results, and its dash from its channel', () => {
    expect(fftOverlayStyle(overlays, 12, 0, false, {})).toEqual({ color: '#1A7A3C', dash: undefined })
    expect(fftOverlayStyle(overlays, 12, 1, false, {})).toEqual({ color: '#1A7A3C', dash: [6, 3] })
  })

  it('follows the bench’s colour for that place and its live channel’s style', () => {
    const settings = { 'fft.result.2': { light: '#123456' }, 'fft.live.right': { dash: 'dotted' as const } }
    expect(fftOverlayStyle(overlays, 12, 1, false, settings)).toEqual({ color: '#123456', dash: [2, 2] })
  })

  it('keeps a colour set on the result itself when another result is hidden or shown', () => {
    const overrides = { [resultLineKey(12, 'left')]: { color: '#abcdef' } }
    expect(fftOverlayStyle(overlays, 12, 0, false, {}, overrides).color).toBe('#abcdef')
    const reordered = [entry(10, false), entry(11), entry(12)]
    expect(fftOverlayStyle(reordered, 12, 0, false, {}, overrides).color).toBe('#abcdef')
  })

  it('does not follow an override of the live line itself', () => {
    const overrides = { 'fft.live.right': { dash: 'solid' as const } }
    expect(fftOverlayStyle(overlays, 10, 1, false, {}, overrides).dash).toEqual([6, 3])
  })
})

describe('cleaning what is read in', () => {
  it('keeps known roles, #rrggbb colours and named styles, and drops the rest', () => {
    const raw = {
      'fft.live.left': { light: '#00ff00', dark: 'red', dash: 'wavy' },
      'not.a.role': { light: '#000000' },
      'fft.peakHold': { light: 'url(x)' },
      'fft.mean.left': 'oops',
    }
    expect(cleanLineStyleSettings(raw)).toEqual({ 'fft.live.left': { light: '#00ff00' } })
    expect(cleanLineStyleSettings(null)).toEqual({})
  })

  it('keeps any override key, a stored result’s included, but only clean values', () => {
    const raw = { 'result:5:left': { color: '#010203', dash: 'dotted' }, 'x': { color: 'blue' }, '': { color: '#000000' } }
    expect(cleanLineStyleOverrides(raw)).toEqual({ 'result:5:left': { color: '#010203', dash: 'dotted' } })
  })
})

describe('withEntry', () => {
  it('removes a key reset to nothing rather than keeping an empty entry', () => {
    expect(withEntry({ a: { color: '#000000' } }, 'a', null)).toEqual({})
    expect(withEntry({ a: { color: '#000000', dash: 'solid' } }, 'a', { color: null, dash: 'solid' })).toEqual({ a: { dash: 'solid' } })
    expect(withEntry({ a: { color: '#000000' } }, 'a', { color: null })).toEqual({})
  })
})

describe('the sweep chart', () => {
  // The constants it drew with before line styles existed, written out: SWEEP_TRACE_COLORS and the
  // eight SWEEP_OVERLAY_DASH patterns.
  it('keeps its colours and run dashes as they were', () => {
    expect(resolveLineStyle('sweep.thd', false, {})).toEqual({ color: '#111827', dash: undefined })
    expect(resolveLineStyle('sweep.thd', true, {})).toEqual({ color: '#e5e7eb', dash: undefined })
    expect(resolveLineStyle('sweep.d3', false, {}).color).toBe('#e07b16')
    expect(resolveLineStyle('sweep.noise', true, {}).color).toBe('#2dd4bf')
    expect(SWEEP_OVERLAY_DASH).toEqual([
      [10, 5],
      [2, 4],
      [12, 4, 2, 4],
      [20, 5],
      [5, 3],
      [12, 3, 2, 3, 2, 3],
      [2, 8],
      [24, 4, 6, 4],
    ])
    expect(sweepLineDash(0, 'sweep.d2', null, false, {}, {})).toBeUndefined()
    expect(sweepLineDash(3, 'sweep.d2', 7, false, {}, {})).toEqual([12, 4, 2, 4])
    expect(sweepLineDash(9, 'sweep.d2', 7, false, {}, {})).toEqual([10, 5])
  })

  it('takes a run’s dash from the bench, then from the result itself', () => {
    const settings = { 'sweep.run.1': { dash: 'dotted' as const } }
    expect(sweepLineDash(1, 'sweep.thd', 4, false, settings, {})).toEqual([2, 2])
    const overrides = { [resultLineKey(4, 'run')]: { dash: 'dashdot' as const } }
    expect(sweepLineDash(1, 'sweep.thd', 4, false, settings, overrides)).toEqual([8, 3, 2, 3])
    // A result's own dash follows it to run 0, where nothing live is drawn and it would be solid.
    expect(sweepLineDash(0, 'sweep.thd', 4, false, settings, overrides)).toEqual([8, 3, 2, 3])
    expect(sweepRunDashName(0, 4, settings, overrides)).toBe('dashdot')
    expect(sweepRunDashName(0, 5, settings, overrides)).toBe('solid')
    expect(sweepRunDashName(1, 5, settings, overrides)).toBe('dotted')
  })

  it('colours a quantity from the measurement, then the bench, then the built-in', () => {
    expect(resolveLineStyle('sweep.d2', false, { 'sweep.d2': { light: '#00ff00' } }).color).toBe('#00ff00')
    expect(resolveLineStyle('sweep.d2', true, { 'sweep.d2': { light: '#00ff00' } }).color).toBe('#60a5fa')
    expect(resolveLineStyle('sweep.d2', false, { 'sweep.d2': { light: '#00ff00' } }, { 'sweep.d2': { color: '#ff0000' } }).color).toBe('#ff0000')
    // The live curve's style is the quantity's.
    expect(sweepLineDash(0, 'sweep.d2', null, false, {}, { 'sweep.d2': { dash: 'dashed' } })).toEqual([6, 3])
  })

  it('offers a stored run a style and no colour', () => {
    expect(LINE_ROLES['sweep.run.1']?.styleOnly).toBe(true)
    expect(LINE_ROLES['sweep.thd']?.styleOnly).toBeFalsy()
  })
})

describe('the frequency-response and crosstalk charts', () => {
  const overlay = (id: number) => ({ id, visible: true }) as unknown as OverlayEntry

  // The constants FrequencyResponseChart drew with before line styles existed, written out.
  it('keep their colours and dashes as they were', () => {
    expect(resolveLineStyle('resp.gain', false, {})).toEqual({ color: '#111827', dash: undefined })
    expect(resolveLineStyle('resp.gain', true, {}).color).toBe('#f3f4f6')
    expect(resolveLineStyle('resp.left', false, {}).color).toBe('#2563eb')
    expect(resolveLineStyle('resp.right', true, {}).color).toBe('#fb923c')
    expect(resolveLineStyle('resp.phase', false, {})).toEqual({ color: '#7c3aed', dash: [4, 3] })
    expect(resolveLineStyle('resp.coherence', false, {})).toEqual({ color: '#059669', dash: [2, 2] })
    expect(resolveLineStyle('resp.delay', false, {})).toEqual({ color: '#db2777', dash: [10, 4] })
    expect(resolveLineStyle('resp.target', true, {})).toEqual({ color: '#2dd4bf', dash: [8, 4] })
    expect(RESPONSE_HISTORY_COLORS[0]).toEqual(['#b91c1c', '#f87171'])
    expect(RESPONSE_HISTORY_COLORS[7]).toEqual(['#64748b', '#94a3b8'])
    expect(resolveLineStyle('xtalk.lToR', false, {}).color).toBe('#2563eb')
    expect(resolveLineStyle('xtalk.rToL', true, {}).color).toBe('#fb923c')
  })

  it('colours a stored result by its drawn slot, the bench’s colour for it, then its own', () => {
    const drawn = [overlay(5), overlay(9)]
    expect(responseResultPair(drawn, 9, {}, {})).toEqual(['#0891b2', '#22d3ee'])
    expect(responseResultPair(drawn, 9, { 'resp.result.2': { light: '#000001' } }, {})).toEqual(['#000001', '#22d3ee'])
    const own = { [resultLineKey(9, 'run')]: { color: '#abcdef' } }
    expect(responseResultPair(drawn, 9, { 'resp.result.2': { light: '#000001' } }, own)).toEqual(['#abcdef', '#abcdef'])
    // Its own colour follows it to whatever slot it lands in.
    expect(responseResultPair([overlay(9)], 9, {}, own)).toEqual(['#abcdef', '#abcdef'])
  })

  it('dashes a stored crosstalk run by its slot, solid when it is the curve being read', () => {
    const drawn = [overlay(5), overlay(9)]
    expect(crosstalkRunDash(drawn, 5, true, {}, {})).toEqual([10, 5])
    expect(crosstalkRunDash(drawn, 9, true, {}, {})).toEqual([2, 4])
    expect(crosstalkRunDash(drawn, 5, false, {}, {})).toBeUndefined()
    expect(crosstalkRunDash(drawn, 7, true, {}, {})).toBeNull()
    expect(crosstalkRunDash(drawn, 9, true, { 'xtalk.run.2': { dash: 'dashdot' } }, {})).toEqual([8, 3, 2, 3])
    const own = { [resultLineKey(9, 'run')]: { dash: 'dashed' as const } }
    expect(crosstalkRunDash(drawn, 9, true, {}, own)).toEqual([6, 3])
    expect(crosstalkRunDashName(drawn, 5, false, {}, {})).toBe('solid')
    expect(crosstalkRunDashName(drawn, 9, true, {}, own)).toBe('dashed')
  })
})

describe('the impedance and output-impedance charts', () => {
  const overlay = (id: number) => ({ id, visible: true, impedanceTraces: [{ kind: 'Impedance' }] }) as unknown as OverlayEntry

  // The constants ImpedanceChart drew with before line styles existed, written out.
  it('keep their colours and dashes as they were', () => {
    expect(resolveLineStyle('imp.z', false, {})).toEqual({ color: '#111827', dash: undefined })
    expect(resolveLineStyle('imp.z', true, {}).color).toBe('#f3f4f6')
    expect(resolveLineStyle('imp.phase', false, {})).toEqual({ color: '#7c3aed', dash: [4, 3] })
    expect(resolveLineStyle('imp.coherence', true, {})).toEqual({ color: '#34d399', dash: undefined })
    expect(resolveLineStyle('imp.short', false, {})).toEqual({ color: '#c2410c', dash: [2, 3] })
    for (let i = 1; i <= 8; i++) expect(resolveLineStyle(`imp.run.${i}`, false, {}).dash).toEqual(SWEEP_OVERLAY_DASH[i - 1])
  })

  it('dash a stored run by its slot, as the |Z| line when it is the curve being read', () => {
    const drawn = [overlay(5), overlay(9)]
    expect(impedanceRunDash(drawn, 5, true, {}, {})).toEqual(SWEEP_OVERLAY_DASH[0])
    expect(impedanceRunDash(drawn, 9, true, {}, {})).toEqual(SWEEP_OVERLAY_DASH[1])
    expect(impedanceRunDash(drawn, 5, false, {}, {})).toBeUndefined()
    expect(impedanceRunDash(drawn, 5, false, {}, { 'imp.z': { dash: 'dotted' } })).toEqual([2, 2])
    expect(impedanceRunDash(drawn, 7, true, {}, {})).toBeNull()
    expect(impedanceRunDash(drawn, 9, true, { 'imp.run.2': { dash: 'dashdot' } }, {})).toEqual([8, 3, 2, 3])
    const own = { [resultLineKey(9, 'run')]: { dash: 'dashed' as const } }
    expect(impedanceRunDash(drawn, 9, true, {}, own)).toEqual([6, 3])
    expect(impedanceRunDashName(drawn, 5, false, {}, {})).toBe('solid')
    expect(impedanceRunDashName(drawn, 9, true, {}, own)).toBe('dashed')
    expect(impedanceRunDashName(drawn, 9, true, {}, {})).toBe(LINE_ROLES['imp.run.2']!.dash)
  })
})

describe('the curve screens (CMRR, input noise, monitor, wow & flutter, pot tracking)', () => {
  const overlay = (id: number, visible = true) => ({ id, visible }) as unknown as OverlayEntry

  // The constants the five charts drew with before line styles existed, written out.
  it('keep their colours and dashes as they were', () => {
    expect(resolveLineStyle('curve.left', false, {})).toEqual({ color: '#2563eb', dash: undefined })
    expect(resolveLineStyle('curve.left', true, {}).color).toBe('#60a5fa')
    expect(resolveLineStyle('curve.right', false, {})).toEqual({ color: '#ea580c', dash: undefined })
    expect(resolveLineStyle('curve.right', true, {}).color).toBe('#fb923c')
    expect(resolveLineStyle('cmrr.commonMode', false, {}).dash).toEqual([6, 4])
    expect(resolveLineStyle('noise.gain', false, {}).dash).toEqual([6, 4])
    expect(resolveLineStyle('noise.floor', false, {})).toEqual({ color: '#737373', dash: [2, 3] })
    expect(resolveLineStyle('noise.floor', true, {}).color).toBe('#a3a3a3')
    expect(resolveLineStyle('monitor.second', false, {}).dash).toEqual([5, 4])
    expect(resolveLineStyle('pot.trace', false, {})).toEqual({ color: '#ea580c', dash: undefined })
    expect(resolveLineStyle('pot.trace', true, {}).color).toBe('#fb923c')
    expect(resolveLineStyle('pot.tolerance', false, {})).toEqual({ color: '#16a34a', dash: [6, 4] })
    expect(resolveLineStyle('pot.tolerance', true, {}).color).toBe('#4ade80')
    for (const role of ['cmrr.commonMode', 'noise.gain', 'monitor.second']) expect(LINE_ROLES[role].styleOnly).toBe(true)
  })

  it('dash a stored run exactly as drawnOverlayDash did, until somebody chooses otherwise', () => {
    const drawn = [overlay(5), overlay(6, false), overlay(9)]
    for (const live of [true, false])
      for (const id of [5, 9, 7])
        expect(curveRunDash(drawn, id, live, 'curve.left', {}, {}) ?? null).toEqual(drawnOverlayDash(drawn, id, live))
  })

  it('take a run’s dash from the result, then the bench, and run 0 from the line it stands in for', () => {
    const drawn = [overlay(5), overlay(9)]
    expect(curveRunDash(drawn, 9, true, 'curve.left', { 'curve.run.2': { dash: 'dashdot' } }, {})).toEqual([8, 3, 2, 3])
    const own = { [resultLineKey(9, 'run')]: { dash: 'dotted' as const } }
    expect(curveRunDash(drawn, 9, true, 'curve.left', {}, own)).toEqual([2, 2])
    expect(curveRunDash(drawn, 5, false, 'pot.trace', {}, { 'pot.trace': { dash: 'dashed' } })).toEqual([6, 3])
    expect(curveRunDashName(drawn, 9, true, 'curve.left', {}, own)).toBe('dotted')
    expect(curveRunDashName(drawn, 5, false, 'curve.left', {}, {})).toBe('solid')
    expect(curveRunDashName(drawn, 9, true, 'curve.left', {}, {})).toBe(LINE_ROLES['curve.run.2']!.dash)
  })

  it('are read by every chart and card rather than spelled', () => {
    for (const name of ['Cmrr', 'InputNoise', 'Monitor', 'WowFlutter', 'PotTracking']) {
      const chart = readFileSync(new URL(`../components/${name}Chart.vue`, import.meta.url), 'utf8')
      const card = readFileSync(new URL(`../components/${name}ChartChrome.vue`, import.meta.url), 'utf8')
      expect(chart, name).toContain('useChartLines(() => props.lineStyleOverrides)')
      expect(chart, name).toContain('lines.key')
      for (const text of [chart, card]) {
        expect(text, name).not.toContain('drawnOverlayDash')
        // Pot tracking's pinned cursor is blue and a cursor, not a line; its trace is the orange.
        const inks = name === 'PotTracking' ? ['#ea580c', '#fb923c', '#16a34a', '#4ade80'] : ['#2563eb', '#ea580c', '#60a5fa', '#fb923c']
        for (const ink of inks) expect(text, `${name} spells ${ink}`).not.toContain(ink)
      }
      expect(card, name).toContain('<LegendLineChip')
    }
  })
})

describe('the impulse screen’s curve views (impulse, harmonics, step, decay)', () => {
  // An impulse result as History loads it: a trace and harmonic curves, never sweep points.
  const overlay = (id: number, visible = true) => ({ id, visible, impulseTrace: {}, harmonicCurves: [{ order: 2 }] }) as unknown as OverlayEntry

  // The constants the three charts and harmonicOrders.ts drew with before line styles existed, written out.
  it('keep their colours and dashes as they were', () => {
    expect(resolveLineStyle('impulse.trace', false, {})).toEqual({ color: '#1d6fd0', dash: undefined })
    expect(resolveLineStyle('impulse.trace', true, {}).color).toBe('#60a5fa')
    expect(resolveLineStyle('impulse.fit', false, {})).toEqual({ color: '#b45309', dash: [6, 4] })
    expect(resolveLineStyle('impulse.fit', true, {}).color).toBe('#f59e0b')
    for (const order of [2, 3, 4, 5]) {
      expect(resolveLineStyle(`impulse.h${order}`, false, {}).color).toBe(harmonicOrderColor(order, false))
      expect(resolveLineStyle(`impulse.h${order}`, true, {}).color).toBe(harmonicOrderColor(order, true))
      expect(LINE_ROLES[`impulse.h${order}`].colourOnly).toBe(true)
    }
    for (let i = 1; i <= 8; i++) expect(resolveLineStyle(`impulse.run.${i}`, false, {}).dash).toEqual(SWEEP_OVERLAY_DASH[i - 1])
  })

  it('draw an order past H5 in H5’s colour, as the chart always did', () => {
    expect(impulseHarmonicRole(2)).toBe('impulse.h2')
    expect(impulseHarmonicRole(5)).toBe('impulse.h5')
    expect(impulseHarmonicRole(7)).toBe('impulse.h5')
  })

  // sweepOverlayDash counts over sweep points, which an impulse result never carries, so every stored
  // impulse run was drawn solid -- the live run's own line -- on all four views until 2026-12-20.
  it('give a stored run a dash of its own, which the old helper never could', () => {
    const drawn = [overlay(5), overlay(9)]
    expect(sweepOverlayDash(drawn, 5, true, null)).toBeNull()
    expect(familyRunDash('impulse', drawn, 5, true, 'impulse.trace', {}, {})).toEqual(SWEEP_OVERLAY_DASH[0])
    expect(familyRunDash('impulse', drawn, 9, true, 'impulse.trace', {}, {})).toEqual(SWEEP_OVERLAY_DASH[1])
    expect(familyRunDash('impulse', drawn, 5, false, 'impulse.trace', {}, {})).toBeUndefined()
    expect(familyRunDash('impulse', drawn, 5, false, 'impulse.h2', {}, {})).toBeUndefined()
    expect(familyRunDash('impulse', drawn, 7, true, 'impulse.trace', {}, {})).toBeNull()
    expect(familyRunDash('impulse', drawn, 9, true, 'impulse.trace', { 'impulse.run.2': { dash: 'dotted' } }, {})).toEqual([2, 2])
    const own = { [resultLineKey(9, 'run')]: { dash: 'dashdot' as const } }
    expect(familyRunDash('impulse', drawn, 9, true, 'impulse.trace', {}, own)).toEqual([8, 3, 2, 3])
    expect(familyRunDashName('impulse', drawn, 9, true, 'impulse.trace', {}, own)).toBe('dashdot')
    expect(familyRunDashName('impulse', drawn, 9, true, 'impulse.trace', {}, {})).toBe(LINE_ROLES['impulse.run.2']!.dash)
  })

  it('are read by every chart, the card and the rail rather than spelled', () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
    for (const name of ['ImpulseResponseChart', 'ImpulseHarmonicsChart', 'ImpulseAnalysisChart']) {
      const chart = read(`../components/${name}.vue`)
      expect(chart, name).toContain('useChartLines(() => props.lineStyleOverrides)')
      expect(chart, name).toContain('.key.value')
      expect(chart, name).not.toContain('sweepOverlayDash')
      expect(chart, name).not.toContain('harmonicOrderColor')
      for (const ink of ['#1d6fd0', '#60a5fa']) expect(chart, `${name} spells ${ink}`).not.toContain(ink)
    }
    expect(read('../components/ImpulseChartChrome.vue')).not.toContain('harmonicOrderColor')
    // The gated response's row too, which is the frequency-response chart's resp.* lines (2026-12-20:
    // its Phase and Coherence chips were plain swatches with no picker, and the curve had no chip).
    const card = read('../components/ImpulseChartChrome.vue')
    for (const role of ['resp.gain', 'resp.phase', 'resp.coherence']) expect(card).toContain(`role="${role}"`)
    expect(card).toContain('colour-only')
    expect(card).not.toMatch(/backgroundColor: (PHASE|COHERENCE)_COLOR/)
    expect(read('../components/ImpulseResponseDisplayPanel.vue')).not.toContain('harmonicOrderColor')
    expect(read('../App.vue')).not.toMatch(/sweepOverlayDash\([^)]*null\)/)
  })
})

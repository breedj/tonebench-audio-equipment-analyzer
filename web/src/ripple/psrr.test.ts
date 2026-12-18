import { describe, expect, it } from 'vitest'
import type { MainsLineFrame, MainsLinesFrame } from '../streaming/protocol'
import {
  clampRippleDivider,
  dividerDb,
  formatPsrr,
  headlineRow,
  lineOnTone,
  missingMessage,
  rippleReading,
  rippleStateNote,
  unresolvedMessage,
  largestOutputRow,
  quietLinesNote,
  rectificationNote,
  shownRippleRows,
  vrmsText,
  worstRow,
} from './psrr'

function frame(lines: Omit<MainsLineFrame, 'freqHz'>[], over: Partial<MainsLinesFrame> = {}): MainsLinesFrame {
  return {
    header: { msgType: 16, channel: 0, flags: 0, seq: 1, x0: 50, dx: 0.73, nPoints: lines.length },
    mainsHz: 50,
    binSizeHz: 0.73,
    resolved: true,
    requiredBinHz: 50 / 32,
    lines: lines.map((l) => ({ ...l, freqHz: l.order * 50 })),
    held: false,
    ...over,
  } as MainsLinesFrame
}

// A full-wave supply through a 10:1 probe on the right: lines at 100 and 200 Hz, nothing at 50 or
// 150. The output carries 100 Hz 44 dB below the rail and 200 Hz in its own noise.
const rail = frame([
  { order: 1, dbv: -150, floorDbv: -130 },
  { order: 2, dbv: -27, floorDbv: -130 },
  { order: 3, dbv: -150, floorDbv: -130 },
  { order: 4, dbv: -33, floorDbv: -130 },
])
const output = frame([
  { order: 1, dbv: -150, floorDbv: -125 },
  { order: 2, dbv: -51, floorDbv: -125 },
  { order: 3, dbv: -150, floorDbv: -125 },
  { order: 4, dbv: -120, floorDbv: -125 },
])

describe('rippleReading', () => {
  it('reads the rail at the rail, through the divider, over the output at each line', () => {
    const reading = rippleReading({ 0: output, 1: rail }, 1, 10)
    expect(reading.kind).toBe('rows')
    if (reading.kind !== 'rows') return

    const at100 = reading.rows.find((r) => r.freqHz === 100)!
    expect(at100.state).toBe('ok')
    expect(at100.railDbv).toBeCloseTo(-7, 9)
    expect(at100.psrrDb).toBeCloseTo(44, 9)
  })

  it('gives a bound where the output line is near its floor, and nothing where the rail has no line', () => {
    const reading = rippleReading({ 0: output, 1: rail }, 1, 10)
    if (reading.kind !== 'rows') throw new Error(reading.kind)

    const at200 = reading.rows.find((r) => r.freqHz === 200)!
    expect(at200.state).toBe('bound')
    // The rail over the output's floor, the larger of the two output figures.
    expect(at200.psrrDb).toBeCloseTo(-13 - -120, 9)
    expect(formatPsrr(at200)).toBe('≥ 107.0 dB')

    for (const odd of [50, 150]) {
      const row = reading.rows.find((r) => r.freqHz === odd)!
      expect(row.state).toBe('noRipple')
      expect(formatPsrr(row)).toBe('—')
    }
  })

  it('reads either input as the supply', () => {
    const reading = rippleReading({ 0: rail, 1: output }, 0, 1)
    if (reading.kind !== 'rows') throw new Error(reading.kind)
    expect(reading.rows.find((r) => r.freqHz === 100)!.psrrDb).toBeCloseTo(24, 9)
  })

  it('leaves out a line the generator plays a tone, or a harmonic of one, on', () => {
    const reading = rippleReading({ 0: output, 1: rail }, 1, 10, [50])
    if (reading.kind !== 'rows') throw new Error(reading.kind)
    // 50 Hz and every multiple of it are the tone's.
    expect(reading.rows.every((r) => r.state === 'tone')).toBe(true)

    const off = rippleReading({ 0: output, 1: rail }, 1, 10, [1000])
    if (off.kind !== 'rows') throw new Error(off.kind)
    expect(off.rows.find((r) => r.freqHz === 100)!.state).toBe('ok')
  })

  it('says how narrow the bins must be when either input cannot separate the lines', () => {
    const coarse = frame([], { resolved: false, binSizeHz: 11.72, requiredBinHz: 1.5625 })
    const reading = rippleReading({ 0: output, 1: coarse }, 1, 10)
    expect(reading).toEqual({ kind: 'unresolved', binSizeHz: 11.72, requiredBinHz: 1.5625, mainsHz: 50 })
    if (reading.kind !== 'unresolved') return
    expect(unresolvedMessage(reading)).toContain('1.56 Hz or narrower')
  })

  it('names the input with nothing on it', () => {
    const reading = rippleReading({ 0: output }, 1, 10)
    expect(reading).toEqual({ kind: 'missing', channel: 1 })
    if (reading.kind !== 'missing') return
    expect(missingMessage(reading, 1)).toContain('right input (the supply rail)')
    expect(missingMessage(reading, 1)).toContain("Tick Right in the FFT panel's channels")
  })
})

describe('headlineRow', () => {
  it('quotes the line where the rail ripples most, among those with a reading', () => {
    const reading = rippleReading({ 0: output, 1: rail }, 1, 10)
    expect(headlineRow(reading)?.freqHz).toBe(100)
    expect(headlineRow({ kind: 'missing', channel: 0 })).toBeNull()
  })
})

describe('the divider', () => {
  it('is a ratio read in decibels, and clamped to what a probe can be', () => {
    expect(dividerDb(10)).toBeCloseTo(20, 12)
    expect(dividerDb(1)).toBe(0)
    expect(dividerDb(0.5)).toBe(0)
    expect(clampRippleDivider(0)).toBe(1)
    expect(clampRippleDivider(5000)).toBe(1000)
    expect(clampRippleDivider(Number.NaN)).toBe(10)
  })
})

describe('lineOnTone', () => {
  it('matches a tone and its harmonics within the tolerance and nothing else', () => {
    expect(lineOnTone(500, [250], 1.5)).toBe(true)
    expect(lineOnTone(500, [251], 1.5)).toBe(false)
    expect(lineOnTone(100, [1000], 1.5)).toBe(false)
    expect(lineOnTone(100, [0], 1.5)).toBe(false)
  })
})

describe('rippleStateNote', () => {
  it('explains every state but a reading', () => {
    expect(rippleStateNote('ok')).toBe('')
    for (const state of ['bound', 'noRipple', 'tone'] as const) expect(rippleStateNote(state)).not.toBe('')
  })
})

describe('the Ripple tab’s cards (2026-12-18 design)', () => {
  const reading = rippleReading({ 0: output, 1: rail }, 1, 10)

  it('quotes the worst line, the rail’s largest and the output’s largest', () => {
    // 100 Hz reads 44 dB, 200 Hz a bound of at least 92 dB: the worst is 100 Hz, which is also the
    // rail's largest line.
    expect(worstRow(reading)?.freqHz).toBe(100)
    expect(worstRow(reading)).toBe(headlineRow(reading))
    expect(largestOutputRow(reading)?.outputDbv).toBe(-51)
  })

  it('lists only the lines with ripple, unless the quiet ones are asked for', () => {
    expect(shownRippleRows(reading, false).map((r) => r.freqHz)).toEqual([100, 200])
    expect(shownRippleRows(reading, true)).toHaveLength(4)
    expect(quietLinesNote(reading)).toBe('50, 150 Hz: rail at the noise floor')
  })

  it('says only the even lines carry ripple from a full-wave supply, and says so differently when an odd one does', () => {
    expect(rectificationNote(reading)).toBe('only the 100 Hz family carries ripple — typical of full-wave rectification')
    const halfWave = frame([
      { order: 1, dbv: -20, floorDbv: -130 },
      { order: 2, dbv: -27, floorDbv: -130 },
    ])
    const out = frame([
      { order: 1, dbv: -70, floorDbv: -125 },
      { order: 2, dbv: -71, floorDbv: -125 },
    ])
    expect(rectificationNote(rippleReading({ 0: out, 1: halfWave }, 1, 1))).toContain('odd multiples of 50 Hz carry ripple too')
  })

  it('writes a level as the voltage it is', () => {
    expect(vrmsText(-6.9)).toBe('452 mV')
    expect(vrmsText(-51.1)).toBe('2.8 mV')
    expect(vrmsText(2)).toBe('1.26 V')
    expect(vrmsText(-100)).toBe('10 µV')
  })
})

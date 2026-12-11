import { describe, expect, it } from 'vitest'
import { AVAILABLE_METRIC_LABELS } from '../metrics'
import { RESPONSE_READOUT_LABELS } from '../response/readoutTiles'
import { SWEEP_TRACE_COLORS } from '../sweep/traceColors'
import { READOUT_ACCENT_NEUTRAL, readoutAccentPair } from './accent'

describe('readoutAccentPair', () => {
  // A reading no rule names would be a grey side nobody chose: every reading a tile can show has one.
  it('gives every reading either screen offers a colour of its own', () => {
    for (const label of [...AVAILABLE_METRIC_LABELS, ...RESPONSE_READOUT_LABELS]) {
      expect(readoutAccentPair(label), label).not.toBe(READOUT_ACCENT_NEUTRAL)
    }
  })

  it('takes a sweep trace’s own pair where the reading is that trace, so tile and line match', () => {
    expect(readoutAccentPair('THD %')).toBe(SWEEP_TRACE_COLORS.thd)
    expect(readoutAccentPair('IMD dB')).toBe(SWEEP_TRACE_COLORS.thd)
    expect(readoutAccentPair('THD+N %')).toBe(SWEEP_TRACE_COLORS.thdn)
    expect(readoutAccentPair('SINAD dB')).toEqual(SWEEP_TRACE_COLORS.sinad)
    expect(readoutAccentPair('SNR dB')).toBe(SWEEP_TRACE_COLORS.snr)
    expect(readoutAccentPair('Noise dBV/√Hz')).toBe(SWEEP_TRACE_COLORS.noise)
    expect(readoutAccentPair('Level @ cursor dB')).toBe(SWEEP_TRACE_COLORS.magnitude)
  })

  it('keeps the families apart: frequency, level and delay are three colours', () => {
    const freq = readoutAccentPair('Freq Hz')
    const level = readoutAccentPair('RMS Volts')
    const delay = readoutAccentPair('Group delay @ ref')
    expect(new Set([freq, level, delay]).size).toBe(3)
    expect(readoutAccentPair('Peak at Hz')).toBe(freq)
    expect(readoutAccentPair('−3 dB low Hz')).toBe(freq)
    expect(readoutAccentPair('Pk dBV')).toBe(level)
  })
})

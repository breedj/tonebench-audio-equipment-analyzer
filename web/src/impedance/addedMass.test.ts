import { describe, expect, it } from 'vitest'
import {
  AIR_DENSITY_KG_M3,
  SPEED_OF_SOUND_M_S,
  addedMassCandidates,
  addedMassParameters,
  formatAddedMass,
  isRefusal,
  pickAddedMassPair,
  sdFromDiameterCm,
  type AddedMassCandidate,
  type AddedMassResult,
} from './addedMass'
import { curveOhms } from './readings'
import type { ReadingsSubject } from './readingsTable'
import { findResonance, type ResonanceReading } from './resonance'
import { impedanceTestTrace, portedDriverTestTrace } from './testTrace'

/**
 * A driver built from its <i>mechanical</i> parameters rather than from fs and Q, so the test can
 * load the cone with a mass and check the arithmetic gives back the Mms, Cms and Bl that went in —
 * against the model's own constants, never against a previous run of the same code.
 *
 * <p>Z = Re + Bl² / (Rms + jωMms + 1/(jωCms)). A 6.5-inch woofer's worth: fs 40 Hz.</p>
 */
const DRIVER = { reOhms: 6.0, blTm: 7.0, mmsKg: 0.02, cmsMPerN: 1 / ((2 * Math.PI * 40) ** 2 * 0.02), rmsKgPerS: 1.2 }

function driverZ(f: number, extraMassKg: number): number {
  const w = 2 * Math.PI * f
  const mr = DRIVER.rmsKgPerS
  const mi = w * (DRIVER.mmsKg + extraMassKg) - 1 / (w * DRIVER.cmsMPerN)
  const d = mr * mr + mi * mi
  const bl2 = DRIVER.blTm ** 2
  return Math.hypot(DRIVER.reOhms + (bl2 * mr) / d, (-bl2 * mi) / d)
}

/** A broadband run's grid: linear bins, `binHz` apart. */
function linearTrace(extraMassKg: number, binHz: number) {
  const freqHz: number[] = []
  const ohms: number[] = []
  for (let k = Math.ceil(5 / binHz); k * binHz <= 2000; k++) {
    freqHz.push(k * binHz)
    ohms.push(driverZ(k * binHz, extraMassKg))
  }
  return impedanceTestTrace(freqHz, ohms)
}

/** A stepped run's grid: `perOctave` points an octave from 10 Hz. */
function steppedTrace(extraMassKg: number, perOctave: number) {
  const freqHz: number[] = []
  const ohms: number[] = []
  for (let i = 0; i <= Math.log2(2000 / 10) * perOctave; i++) {
    const f = 10 * 2 ** (i / perOctave)
    freqHz.push(f)
    ohms.push(driverZ(f, extraMassKg))
  }
  return impedanceTestTrace(freqHz, ohms)
}

function resonanceOf(trace: ReturnType<typeof impedanceTestTrace>): ResonanceReading {
  return findResonance(trace.freqHz, curveOhms(trace))!
}

function result(r: ReturnType<typeof addedMassParameters>): AddedMassResult {
  if (isRefusal(r)) throw new Error(r.refusal)
  return r
}

const rel = (a: number, b: number) => Math.abs(a / b - 1)

describe('addedMassParameters', () => {
  it.each([
    ['a broadband run on 0.73 Hz bins', (m: number) => linearTrace(m, 48000 / 65536)],
    ['a broadband run on 0.18 Hz bins', (m: number) => linearTrace(m, 48000 / 262144)],
    ['a stepped run at 24 per octave', (m: number) => steppedTrace(m, 24)],
  ])('gives back the Mms, Cms, Vas and Bl the driver was built from, on %s', (_label, sweep) => {
    const addedG = 15
    const free = resonanceOf(sweep(0))
    const loaded = resonanceOf(sweep(addedG / 1000))
    const sdCm2 = 132.7
    const r = result(addedMassParameters(free, loaded, addedG, sdCm2))

    // Mms and Cms rest on the two interpolated fs alone, so they are back to a few hundredths of a
    // per cent whichever grid the curves were sampled on. Without refinePeak the 24-per-octave case
    // reads Mms several per cent out.
    expect(rel(r.mmsKg, DRIVER.mmsKg)).toBeLessThan(0.002)
    expect(rel(r.cmsMPerN, DRIVER.cmsMPerN)).toBeLessThan(0.002)
    const sdM2 = sdCm2 / 1e4
    expect(rel(r.vasM3!, AIR_DENSITY_KG_M3 * SPEED_OF_SOUND_M_S ** 2 * sdM2 * sdM2 * DRIVER.cmsMPerN)).toBeLessThan(0.002)

    // Bl goes through Qes, which the classic half-power construction reads to a per cent or two;
    // Bl is its square root, so half of that.
    expect(rel(r.blTm!, DRIVER.blTm)).toBeLessThan(0.02)
  })

  it('says a small drop makes the answer fragile, and by how much', () => {
    const free = resonanceOf(linearTrace(0, 0.18))
    const loaded = resonanceOf(linearTrace(0.006, 0.18))
    const r = result(addedMassParameters(free, loaded, 6, 100))
    expect(r.drop).toBeGreaterThan(0.05)
    expect(r.drop).toBeLessThan(0.15)
    expect(r.notes.some((n) => n.includes('fs dropped by only') && n.includes('Add more mass'))).toBe(true)
  })

  it('refuses where fs barely moved, rather than print a moving mass in tonnes', () => {
    // The same curve twice -- what the simulator's fixed speaker gives, and what the screen printed as
    // Mms 3812940.89 g before this refusal existed.
    const free = resonanceOf(linearTrace(0, 0.18))
    const same = addedMassParameters(free, { ...free, fsHz: free.fsHz * 0.9999 }, 15, 100)
    expect(isRefusal(same) && same.refusal).toContain('too little to separate mass from compliance')
    // A 4 % drop is still refused; 6 % computes, with the small-drop warning.
    expect(isRefusal(addedMassParameters(free, { ...free, fsHz: free.fsHz * 0.96 }, 15, 100))).toBe(true)
    const r = result(addedMassParameters(free, { ...free, fsHz: free.fsHz * 0.94 }, 15, 100))
    expect(r.notes.some((n) => n.includes('fs dropped by only 6.0 %'))).toBe(true)
  })

  it('refuses without a mass, and when the loaded fs is not below the free one', () => {
    const free = resonanceOf(linearTrace(0, 0.18))
    const loaded = resonanceOf(linearTrace(0.015, 0.18))
    expect(isRefusal(addedMassParameters(free, loaded, null, 100))).toBe(true)
    expect(isRefusal(addedMassParameters(free, loaded, 0, 100))).toBe(true)
    const swapped = addedMassParameters(loaded, free, 15, 100)
    expect(isRefusal(swapped) && swapped.refusal).toContain('swap the two runs')
  })

  it('leaves Vas out and says why when there is no Sd', () => {
    const r = result(addedMassParameters(resonanceOf(linearTrace(0, 0.18)), resonanceOf(linearTrace(0.015, 0.18)), 15, null))
    expect(r.vasM3).toBeNull()
    expect(r.notes).toContain('Enter Sd, the cone area, for Vas.')
    expect(formatAddedMass(r).vas).toBe('—')
  })

  it('flags two runs whose Re disagree', () => {
    const free = resonanceOf(linearTrace(0, 0.18))
    const loaded = { ...resonanceOf(linearTrace(0.015, 0.18)) }
    loaded.reOhms *= 1.05
    expect(result(addedMassParameters(free, loaded, 15, 100)).notes.some((n) => n.startsWith('Re differs by 5.0 %'))).toBe(true)
  })

  it('formats in the units a datasheet uses', () => {
    const r: AddedMassResult = { mmsKg: 0.02, cmsMPerN: 7.9e-4, vasM3: 0.0247, blTm: 7, drop: 0.3, sensitivity: 3, notes: [] }
    expect(formatAddedMass(r)).toEqual({ mms: '20.00 g', cms: '0.790 mm/N', vas: '24.7 L', bl: '7.00 T·m' })
  })

  it('takes Sd from the diameter to the middle of the surround', () => {
    expect(sdFromDiameterCm(13)).toBeCloseTo(132.73, 2)
  })
})

describe('choosing the two runs', () => {
  const subject = (id: string, trace: ReturnType<typeof impedanceTestTrace>): ReadingsSubject => ({
    id,
    name: id,
    trace,
    referenceOhms: 100,
    generatorAmpDbv: null,
    run: 0,
    live: false,
  })

  it('offers only curves with one clean resonance', () => {
    const candidates = addedMassCandidates([
      subject('free', linearTrace(0, 0.5)),
      subject('ported', portedDriverTestTrace()),
      subject('flat', impedanceTestTrace([20, 100, 1000, 10000], [8, 8, 8, 8])),
    ])
    expect(candidates.map((c) => c.id)).toEqual(['free'])
  })

  const candidate = (id: string, fsHz: number): AddedMassCandidate => ({
    id,
    name: id,
    run: 0,
    resonance: { fsHz, zMaxOhms: 40, reOhms: 6, r0: 6.7, f1Hz: null, f2Hz: null, qms: null, qes: null, qts: null, rival: null },
  })

  it('defaults to the highest fs as free air and the lowest as loaded', () => {
    const pair = pickAddedMassPair([candidate('a', 30), candidate('b', 40), candidate('c', 35)], null, null)!
    expect([pair.free.id, pair.loaded.id]).toEqual(['b', 'a'])
  })

  it('keeps a choice that is still on the chart, and never pairs a curve with itself', () => {
    const list = [candidate('a', 30), candidate('b', 40), candidate('c', 35)]
    expect(pickAddedMassPair(list, 'c', null)!.loaded.id).toBe('a')
    expect(pickAddedMassPair(list, null, 'c')!.free.id).toBe('b')
    const same = pickAddedMassPair(list, 'b', 'b')!
    expect(same.free.id).toBe('b')
    expect(same.loaded.id).not.toBe('b')
    expect(pickAddedMassPair(list, 'gone', 'gone')!.free.id).toBe('b')
  })

  it('is null with fewer than two', () => {
    expect(pickAddedMassPair([candidate('a', 30)], null, null)).toBeNull()
  })
})

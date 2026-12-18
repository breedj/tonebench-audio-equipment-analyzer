import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { channelTiles, NOT_APPLICABLE, stimulusSummary, type StimulusSummary } from './metrics'
import { waveIdealThdPercent } from './periodicWave'
import { storedStimulus } from './report/spectrumFrames'
import type { GeneratorKind, GeneratorTone } from './api/client'
import type { MetersFrame, NoiseFiguresFrame } from './streaming/protocol'

/**
 * The noise-integrated tiles assume the record holds one fundamental and nothing else that is the
 * stimulus. Every stimulus kind answers that question one way or the other, and the answer has to
 * be the same on the live FFT screen (the staged form, through stimulusSummary) and on a stored
 * result (its gen_json, through storedStimulus) -- a report of a capture saying something different
 * from the screen it was saved from. So this is one table with a row for every GeneratorKind, read
 * through both paths and all the way to the tiles, and an audit that the table names every kind the
 * client knows: a new kind fails here until somebody decides what its noise figures mean.
 */

/** The tiles a multi-tone stimulus turns into n/a -- the noise-integrated set, in tile order. */
const NOISE_TILES = [
  'THD+N %', 'THD+N dB', 'THD+N dBr', 'THD+N dBV', 'SINAD dB', 'N+D dBr', 'N+D dBV', 'N-D dBr', 'N-D dBV',
  'SNR dB', 'SNR dBr', 'RMS dBV(bw)', 'Noise dBV/√Hz', 'Noise in nV/√Hz',
]

const PULSE_DUTY = 25

interface Row {
  /** What the staged form and the stored gen_json hold for this kind. */
  tones: GeneratorTone[]
  /** The tiles' reason when they read n/a; null when every figure stands. */
  caveat: RegExp | string | null
  /** Why, in a sentence -- this table is the decision, so it says what was decided. */
  because: string
}

const tone = (freqHz: number, ampDbv = -10): GeneratorTone => ({ freqHz, ampDbv })

// Typed as a Record over the union, so `npm run build` also refuses a kind with no row.
const KINDS: Record<GeneratorKind, Row> = {
  Off: { tones: [], caveat: null, because: 'nothing plays, and a bare noise floor is what these tiles are for' },
  Tones: { tones: [tone(1000)], caveat: null, because: 'one sine is the case every figure is defined for' },
  Multitone: {
    tones: [tone(20, -50), tone(40, -50), tone(80, -50), tone(160, -50)],
    caveat: /multitone comb.*TD\+N/,
    because: 'every tone but the loudest lands in the noise integral; TD+N is the figure for a comb',
  },
  WhiteNoise: {
    tones: [],
    caveat: null,
    because: 'deliberately unflagged: the measurements that play noise do not show these tiles',
  },
  EchoChirp: { tones: [], caveat: null, because: 'deliberately unflagged, for the noise reason' },
  Square: { tones: [tone(1000)], caveat: /square wave.*about 48 %/, because: 'its own harmonic series fills the noise band' },
  Triangle: { tones: [tone(1000)], caveat: /triangle wave.*about 12 %/, because: 'its own harmonic series fills the noise band' },
  Sawtooth: {
    tones: [tone(1000)],
    caveat: `sawtooth wave, whose own harmonic series fills the noise band -- so these read the stimulus and not the DUT, about ${waveIdealThdPercent('Sawtooth', 50)?.toFixed(0)} %`,
    because: 'its own harmonic series fills the noise band',
  },
  Pulse: {
    tones: [tone(1000)],
    // Quoted at the pulse's own duty, on both paths: the figure moves with it.
    caveat: `pulse wave, whose own harmonic series fills the noise band -- so these read the stimulus and not the DUT, about ${waveIdealThdPercent('Pulse', PULSE_DUTY)?.toFixed(0)} %`,
    because: 'its own harmonic series fills the noise band, by an amount its duty decides',
  },
  ToneBurst: { tones: [tone(1000)], caveat: /gated burst/, because: 'the gating puts sidebands across the noise band' },
  DcLevel: { tones: [], caveat: /stimulus is DC/, because: 'there is no fundamental, so the loudest noise bin is notched' },
  Arbitrary: { tones: [], caveat: /stimulus is a file/, because: 'its loudest line is an accident of the file' },
  Passthrough: {
    tones: [],
    caveat: null,
    because: 'plays no stimulus of its own: what the input reads is whatever is patched into it, as with Off',
  },
}

/** More than one plain sine -- the Tones kind is decided by its count, not its name. */
const TONE_COUNTS: { tones: GeneratorTone[]; caveat: RegExp }[] = [
  { tones: [tone(60, -2), tone(7000, -14)], caveat: /two-tone pair.*IMD/ },
  { tones: [tone(500), tone(1000), tone(2000)], caveat: /3 tones/ },
]

const meters: MetersFrame = {
  header: { msgType: 3, channel: 0, flags: 0, seq: 1, x0: 1000.488, dx: 1.46, nPoints: 0 },
  fundamentalFreqHz: 1000.488,
  binSizeHz: 1.46,
  thdPercent: 0.00861,
  thdNPercent: 0.0988,
  snrDb: 60.7,
  fundamentalDbv: -17.6,
  noiseFloorDbv: -78.3,
  peakDbv: -17.61,
  totalRmsDbv: -17.6,
  harmonics: [],
  otherPeaks: [],
  averagesTaken: 0,
  held: false,
}

const noise: NoiseFiguresFrame = {
  header: { msgType: 12, channel: 0, flags: 0, seq: 1, x0: 20, dx: 20000, nPoints: 0 },
  measurementLoHz: 20,
  measurementHiHz: 20000,
  bandRmsDbv: -17.61,
  noiseDensityDbvPerRootHz: -150,
  enbwHz: 2.2,
  weighting: { standard: 'None', user1: false, user2: false },
  mainsExcluded: false,
  mainsFrequencyHz: 0,
  held: false,
}

/** The staged form's summary, as the FFT screen builds it (App.vue, useChannelTiles). */
function staged(kind: GeneratorKind, tones: GeneratorTone[]): StimulusSummary {
  return stimulusSummary(kind, tones, { tonesPerOctave: 5, totalRmsDbv: -50, rolloffDbPerOctave: 0 }, {
    freqHz: 1000, levelDbv: -10, dutyPercent: kind === 'Pulse' ? PULSE_DUTY : 50,
  })
}

/**
 * A stored result's summary, from gen_json in the shape MeasurementSaveService writes it: the
 * server's own field names (frequencyHz, amplitudeDbv), the effective tone list, both channels.
 */
function stored(kind: GeneratorKind, tones: GeneratorTone[]): StimulusSummary | null {
  const side = (enabled: boolean) => ({
    enabled,
    kind,
    tones: tones.map((t) => ({ frequencyHz: t.freqHz, amplitudeDbv: t.ampDbv, phaseRad: 0 })),
    multitone: { tonesPerOctave: 5, totalRmsDbv: -50, rolloffDbPerOctave: 0 },
    wave: { frequencyHz: 1000, levelDbv: -10, dutyPercent: kind === 'Pulse' ? PULSE_DUTY : 50 },
  })
  return storedStimulus(JSON.stringify({ left: side(kind !== 'Off'), right: side(kind !== 'Off'), snapToBin: true }))
}

function expectTiles(stimulus: StimulusSummary | null, caveat: RegExp | string | null, label: string) {
  const tiles = channelTiles(meters, [], 8, null, false, noise, 0, null, stimulus)
  const na = tiles.filter((t) => t.value === NOT_APPLICABLE)
  if (caveat === null) {
    expect(na.map((t) => t.label), `${label}: no tile should read n/a`).toEqual([])
    return
  }
  expect(na.map((t) => t.label), `${label}: the noise-integrated tiles, and only those`).toEqual(NOISE_TILES)
  for (const t of na) {
    if (typeof caveat === 'string') expect(t.caveat, `${label}: ${t.label}`).toContain(caveat)
    else expect(t.caveat, `${label}: ${t.label}`).toMatch(caveat)
  }
  // THD and the level tiles are what a shaped or multi-tone test is read on, and stay.
  expect(tiles.find((t) => t.label === 'THD %')?.value, label).not.toBe(NOT_APPLICABLE)
}

describe('the n/a rule, for every stimulus kind', () => {
  it('has a row for every kind the client knows, and no row for a kind it does not', () => {
    const client = readFileSync(resolve(import.meta.dirname, 'api', 'client.ts'), 'utf8')
    const union = client.match(/export type GeneratorKind =([\s\S]*?)\n\s*\n/)
    expect(union, 'GeneratorKind union not found in api/client.ts').not.toBeNull()
    const kinds = [...union![1].matchAll(/'(\w+)'/g)].map((m) => m[1]).sort()
    expect(kinds.length).toBeGreaterThan(10)
    expect(Object.keys(KINDS).sort()).toEqual(kinds)
  })

  for (const [kind, row] of Object.entries(KINDS) as [GeneratorKind, Row][]) {
    it(`${kind}: ${row.caveat === null ? 'every figure stands' : 'the noise figures read n/a'} -- ${row.because}`, () => {
      expectTiles(staged(kind, row.tones), row.caveat, `${kind}, live`)
      expectTiles(stored(kind, row.tones), row.caveat, `${kind}, stored`)
    })
  }

  for (const { tones, caveat } of TONE_COUNTS) {
    it(`Tones with ${tones.length} tones: the noise figures read n/a`, () => {
      expectTiles(staged('Tones', tones), caveat, `${tones.length} tones, live`)
      expectTiles(stored('Tones', tones), caveat, `${tones.length} tones, stored`)
    })
  }

  it('a shape kind is one fundamental whatever tone rows the sine generator left behind', () => {
    // The staged `tones` belong to the sine generator; a two-tone pair left there by a kind switch
    // must not make a square's caveat blame two tones.
    expectTiles(staged('Square', TONE_COUNTS[0].tones), KINDS.Square.caveat, 'square over a stale pair')
  })
})

import { describe, expect, it } from 'vitest'
import type { PotTrackingBinJson } from '../api/client'
import {
  DEFAULT_POT_TRACKING_DISPLAY,
  potTrackingDisplayFromParams,
  potTrackingDisplayInvalid,
  potTrackingDisplayToParams,
} from './display'
import { formatPotAttenuationDb, formatPotErrorDb, potTrackingReadings, potVerdictLabel } from './readings'

function bin(attenuationDb: number, meanErrorDb: number, spread = 0): PotTrackingBinJson {
  return { attenuationDb, meanErrorDb, minErrorDb: meanErrorDb - spread, maxErrorDb: meanErrorDb + spread, count: 1 }
}

/** A curve every half dB from 0 to `deepest`, its error given by `law`. */
function curve(deepest: number, law: (atDb: number) => number): PotTrackingBinJson[] {
  const bins: PotTrackingBinJson[] = []
  for (let db = 0; db >= deepest - 1e-9; db -= 0.5) bins.push(bin(db, law(db)))
  return bins
}

const TOLERANCE = { toleranceDb: 1, downToDb: -60 }

describe('potTrackingReadings', () => {
  it('passes a curve inside the tolerance all the way down to where it applies', () => {
    const readings = potTrackingReadings(curve(-70, (db) => db / 100), TOLERANCE)

    expect(readings.verdict).toBe('pass')
    expect(readings.outside).toEqual([])
    expect(readings.followedDownToDb).toBe(-70)
    // Judged inside the range only: -0.6 dB at -60, where -0.7 at -70 is past it.
    expect(readings.maxError).toEqual({ attenuationDb: -60, errorDb: -0.6 })
    expect(readings.maxErrorAnywhere).toEqual({ attenuationDb: -70, errorDb: -0.7 })
  })

  it('fails a curve that leaves the tolerance inside its range, and says where', () => {
    // The simulator's law: the cube of the depth, 1 dB at -50.
    const readings = potTrackingReadings(curve(-70, (db) => (-db / 50) ** 3), TOLERANCE)

    expect(readings.verdict).toBe('fail')
    expect(readings.outside[0]).toBe(-50.5)
    expect(readings.outside.at(-1)).toBe(-60)
    expect(readings.maxError!.attenuationDb).toBe(-60)
  })

  it('does not fail a curve on a bin past the depth the tolerance applies to', () => {
    const bins = [...curve(-60, () => 0.2), bin(-75, 4)]
    expect(potTrackingReadings(bins, TOLERANCE).verdict).toBe('pass')
  })

  it('calls a curve that never got deep enough incomplete rather than a pass', () => {
    const readings = potTrackingReadings(curve(-40, () => 0.1), TOLERANCE)
    expect(readings.verdict).toBe('incomplete')

    // Within a bin of the depth is there.
    expect(potTrackingReadings(curve(-59.5, () => 0.1), TOLERANCE).verdict).toBe('pass')
  })

  it('re-judges the same curve under another tolerance, with no new measurement', () => {
    const bins = curve(-70, (db) => (-db / 50) ** 3)
    expect(potTrackingReadings(bins, { toleranceDb: 2, downToDb: -60 }).verdict).toBe('pass')
    expect(potTrackingReadings(bins, { toleranceDb: 1, downToDb: -40 }).verdict).toBe('pass')
  })

  it('judges the mean of a bin, not its band', () => {
    const bins = curve(-60, () => 0).map((b) => ({ ...b, minErrorDb: -2, maxErrorDb: 2 }))
    expect(potTrackingReadings(bins, TOLERANCE).verdict).toBe('pass')
  })

  it('quotes the error at the round attenuations, and nothing where the curve has no bin near', () => {
    const readings = potTrackingReadings([bin(0, 0), bin(-10.5, 0.1), bin(-40, 0.5)], TOLERANCE)
    const at = Object.fromEntries(readings.at.map((a) => [a.atDb, a.errorDb]))

    expect(at[0]).toBe(0)
    expect(at[-10]).toBe(0.1)
    expect(at[-20]).toBeNull()
    expect(at[-40]).toBe(0.5)
    expect(at[-60]).toBeNull()
  })

  it('has nothing to say about nothing', () => {
    const readings = potTrackingReadings([], TOLERANCE)
    expect(readings.verdict).toBe('none')
    expect(readings.maxError).toBeNull()
    expect(readings.followedDownToDb).toBeNull()
  })
})

describe('formatting', () => {
  it('signs an error with a real minus, and never prints minus zero', () => {
    expect(formatPotErrorDb(0.424)).toBe('+0.42 dB')
    expect(formatPotErrorDb(-1.081)).toBe('−1.08 dB')
    expect(formatPotErrorDb(-0.001)).toBe('0.00 dB')
    expect(formatPotErrorDb(null)).toBe('—')
    expect(formatPotAttenuationDb(-40.46)).toBe('−40.5 dB')
    expect(formatPotAttenuationDb(-0.01)).toBe('0.0 dB')
  })

  it('names every verdict, and says why', () => {
    for (const verdict of ['none', 'pass', 'fail', 'incomplete'] as const) {
      const label = potVerdictLabel(verdict, TOLERANCE)
      expect(label.word.length).toBeGreaterThan(0)
      expect(label.title.length).toBeGreaterThan(10)
    }
  })
})

describe('potTrackingDisplay', () => {
  it('round-trips through params_json, and restores the server default type', () => {
    const display = { ...DEFAULT_POT_TRACKING_DISPLAY, toleranceDb: 2, xToDb: -70, showBand: false }
    expect(potTrackingDisplayFromParams(JSON.stringify(potTrackingDisplayToParams(display)))).toEqual(display)

    // What DefaultPotTrackingParametersJson writes: the run settings and the tolerance, no chart fields.
    const server = JSON.stringify({ frequencyHz: 1000, toleranceDb: 1.5, toleranceDownToDb: -50 })
    expect(potTrackingDisplayFromParams(server)).toEqual({
      ...DEFAULT_POT_TRACKING_DISPLAY,
      toleranceDb: 1.5,
      toleranceDownToDb: -50,
    })
  })

  it('restores nothing from rubbish, and refuses a nonsense tolerance', () => {
    expect(potTrackingDisplayFromParams('{not json')).toEqual(DEFAULT_POT_TRACKING_DISPLAY)
    expect(potTrackingDisplayFromParams(JSON.stringify({ toleranceDb: -1, toleranceDownToDb: 5 }))).toEqual(DEFAULT_POT_TRACKING_DISPLAY)
  })

  it('refuses a window with no width or height', () => {
    expect(potTrackingDisplayInvalid(DEFAULT_POT_TRACKING_DISPLAY)).toBeNull()
    expect(potTrackingDisplayInvalid({ ...DEFAULT_POT_TRACKING_DISPLAY, xToDb: 0 })).toMatch(/From above To/)
    expect(potTrackingDisplayInvalid({ ...DEFAULT_POT_TRACKING_DISPLAY, yBottomDb: 3 })).toMatch(/Top above Bottom/)
  })
})

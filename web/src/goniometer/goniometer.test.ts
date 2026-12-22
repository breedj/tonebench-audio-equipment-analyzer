import { describe, expect, it } from 'vitest'
import { decodeGoniometerFrame, encodeSetGoniometerShown } from '../streaming/protocol'
import {
  follow,
  formatBalance,
  formatCorrelation,
  highestOf,
  outerRingDbv,
  outlinePath,
  pointAt,
  radiusOf,
  ringLevels,
} from './picture'
import { defaultGoniometerSettings, parseGoniometerSettings } from './settings'

describe('the outlines', () => {
  it('rise at once and fall at their own rate', () => {
    expect(follow([-10, -10], [-4, -40], 0.1, 80)).toEqual([-4, -18])
    expect(follow(null, [-4, -40], 0.1, 80)).toEqual([-4, -40])
  })

  it('never let the highest fall', () => {
    expect(highestOf([-10, -30], [-20, -20])).toEqual([-10, -20])
  })
})

describe('the scale', () => {
  const auto = defaultGoniometerSettings()

  it('puts the outer ring at the next 5 dB above the highest reading', () => {
    expect(outerRingDbv(auto, [-60, -11.2])).toBe(-10)
    expect(outerRingDbv(auto, [0.02])).toBe(0)
    expect(outerRingDbv(auto, [0.2])).toBe(5)
  })

  it('stands at 0 dBV with nothing read, and at a typed level whatever is read', () => {
    expect(outerRingDbv(auto, null)).toBe(0)
    expect(outerRingDbv(auto, [-200, -200])).toBe(0)
    expect(outerRingDbv({ ...auto, topDbv: -30 }, [6])).toBe(-30)
  })

  it('has four rings, evenly spaced, the centre being one more step down', () => {
    expect(ringLevels(0, 40)).toEqual([0, -10, -20, -30])
    expect(radiusOf(-40, 0, 40)).toBe(0)
    expect(radiusOf(-10, 0, 40)).toBe(0.75)
    expect(radiusOf(12, 0, 40)).toBe(1)
    expect(radiusOf(-200, 0, 40)).toBe(0)
  })
})

describe('the directions', () => {
  it('go clockwise from mono at the top: right, side, left', () => {
    const at = (degrees: number) => {
      const { x, y } = pointAt(degrees, 1)
      return [Math.round(x), Math.round(y) + 0]
    }
    expect([at(0), at(90), at(180), at(270)]).toEqual([[0, -1], [1, 0], [0, 1], [-1, 0]].map(([x, y]) => [expect.closeTo(x!, 5), expect.closeTo(y!, 5)]))
  })

  it('draw a mono tone as a line up and nothing where all is silent', () => {
    const mono = [0, ...Array.from({ length: 119 }, () => -200)]
    const path = outlinePath(mono, 0, 40, 100)
    expect(path.startsWith('M0.0 -100.0L')).toBe(true)
    expect(path.match(/[ML]/g)).toHaveLength(120)
    expect(outlinePath(mono.map(() => -200), 0, 40, 100)).toBe('')
    expect(outlinePath(null, 0, 40, 100)).toBe('')
  })
})

describe('the figures', () => {
  it('carry the sign, which is the reading', () => {
    expect([1, 0.984, -0.5, 0.001, -0.001].map(formatCorrelation)).toEqual(['+1.00', '+0.98', '−0.50', '0.00', '0.00'])
    expect([formatBalance(-10, -8.8), formatBalance(-8.8, -10), formatBalance(-10, -10.04)]).toEqual(['R +1.2 dB', 'L +1.2 dB', 'even'])
  })
})

describe('the settings', () => {
  it('come back as they were stored', () => {
    const settings = { rangeDb: 60 as const, topDbv: -10, showHighest: false }
    expect(parseGoniometerSettings(JSON.parse(JSON.stringify(settings)))).toEqual(settings)
  })

  it('take the default for whatever is missing or unusable', () => {
    expect(parseGoniometerSettings(undefined)).toEqual(defaultGoniometerSettings())
    expect(parseGoniometerSettings({ rangeDb: 45, topDbv: 'loud', showHighest: 1 })).toEqual(defaultGoniometerSettings())
  })
})

describe('the wire', () => {
  function frame(correlation: number): ArrayBuffer {
    const buffer = new ArrayBuffer(20 + 4 * (5 + 3))
    const view = new DataView(buffer)
    view.setUint8(0, 18)
    view.setFloat32(12, 0.04, true)
    view.setUint32(16, 3, true)
    ;[-1, -2, -3, -4, correlation, -10, -20, -30].forEach((value, i) => view.setFloat32(20 + 4 * i, value, true))
    return buffer
  }

  it('is read in the order the server writes it', () => {
    const read = decodeGoniometerFrame(frame(0.5))
    expect(read).toMatchObject({ leftDbv: -1, rightDbv: -2, midDbv: -3, sideDbv: -4, correlation: 0.5, directionsDbv: [-10, -20, -30] })
    expect(read.intervalS).toBeCloseTo(0.04, 6)
  })

  it('says no correlation as null, never as a number', () => {
    expect(decodeGoniometerFrame(frame(NaN)).correlation).toBeNull()
  })

  it('asks for the frames in two bytes', () => {
    expect([...new Uint8Array(encodeSetGoniometerShown(true))]).toEqual([4, 1])
    expect([...new Uint8Array(encodeSetGoniometerShown(false))]).toEqual([4, 0])
  })
})

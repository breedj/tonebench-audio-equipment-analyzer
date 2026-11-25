import { describe, expect, it } from 'vitest'
import { decodeNoiseFiguresFrame, HEADER_LENGTH, STREAM_FLAG_HELD, StreamMsgType } from './protocol'

/** Builds a raw NoiseFigures frame by hand, mirroring StreamFrame.EncodeNoiseFigures's layout. */
function buildNoiseFrame(opts: {
  channel: number
  seq: number
  loHz: number
  hiHz: number
  bandRmsDbv: number
  densityDbv: number
  enbwHz: number
  standard: number
  userMask: number
  held?: boolean
  mainsExcluded?: boolean
  mainsFrequencyHz?: number
  /** Stop the payload before the mains pair, as a build older than that pair would. */
  withoutMains?: boolean
}): ArrayBuffer {
  const buffer = new ArrayBuffer(HEADER_LENGTH + (opts.withoutMains ? 16 : 20))
  const view = new DataView(buffer)
  view.setUint8(0, StreamMsgType.NoiseFigures)
  view.setUint8(1, opts.channel)
  view.setUint16(2, opts.held ? STREAM_FLAG_HELD : 0, true)
  view.setUint32(4, opts.seq, true)
  view.setFloat32(8, opts.loHz, true)
  view.setFloat32(12, opts.hiHz, true)
  view.setUint32(16, 0, true)
  view.setFloat32(HEADER_LENGTH, opts.bandRmsDbv, true)
  view.setFloat32(HEADER_LENGTH + 4, opts.densityDbv, true)
  view.setFloat32(HEADER_LENGTH + 8, opts.enbwHz, true)
  view.setUint8(HEADER_LENGTH + 12, opts.standard)
  view.setUint8(HEADER_LENGTH + 13, opts.userMask)
  if (!opts.withoutMains) {
    view.setUint8(HEADER_LENGTH + 14, opts.mainsExcluded ? 1 : 0)
    view.setFloat32(HEADER_LENGTH + 16, opts.mainsFrequencyHz ?? 0, true)
  }
  return buffer
}

describe('decodeNoiseFiguresFrame', () => {
  it('decodes the figures, the ENBW, the band and the weighting', () => {
    const frame = decodeNoiseFiguresFrame(
      buildNoiseFrame({ channel: 1, seq: 9, loHz: 20, hiHz: 20000, bandRmsDbv: -106.9, densityDbv: -150.2, enbwHz: 8.79, standard: 3, userMask: 2, held: true }),
    )
    expect(frame.header.channel).toBe(1)
    expect(frame.header.seq).toBe(9)
    expect(frame.measurementLoHz).toBe(20)
    expect(frame.measurementHiHz).toBe(20000)
    expect(frame.bandRmsDbv).toBeCloseTo(-106.9, 4)
    expect(frame.noiseDensityDbvPerRootHz).toBeCloseTo(-150.2, 4)
    expect(frame.enbwHz).toBeCloseTo(8.79, 4)
    expect(frame.weighting).toEqual({ standard: 'ItuR468', user1: false, user2: true })
    expect(frame.held).toBe(true)
    expect(frame.mainsExcluded).toBe(false)
  })

  it('decodes the mains exclusion and its frequency', () => {
    const frame = decodeNoiseFiguresFrame(
      buildNoiseFrame({
        channel: 0, seq: 2, loHz: 20, hiHz: 20000, bandRmsDbv: -118, densityDbv: -159.9, enbwHz: 2.2,
        standard: 0, userMask: 0, mainsExcluded: true, mainsFrequencyHz: 60,
      }),
    )
    expect(frame.mainsExcluded).toBe(true)
    expect(frame.mainsFrequencyHz).toBeCloseTo(60, 4)
    // And the figures ahead of the pair are unmoved by its offsets.
    expect(frame.bandRmsDbv).toBeCloseTo(-118, 4)
    expect(frame.noiseDensityDbvPerRootHz).toBeCloseTo(-159.9, 4)
  })

  it('reads a frame that stops before the mains pair as hum left in, rather than throwing', () => {
    // getFloat32 past the end raises, and this decode runs inside the WebSocket message handler:
    // one short frame must not take the rest of the session's frames with it.
    const frame = decodeNoiseFiguresFrame(
      buildNoiseFrame({
        channel: 0, seq: 3, loHz: 20, hiHz: 20000, bandRmsDbv: -100, densityDbv: -140, enbwHz: 1,
        standard: 0, userMask: 0, withoutMains: true,
      }),
    )
    expect(frame.mainsExcluded).toBe(false)
    expect(frame.mainsFrequencyHz).toBe(0)
    expect(frame.bandRmsDbv).toBeCloseTo(-100, 4)
  })

  it('reads an unweighted frame as None and an unknown standard byte as None', () => {
    const none = decodeNoiseFiguresFrame(buildNoiseFrame({ channel: 0, seq: 1, loHz: 20, hiHz: 80000, bandRmsDbv: -100, densityDbv: -140, enbwHz: 1, standard: 0, userMask: 0 }))
    expect(none.weighting).toEqual({ standard: 'None', user1: false, user2: false })
    expect(none.held).toBe(false)

    const unknown = decodeNoiseFiguresFrame(buildNoiseFrame({ channel: 0, seq: 1, loHz: 20, hiHz: 80000, bandRmsDbv: -100, densityDbv: -140, enbwHz: 1, standard: 42, userMask: 3 }))
    expect(unknown.weighting).toEqual({ standard: 'None', user1: true, user2: true })
  })
})

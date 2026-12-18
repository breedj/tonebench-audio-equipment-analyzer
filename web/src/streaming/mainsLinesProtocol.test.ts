import { describe, expect, it } from 'vitest'
import { decodeMainsLinesFrame, HEADER_LENGTH, STREAM_FLAG_HELD, StreamMsgType } from './protocol'

/**
 * Builds a raw MainsLines frame by hand, mirroring StreamFrame.EncodeMainsLines's byte layout —
 * the server only ever sends these, so this is the only way to exercise the decoder. The server's
 * own round trip is MainsLinesTests.TheFrame_RoundTrips.
 */
function buildMainsLinesFrame(opts: {
  channel: number
  seq: number
  mainsHz: number
  binHz: number
  resolved: boolean
  requiredBinHz: number
  held?: boolean
  lines: { order: number; freqHz: number; dbv: number; floorDbv: number }[]
}): ArrayBuffer {
  const buffer = new ArrayBuffer(HEADER_LENGTH + 8 + opts.lines.length * 16)
  const view = new DataView(buffer)
  view.setUint8(0, StreamMsgType.MainsLines)
  view.setUint8(1, opts.channel)
  view.setUint16(2, opts.held ? STREAM_FLAG_HELD : 0, true)
  view.setUint32(4, opts.seq, true)
  view.setFloat32(8, opts.mainsHz, true)
  view.setFloat32(12, opts.binHz, true)
  view.setUint32(16, opts.lines.length, true)
  view.setUint8(HEADER_LENGTH, opts.resolved ? 1 : 0)
  view.setFloat32(HEADER_LENGTH + 4, opts.requiredBinHz, true)
  let offset = HEADER_LENGTH + 8
  for (const line of opts.lines) {
    view.setUint32(offset, line.order, true)
    view.setFloat32(offset + 4, line.freqHz, true)
    view.setFloat32(offset + 8, line.dbv, true)
    view.setFloat32(offset + 12, line.floorDbv, true)
    offset += 16
  }
  return buffer
}

describe('decodeMainsLinesFrame', () => {
  it('reads the grid, every line and the held flag', () => {
    const frame = decodeMainsLinesFrame(
      buildMainsLinesFrame({
        channel: 1,
        seq: 9,
        mainsHz: 50,
        binHz: 0.732,
        resolved: true,
        requiredBinHz: 1.5625,
        held: true,
        lines: [
          { order: 1, freqHz: 50, dbv: -110.5, floorDbv: -140.25 },
          { order: 2, freqHz: 100, dbv: -40.75, floorDbv: -139.5 },
        ],
      }),
    )
    expect(frame.header.channel).toBe(1)
    expect(frame.mainsHz).toBe(50)
    expect(frame.binSizeHz).toBeCloseTo(0.732, 5)
    expect(frame.resolved).toBe(true)
    expect(frame.requiredBinHz).toBe(1.5625)
    expect(frame.held).toBe(true)
    expect(frame.lines).toEqual([
      { order: 1, freqHz: 50, dbv: -110.5, floorDbv: -140.25 },
      { order: 2, freqHz: 100, dbv: -40.75, floorDbv: -139.5 },
    ])
  })

  it('reads an unresolved record as no lines and the bin width it needs', () => {
    const frame = decodeMainsLinesFrame(
      buildMainsLinesFrame({ channel: 0, seq: 1, mainsHz: 60, binHz: 11.72, resolved: false, requiredBinHz: 1.875, lines: [] }),
    )
    expect(frame.resolved).toBe(false)
    expect(frame.lines).toEqual([])
    expect(frame.requiredBinHz).toBe(1.875)
    expect(frame.held).toBe(false)
  })
})

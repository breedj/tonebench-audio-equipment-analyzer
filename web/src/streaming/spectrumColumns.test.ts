import { describe, expect, it } from 'vitest'
import {
  columnFreqHz,
  columnMax,
  columnMean,
  columnMin,
  decodeSpectrumFrame,
  HEADER_LENGTH,
  STREAM_FLAG_COLUMN_MEANS,
  STREAM_FLAG_DECIMATED,
  StreamMsgType,
} from './protocol'

/**
 * A spectrum frame's column stride, which is the one thing about the per-column mean that fails
 * silently.
 *
 * <p>The encoder is shared: a spectrum frame carries four values per column and a sweep screen's
 * preview frame carries three. A reader that assumes either number reads the other kind's columns
 * crossed — a frequency where a level should be — and nothing throws, because it is all one
 * <code>Float32Array</code>. So the stride comes from the frame's own COLUMN_MEANS flag, and these
 * pin both shapes.</p>
 */

function buildSpectrumFrame(
  columns: { freqHz: number; min: number; max: number; mean?: number }[],
  withMeans: boolean,
): ArrayBuffer {
  const stride = withMeans ? 4 : 3
  const buffer = new ArrayBuffer(HEADER_LENGTH + columns.length * stride * 4)
  const view = new DataView(buffer)

  view.setUint8(0, StreamMsgType.Spectrum)
  view.setUint8(1, 0)
  view.setUint16(2, STREAM_FLAG_DECIMATED | (withMeans ? STREAM_FLAG_COLUMN_MEANS : 0), true)
  view.setUint32(4, 1, true)
  view.setFloat32(8, 20, true)
  view.setFloat32(12, 20000, true)
  view.setUint32(16, columns.length, true)

  for (let i = 0; i < columns.length; i++) {
    const at = HEADER_LENGTH + i * stride * 4
    view.setFloat32(at, columns[i].freqHz, true)
    view.setFloat32(at + 4, columns[i].min, true)
    view.setFloat32(at + 8, columns[i].max, true)
    if (withMeans) view.setFloat32(at + 12, columns[i].mean ?? 0, true)
  }
  return buffer
}

const cols = [
  { freqHz: 100, min: -150, max: -120, mean: -141 },
  { freqHz: 1000, min: -148, max: -95, mean: -138 },
  { freqHz: 10000, min: -152, max: -118, mean: -143 },
]

describe('decodeSpectrumFrame', () => {
  it('takes a four-value stride from the frame, not from an assumption', () => {
    const frame = decodeSpectrumFrame(buildSpectrumFrame(cols, true))

    expect(frame.hasMeans).toBe(true)
    expect(frame.stride).toBe(4)
    expect(frame.columns.length).toBe(cols.length * 4)

    for (let i = 0; i < cols.length; i++) {
      expect(columnFreqHz(frame, i)).toBeCloseTo(cols[i].freqHz, 2)
      expect(columnMin(frame, i)).toBeCloseTo(cols[i].min, 3)
      expect(columnMax(frame, i)).toBeCloseTo(cols[i].max, 3)
      expect(columnMean(frame, i)).toBeCloseTo(cols[i].mean, 3)
    }
  })

  it('reads a three-value frame — a sweep preview — with the same accessors', () => {
    const frame = decodeSpectrumFrame(buildSpectrumFrame(cols, false))

    expect(frame.hasMeans).toBe(false)
    expect(frame.stride).toBe(3)
    expect(frame.columns.length).toBe(cols.length * 3)

    for (let i = 0; i < cols.length; i++) {
      expect(columnFreqHz(frame, i)).toBeCloseTo(cols[i].freqHz, 2)
      expect(columnMax(frame, i)).toBeCloseTo(cols[i].max, 3)
      // No mean to read, and null rather than a number that happens to be there.
      expect(columnMean(frame, i)).toBeNull()
    }
  })

  it('would read the wrong value at a fixed stride — which is why the accessors exist', () => {
    // The failure this guards against, stated: the old `i * 3` on a four-value frame lands on the
    // next column's frequency rather than this one's level, and nothing throws.
    const frame = decodeSpectrumFrame(buildSpectrumFrame(cols, true))

    expect(frame.columns[1 * 3 + 2]).not.toBeCloseTo(cols[1].max, 3)
    expect(columnMax(frame, 1)).toBeCloseTo(cols[1].max, 3)
  })
})

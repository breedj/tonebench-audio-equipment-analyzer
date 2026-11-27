import { describe, expect, it } from 'vitest'
import type { ArbitrarySettings } from '../api/client'
import { arbitraryTruncationNote, formatDuration } from './arbitraryReading'

function reading(over: Partial<ArbitrarySettings> = {}): ArbitrarySettings {
  return {
    path: 'C:/waveforms/music.wav',
    channel: 'Left',
    levelDbv: -6,
    frames: 57_600_000,
    sourceSampleRateHz: 48_000,
    sourceFrames: 14_400_000,
    sourceFramesAvailable: 14_400_000,
    ...over,
  }
}

describe('arbitraryTruncationNote', () => {
  it('says nothing at all when the whole file is playing', () => {
    expect(arbitraryTruncationNote(reading())).toBeNull()
  })

  it('says nothing before the file has been read', () => {
    expect(arbitraryTruncationNote(null)).toBeNull()
    expect(arbitraryTruncationNote(reading({ sourceFrames: null, sourceFramesAvailable: null }))).toBeNull()
  })

  /**
   * The one that matters: both durations, and which part of the file is playing. A note that said
   * only "truncated" would leave the reader to divide two frame counts by a sample rate.
   */
  it('names what is playing, what the file holds, and that it is the opening stretch', () => {
    const note = arbitraryTruncationNote(
      reading({ sourceFrames: 14_400_000, sourceFramesAvailable: 28_800_000 }),
    )

    expect(note).toContain('first 5 min')
    expect(note).toContain('10 min file')

    // Grouped the way the browser groups numbers, which on a Dutch bench is 57.600.000 — the rest
    // of this panel and the server's own messages already read that way, so the assertion is that
    // the figure is there rather than which separator it wears.
    expect(note).toContain(`${(57_600_000).toLocaleString()} frames`)
  })

  /** A file whose rate is not yet known cannot be described in seconds, so it is not described. */
  it('says nothing without the file\u2019s own rate', () => {
    expect(
      arbitraryTruncationNote(
        reading({ sourceSampleRateHz: 0, sourceFrames: 100, sourceFramesAvailable: 200 }),
      ),
    ).toBeNull()
  })
})

describe('formatDuration', () => {
  it('reads seconds under a minute and minutes past one', () => {
    expect(formatDuration(12.3456)).toBe('12.3 s')
    expect(formatDuration(59)).toBe('59.0 s')
    expect(formatDuration(60)).toBe('1 min')
    expect(formatDuration(252)).toBe('4 min 12 s')
    expect(formatDuration(600)).toBe('10 min')
  })

  it('refuses a figure that is not a duration rather than printing NaN', () => {
    expect(formatDuration(Number.NaN)).toBe('—')
    expect(formatDuration(-1)).toBe('—')
  })
})

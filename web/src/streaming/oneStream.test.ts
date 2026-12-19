import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * One page, one /ws/stream socket: `useSpectrumStream()` is called by App.vue and nowhere else.
 *
 * <p>The composable is not a singleton. Every call opens a WebSocket of its own, so a component
 * that calls it to read one ref becomes a second client of the server for as long as it is
 * mounted. `BandwidthWeightingPanel` did that for its noise frame, from 2026-11-25 until
 * 2026-12-19, and it cost two things nothing on screen showed: every frame was sent to the page
 * twice, and the second client never said whether the FFT screen's oscilloscope was shown, which
 * the server reads as "shown" -- so the THD residual's sine fit, gated since 2026-12-05 on no client
 * showing the chart, ran on every tick whatever the View menu said. Found by counting residual
 * frames on the stream with one tab open; the server log named the silent client.</p>
 *
 * <p>A component that needs a stream ref is handed it by App.vue, as a prop.</p>
 */

const srcRoot = resolve(import.meta.dirname, '..')

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    if (!/\.(ts|vue)$/.test(entry.name) || /\.test\.ts$/.test(entry.name)) return []
    return [path]
  })
}

describe('the spectrum stream', () => {
  it('is opened by App.vue alone', () => {
    const callers = sources(srcRoot)
      .filter((path) => /\buseSpectrumStream\s*\(/.test(readFileSync(path, 'utf8')))
      .map((path) => relative(srcRoot, path).replaceAll('\\', '/'))
      // The definition itself.
      .filter((path) => path !== 'composables/useSpectrumStream.ts')
    expect(callers).toEqual(['App.vue'])
  })
})

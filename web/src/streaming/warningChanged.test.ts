import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { STREAM_FLAG_COLUMN_MEANS, STREAM_FLAG_WARNING_CHANGED } from './protocol'

/**
 * StreamFlags.WarningChanged: a progress frame saying the run's warning line changed, so the client
 * reads it from the status while the run goes on. Before it, a continuous frequency-response or
 * impedance run showed its warning only after STOP.
 */
describe('the warning-changed bit', () => {
  it('is bit 15, the server\'s, and clashes with no other flag', () => {
    expect(STREAM_FLAG_WARNING_CHANGED).toBe(1 << 15)
    expect(STREAM_FLAG_WARNING_CHANGED & STREAM_FLAG_COLUMN_MEANS).toBe(0)
  })

  // A bit nothing reads is a bit that changes nothing on screen.
  it.each(['useFrequencyResponse', 'useImpedance'])('%s reads the warning when the bit is set', (name) => {
    const source = readFileSync(fileURLToPath(new URL(`../composables/${name}.ts`, import.meta.url)), 'utf8')
    expect(source).toMatch(/flags & STREAM_FLAG_WARNING_CHANGED\) !== 0/)
    expect(source).toMatch(/warning\.value = status\.warning \?\? null/)
  })
})

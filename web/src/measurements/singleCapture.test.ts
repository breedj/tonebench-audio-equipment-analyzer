import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { formatSingleSeconds, SINGLE_HOP_FRACTION, singleCaptureRecords, singleCaptureSeconds } from './singleCapture'

describe('a SINGLE capture on the FFT screen', () => {
  it('waits one record plus half a record per further average', () => {
    expect(singleCaptureRecords('Off', 8)).toBe(1)
    expect(singleCaptureRecords('Linear', 1)).toBe(1)
    expect(singleCaptureRecords('Linear', 8)).toBe(4.5)
    expect(singleCaptureRecords('Exponential', 3)).toBe(2)
  })

  it('takes the capture delay, the records and a tick', () => {
    // 65536 points at 48 kHz is 1.365 s a record: 8 averages are 4.5 records.
    expect(singleCaptureSeconds(65536, 48000, 'Linear', 8, 300)).toBeCloseTo(0.3 + 4.5 * (65536 / 48000) + 0.05, 9)
    expect(singleCaptureSeconds(4096, 0, 'Linear', 8, 300)).toBe(0)
  })

  it('is written in tenths below ten seconds', () => {
    expect(formatSingleSeconds(0.73)).toBe('0.7 s')
    expect(formatSingleSeconds(9.94)).toBe('9.9 s')
    expect(formatSingleSeconds(12.4)).toBe('12 s')
    expect(formatSingleSeconds(0)).toBe('—')
  })

  it('counts down in the status bar, declared below what it reads', () => {
    // tickingNow runs its watcher at once, during setup, so the flag it reads has to exist already:
    // above its declaration it is a ReferenceError that Vue swallows into the console.
    const app = readFileSync(resolve(import.meta.dirname, '..', 'App.vue'), 'utf8')
    const armed = app.indexOf('const singleShotArmed = ref(false)')
    const ticking = app.indexOf('tickingNow(singleCounting)')
    expect(armed).toBeGreaterThan(0)
    expect(ticking).toBeGreaterThan(armed)
    expect(app).toContain('singleTimeLeft.value ? `${fraction} · ${singleTimeLeft.value}`')
  })

  it('uses the hop the server applies', () => {
    const endpoints = readFileSync(
      resolve(import.meta.dirname, '..', '..', '..', 'src', 'Tonebench.App', 'Endpoints', 'AcquisitionEndpoints.cs'),
      'utf8',
    )
    expect(endpoints).toContain(`SingleHopFraction = ${SINGLE_HOP_FRACTION}`)
  })
})

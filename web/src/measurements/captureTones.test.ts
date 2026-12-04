import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { DeviceStatus } from '../api/client'
import { nextCaptureTones } from './captureTones'

function status(acquiring: boolean, leftEnabled: boolean, leftAmp = -6, rightEnabled = false): DeviceStatus {
  return {
    acquiring,
    generatorLeft: { enabled: leftEnabled, tones: leftEnabled ? [{ freqHz: 1000, ampDbv: leftAmp }] : [] },
    generatorRight: { enabled: rightEnabled, tones: [{ freqHz: 1000, ampDbv: -10 }] },
  } as unknown as DeviceStatus
}

describe('the tones of the capture on screen', () => {
  it('follows the live tones while acquiring, and holds them through the Stop that silences the generator', () => {
    let tones = nextCaptureTones({}, status(true, true))
    expect(tones[0]).toEqual([{ freqHz: 1000, ampDbv: -6 }])
    expect(tones[1]).toEqual([])
    // Stop: acquisition ends, then the generator is disabled. Neither moves the held list.
    tones = nextCaptureTones(tones, status(false, true))
    tones = nextCaptureTones(tones, status(false, false))
    expect(tones[0]).toEqual([{ freqHz: 1000, ampDbv: -6 }])
  })

  it('counts a disabled channel as no tone, so a run with the generator off has no Gain', () => {
    const tones = nextCaptureTones({ 0: [{ freqHz: 1000, ampDbv: -6 }] }, status(true, false, -6, false))
    expect(tones[0]).toEqual([])
    expect(tones[1]).toEqual([])
  })

  it('takes a level changed mid-run, and returns the same object when nothing changed', () => {
    const first = nextCaptureTones({}, status(true, true, -6))
    expect(nextCaptureTones(first, status(true, true, -6))).toBe(first)
    expect(nextCaptureTones(first, status(true, true, -12))[0]).toEqual([{ freqHz: 1000, ampDbv: -12 }])
  })

  it('is what the Gain tiles and the report read, never the live status', () => {
    const app = readFileSync(resolve(import.meta.dirname, '..', 'App.vue'), 'utf8')
    expect(app).not.toContain(':generator-tones="status?.generatorLeft.tones')
    expect(app).not.toContain(':generator-tones="status?.generatorRight.tones')
    expect(app).not.toContain('generatorTones: status.value?.generatorLeft.tones')
    expect(app).toContain(':generator-tones="captureTones[0] ?? []"')
    expect(app).toContain(':generator-tones="captureTones[1] ?? []"')
  })
})

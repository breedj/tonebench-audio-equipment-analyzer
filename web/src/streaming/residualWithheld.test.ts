import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ClientControlType, encodeSetScopeShown } from './protocol'
import { RESIDUAL_RESUME_MS, groupOpenedWhileHidden, residualWithheld } from './residualWithheld'

/**
 * The server takes the THD residual's sine fit only while some client shows the FFT screen's
 * oscilloscope (review of 2026-12-05). Three things have to hold for that to be invisible: the
 * client says so in the two bytes the server reads, App.vue says it for the right chart, and a
 * residual the hidden chart caused is never announced as "no fundamental to remove".
 */
const src = resolve(import.meta.dirname, '..')
const read = (path: string) => readFileSync(resolve(src, path), 'utf8')

describe('the scope-shown message', () => {
  it('is the two bytes the server reads: type 2, then 1 or 0', () => {
    expect(ClientControlType.SetScopeShown).toBe(2)
    expect([...new Uint8Array(encodeSetScopeShown(true))]).toEqual([2, 1])
    expect([...new Uint8Array(encodeSetScopeShown(false))]).toEqual([2, 0])
  })
})

describe('a missing residual', () => {
  it('is withheld when the group opened while the chart was hidden and carries no residual', () => {
    expect(residualWithheld(groupOpenedWhileHidden(false, -Infinity, 1000), 0)).toBe(true)
    expect(residualWithheld(groupOpenedWhileHidden(false, -Infinity, 1000), 2)).toBe(false)
  })

  it('is the tick finding no fundamental when the chart was on screen', () => {
    expect(residualWithheld(groupOpenedWhileHidden(true, -Infinity, 1000), 0)).toBe(false)
  })

  it('still counts as withheld for the tick in flight just after the chart is shown again', () => {
    const shownAt = 5000
    expect(groupOpenedWhileHidden(true, shownAt, shownAt + 60)).toBe(true)
    expect(groupOpenedWhileHidden(true, shownAt, shownAt + RESIDUAL_RESUME_MS)).toBe(false)
  })
})

describe('the wiring', () => {
  it('reports the FFT screen oscilloscope, and only it, from App.vue', () => {
    const app = read('App.vue')
    expect(app).toContain('() => currentType.value?.kind === FFT_SPECTRUM_KIND && chartShowOscilloscope.value,')
    expect(app).toContain('(shown) => setScopeShown(shown),')
    expect(app).toContain(':residual-withheld="scopeResidualWithheld"')
  })

  it('says it again after a reconnect, and the chart has a message for it', () => {
    expect(read('composables/useSpectrumStream.ts')).toContain('if (!scopeShown) sendScopeShown()')
    expect(read('components/OscilloscopeChart.vue')).toContain('v-if="residualMissing && residualWithheld"')
  })
})

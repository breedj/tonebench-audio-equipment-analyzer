import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * The line under the FFT screen's Set level button. While a measurement runs, the button is
 * disabled and says why on its tooltip -- but the line under it keeps the last probe's result.
 * Printed there instead, the "Stop the measurement first" reason replaced that result the moment
 * RUN was pressed and read as RUN being refused (reported 2026-12-05). Read as text: nothing in a
 * .vue is testable here.
 */
const panel = readFileSync(resolve(import.meta.dirname, 'GeneratorPanel.vue'), 'utf8')

describe('the Set level notice', () => {
  it('is not the disabled reason, which stays on the button', () => {
    expect(panel).toContain(':title="settleDisabledReason ??')
    expect(panel).toContain('<p v-else-if="settleNotice" class="text-amber-700 dark:text-amber-400">')
    expect(panel).not.toContain('v-else-if="settleDisabledReason"')
  })

  it('says nothing about a running measurement, so the result line stays on screen', () => {
    expect(panel).toContain(': props.acquiring ? null : settleSetupReason.value,')
  })
})

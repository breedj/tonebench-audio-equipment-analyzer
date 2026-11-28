import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * <b>A control may not be hidden by its own value.</b>
 *
 * <p>The generator panel's <b>Analysis</b> dropdown chooses between deriving the IMD pair from the
 * stimulus (Auto) and pinning it (Manual). It used to live inside a row shown on
 * <code>twoTones || mode === 'Manual'</code> — so with DIM's six tones staged, choosing Auto took
 * the dropdown off the screen along with the rest of the row, and there was no way back: the
 * preset picker is a deliberate no-op when the preset picked is the one already in force
 * (<code>ImdPresetDialog.apply</code>), so re-picking DIM did nothing, and the only escape was
 * <b>Clear</b>, which replaces the six-tone stimulus with a single 1 kHz tone. Reported from the
 * bench 2026-11-28 and reproduced in the running app, where a DIM measurement was left acquiring
 * with no IMD reading and no control on screen to ask for one.</p>
 *
 * <p>It is also what makes the one case Manual exists for reachable at all: a pair summed
 * <em>outside</em> the app, where this panel's tone list is one tone rather than the two being
 * measured. The manual's own Analysis row promises exactly that.</p>
 *
 * <p>It lives in a <code>.vue</code> and nothing in a <code>.vue</code> is testable under the node
 * environment vitest runs in, so this reads the component as text — the technique
 * <code>generatorKinds.test.ts</code> and <code>charts/seriesScale.test.ts</code> already use.</p>
 */
describe('the Analysis control', () => {
  const source = readFileSync(resolve(__dirname, 'GeneratorChannelPanel.vue'), 'utf8')
  const template = source.slice(source.indexOf('<template>'))
  const rowAt = template.indexOf('<!-- Analysis first:')
  const modeAt = template.indexOf('v-model="imd.mode"')

  it('opens a row that is rendered unconditionally', () => {
    expect(rowAt).toBeGreaterThan(0)
    expect(modeAt).toBeGreaterThan(rowAt)
    // Nothing between the row opening and the select itself may be conditional: a `v-if` back on
    // that div is precisely the bug, and it reads as a tidy-up.
    expect(template.slice(rowAt, modeAt)).not.toContain('v-if')
  })

  it('no longer carries the gate that hid it', () => {
    expect(source).not.toContain('analysisShown')
  })

  it('gates the method and the order on there being an analysis, and the pair on Manual', () => {
    const configuredAt = template.indexOf('v-if="analysisConfigured"')
    expect(configuredAt).toBeGreaterThan(modeAt)
    expect(template.slice(configuredAt)).toContain('v-model="imd.method"')
    expect(template).toContain('v-if="imd.mode === \'Manual\'"')
  })

  it('seeds the pinned pair when the mode is switched rather than on every edit', () => {
    // A trip through Auto and back must give a typed pair back, not replace it with the preset's.
    expect(template).toContain('@change="onAnalysisModeChange"')
    expect(source).toContain('if (imd.mode === \'Manual\' && !pinnedPairIsSet(imd))')
  })
})

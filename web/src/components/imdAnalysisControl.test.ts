import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * <b>A control may not be hidden by its own value.</b>
 *
 * <p>The generator panel's <b>IMD analysis</b> dropdown chooses between deriving the IMD pair from the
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
 * measured. The manual's own IMD analysis row promises exactly that.</p>
 *
 * <p>It lives in a <code>.vue</code> and nothing in a <code>.vue</code> is testable under the node
 * environment vitest runs in, so this reads the component as text — the technique
 * <code>generatorKinds.test.ts</code> and <code>charts/seriesScale.test.ts</code> already use.</p>
 */
describe('the IMD analysis control', () => {
  const source = readFileSync(resolve(__dirname, 'GeneratorChannelPanel.vue'), 'utf8')
  const template = source.slice(source.indexOf('<template>'))
  const rowAt = template.indexOf('<!-- IMD analysis first:')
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

  it('says IMD in its own label, because its neighbours are not always there to', () => {
    // "Analysis" is three different things in this app: this, a filter position, and the impulse
    // screen's decay window. Here it was the one control in the group that did not say IMD, which
    // reads fine while `IMD method` and `Max order` are beside it -- and those are exactly what
    // `analysisConfigured` gates away on a single tone, leaving a dropdown called "Analysis"
    // standing alone with nothing nearby saying what it analyses. Asked for 2026-11-29 from that
    // state.
    expect(template.slice(rowAt, modeAt)).toContain('IMD analysis')
    expect(template.slice(rowAt, modeAt)).not.toMatch(/>\s*Analysis\s*</)
  })

  it('stays on screen with one tone staged, which is the case it is most often asked to hide in', () => {
    // Asked 2026-11-29: should it not be hidden when there is a single tone? No -- that is the
    // 2026-11-28 bug by another route. Manual exists for the cases where this panel's own tone
    // list is *not* the pair being measured: a pair summed outside the app, where the list is one
    // tone or none. Hide the control whenever the list is not two tones and Manual becomes
    // unreachable from precisely the state it was built for, with no way back.
    //
    // `analysisConfigured` is the only gate in this row, and it governs the method, the order and
    // the pinned pair -- never the mode select itself. The first case above pins that structurally;
    // this one pins the reason, so a later tidy-up has to read it.
    // Read with the comments stripped: the template's own note explaining the rule names the gate,
    // and an unstripped check fires on the prose describing it -- the false positive
    // figureBox.test.ts and catalogue.test.ts each carry.
    const markup = template.slice(rowAt, modeAt).replace(/<!--[\s\S]*?-->/g, '')
    expect(markup).not.toContain('analysisConfigured')
    expect(markup).not.toContain('twoTones')

    // And Manual stays reachable with one tone, which is what that buys.
    expect(source).toContain("twoTones.value || imd.mode === 'Manual'")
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

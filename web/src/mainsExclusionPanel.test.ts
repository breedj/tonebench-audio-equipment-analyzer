import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Where the Exclude mains hum checkbox reads its <em>effective</em> state from, which is the one
 * thing about it that is easy to get wrong and impossible to notice.
 *
 * <p>The analyzer refuses a mains notch on a record too short to resolve the lines: below about
 * eleven bins between harmonics every bin in the band would be inside some lobe, and the notch
 * would delete the whole measurement rather than the hum. So the box can be ticked while nothing
 * is excluded, and the panel has to say so.</p>
 *
 * <p><b>It shipped reading the spectrum config, which can never report that.</b> The config is
 * what was <em>asked for</em>: it says <code>excluded: true</code> the instant the box is ticked,
 * whether or not the analyzer could honour it, so the warning could not fire at all — a control
 * that silently does nothing, which is the worst way for one to be wrong.
 * <code>NoiseFigures.MainsExcluded</code> on the noise frame is what was <em>done</em>. Found by
 * driving the app at a 4096-point record and watching no warning appear.</p>
 *
 * <p>A text audit because the panel is a <code>.vue</code> and this suite runs on
 * <code>environment: node</code> — the same reason <code>panelHints</code> and the persistence
 * audits read their components as source.</p>
 */

const panel = readFileSync(
  resolve(import.meta.dirname, 'components', 'BandwidthWeightingPanel.vue'),
  'utf8',
)
const app = readFileSync(resolve(import.meta.dirname, 'App.vue'), 'utf8')

/** The `mainsEffective` computed's own source, from its declaration to the line that closes it. */
const effective = /const mainsEffective = computed[\s\S]*?\n\}\)/.exec(panel)?.[0] ?? ''

describe('the Exclude mains hum checkbox', () => {
  it('has an effective-state computed at all', () => {
    expect(effective).not.toBe('')
  })

  it('takes that state from the noise frame, not from the requested config', () => {
    expect(effective).toContain('props.noise')
    expect(effective).toContain('mainsExcluded')
    // The config says what was asked for, and would make the warning unreachable.
    expect(effective).not.toContain('config.value')
  })

  it('is handed the frame by App.vue, never opening a stream of its own', () => {
    // A useSpectrumStream() here was a second /ws/stream socket -- see oneStream.test.ts.
    expect(panel).toContain('noise: Record<number, NoiseFiguresFrame>')
    expect(panel).not.toContain('useSpectrumStream')
    expect(app).toContain('<BandwidthWeightingPanel :noise="noise"')
  })

  it('says nothing before a capture has arrived — unknown is not "not in force"', () => {
    expect(effective).toContain('length === 0 ? null')
    expect(panel).toContain('mainsEffective.value === false')
  })

  it('warns separately about a rectangular window, which is a setting rather than a refusal', () => {
    // This one legitimately reads the config: the window is what was chosen, and nothing about the
    // analyzer's answer to it changes that.
    expect(panel).toMatch(/mainsUnderRectangular = computed\([\s\S]*?config\.value\?\.window === 'Rectangular'/)
  })

  it('renders both warnings, and the not-in-force one first', () => {
    const notApplied = panel.indexOf('v-if="mainsNotApplied"')
    const rectangular = panel.indexOf('v-else-if="mainsUnderRectangular"')
    expect(notApplied).toBeGreaterThan(-1)
    expect(rectangular).toBeGreaterThan(notApplied)
  })

  it('names the frequency on the checkbox, so what is excluded is on screen', () => {
    expect(panel).toContain('Exclude mains hum ({{ mainsFrequencyHz }} Hz)')
  })
})

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * "about 2 min left" on the six runner screens: a text audit of the wiring, the composables being
 * module singletons over the API and the status bars living in App.vue, neither of which a unit test
 * here can mount. The arithmetic itself is remaining.test.ts's.
 *
 * Each composable must time the run, restart the timing when a run starts, and expose the label;
 * App.vue must render it on that screen's status bar. A label computed and rendered nowhere passes
 * every test of its own -- which is how the eye view's readings went unseen for weeks.
 */
const src = resolve(import.meta.dirname, '..')
const read = (path: string) => readFileSync(resolve(src, path), 'utf8')

const COMPOSABLES: { file: string; prefix: string }[] = [
  { file: 'composables/useFrequencyResponse.ts', prefix: 'response' },
  { file: 'composables/useImpedance.ts', prefix: 'impedance' },
  { file: 'composables/useImpulseResponse.ts', prefix: 'impulse' },
  { file: 'composables/useOutputImpedance.ts', prefix: 'outputImpedance' },
]

describe('time left on the response, impulse and impedance screens', () => {
  for (const { file, prefix } of COMPOSABLES) {
    it(`${file} times its run and exposes the label`, () => {
      const text = read(file)
      expect(text).toContain('createRemainingTracker()')
      expect(text).toMatch(/remaining\.reset\(\)/)
      expect(text).toMatch(/remaining\.point\(/)
      expect(text).toMatch(/\n\s+remainingLabel,\r?\n/)
    })

    it(`App.vue renders ${prefix}RemainingLabel on its status bar or chart card`, () => {
      const app = read('App.vue')
      expect(app).toContain(`remainingLabel: ${prefix}RemainingLabel,`)
      // On a status bar, or — on a screen with a chart card — in the strip's figures.
      const onBar = app.includes(`{{ ${prefix}RemainingLabel }}`)
      const onStrip = app.includes(`if (${prefix}RemainingLabel.value) parts.push(${prefix}RemainingLabel.value)`)
      expect(onBar || onStrip, `${prefix}RemainingLabel is drawn somewhere`).toBe(true)
    })
  }

  it('the stepped kinds weight their points, the points of an adaptive run differing by hundreds of times in cost', () => {
    const fr = read('composables/useFrequencyResponse.ts')
    expect(fr.match(/state\.remaining\.setWeights\(steppedPointWeights\(/g)).toHaveLength(2) // stepped, crosstalk
    expect(read('composables/useOutputImpedance.ts')).toContain('remaining.setWeights(steppedPointWeights(')
    expect(read('composables/useImpedance.ts')).toContain('remaining.setWeights(steppedPointWeights(')
  })

  it('output impedance does not time the load change', () => {
    // The marks restart when the second pass begins, and nothing is shown while waiting for it.
    const text = read('composables/useOutputImpedance.ts')
    expect(text).toMatch(/WaitingForLoadChange && frame\.phase === ResponsePhase\.Sweeping\) remaining\.reset\(\)/)
    expect(text).toMatch(/if \(!running\.value \|\| waiting\.value\) return ''/)
  })

  it('a continuous run shows no time left, having no end', () => {
    expect(read('composables/useFrequencyResponse.ts')).toMatch(/state\.continuous\.value\) return ''/)
    expect(read('composables/useImpedance.ts')).toMatch(/continuous\.value\) return ''/)
    expect(read('composables/useImpulseResponse.ts')).toMatch(/s\.continuous\) return ''/)
  })
})

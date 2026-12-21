import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { GeneratorChannelRequest, StoredGeneratorConfig } from '../api/client'
import { createGeneratorStimulus } from '../composables/useGeneratorStimulus'
import {
  applyScopeLevelFromParams,
  scopeGeneratorFilterFromParams,
  scopeGeneratorFromParams,
  scopeGeneratorToParams,
  scopeLevelBandHz,
  scopeLevelToParams,
} from './generator'

const lowPass = {
  blocks: [{ kind: 'LowPass', frequencyHz: 2000, q: 0.707, gainDb: 0, order: 3 }],
} as unknown as NonNullable<ReturnType<typeof scopeGeneratorFilterFromParams>>['left']

const tone: GeneratorChannelRequest = {
  enabled: true,
  kind: 'Tones',
  tones: [{ freqHz: 1000, ampDbv: -6 }],
}

const silent: GeneratorChannelRequest = { enabled: false, kind: 'Tones', tones: [{ freqHz: 1000, ampDbv: -6 }] }

function paramsWith(generator: unknown): string {
  return JSON.stringify({ sampleRateHz: 192000, recordSeconds: 0.02, generator })
}

describe('scopeGeneratorFromParams', () => {
  it('reads the stimulus a measurement saved', () => {
    const stored = scopeGeneratorFromParams(paramsWith({ left: tone, right: silent, snapToBin: false }))
    expect(stored?.left.kind).toBe('Tones')
    expect(stored?.left.enabled).toBe(true)
    expect(stored?.right.enabled).toBe(false)
    expect(stored?.snapToBin).toBe(false)
  })

  it('answers nothing for a measurement that has none', () => {
    // A type seeded by DefaultOscilloscopeParametersJson, which states no generator at all: the
    // panel then keeps its own defaults rather than staging a half-restore.
    expect(scopeGeneratorFromParams(JSON.stringify({ sampleRateHz: 192000 }))).toBeNull()
    expect(scopeGeneratorFromParams(null)).toBeNull()
    expect(scopeGeneratorFromParams(undefined)).toBeNull()
    expect(scopeGeneratorFromParams('')).toBeNull()
  })

  it('answers nothing rather than throwing on a document it cannot read', () => {
    expect(scopeGeneratorFromParams('{ not json')).toBeNull()
    expect(scopeGeneratorFromParams(paramsWith('a string'))).toBeNull()
  })

  it('takes both channels or neither', () => {
    // GeneratorPanel reads the pair: half a restore would stage one channel's enable against the
    // other channel's default, which is a stimulus the measurement never had.
    expect(scopeGeneratorFromParams(paramsWith({ left: tone, snapToBin: true }))).toBeNull()
    expect(scopeGeneratorFromParams(paramsWith({ right: tone, snapToBin: true }))).toBeNull()
  })
})

describe('scopeGeneratorToParams', () => {
  it('round-trips what the panel composed', () => {
    const params = scopeGeneratorToParams({ left: tone, right: silent, snapToBin: true })
    const back = scopeGeneratorFromParams(JSON.stringify({ sampleRateHz: 192000, ...params }))
    expect(back?.left).toEqual(tone)
    expect(back?.right).toEqual(silent)
    expect(back?.snapToBin).toBe(true)
  })

  it('keeps the stimulus a measurement already had when nothing is composed', () => {
    // The panel is not mounted to ask -- a save from a screen this measurement is not open on.
    // Writing nothing there would drop the stimulus it had; the fallback is what it had.
    const stored: StoredGeneratorConfig = {
      left: tone,
      right: silent,
      snapToBin: false,
    } as unknown as StoredGeneratorConfig
    expect(scopeGeneratorToParams(null, stored).generator).toBe(stored)
    expect(scopeGeneratorToParams(undefined, stored).generator).toBe(stored)
  })

  it('writes nothing at all when there is neither', () => {
    // An empty object, so the spread into params_json adds no `generator` key rather than a null
    // one — a null would read back as "this measurement plays nothing", which is a different claim.
    expect(scopeGeneratorToParams(null)).toEqual({})
  })
})

describe('the stimulus filter chain', () => {
  const filtered: GeneratorChannelRequest = { ...tone, filter: { blocks: [{ kind: 'lowpass', frequencyHz: 2000, q: 0.707, gainDb: 0, order: 3 }] } as never }

  it('is lifted out of the channels, so the document holds it once', () => {
    // `buildRequest` puts the chain on each channel because that is where the WIRE carries it, and
    // two copies in one stored document are two things that can come to disagree -- the server
    // reads the `generator` half as a GeneratorConfig, which has no filter field at all.
    const params = scopeGeneratorToParams({ left: filtered, right: silent, snapToBin: false })

    expect(params.generatorFilter?.left).toBeTruthy()
    expect((params.generator?.left as unknown as GeneratorChannelRequest).filter).toBeUndefined()
    expect((params.generator?.right as unknown as GeneratorChannelRequest).filter).toBeUndefined()
    // The rest of the channel is untouched by the lift.
    expect(params.generator?.left.kind).toBe('Tones')
    expect(params.generator?.left.enabled).toBe(true)
  })

  it('is null rather than a pair of nulls when neither channel is filtered', () => {
    // So an unfiltered measurement says so by the absence the restore already reads as "none",
    // rather than by an object that has to be looked inside.
    expect(scopeGeneratorToParams({ left: tone, right: silent, snapToBin: false }).generatorFilter).toBeNull()
  })

  it('comes back out of the measurement that stored it', () => {
    const params = scopeGeneratorToParams({ left: filtered, right: silent, snapToBin: false })
    const restored = scopeGeneratorFilterFromParams(JSON.stringify({ sampleRateHz: 192000, ...params }))

    expect(restored?.left?.blocks).toHaveLength(1)
    expect(restored?.right).toBeNull()
  })

  it('answers undefined for a measurement that has none', () => {
    // Undefined and not null, because that is what the editor's applyStoredGenerator reads as "no
    // chain" -- which it has to do for a scope measurement saved before this existed, and for one
    // that is simply unfiltered.
    expect(scopeGeneratorFilterFromParams(JSON.stringify({ sampleRateHz: 192000 }))).toBeUndefined()
    expect(scopeGeneratorFilterFromParams(null)).toBeUndefined()
    expect(scopeGeneratorFilterFromParams('{ not json')).toBeUndefined()
  })

  it('keeps the chain a measurement already had when nothing is composed', () => {
    // The stimulus's own rule, one field along: a save from a screen this measurement is not open
    // on must not drop what it had.
    const stored = { left: lowPass, right: null }
    expect(scopeGeneratorToParams(null, null, stored).generatorFilter).toBe(stored)
  })
})
/**
 * And when it plays, read off App.vue as text — the handler lives in a `.vue` and this suite runs
 * on `environment: 'node'`, the technique `filterWatchers.test.ts` and `display.test.ts` already
 * use for the same reason.
 *
 * <p><b>The scope's stimulus belongs to the capture.</b> It goes out with Run or Single, the runner
 * silences it when the run ends, and a control touched while the scope is stopped stages what the
 * next run will play rather than playing it. That is where this screen parts company with the FFT
 * one, where PLAY ON is a live control in its own right.</p>
 *
 * <p>The gate used to be <code>scopeRunning || status.generatorLeft.enabled ||
 * status.generatorRight.enabled</code>, and the two extra terms are what let a toggle restart the
 * tone after Stop: the device status is a 2 s poll, so for a moment after Stop it still said the
 * generator was on, and the push's own response wrote that back into <code>status</code> — so each
 * toggle kept the next one "live". Reported from a bench 2026-11-27 with the signature that names
 * the mechanism exactly: clicking <b>L</b> started the <i>right</i> tone, because turning L off
 * pushed a request with R still enabled.</p>
 */
describe('the scope pushes a generator edit only while it is running', () => {
  const app = readFileSync(new URL('../App.vue', import.meta.url), 'utf8')

  /** The body of `applyScopeGeneratorLive`, which is the one seam every scope generator write passes through. */
  function handler(): string {
    const at = app.indexOf('function applyScopeGeneratorLive()')
    expect(at, 'applyScopeGeneratorLive has been renamed; this audit needs rewriting').toBeGreaterThan(-1)
    const end = app.indexOf('\n}', at)
    expect(end).toBeGreaterThan(at)
    return app.slice(at, end)
  }

  it('returns early unless the run is live', () => {
    expect(handler()).toContain('if (!scopeRunning.value) return')
  })

  it('does not read the device status to decide, which is the 2 s poll that caused this', () => {
    const body = handler().replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
    expect(body).not.toMatch(/status\.value\?\.generator/)
  })

  it('still pushes something once it is running, so the gate is not the whole function', () => {
    expect(handler()).toContain('api.setGenerator')
    expect(handler()).toContain('markDirty()')
  })
})

describe('the Set level mode on the oscilloscope (2026-12-21)', () => {
  it('reads a level over the whole captured band, not a band set on another screen', () => {
    expect(scopeLevelBandHz(48_000)).toEqual({ loHz: 10, hiHz: 23_040 })
    expect(scopeLevelBandHz(192_000)?.hiHz).toBe(92_160)
    // Below the probe's own refusal, which allows at most half the rate.
    expect(scopeLevelBandHz(384_000)!.hiHz).toBeLessThan(192_000)
    expect(scopeLevelBandHz(0)).toBeNull()
  })

  it('round-trips the mode, every mode’s target, its own load and the probe result', () => {
    const out = createGeneratorStimulus()
    out.levelMode.mode = 'OutputPower'
    out.levelMode.outputPowerValue = 2
    out.levelMode.outputVoltageValue = 1.5
    out.targetLoadOhms.value = 4
    Object.assign(out.levelProbe, { stimulusLevelDbv: -3.2, measuredDbv: 9.03, reading: 'Fundamental' })

    const back = createGeneratorStimulus()
    applyScopeLevelFromParams(back, JSON.stringify(scopeLevelToParams(out)))

    expect(back.levelMode.mode).toBe('OutputPower')
    expect(back.levelMode.outputPowerValue).toBe(2)
    expect(back.levelMode.outputVoltageValue).toBe(1.5)
    expect(back.targetLoadOhms.value).toBe(4)
    expect(back.levelProbe.stimulusLevelDbv).toBe(-3.2)
    expect(back.levelProbe.reading).toBe('Fundamental')
  })

  it('opens a measurement that states none on the defaults, never on the previous one’s target', () => {
    const store = createGeneratorStimulus()
    store.levelMode.mode = 'OutputPower'
    store.levelMode.outputPowerValue = 25
    store.targetLoadOhms.value = 4
    store.levelProbe.stimulusLevelDbv = 1

    // A scope measurement saved before the control existed.
    applyScopeLevelFromParams(store, JSON.stringify({ sampleRateHz: 192_000 }))

    const fresh = createGeneratorStimulus()
    expect(store.levelMode).toEqual(fresh.levelMode)
    expect(store.targetLoadOhms.value).toBe(8)
    expect(store.levelProbe.stimulusLevelDbv).toBeNull()
  })

  it('is offered on the scope’s Generator panel, with the band and the run state', () => {
    const app = readFileSync(new URL('../App.vue', import.meta.url), 'utf8')
    const panel = app.slice(app.indexOf('ref="scopeGeneratorPanel"'), app.indexOf('@change="applyScopeGeneratorLive"'))
    expect(panel).toContain('level-modes')
    expect(panel).toContain(':level-band-hz="scopeLevelBandHz(scopeStagedSampleRateHz)"')
    expect(panel).toContain(':acquiring="scopeRunning"')
    // And saved with the measurement.
    expect(app).toContain('...scopeLevelToParams(scopeStimulus)')
  })
})

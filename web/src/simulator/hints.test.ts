import { describe, expect, it } from 'vitest'
import type { DeviceStatus, SimulatedDutModel } from '../api/client'
import {
  DISTORTING_DUTS,
  DISTORTION_CURVE_DUTS,
  IMPEDANCE_FIXTURES,
  simulatorHint,
} from './hints'

function status(over: Partial<DeviceStatus> = {}): DeviceStatus {
  return {
    isSimulated: true,
    simulatedDut: 'TubeAmplifier',
    simulatedHarmonicsEnabled: true,
    simulatedCrosstalkEnabled: false,
    simulatedOutputStage: 'None',
    simulatedLoad: 'Open',
    ...over,
  } as DeviceStatus
}

// Every model the union names. Hand-written, so it drifts: it was missing the first- and
// second-order low-pass pair until the slew limiter and the quantiser were added beside them, and
// a model it does not list is simply not covered by the sweep below rather than failing anything.
const ALL_MODELS: SimulatedDutModel[] = [
  'StraightWire', 'TubeAmplifier', 'Loudspeaker', 'BandpassFilter', 'MarginallyStable', 'Oscillating',
  'PhonoRiaa', 'DigitalProcessor', 'TriodeSingleEnded', 'ClassAbCrossover', 'SolidStateClipping',
  'TransformerCoreSaturation', 'SlewRateLimited', 'QuantisedOutput',
  'Compressor', 'SampleAndHold',
  'ImpedanceResistive', 'ImpedanceReactive', 'ImpedanceLoudspeaker',
  'ImpedanceCapacitive', 'ImpedanceShort', 'ImpedanceOpen',
  'FirstOrderLowPass', 'SecondOrderLowPass',
  'ButterworthLowPass', 'ChebyshevLowPass', 'BesselLowPass', 'EllipticLowPass',
  'StereoPotentiometer',
  'WarmingAmplifier',
  'BalancedInputCommonMode',
  'SupplyRipple',
  'InvertingStage',
]

describe('simulatorHint', () => {
  it('says nothing on a real analyzer, or with no measurement open', () => {
    expect(simulatorHint('ImdVsAmplitude', status({ isSimulated: false, simulatedDut: null }))).toBeNull()
    expect(simulatorHint(null, status())).toBeNull()
    expect(simulatorHint('FFTSpectrum', status())).toBeNull()
  })

  it('tells an IMD sweep that a linear model has no intermodulation, whatever the Harmonics box says', () => {
    // The 2026-09-21 case: "Tube amp" with Harmonics on drew nothing, and reads as a fault.
    const hint = simulatorHint('ImdVsAmplitude', status({ simulatedDut: 'TubeAmplifier', simulatedHarmonicsEnabled: true }))
    expect(hint).toMatch(/"Tube amp" is a linear model/)
    expect(hint).toMatch(/SE triode/)
    for (const model of DISTORTION_CURVE_DUTS) {
      expect(simulatorHint('ImdVsAmplitude', status({ simulatedDut: model }))).toBeNull()
    }
  })

  // `DISTORTING_DUTS` mirrors SuppliesOwnDistortion server-side; `DISTORTION_CURVE_DUTS` is the
  // list a user whose chart is empty should be SENT to. They came apart on 2026-11-25, and the two
  // models that separated them get notes of their own rather than a suggestion they would have to
  // discover was wrong.
  it('never suggests a model whose distortion does not land where the sweep looks', () => {
    for (const model of DISTORTION_CURVE_DUTS) expect(DISTORTING_DUTS).toContain(model)

    const suggested = simulatorHint('ThdVsAmplitude', status({ simulatedDut: 'TubeAmplifier' })) ?? ''
    for (const odd of ['Compressor', 'SampleAndHold'] as const) {
      expect(DISTORTING_DUTS).toContain(odd)
      expect(DISTORTION_CURVE_DUTS).not.toContain(odd)
    }
    expect(suggested).not.toMatch(/Sample and hold/)
    expect(suggested).not.toMatch(/Compressor/)
    expect(suggested).toMatch(/SE triode/)
    expect(suggested).toMatch(/12-bit \(undithered\)/)
  })

  it('tells a THD sweep that a sample-and-hold aliases rather than distorts', () => {
    // THD reads 0.000 % while a fifth of the output is not the tone -- which looks exactly like a
    // linear model and is the opposite of one.
    for (const kind of ['ThdVsFrequency', 'ThdVsAmplitude']) {
      const hint = simulatorHint(kind, status({ simulatedDut: 'SampleAndHold' }))
      expect(hint).toMatch(/aliases/)
      expect(hint).toMatch(/THD\+N/)
      expect(hint).toMatch(/1200 Hz/)
    }
  })

  it('sends a THD sweep to the compressor\'s gain trace, and an IMD sweep to SMPTE', () => {
    const thd = simulatorHint('ThdVsAmplitude', status({ simulatedDut: 'Compressor' }))
    expect(thd).toMatch(/Gain trace/)
    expect(thd).toMatch(/\u221220 dBV/)

    const imd = simulatorHint('ImdVsAmplitude', status({ simulatedDut: 'Compressor' }))
    expect(imd).toMatch(/SMPTE/)
    expect(imd).toMatch(/CCIF/)
  })

  it('tells a THD sweep the difference between a flat stack and no stack at all', () => {
    expect(simulatorHint('ThdVsFrequency', status({ simulatedHarmonicsEnabled: false }))).toMatch(/0 % THD/)
    expect(simulatorHint('ThdVsAmplitude', status({ simulatedHarmonicsEnabled: true }))).toMatch(/flat 0\.51 %/)
    expect(simulatorHint('ThdVsFrequency', status({ simulatedDut: 'ClassAbCrossover', simulatedHarmonicsEnabled: false }))).toBeNull()
  })

  it('sends the impedance screen to the fixtures and the response screens away from them', () => {
    expect(simulatorHint('Impedance', status({ simulatedDut: 'TubeAmplifier' }))).toMatch(/Fixture:/)
    for (const model of IMPEDANCE_FIXTURES) {
      expect(simulatorHint('Impedance', status({ simulatedDut: model }))).toBeNull()
      expect(simulatorHint('FrequencyResponse', status({ simulatedDut: model }))).toMatch(/impedance fixture/)
    }
    expect(simulatorHint('SteppedResponse', status({ simulatedDut: 'StraightWire' }))).toMatch(/straight wire/)
    expect(simulatorHint('ImpulseResponse', status({ simulatedDut: 'Loudspeaker' }))).toBeNull()
  })

  it('asks for the crosstalk box and the output stage knobs', () => {
    expect(simulatorHint('Crosstalk', status({ simulatedCrosstalkEnabled: false }))).toMatch(/Crosstalk is on/)
    expect(simulatorHint('Crosstalk', status({ simulatedCrosstalkEnabled: true }))).toBeNull()
    expect(simulatorHint('OutputImpedance', status({ simulatedOutputStage: 'None' }))).toMatch(/Zout is None/)
    expect(simulatorHint('OutputImpedance', status({ simulatedOutputStage: 'TubeAmp', simulatedLoad: 'Open' }))).toMatch(/Load is Open/)
    expect(simulatorHint('OutputImpedance', status({ simulatedOutputStage: 'TubeAmp', simulatedLoad: 'EightOhms' }))).toBeNull()
  })

  it('sends potentiometer tracking to the stereo pot, the one model with a volume control in it', () => {
    expect(simulatorHint('PotTracking', status({ simulatedDut: 'StraightWire' }))).toMatch(/Stereo pot/)
    expect(simulatorHint('PotTracking', status({ simulatedDut: 'StereoPotentiometer' }))).toBeNull()
  })

  it('sends the monitor to the warming amplifier, the one model that changes with time', () => {
    expect(simulatorHint('Monitor', status({ simulatedDut: 'StraightWire' }))).toMatch(/Warming amplifier/)
    expect(simulatorHint('Monitor', status({ simulatedDut: 'WarmingAmplifier' }))).toBeNull()
  })

  it('walks a CMRR run through its re-cabling: Straight wire first, the common-mode model at the pause', () => {
    expect(simulatorHint('Cmrr', status({ simulatedDut: 'StraightWire' }))).toMatch(/at the CONTINUE pause pick "Balanced input, common mode"/)
    expect(simulatorHint('Cmrr', status({ simulatedDut: 'PhonoRiaa' }))).toMatch(/not a balanced input/)
    expect(simulatorHint('Cmrr', status({ simulatedDut: 'BalancedInputCommonMode' }))).toBeNull()
  })

  it('has an answer for every model on every kind, never an exception', () => {
    const kinds = ['ThdVsFrequency', 'ThdVsAmplitude', 'ImdVsAmplitude', 'FrequencyResponse', 'SteppedResponse',
      'ImpulseResponse', 'Impedance', 'Crosstalk', 'OutputImpedance', 'PotTracking', 'Monitor', 'FFTSpectrum']
    for (const kind of kinds) {
      for (const model of ALL_MODELS) {
        const hint = simulatorHint(kind, status({ simulatedDut: model }))
        expect(hint === null || typeof hint === 'string').toBe(true)
      }
    }
  })
})

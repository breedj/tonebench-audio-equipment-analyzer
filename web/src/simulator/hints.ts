import type { InjectionKey, Ref } from 'vue'
import type { DeviceStatus, SimulatedDutModel } from '../api/client'
import {
  CMRR_KIND,
  WOW_FLUTTER_KIND,
  CROSSTALK_KIND,
  FREQUENCY_RESPONSE_KIND,
  IMD_VS_AMPLITUDE_KIND,
  IMPEDANCE_KIND,
  IMPULSE_RESPONSE_KIND,
  INPUT_NOISE_KIND,
  MONITOR_KIND,
  OUTPUT_IMPEDANCE_KIND,
  POT_TRACKING_KIND,
  STEPPED_RESPONSE_KIND,
  THD_VS_AMPLITUDE_KIND,
  THD_VS_FREQUENCY_KIND,
} from '../measurements/kinds'

/**
 * What the simulator's status-bar knobs have to say for a given measurement to produce anything
 * worth looking at — and the line the measurement screen shows when they do not.
 *
 * The simulator has two dozen DUT models and four toggles, and which of them matter is different
 * for every measurement: an IMD sweep into the "Tube amp" model draws nothing, because that model
 * is a linear filter and only four models distort at all; an impedance run into an amplifier model
 * inverts a divider that is not there; a crosstalk sweep reads a −200 dB floor until the Crosstalk
 * box is on. None of that is visible from the screen that stays empty, and it cost a session on
 * 2026-09-21. So each kind names its precondition here, as a pure function with tests, and the
 * layout shows the answer above the chart — in simulated mode only, gone the moment the setup fits.
 */

/** The models with a nonlinearity of their own — `SimulatedDut.SuppliesOwnDistortion` server-side. */
export const DISTORTING_DUTS: readonly SimulatedDutModel[] = [
  'TriodeSingleEnded',
  'ClassAbCrossover',
  'SolidStateClipping',
  'TransformerCoreSaturation',
  'SlewRateLimited',
  'QuantisedOutput',
  'Compressor',
  'SampleAndHold',
  // Not a nonlinearity of SimulatedDut's, but SimulatedDevice switches the stack off for it too:
  // its own H2 settles at -54 dBc, under the stack's.
  'WarmingAmplifier',
]

/**
 * The models a THD sweep should be *pointed at*, which since 2026-11-25 is not the same list.
 *
 * `DISTORTING_DUTS` mirrors `SuppliesOwnDistortion` server-side — whether the model switches the
 * generator's additive stack off — and both of the newest two do, because both have to. But
 * neither draws a distortion curve worth looking at: a sample-and-hold's error is *inharmonic*, so
 * its THD at 1 kHz reads 0.000 % while 18.7 % of the output is not the tone, and a compressor's is
 * envelope ripple that is gone by a few hundred hertz while the trace worth reading on a level
 * sweep is its gain. Suggesting either to somebody whose chart is empty would send them to a second
 * empty chart, so they get a note of their own below instead.
 */
export const DISTORTION_CURVE_DUTS: readonly SimulatedDutModel[] = [
  'TriodeSingleEnded',
  'ClassAbCrossover',
  'SolidStateClipping',
  'TransformerCoreSaturation',
  'SlewRateLimited',
  'QuantisedOutput',
]

/** The fixtures for the impedance screen: a reference resistor with a load, on the right input. */
export const IMPEDANCE_FIXTURES: readonly SimulatedDutModel[] = [
  'ImpedanceResistive',
  'ImpedanceReactive',
  'ImpedanceLoudspeaker',
  'ImpedanceCapacitive',
  'ImpedanceShort',
  'ImpedanceOpen',
]


const DUT_LABELS: Partial<Record<SimulatedDutModel, string>> = {
  StraightWire: 'Straight wire',
  TubeAmplifier: 'Tube amp',
  Loudspeaker: 'Loudspeaker',
  BandpassFilter: 'Bandpass',
  MarginallyStable: 'Marginally stable',
  Oscillating: 'Oscillating',
  PhonoRiaa: 'Phono stage (RIAA)',
  DigitalProcessor: 'DSP processor (12 ms)',
  FirstOrderLowPass: 'First order LP (2 kHz)',
  SecondOrderLowPass: 'Second order LP (2 kHz)',
  ButterworthLowPass: 'Butterworth LP (2 kHz)',
  ChebyshevLowPass: 'Chebyshev LP (2 kHz)',
  BesselLowPass: 'Bessel LP (2 kHz)',
  EllipticLowPass: 'Elliptic LP (2 kHz)',
  TriodeSingleEnded: 'SE triode',
  ClassAbCrossover: 'Class AB (crossover)',
  SolidStateClipping: 'Solid state (clips at −3 dBV)',
  TransformerCoreSaturation: 'Output transformer (saturating)',
  SlewRateLimited: 'Slew limited (2 kHz at 1 V)',
  QuantisedOutput: '12-bit (undithered)',
  Compressor: 'Compressor (4:1 above −20 dBV)',
  SampleAndHold: 'Sample and hold (9.6 kHz)',
  ImpedanceResistive: 'Fixture: 8 Ω',
  ImpedanceReactive: 'Fixture: 6 Ω + 1 mH',
  ImpedanceCapacitive: 'Fixture: 47 µF',
  ImpedanceLoudspeaker: 'Fixture: loudspeaker',
  ImpedanceShort: 'Fixture: short (leads)',
  ImpedanceOpen: 'Fixture: open',
  StereoPotentiometer: 'Stereo pot (turns itself)',
  WarmingAmplifier: 'Warming amplifier (τ 60 s)',
  BalancedInputCommonMode: 'Balanced input, common mode',
  SupplyRipple: 'Supply ripple (probe on the rail)',
  InvertingStage: 'Inverting stage',
}

function label(model: SimulatedDutModel): string {
  return DUT_LABELS[model] ?? model
}

/**
 * The suggestion a hint ends with, built from `DISTORTION_CURVE_DUTS` rather than written out, so
 * the list a user is sent to cannot drift from the one the models actually make good on.
 */
function distortingList(): string {
  const names = DISTORTION_CURVE_DUTS.map(label)
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`
}

/**
 * The hint for `kind` under the simulator state in `status`, or null when there is nothing to say —
 * including whenever the analyzer is not the simulator, since a real bench is the user's own.
 */
export function simulatorHint(kind: string | null | undefined, status: DeviceStatus | null | undefined): string | null {
  if (!kind || !status || !status.isSimulated) return null
  const dut = status.simulatedDut
  if (!dut) return null
  const isFixture = IMPEDANCE_FIXTURES.includes(dut)
  const distorts = DISTORTING_DUTS.includes(dut)

  switch (kind) {
    case THD_VS_FREQUENCY_KIND:
    case THD_VS_AMPLITUDE_KIND:
      if (dut === 'SampleAndHold') {
        return 'The simulated sample-and-hold does not distort — it aliases. Its error lands between the harmonics, so a THD reading of it is near zero while nearly a fifth of the output is not the tone at all: read THD+N beside THD, and look at the FFT screen for the images at |k·9.6 kHz ± f|. Type 1200 Hz (9600/8) and the whole of the same error moves onto the harmonic bins, which is the clearest demonstration there is of what a THD figure does and does not cover.'
      }
      if (dut === 'Compressor') {
        return 'The simulated compressor barely distorts a steady tone above a few hundred hertz — its THD is envelope ripple, 0.45 % at 25 Hz and nothing by 1 kHz. What this sweep shows it for is the Gain trace: flat to the knee at −20 dBV, then a quarter of a dB per dB. Switch Units to dB and tick Gain, or sweep frequency at 0 dBV to see the ripple.'
      }
      if (distorts) return null
      if (status.simulatedHarmonicsEnabled === false) {
        return `The simulated "${label(dut)}" does not distort and the generator's Harmonics stack is off, so every point reads 0 % THD and nothing is drawn. Turn on Harmonics in the status bar for a fixed 0.51 % stack, or pick a distorting model: ${distortingList()}.`
      }
      return `The simulated "${label(dut)}" does not distort; what this sweep reads is the generator's fixed Harmonics stack, a flat 0.51 % at every point. For a level- or frequency-dependent curve pick a distorting model: ${distortingList()}.`

    case IMD_VS_AMPLITUDE_KIND:
      if (dut === 'Compressor') {
        return 'The simulated compressor intermodulates only where its detector can follow the beat, so the standard matters more than the level: SMPTE (60 Hz + 7 kHz) reads about 0.095 % at 0 dBV and CCIF (19 + 20 kHz, beating at 1 kHz) reads nothing at all. Pick SMPTE or DIN in the generator panel, and drive it past −20 dBV.'
      }
      if (distorts) return null
      return `The simulated "${label(dut)}" is a linear model and produces no intermodulation — the Harmonics box adds harmonics of each tone, not the sidebands this measures — so every point reads 0 % and nothing is drawn. Pick a distorting model: ${distortingList()}.`

    case IMPEDANCE_KIND:
      if (isFixture) return null
      return `The simulated "${label(dut)}" is a DUT on the left input, not an impedance fixture: inverting the divider that is not there reads as a meaningless (often negative) impedance. Pick one of the Fixture: models in the status bar — 8 Ω, 6 Ω + 1 mH, 47 µF or loudspeaker; short and open are the calibration standards.`

    case CROSSTALK_KIND:
      if (status.simulatedCrosstalkEnabled === false) {
        return 'The simulator’s channels are perfectly isolated until Crosstalk is on in the status bar — every point reads the −200 dB floor. Turn it on for the modelled coupling (−70 dB floor, rising above 6 kHz).'
      }
      return null

    case POT_TRACKING_KIND:
      if (dut === 'StereoPotentiometer') return null
      return `The simulated "${label(dut)}" has no volume control in it, so both channels stay where they are and the curve is one point at 0 dB. Pick "Stereo pot (turns itself)" in the status bar: it turns itself down to -96 dB and back from the start of every run, with a known tracking error that passes 1 dB at -50 dB.`

    case MONITOR_KIND:
      if (dut === 'WarmingAmplifier') return null
      return `The simulated "${label(dut)}" does not change with time, so every reading of a monitor run is the same and the curves are flat lines. Pick "Warming amplifier (τ 60 s)" in the status bar: its gain starts 1 dB low and its H2 at 2 %, and both settle with a one-minute time constant from the start of every run.`

    case INPUT_NOISE_KIND:
      if (dut === 'PhonoRiaa') return null
      return `The simulator adds its noise after the DUT, so the simulated "${label(dut)}" refers it to its input through a flat gain and the curve is just the Noise knob's density. Pick "Phono RIAA" in the status bar: its gain climbs 20 dB towards 20 Hz and falls 20 dB towards 20 kHz, and the input-referred noise is the knob's density divided by that curve.`

    case CMRR_KIND:
      if (dut === 'BalancedInputCommonMode') return null
      if (dut === 'StraightWire') {
        return 'The simulator cannot see a cable, so the re-cabling is a model switch: run the differential pass on Straight wire, and at the CONTINUE pause pick "Balanced input, common mode" in the status bar. That model is 70 dB down, rising 6 dB an octave above 1 kHz, so the CMRR reads 70 dB, 65 dB at 1.5 kHz and about 35 dB at 20 kHz — faster at the top than an analog input would fall, the model being a filter sampled at 48 kHz.'
      }
      return `The simulated "${label(dut)}" is not a balanced input. Pick Straight wire in the status bar for the differential pass, and at the CONTINUE pause pick "Balanced input, common mode", as the cables would be moved.`

    case WOW_FLUTTER_KIND:
      if (status.simulatedExternalSource === 'TapeTransport') return null
      return 'The simulator\u2019s own generator plays at a perfectly steady frequency, so a run reads no wow or flutter at all. Pick "Tape 3150" under Source in the status bar: a 3150 Hz tone from a deck running 0.3 % fast, with 0.10 % of wow at 0.556 Hz (a record\u2019s rotation at 33⅓) and 0.05 % of flutter at 9.6 Hz. Leave Source at Record, and read for 30 s to resolve the wow line.'

    case OUTPUT_IMPEDANCE_KIND:
      if (status.simulatedOutputStage === 'None') {
        return 'Zout is None in the status bar, so the simulated amplifier is an ideal source and the measurement reads 0 Ω. Pick an output stage under Zout (Solid state 0.03 Ω + 1.5 µH, or Tube amp 2 Ω + 0.3 mH), set Load to the first load, and switch it to the second at the CONTINUE pause.'
      }
      if (status.simulatedLoad === 'Open') {
        return 'Load is Open in the status bar: the first pass needs a load on the simulated amplifier. Set Load to 8 Ω (or whichever Load 1 the settings name), and switch it to Load 2 at the CONTINUE pause.'
      }
      return null

    case FREQUENCY_RESPONSE_KIND:
    case STEPPED_RESPONSE_KIND:
    case IMPULSE_RESPONSE_KIND:
      if (isFixture) {
        return `The simulated "${label(dut)}" is an impedance fixture on the right input; the response measurements read the left. Pick a DUT model — Tube amp, Loudspeaker, Phono stage (RIAA) or DSP processor each have a response worth measuring.`
      }
      if (dut === 'StraightWire') {
        return 'The simulated DUT is a straight wire: flat, unity and delay-free, so every curve here is a straight line. Tube amp, Loudspeaker, Phono stage (RIAA) or DSP processor (12 ms) each have a response worth measuring.'
      }
      return null

    default:
      return null
  }
}

/**
 * How the hint learns the device status: App.vue owns the one polled `useDevice()` instance (the
 * composable is per call, not a singleton), and provides it under this key for
 * `SimulatorHint.vue`, which sits inside every `IconRailLayout`.
 */
export const DEVICE_STATUS_KEY: InjectionKey<Readonly<Ref<DeviceStatus | null>>> = Symbol('deviceStatus')

import { reactive, ref } from 'vue'
import type { ArbitraryChannel, DcLevelSettings, GeneratorKind, PassthroughSettings, GeneratorTone, ImdMethodName, MultitoneSettings, PeriodicWaveSettings, ToneBurstSettings, WhiteNoiseSettings, EchoChirpSettings, SmoothingOctaves } from '../api/client'
import type { ImdAnalysisMode, ImdPresetId } from '../imd/presets'
import type { GeneratorLevelUnit } from '../generatorLevel'
import { createLevelForm, type LevelForm } from '../measurements/levelMode'
import { DEFAULT_LOAD_OHMS } from './useLoadOhms'

/**
 * One screen's *staged* generator form — what is typed into GeneratorChannelPanel, not what
 * DeviceStatus reports. Left and right always play the same stimulus (see GeneratorPanel.vue), so
 * one shared config is correct, and unlike DeviceStatus.generatorLeft/Right this never gets
 * silenced by Stop (see deviceControl.ts's stopRun) — GeneratorMetricsPanel.vue reads it directly
 * for exactly that reason: the Gen summary tile must survive Stop instead of blanking out with the
 * live status.
 *
 * <p><b>A factory, with one instance per screen that composes a stimulus.</b> It was a module-level
 * singleton while the FFT screen was the only such screen. The oscilloscope is the second, and it
 * cannot share: the two screens stage different stimuli for different measurements, and a
 * measurement switch between them would otherwise carry one screen's tone onto the other's. The
 * FFT screen's instance is still a singleton underneath (`useGeneratorStimulus`), so everything
 * that reads it — the Gen tile, stimulusSummary, noiseFigureCaveat — is untouched.</p>
 */
/**
 * The one tone a fresh stimulus plays, and what **Clear** beside the IMD preset puts back.
 *
 * <p>Exported rather than written twice, because the second copy is the one that drifts: a Clear
 * that answered 1 kHz at a level the panel does not otherwise start on would be a different
 * default wearing the same name.</p>
 */
export const DEFAULT_TONE: Readonly<GeneratorTone> = Object.freeze({ freqHz: 1000, ampDbv: -6 })

export function createGeneratorStimulus() {
  const kind = ref<GeneratorKind>('Tones')
  const tones = reactive<GeneratorTone[]>([{ ...DEFAULT_TONE }])
  const multitone = reactive<MultitoneSettings>({ tonesPerOctave: 5, totalRmsDbv: -50, rolloffDbPerOctave: 0 })
  const noise = reactive<WhiteNoiseSettings>({ levelDbv: -20 })
  // All four hard-switched shapes share one staged block, as they share one settings record
  // server-side: the shape is `kind`, so switching between them changes neither the pitch nor the
  // level -- which is what makes the dropdown a comparison rather than four separate setups. The
  // duty is read by the pulse alone and carried by the rest.
  const wave = reactive<PeriodicWaveSettings>({ freqHz: 1000, levelDbv: -20, dutyPercent: 50 })
  // The burst gets its own block rather than sharing the shapes': its level means the carrier while
  // it plays, and its two cycle counts have no counterpart there.
  const burst = reactive<ToneBurstSettings>({ freqHz: 1000, levelDbv: -20, cyclesOn: 5, cyclesOff: 20 })
  // In volts and signed, because a DC level has a sign and dBV cannot carry one. It starts at zero,
  // which is the DAC at rest -- a stimulus nobody asked for should do nothing.
  const dc = reactive<DcLevelSettings>({ volts: 0 })
  // The three settings only, not the readings: what the file turned out to be is a reading of the
  // loaded table, which the server has and the panel takes from device status after a Run. Staging
  // a copy of it would be a second answer to drift from the first.
  const arbitrary = reactive<{ path: string | null; channel: ArbitraryChannel; levelDbv: number }>({
    path: null,
    channel: 'Left',
    levelDbv: -20,
  })
  // One field, and not a level: a pass-through has none of its own -- what comes out is what went
  // in. Zero is unity, which is also what every document written before this field existed reads
  // back as, so an old measurement opens on a pass-through that neither boosts nor cuts.
  const passthrough = reactive<PassthroughSettings>({ gainDb: 0 })
  const chirp = reactive<EchoChirpSettings>({
    amplitudeDbv: -20,
    startFreqHz: 20,
    endFreqHz: 20000,
    smoothing: 'None' as SmoothingOctaves,
  })

  // The unit the level boxes are typed in -- display only, converted at the input's edge (see
  // generatorLevel.ts). Staged and saved with the tones for the same reason the IMD template is:
  // a measurement whose levels are quoted in mV should still read in mV when it is selected again.
  const levelUnit = ref<GeneratorLevelUnit>('Dbv')

  // The two-tone IMD template and analysis choice that go with the tone list — see
  // GeneratorChannelPanel.vue's "IMD preset" and imd/presets.ts. Staged like the tones (saved with
  // the measurement type, restored by App.vue's loadedParams watcher); the analysis itself reaches
  // the pipeline through spectrum-config.
  //
  // The last four are the Manual override's, and `mode` is what decides whether they are read at
  // all. Under Auto — the default, and what every measurement saved before this field existed
  // reads back as — the analysis is derived from the staged stimulus and these three are ignored.
  // Under Manual the analyzer measures at `toneLowHz`/`toneHighHz` whatever the generator plays,
  // which is what the DIM test needs (its stimulus is six tones) and what an external summing box
  // needs (its stimulus is not in this app at all). `maxProductFreqHz` null means the measurement
  // band's upper edge, which silently omits any product above it — see imdReach.
  const imd = reactive<{
    preset: ImdPresetId
    method: ImdMethodName
    maxOrder: number
    mode: ImdAnalysisMode
    toneLowHz: number
    toneHighHz: number
    maxProductFreqHz: number | null
  }>({
    preset: 'Custom',
    method: 'Smpte',
    maxOrder: 5,
    mode: 'Auto',
    toneLowHz: 0,
    toneHighHz: 0,
    maxProductFreqHz: null,
  })

  // How the level is set: typed straight in, or solved from the DUT's own output by the Generator
  // panel's **Set level** button. The shared form the six sweep kinds use, so the per-mode memory
  // that stops a voltage being reinterpreted as a power is the same one -- see measurements/levelMode.
  //
  // On this screen the mode never changes what is played: it arms that button, and the button
  // writes the solved levels into the boxes above. Staged and saved like the IMD template.
  const levelMode = reactive<LevelForm>(createLevelForm({ mode: 'GeneratorVoltage' }))

  // What the probe last settled on, or nulls. Reported rather than merely acted on: the two
  // readings a target can be measured against mean different things, so a figure in volts cannot
  // say which it is -- and a DUT that only nearly reached the target has to be visible.
  //
  // `settling` is in here rather than in the panel because App.vue needs it: `/acquisition/start`
  // is deliberately unguarded, so nothing server-side stops RUN being pressed while the probe owns
  // the pipeline options -- the run buttons read this and disable instead.
  const levelProbe = reactive<{
    stimulusLevelDbv: number | null
    measuredDbv: number | null
    reading: string | null
    settling: boolean
  }>({ stimulusLevelDbv: null, measuredDbv: null, reading: null, settling: false })

  // The load a DUT output power target is reckoned into, for a screen that does not show the shared
  // Load box (GeneratorPanel's `showLoad`). The FFT screen reads `useLoadOhms` instead, its Load
  // being the figure its power tiles divide by; the oscilloscope has no power reading, so its load
  // belongs to the target alone and is stored with that measurement (OscilloscopeParameters.LoadOhms).
  const targetLoadOhms = ref(DEFAULT_LOAD_OHMS)

  return {
    kind, tones, multitone, noise, wave, burst, dc, arbitrary, passthrough, chirp, imd, levelUnit,
    levelMode, levelProbe, targetLoadOhms,
  }
}

/**
 * Whether this stimulus has an output level a probe could measure, and which reading answers for
 * it. Mirrors `Tonebench.Device.StimulusLevel` — see that type for why each of the three refusals
 * is a refusal, and why the single-tone test is on the kind as well as the tone count.
 *
 * <p>A second implementation, like the filter arithmetic: the panel has to grey the modes out and
 * name the reading without a round trip. The server is the one that decides what is played, and it
 * refuses the same three kinds by name, so the worst a drift here can do is offer a button that
 * comes back with a message.</p>
 */
export function stimulusLevelReading(kind: GeneratorKind, toneCount: number): 'Fundamental' | 'BandRms' | null {
  switch (kind) {
    case 'Off':
    case 'DcLevel':
    case 'Passthrough':
      return null
    case 'Tones':
      return toneCount === 1 ? 'Fundamental' : 'BandRms'
    default:
      return 'BandRms'
  }
}

/**
 * Shifts every level of the staged stimulus by `offsetDb`, in place — the client half of the
 * **Set level** contract: the server returns the offset it settled on and the panel applies it to
 * whichever of its own level boxes is live, because the panel is what holds the form.
 *
 * <p>Only the live kind's own field, unlike the server's, which also rewrites the effective tone
 * list: the panel has no such list — what it stages for a wave or a burst is the settings block,
 * and the tone list is derived server-side when the generator is configured.</p>
 *
 * <p><b>The offset is rounded to a hundredth of a decibel, and the levels it writes to four
 * decimals.</b> These land in boxes somebody then reads and types into, and the probe's own answer
 * is a raw double — a level box reading `-12.000198364257812` is a figure nobody could type back,
 * and the figure the second rounding removes is binary dust rather than anything measured. The
 * offset is rounded rather than each result so every level still moves by exactly the same amount:
 * a two-tone pair keeps its ratio to the last digit, which is what the standard specifies. A
 * hundredth of a decibel against the probe's own half-decibel tolerance is nothing.</p>
 */
export function offsetStimulusLevels(store: GeneratorStimulusStore, offsetDb: number): void {
  if (!Number.isFinite(offsetDb) || offsetDb === 0) return

  const shift = Math.round(offsetDb * 100) / 100
  if (shift === 0) return
  const moved = (level: number) => Math.round((level + shift) * 1e4) / 1e4

  switch (store.kind.value) {
    case 'Tones':
      for (const tone of store.tones) tone.ampDbv = moved(tone.ampDbv)
      break
    case 'Multitone':
      store.multitone.totalRmsDbv = moved(store.multitone.totalRmsDbv)
      break
    case 'WhiteNoise':
      store.noise.levelDbv = moved(store.noise.levelDbv)
      break
    case 'EchoChirp':
      store.chirp.amplitudeDbv = moved(store.chirp.amplitudeDbv)
      break
    case 'Square':
    case 'Triangle':
    case 'Sawtooth':
    case 'Pulse':
      store.wave.levelDbv = moved(store.wave.levelDbv)
      break
    case 'ToneBurst':
      store.burst.levelDbv = moved(store.burst.levelDbv)
      break
    case 'Arbitrary':
      store.arbitrary.levelDbv = moved(store.arbitrary.levelDbv)
      break
    // Off, DcLevel and Passthrough have no level to shift, and the probe refuses them before it
    // plays anything -- so reaching here at all would mean the panel offered the button for a
    // stimulus the server had already said no to.
    default:
      break
  }
}

/**
 * Whether {@link offsetStimulusLevels} can move a stimulus of this kind: the kinds its switch
 * shifts. The Dynamic range tab offers its "Lower the generator" fix only for these.
 */
export function canOffsetStimulusLevels(kind: string): boolean {
  return ['Tones', 'Multitone', 'WhiteNoise', 'EchoChirp', 'Square', 'Triangle', 'Sawtooth', 'Pulse', 'ToneBurst', 'Arbitrary'].includes(kind)
}

/** What one screen's staged generator form looks like, for a panel that is handed one. */
export type GeneratorStimulusStore = ReturnType<typeof createGeneratorStimulus>

/** The FFT screen's own, which is also what a panel that is handed nothing uses. */
const shared = createGeneratorStimulus()

export function useGeneratorStimulus(): GeneratorStimulusStore {
  return shared
}

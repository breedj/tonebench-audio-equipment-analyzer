<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import type { ArbitraryChannel, ArbitrarySettings, GeneratorChannelRequest, GeneratorChannelState, GeneratorKind, GeneratorTone, ImdMethodName, SmoothingOctaves } from '../api/client'
import FileBrowserDialog from './FileBrowserDialog.vue'
import ImdFootprint from './ImdFootprint.vue'
import ImdPresetDialog from './ImdPresetDialog.vue'
import PickerFigureWell from './PickerFigureWell.vue'
import ScopeToggleIcon from './ScopeToggleIcon.vue'
import StimulusPickerDialog from './StimulusPickerDialog.vue'
import { arbitraryTruncationNote } from '../generator/arbitraryReading'
import { stimulusKind, stimulusKindLabel, stimulusSection } from '../generator/stimulusKinds'
import { sectionMarkColor } from '../panels/pickerSections'
import { DEFAULT_TONE, useGeneratorStimulus, type GeneratorStimulusStore } from '../composables/useGeneratorStimulus'
import { useStagedSampleRate } from '../composables/useStagedSampleRate'
import {
  isWaveKind,
  pulseEffectiveDutyPercent,
  pulseWidthFrames,
  waveDcVolts,
  waveEffectiveFreqHz,
  waveHarmonicsBelowNyquist,
  waveIdealHarmonicsDbc,
  wavePeakVolts,
  wavePeriodFrames,
} from '../periodicWave'
import {
  burstCycleFrames,
  burstOverallRmsDbv,
  burstPeakVolts,
  burstPeriodFrames,
  burstRepetitionHz,
  MAX_BURST_CYCLES,
} from '../toneBurst'
import { useMetricSelection } from '../composables/useMetricSelection'
import {
  IMD_DEFAULT_MAX_ORDER,
  imdPreset,
  imdReach,
  imdSpecFromStimulus,
  pinnedPairFor,
  pinnedPairIsSet,
  presetTones,
  sineEquivalentOf,
  type ImdPresetId,
} from '../imd/presets'
import { generatorLevelFromDbv, generatorLevelToDbv } from '../generatorLevel'
import GeneratorLevelUnitSelect from './GeneratorLevelUnitSelect.vue'
import { usePassthroughSettings } from '../generator/passthrough'
import { vFrequency } from '../directives/frequency'

const props = withDefaults(
  defineProps<{
    /**
     * Set whenever a measurement is (re)selected — see GeneratorPanel.vue. Loads this stimulus's
     * kind/tones/etc into the form. Not "live device status": the whole point of the Run/Stop model
     * is that selecting a measurement stages its generator config without playing it, so this always
     * comes from the measurement type's stored parameters, never from a status poll (which would show
     * whatever's *actually* configured, i.e. usually silence).
     */
    loadState: GeneratorChannelState | null | undefined
    /**
     * Which screen's staged form this panel edits — the FFT screen's when nothing is passed.
     *
     * <p>Read once rather than watched: a mounted panel belongs to one screen, so the store never
     * changes identity under it. See useScopeStimulus.ts for why there is more than one.</p>
     */
    stimulus?: GeneratorStimulusStore
    /**
     * The analysed band's upper edge, for the IMD reach note only — see `imdReach`.
     *
     * <p>A prop rather than a reach into `useSpectrumConfig()`, because that singleton is the FFT
     * screen's analysis and this panel is also the oscilloscope's: read directly, the note would
     * be computed against another screen's band. Absent means "this screen does not analyse", and
     * the note is not shown at all — which is right for the scope, where no IMD is measured.</p>
     */
    measurementHiFreqHz?: number
  }>(),
  { stimulus: () => useGeneratorStimulus() },
)

// Bubbled up to GeneratorPanel, then App.vue — pushes the edit live if a generator is already
// playing, otherwise a no-op (the value's already staged here regardless). See
// App.vue's applyGeneratorLive.
const emit = defineEmits<{ change: [] }>()

// The kinds this picker offers, their figures and what each is for, are generator/stimulusKinds.ts
// -- in a module because the dialog and the button that opens it both read them, and because the
// audit that keeps every offered kind buildable can then import the list rather than parse it out
// of this file by its braces. The two deliberate absences are documented there.

/** Whether the picker is open. */
const stimulusPickerOpen = ref(false)

const ARBITRARY_CHANNELS: { value: ArbitraryChannel; label: string }[] = [
  { value: 'Left', label: 'Left' },
  { value: 'Right', label: 'Right' },
  { value: 'Mix', label: 'Mix' },
]

const SMOOTHING: { value: SmoothingOctaves; label: string }[] = [
  { value: 'None', label: 'None' },
  { value: 'OneOver96', label: '1/96' },
  { value: 'OneOver48', label: '1/48' },
  { value: 'OneOver24', label: '1/24' },
  { value: 'OneOver12', label: '1/12' },
  { value: 'OneOver6', label: '1/6' },
  { value: 'OneOver3', label: '1/3' },
]

// Shared with GeneratorPanel (which gates its "Snap to bin" checkbox on the current kind — snapping
// only ever touches a channel's `tones` list server-side, see DeviceSessionService.SnapTones, so
// it's a silent no-op for Multitone/WhiteNoise) and with GeneratorMetricsPanel.vue, which needs this
// staged config reactively even after Stop silences DeviceStatus.generatorLeft/Right — see
// useGeneratorStimulus.ts.
const { kind, tones, multitone, noise, wave, burst, dc, arbitrary, passthrough, chirp, imd, levelUnit } =
  props.stimulus

// Not part of the staged stimulus: it is neither per channel nor stored with the measurement -- see
// usePassthroughSettings, where both halves of that are written down.
const { lowLatency: passthroughLowLatency } = usePassthroughSettings()

/** The .wav browser, opened from the Arbitrary form. Its folder is remembered under its own purpose. */
const arbitraryBrowserOpen = ref(false)

/**
 * What the file turned out to be, once the analyzer has read it.
 *
 * <p>Taken from device status rather than staged, because the reading belongs to the <em>loaded</em>
 * table and only the server has one: the file is read when the generator is configured, which is
 * Run. Staging a copy would be a second answer to drift from the first — and a stale one, since the
 * file may have changed on disk since.</p>
 *
 * <p>Cleared whenever the path or the channel changes, so a reading never describes a file that is
 * no longer selected.</p>
 */
const arbitraryReading = ref<ArbitrarySettings | null>(null)

/**
 * Amber under the two reading lines where the file was longer than the longest loop the analyzer
 * will build, and nothing at all otherwise — see {@link arbitraryTruncationNote}.
 */
const arbitraryTruncation = computed(() => arbitraryTruncationNote(arbitraryReading.value))

/** Just the file name: a path on a bench is mostly folders, and the whole of it is in the title. */
const arbitraryName = computed(() => {
  const path = arbitrary.path
  if (!path) return null
  return path.split(/[\\/]/).pop() || path
})

function onArbitrarySelected(path: string) {
  arbitraryBrowserOpen.value = false
  arbitrary.path = path
  arbitraryReading.value = null
  emit('change')
}

function onArbitraryChannel(event: Event) {
  arbitrary.channel = (event.target as HTMLSelectElement).value as ArbitraryChannel
  arbitraryReading.value = null
  emit('change')
}

// The rate Run would ask for, not the one the device happens to be streaming at — the quantised
// frequency depends on it, and the panel has to show the right answer before anything is running.
const { stagedSampleRateHz } = useStagedSampleRate()

/**
 * What a square or triangle will really play, and what it costs: only whole even sample periods
 * exist, so 10 kHz at 192 kHz lands on 9.6 kHz (see periodicWave.ts). Shown rather than silently
 * applied, the same way a snapped tone's real bin frequency is shown beneath what was typed.
 */
const waveReading = computed(() => {
  if (!isWaveKind(kind.value)) return null
  const fs = stagedSampleRateHz.value
  const periodFrames = wavePeriodFrames(wave.freqHz, fs)
  if (periodFrames <= 0) return null
  const isPulse = kind.value === 'Pulse'
  return {
    effectiveFreqHz: waveEffectiveFreqHz(wave.freqHz, fs),
    periodFrames,
    harmonics: waveHarmonicsBelowNyquist(kind.value, wave.freqHz, fs),
    peakV: wavePeakVolts(kind.value, wave.levelDbv),
    // Line by line rather than as one THD figure: the THD tile sums only the harmonics the analyzer
    // tracks, so an "ideal THD" quoted here would not be the number beside it on screen -- while
    // these are exactly the rows of the Harmonics table underneath.
    idealHarmonics: waveIdealHarmonicsDbc(kind.value, wave.dutyPercent),
    quantised: Math.abs(waveEffectiveFreqHz(wave.freqHz, fs) - wave.freqHz) > 0.0005,
    // The pulse's own two readings. The width is rounded to a whole sample like the period is, so
    // at a short period the duties available are coarse -- and the DC it leaves is most of the
    // waveform at a narrow duty, which nothing else on screen would say.
    isPulse,
    widthFrames: isPulse ? pulseWidthFrames(wave.dutyPercent, periodFrames) : 0,
    effectiveDutyPercent: isPulse ? pulseEffectiveDutyPercent(wave.dutyPercent, periodFrames) : 0,
    dcV: waveDcVolts(kind.value, wave.levelDbv, wave.dutyPercent, periodFrames),
    dutyQuantised:
      isPulse && Math.abs(pulseEffectiveDutyPercent(wave.dutyPercent, periodFrames) - wave.dutyPercent) > 0.05,
  }
})

/**
 * What a tone burst will really play. The carrier goes through the shape family's own quantiser,
 * so this says the same thing about the frequency that waveReading does — and then the two figures
 * only a burst has: how often it repeats, which is what a scope's timebase has to be set from, and
 * its overall rms, which is below the carrier's level by the square root of the duty.
 */
const burstReading = computed(() => {
  if (kind.value !== 'ToneBurst') return null
  const fs = stagedSampleRateHz.value
  const cycleFrames = burstCycleFrames(burst.freqHz, fs)
  if (cycleFrames <= 0) return null
  return {
    effectiveFreqHz: waveEffectiveFreqHz(burst.freqHz, fs),
    cycleFrames,
    periodFrames: burstPeriodFrames(burst.freqHz, burst.cyclesOn, burst.cyclesOff, fs),
    repetitionHz: burstRepetitionHz(burst.freqHz, burst.cyclesOn, burst.cyclesOff, fs),
    overallDbv: burstOverallRmsDbv(burst.levelDbv, burst.cyclesOn, burst.cyclesOff),
    peakV: burstPeakVolts(burst.levelDbv),
    quantised: Math.abs(waveEffectiveFreqHz(burst.freqHz, fs) - burst.freqHz) > 0.0005,
  }
})
const { selectedMetrics, setSelectedMetrics } = useMetricSelection()

const IMD_METHODS: { value: ImdMethodName; label: string }[] = [
  { value: 'Smpte', label: 'SMPTE / DIN (sidebands re carrier)' },
  { value: 'Ccif', label: 'CCIF / ITU-R (difference tones)' },
]

// A preset owns the tone list: its two frequencies are fixed and both levels follow one
// "sine-equivalent level" (see imd/presets.ts), so the per-tone inputs are read-only under it.
// Custom leaves the list free; with exactly two tones it still gets an IMD reading, with the
// method and order chosen here.
const presetActive = computed(() => kind.value === 'Tones' && imd.preset !== 'Custom')

// Spinner arrows eat the last digit of "19000" or "-12.02" in a 4rem box while stepping by an
// amount that means nothing on either field -- 1 Hz on a frequency, and on a level either 0.5 dB
// or, in volts, a whole volt from a box that reads 0.562. Dropped from every frequency box and
// every level box (Joost, 2026-10-14); `levelStep` stays, because it is also what keeps a typed
// 0.562 from being an out-of-step value the browser marks invalid.
const NO_SPINNER = '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'
const twoTones = computed(() => kind.value === 'Tones' && tones.length === 2)

/**
 * Whether there is an analysis for the method, the order and the pinned pair to decide: two tones
 * are an IMD test whether or not a preset put them there, and <b>so is anything at all under
 * Manual</b>, which is the whole point of that mode.
 *
 * <p><b>The Analysis select itself is deliberately not gated on this</b>, and that is the rule
 * rather than a detail: a control may not be hidden by its own value. It was — the row as a whole
 * was shown on this test, so choosing Auto with DIM's six tones staged took the Analysis dropdown
 * off the screen with it and there was no way back (the preset picker is a no-op when the preset
 * picked is the one already in force, so re-picking DIM did not help either; Joost, 2026-11-28).
 * Leaving it rendered is also what makes the one case Manual was built for reachable at all: a
 * pair summed <em>outside</em> the app, where this panel's own tone list is one tone or none of
 * the two being measured.</p>
 */
const analysisConfigured = computed(() => twoTones.value || imd.mode === 'Manual')

/**
 * The level the preset's own box shows, read back out of the tone list through the preset's shape.
 *
 * <p><code>sineEquivalentOf</code> rather than <code>sineEquivalentDbv</code>: a square-plus-sine
 * list is six tones, which the two-tone formula declines to read, so the box would fall back to
 * −6 dBV every time a DIM measurement was reopened.</p>
 */
const presetLevelDbv = computed(() => {
  const level = sineEquivalentOf(imdPreset(imd.preset), tones)
  return level === null ? -6 : Math.round(level * 100) / 100
})

/**
 * What the configured analysis will not reach, as an amber line under the row — or null.
 *
 * <p>Built from the <em>same</em> spec the push watcher in App.vue sends, so the note and the
 * reading cannot disagree about what is being measured.</p>
 */
const imdReachNote = computed(() => {
  if (props.measurementHiFreqHz === undefined) return null
  const spec = imdSpecFromStimulus(kind.value, tones, imd)
  if (!spec.enabled || spec.toneLowHz === undefined || spec.toneHighHz === undefined) return null
  return imdReach(
    {
      toneLowHz: spec.toneLowHz,
      toneHighHz: spec.toneHighHz,
      method: spec.method ?? imd.method,
      maxOrder: spec.maxOrder ?? imd.maxOrder,
      maxProductFreqHz: spec.maxProductFreqHz,
    },
    stagedSampleRateHz.value,
    props.measurementHiFreqHz,
  )
})

/**
 * The Analysis choice. Switching to Manual seeds the pair where nothing is pinned yet — see
 * `pinnedPairFor` — so the mode never lands on two empty boxes measuring nothing.
 *
 * <p>Only where it is unset: a pair the user typed is theirs, and a trip through Auto and back
 * must give it back rather than replace it with the preset's.</p>
 */
function onAnalysisModeChange() {
  if (imd.mode === 'Manual' && !pinnedPairIsSet(imd)) {
    const seed = pinnedPairFor(imdPreset(imd.preset), tones)
    if (seed) Object.assign(imd, seed)
  }
  emit('change')
}

/** A pinned frequency, kept positive. Clamped on change rather than by a `min` attribute — see numberField.ts. */
function onManualFrequencyChange() {
  if (!(imd.toneLowHz >= 0)) imd.toneLowHz = 0
  if (!(imd.toneHighHz >= 0)) imd.toneHighHz = 0
  emit('change')
}

// Every level box below is stored in dBV and typed in `levelUnit` -- see generatorLevel.ts. The
// level fields therefore bind `:value`/`@change` rather than v-model: an unedited box must keep
// showing the stored number to the last digit, and a round trip through a unit it is not displayed
// in would round it.
const levelStep = computed(() => (levelUnit.value === 'Dbv' ? '0.5' : 'any'))

function displayLevel(ampDbv: number): number {
  return generatorLevelFromDbv(ampDbv, levelUnit.value)
}

/** The dBV a level box now means, or null when what was typed has none (blank, or 0 V). */
function typedLevelDbv(event: Event): number | null {
  return generatorLevelToDbv(Number((event.target as HTMLInputElement).value), levelUnit.value)
}

/**
 * One level box's edit: store the dBV it now means, or -- when what was typed has no dBV at all --
 * put the stored level back rather than leaving a value on screen that was refused.
 *
 * `stored` is what to fall back to, and `assign` where the new dBV goes; every level on the panel
 * goes through here, so a stimulus kind cannot end up half-converted.
 */
function onLevelEdit(event: Event, stored: number, assign: (ampDbv: number) => void) {
  const dbv = typedLevelDbv(event)
  if (dbv === null) {
    ;(event.target as HTMLInputElement).value = String(displayLevel(stored))
    return
  }
  assign(dbv)
  emit('change')
}

function applyPreset(levelDbv: number) {
  const preset = imdPreset(imd.preset)
  tones.splice(0, tones.length, ...presetTones(preset, levelDbv))
  actualFreqHz.splice(0, actualFreqHz.length, null, null)
}

/** What the button shows: the chosen kind's own figure, name and sentence. */
const stimulusEntry = computed(() => stimulusKind(kind.value))
const stimulusIcon = computed(() => stimulusEntry.value?.icon ?? '')
/** The section it was chosen from, so the button draws the figure the tile drew. */
const stimulusWell = computed(() => stimulusSection(kind.value))
const stimulusLabel = computed(() => stimulusKindLabel(kind.value))
/** The IMD picker, and what the button that opens it says. */
const imdPickerOpen = ref(false)
const imdPresetLabel = computed(() => imdPreset(imd.preset).label)

/**
 * A preset chosen in the dialog.
 *
 * <p>Through the same handler the dropdown's <code>@change</code> used, so the side effects it
 * carries — both tones rewritten from the sine-equivalent level, the IMD reading turned on — are
 * not lost with the control.</p>
 */
function onPresetPicked(picked: ImdPresetId) {
  imd.preset = picked
  onPresetChange()
}

/**
 * Whether <b>Clear</b> would change anything: a preset is in force, or the list holds more than
 * one tone, or the one tone it holds is not the default.
 *
 * <p>Disabled rather than hidden when it would do nothing, so the control is in the same place
 * whether or not it is reachable — and a press can never be a no-op a reader has to test for.</p>
 */
const canClearPreset = computed(
  () =>
    imd.preset !== 'Custom' ||
    tones.length !== 1 ||
    tones[0].freqHz !== DEFAULT_TONE.freqHz ||
    tones[0].ampDbv !== DEFAULT_TONE.ampDbv,
)

/**
 * Back to one 1 kHz tone — the way out of a preset (Joost, 2026-11-21).
 *
 * <p>A preset could only be left by picking <em>Custom</em> from the picker, which is the one
 * entry there that is not a test and so reads as a sixth standard rather than as "none of them".
 * Clear says what it does, and it does the whole of it: the preset goes back to Custom (which is
 * what unlocks the per-tone boxes, through <code>presetActive</code>), and the pair a preset wrote
 * is replaced by the single tone the panel starts on — because a <em>two</em>-tone list left
 * behind is still an IMD measurement, which is exactly what was being cleared.</p>
 *
 * <p>The IMD method, its order and the two IMD tiles are <b>left alone</b>: the tiles were surfaced
 * once as a convenience and a reader may have arranged them since, and with one tone the reading
 * is absent anyway (<code>imdSpecFromStimulus</code> needs exactly two), so removing them would be
 * tidying up something that has already stopped being shown.</p>
 *
 * <p>The analysis <b>mode</b> does go back to Auto, unlike those, <b>and so does the pair it
 * pinned</b>. Neither is a preference a reader arranged — a preset set them, because its own
 * stimulus needed pinning — so leaving them would have the one tone this leaves behind still
 * measured as an intermodulation pair, against frequencies the generator is no longer playing, and
 * would hand the next switch to Manual a stale pair instead of seeding a fresh one.</p>
 */
function clearPreset() {
  imd.preset = 'Custom'
  tones.splice(0, tones.length, { ...DEFAULT_TONE })
  actualFreqHz.splice(0, actualFreqHz.length, null)
  imd.mode = 'Auto'
  imd.toneLowHz = 0
  imd.toneHighHz = 0
  imd.maxProductFreqHz = null
  emit('change')
}

const stimulusTitle = computed(
  () => stimulusEntry.value?.title ?? 'The stimulus this measurement plays. Choose one.',
)

/**
 * A kind chosen in the dialog.
 *
 * <p>Goes through the same handler the dropdown's `@change` did, so the one side effect it carries
 * — Multitone adding its own two metrics the first time it is picked — is not lost with the
 * control.</p>
 */
function onKindPicked(picked: GeneratorKind) {
  kind.value = picked
  onKindChange()
}

function onKindChange() {
  // Picking the multitone stimulus is asking for its reading, the way an IMD preset is: surface
  // the TD+N tiles once. A later removal is respected.
  if (kind.value === 'Multitone') {
    const missing = ['TD+N %', 'TD+N dB'].filter((label) => !selectedMetrics.value.includes(label))
    if (missing.length) setSelectedMetrics([...selectedMetrics.value, ...missing])
  }
  emit('change')
}

function onPresetChange() {
  if (imd.preset !== 'Custom') {
    const preset = imdPreset(imd.preset)
    applyPreset(presetLevelDbv.value)
    imd.method = preset.method
    imd.maxOrder = preset.defaultMaxOrder
    // A preset whose stimulus is not two sines has to pin the analysis, or the Auto gate clears
    // the spec the moment its tone list lands. The frequencies are the preset's own pair, which
    // for DIM is the square's fundamental and the sine -- not its six tones.
    imd.mode = preset.analysisMode ?? 'Auto'
    imd.toneLowHz = preset.lowHz
    imd.toneHighHz = preset.highHz
    imd.maxProductFreqHz = preset.maxProductFreqHz ?? null
    // Picking an IMD test is asking for the reading: surface the tiles once, the way a user
    // would have to via the metric picker otherwise. A later removal is respected.
    const missing = ['IMD %', 'IMD dB'].filter((label) => !selectedMetrics.value.includes(label))
    if (missing.length) setSelectedMetrics([...selectedMetrics.value, ...missing])
  }
  emit('change')
}

function onPresetLevelChange(event: Event) {
  onLevelEdit(event, presetLevelDbv.value, applyPreset)
}

function onMethodChange() {
  imd.maxOrder = IMD_DEFAULT_MAX_ORDER[imd.method]
  emit('change')
}

// What the device is actually playing per tone, in parallel with `tones` — kept separate so
// syncFromStatus (below) can report the real, possibly-snapped bin frequency without overwriting
// what the user typed. Index-aligned with `tones`; null until Run confirms an actual frequency.
const actualFreqHz = reactive<(number | null)[]>([null])

// Stages this form from a measurement type's stored config — see `loadState` above. Also clears
// actualFreqHz: a freshly-loaded measurement hasn't been Run yet, so there's no real bin frequency
// to show until it has.
watch(
  () => props.loadState,
  (state) => {
    if (!state) return
    // 'Off' is the never-configured state and has no dropdown entry — leave the default selected.
    if (state.kind !== 'Off') kind.value = state.kind
    if (state.tones.length > 0 && state.kind === 'Tones')
      tones.splice(0, tones.length, ...state.tones.map((t) => ({ ...t })))
    actualFreqHz.fill(null, 0, actualFreqHz.length)
    Object.assign(multitone, state.multitone)
    Object.assign(noise, state.noise)
    // A type saved before these kinds existed carries no wave block; keep the default rather than
    // assigning undefined over a reactive object's fields.
    if (state.wave) Object.assign(wave, state.wave)
    Object.assign(chirp, state.chirp)

    // And the three that were missing, which is a bug rather than three: a block the restore does
    // not assign is not an error, it is a silent DEFAULT -- so a stored tone burst reopened at 5/20
    // cycles, a stored DC level at 0 V, and a stored arbitrary waveform with its file forgotten,
    // reported from a bench 2026-11-27 ("the .wav is not mentioned anymore in the textbox. Also
    // when pressing the generator it says Arbitrary needs a .wav to play"). It is the
    // `currentConfig` switch's own fault class one function along, and `generatorKinds.test.ts`
    // reads both for it now.
    if (state.burst) Object.assign(burst, state.burst)
    if (state.dc) Object.assign(dc, state.dc)
    if (state.passthrough) Object.assign(passthrough, state.passthrough)
    if (state.arbitrary) {
      // Field by field rather than Object.assign: every field of the response past `levelDbv` is a
      // READING of the loaded file, and copying those into the staged form would send one
      // measurement's loop length back as another's request.
      arbitrary.path = state.arbitrary.path
      arbitrary.channel = state.arbitrary.channel
      arbitrary.levelDbv = state.arbitrary.levelDbv
    }

    // The readings belong to whatever file was last read, so they go with the measurement: a
    // stored type carries a path and no table, and the panel says "Press Run to read the file".
    arbitraryReading.value = null
  },
  { immediate: true },
)

function addTone() {
  tones.push({ freqHz: 1000, ampDbv: -6 })
  actualFreqHz.push(null)
  emit('change')
}

function removeTone(index: number) {
  tones.splice(index, 1)
  actualFreqHz.splice(index, 1)
  emit('change')
}

// A hand edit of a tone under a preset would silently leave the preset's name on a pair it no
// longer describes, so the inputs are disabled there; a change to the list's length under Custom
// is what turns the IMD analysis on (two tones) or off.
function onToneEdit() {
  emit('change')
}

// Called by GeneratorPanel after Run (or a sample-rate change while running) re-snaps tones to the
// new bin frequencies server-side. Updates `actualFreqHz` only — not `tones[i].freqHz` — so the
// textbox keeps showing what was typed (e.g. 1000) while the label beneath it reports what's
// really playing (e.g. 999.76, the nearest coherent bin).
function syncFromStatus(status: GeneratorChannelState) {
  // Before the early return below: this is the one thing a non-Tones stimulus has to take from
  // status, and it is the only place the loaded file's own figures exist.
  if (status.kind === 'Arbitrary' && status.arbitrary?.frames) arbitraryReading.value = status.arbitrary

  if (status.kind !== 'Tones') return
  status.tones.forEach((t, i) => {
    if (i < actualFreqHz.length) actualFreqHz[i] = t.freqHz
  })
}

/** The stimulus config shared by both channels — GeneratorPanel adds each channel's own `enabled` on top. */
function currentConfig(): Omit<GeneratorChannelRequest, 'enabled'> {
  const base = { kind: kind.value, tones: [] as GeneratorTone[] }

  switch (kind.value) {
    case 'Tones':
      return { ...base, tones: tones.map((t) => ({ ...t })) }
    case 'Multitone':
      return { ...base, multitone: { ...multitone } }
    case 'WhiteNoise':
      return { ...base, noise: { ...noise } }
    case 'Square':
    case 'Triangle':
    case 'Sawtooth':
    case 'Pulse':
      return { ...base, wave: { ...wave } }
    case 'ToneBurst':
      return { ...base, burst: { ...burst } }
    case 'DcLevel':
      return { ...base, dc: { ...dc } }
    case 'Arbitrary':
      return { ...base, arbitrary: { ...arbitrary } }
    case 'Passthrough':
      return { ...base, passthrough: { ...passthrough } }
    case 'EchoChirp':
      return { ...base, chirp: { ...chirp } }
    default:
      // Off, and nothing else: every kind the picker offers has an arm above. A kind that fell
      // through here would send no settings block at all and play the server's defaults -- which
      // is not an error, it is a plausible stimulus that is not the one on screen, so
      // generatorKinds.test.ts reads this switch as text and fails if a kind is missing from it.
      return base
  }
}

defineExpose({ currentConfig, syncFromStatus })
</script>

<template>
  <div>
    <!-- A button carrying the chosen stimulus's own figure, opening a picker. Ten names in a
         dropdown are a list to parse; ten pictures with a line each are scanned, and the line is
         the part that decides the choice. -->
    <div class="tb-field mb-3">
      <span class="tb-group">Stimulus</span>
      <button
        type="button"
        class="tb-input flex items-center gap-2 text-left"
        :title="stimulusTitle"
        @click="stimulusPickerOpen = true"
      >
        <PickerFigureWell v-if="stimulusIcon && stimulusWell" :tone="stimulusWell.tone" size="xs">
          <ScopeToggleIcon :name="stimulusIcon" :size="18" :mark="sectionMarkColor(stimulusWell.mark)" />
        </PickerFigureWell>
        <ScopeToggleIcon v-else-if="stimulusIcon" :name="stimulusIcon" />
        <span class="min-w-0 flex-1 truncate">{{ stimulusLabel }}</span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          class="shrink-0 opacity-60"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
    </div>

    <StimulusPickerDialog
      :open="stimulusPickerOpen"
      :kind="kind"
      @close="stimulusPickerOpen = false"
      @pick="onKindPicked"
    />

    <div v-if="kind === 'Tones'">
      <!-- A button carrying the chosen preset's own footprint, opening a picker. Five names in a
           dropdown are a list to parse; five pictures of where each one puts its energy are
           scanned, and that is the whole difference between these tests. -->
      <div class="tb-field mb-3">
        <!-- Clear sits on the caption row rather than beside the button: it is the way *out* of
             this control, not a second thing to pick, and on its own line it would read as one. -->
        <span class="tb-group flex items-center justify-between">
          IMD preset
          <button
            type="button"
            class="rounded px-1 text-[11px] font-semibold uppercase tracking-wide text-blue-600 transition hover:underline disabled:cursor-not-allowed disabled:text-neutral-400 disabled:no-underline dark:text-blue-400 dark:disabled:text-neutral-600"
            :disabled="!canClearPreset"
            title="Back to a single 1 kHz tone, which is where this panel starts. Leaves the IMD method and the readings alone."
            @click="clearPreset"
          >
            Clear
          </button>
        </span>
        <button
          type="button"
          class="tb-input flex items-center gap-2 text-left"
          title="A standard two-tone intermodulation test: sets both tones up from one sine-equivalent level (the pair's peak equals that sine's peak) and turns the IMD reading on."
          @click="imdPickerOpen = true"
        >
          <PickerFigureWell tone="blue" size="xs"><ImdFootprint :preset="imd.preset" class="!h-4 !w-6" /></PickerFigureWell>
          <span class="min-w-0 flex-1 truncate">{{ imdPresetLabel }}</span>
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="shrink-0 text-neutral-400"
            aria-hidden="true"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </div>

      <ImdPresetDialog
        :open="imdPickerOpen"
        :preset="imd.preset"
        @close="imdPickerOpen = false"
        @pick="onPresetPicked"
      />

      <!-- Stacked rather than one row: with the unit dropdown beside the box there is no room left
           for "sine-eq." on the same line, and it wrapped mid-phrase. -->
      <label v-if="presetActive" class="mb-3 flex flex-col gap-1 text-sm" title="The level of a single sine whose peak equals the two-tone pair's peak. 4:1 puts the tones 1.94 and 13.98 dB below it, 1:1 puts both 6.02 dB below.">
        Level (sine-equivalent)
        <div class="flex items-center gap-2">
          <input
            type="number"
            :step="levelStep"
            :value="displayLevel(presetLevelDbv)"
            class="w-20 rounded border border-neutral-300 px-1.5 py-1 dark:border-neutral-700"
            :class="NO_SPINNER"
            @change="onPresetLevelChange"
          />
          <GeneratorLevelUnitSelect :stimulus="props.stimulus" @change="emit('change')" />
        </div>
      </label>

      <div class="space-y-2">
        <div v-for="(tone, i) in tones" :key="i" class="flex items-start gap-2 text-sm">
          <div class="flex flex-col gap-0.5">
            <input v-frequency
              type="text"
              v-model.number="tone.freqHz"
              :disabled="presetActive"
              class="w-16 rounded border border-neutral-300 px-1.5 py-1 disabled:opacity-60 dark:border-neutral-700"
              :class="NO_SPINNER"
              placeholder="Freq (Hz)"
              @change="onToneEdit"
            />
            <!-- No unit of its own: the "Hz" beside the field already names it, and at w-16 the
                 unit wrapped onto a second line. -->
            <span
              v-if="actualFreqHz[i] != null"
              class="whitespace-nowrap text-xs text-neutral-400 dark:text-neutral-600"
              title="The coherent bin frequency actually playing."
            >
              → {{ actualFreqHz[i]!.toFixed(2) }}
            </span>
          </div>
          <span class="pt-1.5 text-neutral-500">Hz</span>
          <input
            type="number"
            :step="levelStep"
            :value="displayLevel(tone.ampDbv)"
            :disabled="presetActive"
            class="w-16 rounded border border-neutral-300 px-1.5 py-1 disabled:opacity-60 dark:border-neutral-700"
            :class="NO_SPINNER"
            placeholder="Level"
            @change="onLevelEdit($event, tone.ampDbv, (v) => (tone.ampDbv = v))"
          />
          <GeneratorLevelUnitSelect class="mt-px" :stimulus="props.stimulus" @change="emit('change')" />
          <button v-if="!presetActive" type="button" class="pt-1.5 text-neutral-400 hover:text-red-500" title="Remove tone" @click="removeTone(i)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2L4 6h16Z" />
            </svg>
          </button>
        </div>
      </div>

      <button
        v-if="!presetActive"
        type="button"
        class="mt-3 rounded border border-neutral-300 px-3 py-1 text-sm hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
        @click="addTone"
      >
        + Tone
      </button>

      <!-- IMD analysis first: it is the control that decides whether the rest of this row exists,
           and it is always rendered for that reason — see `analysisConfigured`. The method and the
           order follow when there is an analysis for them to decide, the pinned pair when it is
           pinned.

           **Named "IMD analysis" and not "Analysis"**, which it was until 2026-11-29. The word is
           overloaded in this app — it is also a filter position (`chain.ts`, whose own comment
           says a label like "Analysis" cannot say which end of the patch it means) and the
           impulse screen's decay window — and here it was the one control in the group that did
           not say IMD. That is tolerable while its neighbours are on screen, because `IMD method`
           and `Max order` sit beside it; with a single tone staged those two are gated away by
           `analysisConfigured` and it is left standing alone as a dropdown called "Analysis" with
           nothing nearby saying what it analyses. Reported in exactly that state. -->
      <div class="mt-3 flex flex-wrap items-end gap-3 text-sm">
        <label
          class="flex flex-col gap-1"
          title="Auto derives the pair from the staged stimulus: exactly two sine tones make a reading, anything else clears it. Manual measures at the pair set here whatever the generator plays — what DIM needs, since its stimulus is six tones, and what an external summing box needs, since its stimulus is not in this app at all."
        >
          IMD analysis
          <select
            v-model="imd.mode"
            class="w-full rounded border border-neutral-300 px-2 py-1 text-xs dark:border-neutral-700"
            @change="onAnalysisModeChange"
          >
            <option value="Auto">Auto (follow the stimulus)</option>
            <option value="Manual">Manual (the pair below)</option>
          </select>
        </label>
        <template v-if="analysisConfigured">
          <label class="flex flex-col gap-1" title="SMPTE/DIN: sidebands f2 ± n·f1, relative to the HF carrier. CCIF: difference products |m·f1 − n·f2|, relative to the RMS sum of both tones.">
            IMD method
            <select
              v-model="imd.method"
              class="w-full rounded border border-neutral-300 px-2 py-1 text-xs dark:border-neutral-700"
              @change="onMethodChange"
            >
              <option v-for="m in IMD_METHODS" :key="m.value" :value="m.value">{{ m.label }}</option>
            </select>
          </label>
          <label class="flex flex-col gap-1" title="Highest product order counted. SMPTE 5 = four sideband pairs; CCIF 3 = the 2nd-order difference tone plus both 3rd-order products.">
            Max order
            <input
              type="number"
              min="2"
              max="12"
              v-model.number="imd.maxOrder"
              class="w-16 rounded border border-neutral-300 px-1.5 py-1 dark:border-neutral-700"
              @change="emit('change')"
            />
          </label>
        </template>
        <!-- The two ends of one pair on one row, the idiom every axis window on these rails uses:
             nobody sets f1 without looking at f2, and stacked they made a two-line section out of a
             one-line one (Joost, 2026-11-28). `w-full` so the pair takes a whole line of the
             wrapping row rather than being split by it. -->
        <div v-if="imd.mode === 'Manual'" class="grid w-full grid-cols-2 gap-3">
          <label class="flex flex-col gap-1" title="The lower of the two frequencies the products are counted from. For DIM this is the square's fundamental, not one of its harmonics.">
            f1 (Hz)
            <input v-frequency="{ below: imd.toneHighHz, belowName: 'the high tone' }"
              type="text"
              v-model.number="imd.toneLowHz"
              class="w-full rounded border border-neutral-300 px-1.5 py-1 dark:border-neutral-700"
              :class="NO_SPINNER"
              @change="onManualFrequencyChange"
            />
          </label>
          <label class="flex flex-col gap-1" title="The higher of the two. Under the SMPTE convention this is the carrier the sidebands are read against.">
            f2 (Hz)
            <input v-frequency="{ above: imd.toneLowHz, aboveName: 'the low tone' }"
              type="text"
              v-model.number="imd.toneHighHz"
              class="w-full rounded border border-neutral-300 px-1.5 py-1 dark:border-neutral-700"
              :class="NO_SPINNER"
              @change="onManualFrequencyChange"
            />
          </label>
        </div>
      </div>

      <!-- What the analysis will not reach. Two different limits and only one has a setting: a
           product past the band is left out of the sum, where one past Nyquist was never sampled. -->
      <p v-if="imdReachNote" class="mt-1 text-xs text-amber-600 dark:text-amber-500">{{ imdReachNote }}</p>
    </div>

    <div v-else-if="kind === 'Multitone'" class="space-y-2 text-sm">
      <label class="flex flex-col gap-1">
        Tones per octave
        <input
          type="number"
          min="1"
          v-model.number="multitone.tonesPerOctave"
          class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
          @change="emit('change')"
        />
      </label>
      <label class="flex flex-col gap-1">
        Total RMS level (w/ 0 dB rolloff)
        <div class="flex items-center gap-2">
          <input
            type="number"
            :step="levelStep"
            :value="displayLevel(multitone.totalRmsDbv)"
            class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
            :class="NO_SPINNER"
            @change="onLevelEdit($event, multitone.totalRmsDbv, (v) => (multitone.totalRmsDbv = v))"
          />
          <GeneratorLevelUnitSelect :stimulus="props.stimulus" @change="emit('change')" />
        </div>
      </label>
      <!-- Rolloff stays in dB whatever the level unit is: it is a ratio per octave, not a level,
           and there is no volt figure for it to be expressed as. -->
      <label class="flex flex-col gap-1">
        Rolloff per octave (dB)
        <input
          type="number"
          v-model.number="multitone.rolloffDbPerOctave"
          class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
          @change="emit('change')"
        />
      </label>
      <p class="text-xs text-neutral-400 dark:text-neutral-600">Fixed 5 Hz – 20 kHz band.</p>
    </div>

    <div v-else-if="kind === 'WhiteNoise'" class="space-y-2 text-sm">
      <label class="flex flex-col gap-1">
        Level
        <div class="flex items-center gap-2">
          <input
            type="number"
            :step="levelStep"
            :value="displayLevel(noise.levelDbv)"
            class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
            :class="NO_SPINNER"
            @change="onLevelEdit($event, noise.levelDbv, (v) => (noise.levelDbv = v))"
          />
          <GeneratorLevelUnitSelect :stimulus="props.stimulus" @change="emit('change')" />
        </div>
      </label>
    </div>

    <!-- Square and triangle share one form, as they share one settings block: the dropdown above is
         the shape. The reading beneath the frequency is not decoration -- the period is quantised to
         a whole even number of samples, so what plays is often not what was typed. -->
    <div v-else-if="isWaveKind(kind)" class="space-y-2 text-sm">
      <label class="flex flex-col gap-1">
        Frequency (Hz)
        <input v-frequency
          type="text"
          min="1"
          v-model.number="wave.freqHz"
          class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
          @change="emit('change')"
        />
      </label>
      <label class="flex flex-col gap-1">
        Level (rms)
        <div class="flex items-center gap-2">
          <input
            type="number"
            :step="levelStep"
            :value="displayLevel(wave.levelDbv)"
            class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
            :class="NO_SPINNER"
            @change="onLevelEdit($event, wave.levelDbv, (v) => (wave.levelDbv = v))"
          />
          <GeneratorLevelUnitSelect :stimulus="props.stimulus" @change="emit('change')" />
        </div>
      </label>
      <!-- Only the pulse has a width; the other three carry the field and never read it. -->
      <label v-if="kind === 'Pulse'" class="flex flex-col gap-1">
        Duty (%)
        <input
          type="number"
          min="1"
          max="99"
          step="1"
          v-model.number="wave.dutyPercent"
          class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
          @change="emit('change')"
        />
      </label>
      <div v-if="waveReading" class="space-y-1 text-xs text-neutral-500 dark:text-neutral-400">
        <p>
          <span :class="waveReading.quantised ? 'text-amber-600 dark:text-amber-400' : ''">
            Playing {{ waveReading.effectiveFreqHz.toFixed(3) }} Hz
          </span>
          ({{ waveReading.periodFrames }} frames per cycle, {{ waveReading.harmonics }} harmonics below
          Nyquist)
        </p>
        <p v-if="waveReading.isPulse">
          <span :class="waveReading.dutyQuantised ? 'text-amber-600 dark:text-amber-400' : ''">
            {{ waveReading.effectiveDutyPercent.toFixed(2) }} % duty
          </span>
          ({{ waveReading.widthFrames }} of {{ waveReading.periodFrames }} frames) &middot;
          {{ waveReading.dcV.toPrecision(3) }} V DC
        </p>
        <p>
          {{ waveReading.peakV.toPrecision(4) }} V peak &middot; ideal harmonics
          <span v-for="(h, i) in waveReading.idealHarmonics" :key="h.order">
            <template v-if="i">, </template>H{{ h.order }} {{ h.dbc.toFixed(1) }} dBc
          </span>
        </p>
      </div>
      <p class="text-xs text-neutral-400 dark:text-neutral-600">
        Only whole even sample periods exist, so the frequency is rounded to one. THD+N, SNR and the
        noise tiles read the shape's own harmonics and show n/a.
      </p>
      <p v-if="kind === 'Pulse'" class="text-xs text-neutral-400 dark:text-neutral-600">
        A pulse swings between the same two levels at every width, so its loudness and the output
        range it needs do not move as the duty does &mdash; what moves is its spectrum and its DC,
        which reaches the DUT even though both analyzer inputs block it.
      </p>
    </div>

    <!-- A gated sine: the carrier is quantised like the shapes above, and the gate counts whole
         cycles so both its edges fall on a zero crossing. -->
    <div v-else-if="kind === 'ToneBurst'" class="space-y-2 text-sm">
      <label class="flex flex-col gap-1">
        Frequency (Hz)
        <input v-frequency
          type="text"
          min="1"
          v-model.number="burst.freqHz"
          class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
          @change="emit('change')"
        />
      </label>
      <div class="grid grid-cols-2 gap-2">
        <label class="flex flex-col gap-1">
          Cycles on
          <input
            type="number"
            min="1"
            :max="MAX_BURST_CYCLES"
            step="1"
            v-model.number="burst.cyclesOn"
            class="w-full rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
            @change="emit('change')"
          />
        </label>
        <label class="flex flex-col gap-1">
          Cycles off
          <input
            type="number"
            min="0"
            :max="MAX_BURST_CYCLES"
            step="1"
            v-model.number="burst.cyclesOff"
            class="w-full rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
            @change="emit('change')"
          />
        </label>
      </div>
      <label class="flex flex-col gap-1">
        Carrier level (rms)
        <div class="flex items-center gap-2">
          <input
            type="number"
            :step="levelStep"
            :value="displayLevel(burst.levelDbv)"
            class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
            :class="NO_SPINNER"
            @change="onLevelEdit($event, burst.levelDbv, (v) => (burst.levelDbv = v))"
          />
          <GeneratorLevelUnitSelect :stimulus="props.stimulus" @change="emit('change')" />
        </div>
      </label>
      <div v-if="burstReading" class="space-y-1 text-xs text-neutral-500 dark:text-neutral-400">
        <p>
          <span :class="burstReading.quantised ? 'text-amber-600 dark:text-amber-400' : ''">
            Playing {{ burstReading.effectiveFreqHz.toFixed(3) }} Hz
          </span>
          ({{ burstReading.cycleFrames }} frames per cycle)
        </p>
        <p>
          Repeats every {{ burstReading.periodFrames }} frames &middot;
          {{ burstReading.repetitionHz.toPrecision(4) }} Hz &middot;
          {{ burstReading.peakV.toPrecision(4) }} V peak
        </p>
        <p v-if="burstReading.overallDbv !== null">
          Overall {{ burstReading.overallDbv.toFixed(2) }} dBV rms, against the carrier's
          {{ burst.levelDbv.toFixed(2) }}
        </p>
      </div>
      <p class="text-xs text-neutral-400 dark:text-neutral-600">
        The level is the carrier's while it plays, so a burst and a continuous tone at the same
        setting drive the DUT to the same amplitude. Read it on the oscilloscope screen: the gating
        puts sidebands across the band, so the noise tiles show n/a.
      </p>
    </div>

    <!-- A .wav on a loop. The path is a file on the analyzer's machine rather than an upload:
         the browser cannot read one, and a stimulus posted on every reconfigure would be
         megabytes. -->
    <div v-else-if="kind === 'Arbitrary'" class="space-y-2 text-sm">
      <div class="flex flex-col gap-1">
        File
        <div class="flex items-center gap-2">
          <span
            class="min-w-0 flex-1 truncate rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
            :class="arbitrary.path ? '' : 'text-neutral-400 dark:text-neutral-600'"
            :title="arbitrary.path ?? 'No file chosen'"
          >
            {{ arbitraryName ?? 'No file chosen' }}
          </span>
          <button type="button" class="btn-secondary shrink-0" @click="arbitraryBrowserOpen = true">
            Choose…
          </button>
        </div>
      </div>
      <label class="flex flex-col gap-1">
        Channel
        <select
          :value="arbitrary.channel"
          class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
          @change="onArbitraryChannel"
        >
          <option v-for="c in ARBITRARY_CHANNELS" :key="c.value" :value="c.value">{{ c.label }}</option>
        </select>
      </label>
      <label class="flex flex-col gap-1">
        Level (rms)
        <div class="flex items-center gap-2">
          <input
            type="number"
            :step="levelStep"
            :value="displayLevel(arbitrary.levelDbv)"
            class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
            :class="NO_SPINNER"
            @change="onLevelEdit($event, arbitrary.levelDbv, (v) => (arbitrary.levelDbv = v))"
          />
          <GeneratorLevelUnitSelect :stimulus="props.stimulus" @change="emit('change')" />
        </div>
      </label>
      <div v-if="arbitraryReading" class="space-y-1 text-xs text-neutral-500 dark:text-neutral-400">
        <p>
          Loop {{ arbitraryReading.frames }} frames ·
          {{ ((arbitraryReading.durationSeconds ?? 0) * 1000).toPrecision(4) }} ms ·
          {{ (arbitraryReading.repeatHz ?? 0).toPrecision(4) }} Hz
        </p>
        <p>
          File {{ ((arbitraryReading.sourceSampleRateHz ?? 0) / 1000).toPrecision(4) }} kHz,
          {{ arbitraryReading.sourceFrames }} frames · crest
          {{ (arbitraryReading.crestFactorDb ?? 0).toFixed(2) }} dB
        </p>
        <p v-if="arbitraryTruncation" class="text-amber-600 dark:text-amber-400">
          {{ arbitraryTruncation }}
        </p>
      </div>
      <p v-else-if="arbitrary.path" class="text-xs text-neutral-400 dark:text-neutral-600">
        Press Run to read the file; what it turns out to be is reported here.
      </p>
      <p class="text-xs text-neutral-400 dark:text-neutral-600">
        The file is read when the generator is configured, not stored in the measurement — so it can
        be edited in place and re-run, and a measurement whose file has moved says which one. It is
        resampled to the analyzer's rate and played on a loop; if its last sample does not run into
        its first there is a step once per loop, which is the file's rather than the analyzer's.
      </p>
      <FileBrowserDialog
        :open="arbitraryBrowserOpen"
        mode="open"
        extension=".wav"
        title="Choose a waveform"
        purpose="arbitrary-waveform"
        :start-path="arbitrary.path"
        @close="arbitraryBrowserOpen = false"
        @select="onArbitrarySelected"
      />
    </div>

    <!-- A constant. The one stimulus here whose level is in volts rather than dBV. -->
    <div v-else-if="kind === 'DcLevel'" class="space-y-2 text-sm">
      <label class="flex flex-col gap-1">
        Level (V)
        <input
          type="number"
          step="0.01"
          v-model.number="dc.volts"
          class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
          :class="NO_SPINNER"
          @change="emit('change')"
        />
      </label>
      <p class="text-xs text-neutral-500 dark:text-neutral-400">
        {{ Math.abs(dc.volts).toPrecision(4) }} V peak &middot; signed, because a DC level has a sign
        and dBV cannot carry one
      </p>
      <p class="text-xs text-neutral-400 dark:text-neutral-600">
        Measure it at the DUT with a meter: both analyzer inputs are AC-coupled, so nothing here
        reads DC. A sound card's output is AC-coupled too and will not pass this at all.
      </p>
    </div>

    <!-- The one stimulus with no level of its own: what comes out is what went in, so the only
         thing to set is how much louder or quieter. The chain that shapes it is the Filters
         panel's pass-through position, which is said here because the two are read together. -->
    <div v-else-if="kind === 'Passthrough'" class="space-y-2 text-sm">
      <label class="flex flex-col gap-1">
        Gain (dB)
        <input
          type="number"
          step="0.5"
          v-model.number="passthrough.gainDb"
          class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
          :class="NO_SPINNER"
          @change="emit('change')"
        />
      </label>
      <p class="text-xs text-neutral-500 dark:text-neutral-400">
        Applied ahead of the filter chain, so this figure means the same thing whatever the chain
        does. 0 dB passes the signal through at the level it arrived.
      </p>
      <label class="tb-check-row">
        <input
          type="checkbox"
          class="tb-check"
          v-model="passthroughLowLatency"
          @change="emit('change')"
        />
        <span
          title="Shortens the audio the DAC holds ahead of real time from 128 ms to 20 ms. The queue is what keeps a late transfer from being a gap in the music, and the stalls measured on this analyzer reach 125 ms — so this trades dropout margin for delay, and may click. Not stored with the measurement: it is a property of this bench rather than of what was measured."
          >Low latency (may click)</span
        >
      </label>
      <p class="text-xs text-neutral-400 dark:text-neutral-600">
        Shape it in <strong>Filters → Pass-through</strong>. The output range is derived from the
        input range, this gain and the chain's peak gain together, and input autoranging is held
        while this plays — a range step drains and re-primes the DAC queue, which is an audible gap.
      </p>
    </div>

    <div v-else-if="kind === 'EchoChirp'" class="space-y-2 text-sm">
      <label class="flex flex-col gap-1">
        Amplitude
        <div class="flex items-center gap-2">
          <input
            type="number"
            :step="levelStep"
            :value="displayLevel(chirp.amplitudeDbv)"
            class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
            :class="NO_SPINNER"
            @change="onLevelEdit($event, chirp.amplitudeDbv, (v) => (chirp.amplitudeDbv = v))"
          />
          <GeneratorLevelUnitSelect :stimulus="props.stimulus" @change="emit('change')" />
        </div>
      </label>
      <label class="flex flex-col gap-1">
        Start frequency (Hz)
        <input v-frequency="{ below: chirp.endFreqHz }"
          type="text"
          min="1"
          v-model.number="chirp.startFreqHz"
          class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
          @change="emit('change')"
        />
      </label>
      <label class="flex flex-col gap-1">
        End frequency (Hz)
        <input v-frequency="{ above: chirp.startFreqHz }"
          type="text"
          v-model.number="chirp.endFreqHz"
          class="w-24 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
          @change="emit('change')"
        />
      </label>
      <label class="flex flex-col gap-1">
        Smoothing (octaves)
        <select
          v-model="chirp.smoothing"
          class="w-28 rounded border border-neutral-300 px-2 py-1 dark:border-neutral-700"
          @change="emit('change')"
        >
          <option v-for="s in SMOOTHING" :key="s.value" :value="s.value">{{ s.label }}</option>
        </select>
      </label>
    </div>
  </div>
</template>

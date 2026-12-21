<script setup lang="ts">
import ScopeToggleIcon from './ScopeToggleIcon.vue'
import { computed, ref, useTemplateRef, watch } from 'vue'
import type {
  DeviceRanges,
  DeviceStatus,
  FilterChainRequest,
  GeneratorChannelRequest,
  GeneratorKind,
  StoredGeneratorConfig,
} from '../api/client'
import { api } from '../api/client'
import { useLoadOhms } from '../composables/useLoadOhms'
import {
  LEVEL_MODES,
  activeLevel,
  levelInvalid,
  levelUnitsFor,
  setLevelUnit,
  setLevelValue,
  solvesGeneratorLevel,
  type LevelUnitOption,
} from '../measurements/levelMode'
import type { SweepLevelMode, SweepLevelUnit } from '../api/client'
import { useFilterChains } from '../filters/useFilterChains'
import { usePassthroughSettings } from '../generator/passthrough'
import {
  offsetStimulusLevels,
  stimulusLevelReading,
  useGeneratorStimulus,
  type GeneratorStimulusStore,
} from '../composables/useGeneratorStimulus'
import { canSnapToBin as canSnapToBinKind, snapToBinOnLoad } from '../measurements/snapToBin'
import { useStagedSampleRate } from '../composables/useStagedSampleRate'
import { generatorRateCeilingNotice } from '../generatorRateCeiling'
import ChannelPair from './ChannelPair.vue'
import GeneratorChannelPanel from './GeneratorChannelPanel.vue'
import CollapsibleSection from './CollapsibleSection.vue'

const props = withDefaults(
  defineProps<{
    ranges: DeviceRanges | null
    /**
     * Which analyzer is selected, read only to decide which lever the rate notice names: a split's
     * generator rate is a control in its own settings, and on a single analyzer the second device is
     * the thing that does not exist yet.
     */
    deviceKind?: string | null
    /**
     * The stimulus this measurement saved, staged on every (re)selection of it.
     *
     * <p>Passed in rather than read from <code>loadedParams</code> here, because the two screens
     * that render this panel keep it in different places: the FFT screen's is the applied type's
     * live config, and the oscilloscope's is its own stored
     * <code>OscilloscopeParameters.Generator</code> — <code>ApplyAsync</code> answers that kind
     * with the live session, which is the device's state rather than the measurement's. See
     * scope/generator.ts.</p>
     */
    restore?: StoredGeneratorConfig | null
    /**
     * Which screen's staged form this panel edits — the FFT screen's when nothing is passed.
     */
    stimulus?: GeneratorStimulusStore
    /**
     * The rate the screen beside this panel has staged, which is what decides whether the analyzer
     * could play what is composed here at all (see generatorRateCeiling.ts). Each screen has its
     * own; the FFT screen's shared one is the fallback.
     */
    stagedSampleRateHz?: number | null
    /**
     * Whether the amplifier Load belongs on this screen.
     *
     * <p><b>It is not a property of the generator</b>, which is why it can be taken away: it is the
     * figure the FFT screen's power tiles divide by, and that screen is the only one rendering this
     * panel that reads it, stores it
     * (<code>FftSpectrumParameters.LoadOhms</code>) or has a watt to report. The oscilloscope
     * measures volts and time; a Load row there is a control for a reading that does not exist on
     * that screen, and height on a rail whose standing problem is height.</p>
     *
     * <p>The eight sweep and response panels each carry their own Load field, so the shared figure
     * stays editable from every screen that uses it.</p>
     */
    showLoad?: boolean
    /**
     * The analysed band's upper edge, for the IMD reach note — see `imdReach`.
     *
     * <p>Passed down rather than read in the child for the reason `showLoad` is a prop: <b>only a
     * screen that actually analyses may pass it</b>. The FFT screen's band comes from its own
     * spectrum config; the oscilloscope has no band and measures no IMD, so it passes nothing and
     * the note is not shown there at all.</p>
     */
    measurementHiFreqHz?: number | null
    /**
     * Whether this screen's generator carries the filter chain editor's own chains.
     *
     * <p>A prop rather than the store read here, and off by default, because <b>a screen may only
     * pass it if it stores one</b>. A filtered stimulus the measurement does not record is a
     * measurement whose own settings cannot reproduce it, which is worse than one that is simply
     * not filtered. Two screens do: the FFT screen
     * (<code>FftSpectrumParameters.GeneratorFilter</code>) and the oscilloscope
     * (<code>OscilloscopeParameters.GeneratorFilter</code>), which gained one on 2026-11-26 so a
     * band-limited square can be played at it. Every other screen passes nothing.</p>
     *
     * <p>Here rather than at App.vue's three call sites for <code>buildRequest</code>, which is
     * the seam this panel's own remarks already name: Run, a live edit and the measurement-type
     * save all pass through it, and a chain added at two of the three would be a stimulus that
     * changed when it was saved.</p>
     */
    filtered?: boolean
    /**
     * Whether this screen owns a <b>pass-through</b>, i.e. whether its request carries the chain
     * between the ADC and the DAC and the low-latency choice.
     *
     * <p>Separate from <code>filtered</code>, which both screens set, because the two positions are
     * not offered on the same screens: the oscilloscope composes a stimulus chain and has no
     * pass-through — see <code>ALL_FILTER_GROUPS</code> and <code>GENERATOR_FILTER_GROUPS</code> —
     * so reading the shared store for one here would send the FFT screen's insert chain from the
     * scope's panel.</p>
     */
    passthrough?: boolean
    /**
     * Whether this screen offers the output-referred <b>Level mode</b> and its Set level button.
     *
     * <p>A prop and off by default for the reason <code>showLoad</code> and
     * <code>filtered</code> are: <b>only a screen that stores the mode may offer it</b>. The FFT
     * screen does (<code>FftSpectrumParameters.LevelMode</code>) and, since 2026-12-21, the
     * oscilloscope (<code>OscilloscopeParameters.LevelMode</code>), which has no analysed band and
     * so passes <code>levelBandHz</code>.</p>
     */
    levelModes?: boolean
    /**
     * The band Set level reads a non-tone stimulus's RMS over, or null for the session's own
     * measurement band. Only a screen with no band of its own passes one: the oscilloscope, whose
     * level is read over everything it captures, as its RMS reading is.
     */
    levelBandHz?: { loHz: number; hiHz: number } | null
    /**
     * Whether the session is acquiring, read only to disable Set level with its reason.
     *
     * <p>The probe refuses it server-side anyway, with the same sentence: taking the pipeline
     * options and the input range over would flush the record on screen. This is so the button
     * says so before it is pressed rather than after.</p>
     */
    acquiring?: boolean
  }>(),
  {
    stimulus: () => useGeneratorStimulus(),
    showLoad: true,
    filtered: false,
    passthrough: false,
    levelModes: false,
  },
)

// Shared with both channels' Metrics panels — one amplifier load, edited here instead of twice.
const { loadOhms: sharedLoadOhms } = useLoadOhms()

/**
 * The load a power target is reckoned into: the shared Load where this screen shows it, and the
 * stimulus store's own where it does not -- the oscilloscope, whose load feeds nothing but the
 * target, so it is drawn beside the target instead.
 */
const loadOhms = computed<number>({
  get: () => (props.showLoad ? sharedLoadOhms.value : props.stimulus.targetLoadOhms.value),
  set: (ohms) => {
    if (props.showLoad) sharedLoadOhms.value = ohms
    else props.stimulus.targetLoadOhms.value = ohms
  },
})

/** Whether the target's own Load box is drawn: a power target, on a screen without the shared one. */
const showsTargetLoad = computed(() => !props.showLoad && levelForm.value.mode === 'OutputPower')

// The filter editor's own chains, read only where this screen is the one that stores them.
const { generatorRequest: generatorFilterRequest, passthroughRequest: passthroughFilterRequest } =
  useFilterChains()
const { lowLatency: passthroughLowLatency } = usePassthroughSettings()

// Forwarded to App.vue, which pushes the edit live if a generator is already playing (see
// applyGeneratorLive) — otherwise a no-op, since the value is already staged in this component's
// own state either way.
const emit = defineEmits<{ change: [] }>()

const channelPanel = useTemplateRef<InstanceType<typeof GeneratorChannelPanel>>('channelPanel')

// The rate the settings panel beside this one currently has staged -- not what the device is
// streaming at (see useStagedSampleRate.ts). The prop wins where the screen has its own.
const { stagedSampleRateHz: fftStagedSampleRateHz } = useStagedSampleRate()
const stagedRateHz = computed(() => props.stagedSampleRateHz ?? fftStagedSampleRateHz.value)

/**
 * Non-null when the FFT screen is staged at a rate this analyzer captures at but cannot play --
 * 384 kHz on a QA403, where the DAC emits garbage with enough near-DC content to cycle the device's
 * own output protection relay (see generatorRateCeiling.ts). The panel's whole body is replaced by
 * it: a stimulus composed here could not be played, and the server refuses a voiced generator at
 * that rate with a 409 on Run rather than clamping it.
 *
 * The staged form is left *intact* behind the notice rather than cleared -- dropping back to
 * 192 kHz restores the tone, the level and the channel checkboxes exactly as they were, so a rate
 * tried out of curiosity does not cost the user their stimulus.
 */
const rateCeilingNotice = computed(() =>
  generatorRateCeilingNotice({
    stagedSampleRateHz: stagedRateHz.value,
    generatorRateOverrideHz: props.ranges?.generatorRateOverrideHz,
    generatorRatesHz: props.ranges?.outputSampleRatesHz,
    maxGeneratorRateHz: props.ranges?.maxGeneratorSampleRateHz,
    isSplit: props.deviceKind === 'Split',
  }),
)
const generatorUsable = computed(() => rateCeilingNotice.value === null)

// Left and right play the same stimulus — only whether each channel is on is separate. Staged
// from whichever measurement is currently selected, same as the shared stimulus form below;
// nothing here reaches the device until Run.
const leftEnabled = ref(true)
const rightEnabled = ref(false)
const snapToBin = ref(true)

/**
 * The channel pair is a component now, so an edit is noticed by watching rather than by an
 * `@change` on each box — the pair writes the models itself and has no event of its own to carry.
 *
 * <p>Declared here rather than beside the emit, because a watcher that names a ref has to come
 * after it: a `const` is in its temporal dead zone until its own line runs, and this project has
 * paid for that twice.</p>
 */
watch([leftEnabled, rightEnabled], () => emit('change'))
const { kind: stimulusKind } = props.stimulus

// Which kinds snap is `snapToBin.ts`'s to say, for both this and the watcher below — the rule
// used to be written out twice here, in two different spellings, and they disagreed.
const canSnapToBin = computed(() => canSnapToBinKind(stimulusKind.value))

// Switching to a snappable stimulus re-enables it by default (the common case wants it on);
// switching away disables it.
//
// Not when the change came from *loading* a measurement, though: applying a stored type also moves
// the kind, a tick after the watcher below has already restored the box from what that measurement
// saved, so without this guard arriving at a Multitone measurement from a Tones one would tick a
// box its own parameters say is off — and arriving at it from another Multitone one would not,
// which is a setting that depends on where you came from.
// The kind the child is about to sync to on behalf of a load, if any — matched by value rather
// than held as a bare flag, because a load whose kind is the one already selected moves nothing
// and would leave a flag set, swallowing the user's next real stimulus change instead.
let pendingLoadKind: GeneratorKind | null = null
watch(stimulusKind, (kind) => {
  const expected = pendingLoadKind
  pendingLoadKind = null
  if (kind === expected) return
  snapToBin.value = canSnapToBinKind(kind)
})

watch(
  () => props.restore,
  (stored) => {
    if (!stored) return
    leftEnabled.value = stored.left.enabled
    rightEnabled.value = stored.right.enabled
    // Judged against the loaded kind rather than stimulusKind, which the child syncs a tick later
    // — see snapToBin.ts for the two things that are easy to get wrong here, both of which this
    // line had: the multitone comb does snap, and `Off` is not a stimulus.
    snapToBin.value = snapToBinOnLoad(stored.snapToBin ?? true, stored.left.kind)
    // `Off` leaves the child's own default selected (GeneratorChannelPanel), so nothing is coming.
    pendingLoadKind = stored.left.kind === 'Off' ? null : stored.left.kind
  },
  { immediate: true },
)

/** Reads the currently staged form state for App.vue's Run handler — building this has no side effects of its own. */
function buildRequest(): {
  left: GeneratorChannelRequest
  right: GeneratorChannelRequest
  snapToBin: boolean
  passthroughFilter?: { left?: FilterChainRequest; right?: FilterChainRequest }
  passthroughLowLatency?: boolean
} | null {
  const shared = channelPanel.value?.currentConfig()
  if (!shared) return null
  // Both channels are forced silent at a capture-only rate, here rather than by clearing the
  // checkboxes: this is the one seam every generator write passes through (Run, a live edit, and
  // the measurement-type save all call it), so no path can reach the device with a voiced channel
  // the analyzer would be damaged playing. GeneratorChannelPanel stays mounted behind the notice
  // for exactly this reason -- unmounted, `shared` would be null, this would return null, and
  // App.vue would skip the generator call altogether rather than sending the silence.
  const voiced = generatorUsable.value
  const filter = props.filtered ? generatorFilterRequest() : null
  return {
    left: { ...shared, enabled: voiced && leftEnabled.value, filter: filter?.left },
    right: { ...shared, enabled: voiced && rightEnabled.value, filter: filter?.right },
    snapToBin: snapToBin.value,
    // Carried through this one seam rather than added at each call site, so Run, a live edit and
    // the type save cannot come to disagree about which chain is in the path. Always both patches
    // where the screen owns the position -- an absent field leaves the insert's chain alone, and
    // switching the last block off has to clear it.
    ...(props.passthrough
      ? {
          passthroughFilter: passthroughFilterRequest(),
          passthroughLowLatency: passthroughLowLatency.value,
        }
      : {}),
  }
}

// Called by App.vue after Run (or a live sample-rate change) comes back with re-snapped tone
// frequencies, so the form reflects what's actually playing instead of what was last typed. Takes
// the fresh status directly rather than reading it back off a prop — a prop would only update once
// Vue re-renders this component, which hasn't happened yet in the same tick as the caller's own
// `status.value = ...` assignment. Left and right play the same tones, so either channel's status
// reports the same snapped frequency — left is read here purely as the arbitrary pick.
function resyncTones(status: DeviceStatus) {
  channelPanel.value?.syncFromStatus(status.generatorLeft)
}

defineExpose({ buildRequest, resyncTones })

/*
 * ---- Level mode: the output-referred target, and the one press that solves it ----
 *
 * This screen has no runner, so the mode cannot be obeyed by a run the way the six sweep kinds obey
 * theirs: its generator is written live on every edit and RUN only starts acquisition. So **the
 * mode never changes what is played** -- it arms the button below, and the button writes the solved
 * levels into the boxes above. See StimulusLevelProbe server-side for the whole reasoning.
 */

const levelForm = computed(() => props.stimulus.levelMode)

const levelMode = computed<SweepLevelMode>({
  get: () => levelForm.value.mode,
  set: (mode) => {
    levelForm.value.mode = mode
    // The probe's last answer described the previous target, so it stops being true the moment the
    // mode changes -- shown stale it would read as a measurement taken at a level nobody asked for.
    clearProbeReading()
    emit('change')
  },
})

const levelValue = computed<number>({
  get: () => activeLevel(levelForm.value).value,
  set: (value) => {
    setLevelValue(levelForm.value, value)
    clearProbeReading()
    emit('change')
  },
})

const levelUnit = computed<SweepLevelUnit>({
  get: () => activeLevel(levelForm.value).unit,
  set: (unit) => {
    setLevelUnit(levelForm.value, unit)
    clearProbeReading()
    emit('change')
  },
})

const levelUnits = computed<readonly LevelUnitOption[]>(() => levelUnitsFor(levelForm.value.mode))

/** Whether the target is output-referred at all; the value, unit and button only exist then. */
const solvesLevel = computed(() => solvesGeneratorLevel(levelForm.value.mode))

/**
 * Which reading would answer for the staged stimulus, or null where it has none -- the client half
 * of `StimulusLevel.ReadingFor`. Named on screen because the two mean different things and a figure
 * in volts cannot say which it is.
 */
const stagedReading = computed(() =>
  stimulusLevelReading(props.stimulus.kind.value as GeneratorKind, props.stimulus.tones.length),
)

const readingLabel = computed(() =>
  stagedReading.value === 'Fundamental'
    ? "the tone's own level"
    : stagedReading.value === 'BandRms'
      ? 'the whole band’s RMS'
      : null,
)

/**
 * Which input the DUT's output is read on. Derived rather than a control: the channel that is
 * driving is the channel the DUT's output comes back on, which is the loopback bench and so the
 * usual one, and a fourth dropdown on a rail whose standing problem is height would be a control
 * nobody changes. Left when both play, since one target cannot name two different DUTs.
 */
const measuredChannel = computed<'Left' | 'Right'>(() => (leftEnabled.value ? 'Left' : 'Right'))

const settling = computed(() => props.stimulus.levelProbe.settling)
const probeError = ref<string | null>(null)

/**
 * A load typed beside the target. A figure that is not a positive number is put back rather than
 * stored: `levelInvalid` would refuse it anyway, and a box left showing it would be a load nothing
 * is using.
 */
function onTargetLoadChange(input: HTMLInputElement) {
  const ohms = Number(input.value)
  if (!Number.isFinite(ohms) || ohms <= 0) {
    // The binding has not changed, so nothing would re-render the box: put it back by hand.
    input.value = String(loadOhms.value)
    return
  }
  loadOhms.value = ohms
  clearProbeReading()
  emit('change')
}

function clearProbeReading() {
  const probe = props.stimulus.levelProbe
  probe.stimulusLevelDbv = null
  probe.measuredDbv = null
  probe.reading = null
  probeError.value = null
}

/** Why Set level cannot be pressed, or null. Shown on the button's own title as well as disabling it. */
const settleDisabledReason = computed<string | null>(() => {
  if (settling.value) return 'Setting the level…'
  if (props.acquiring) {
    return 'Stop the measurement first — setting the level plays its own stimulus and takes the input range over.'
  }
  return settleSetupReason.value
})

/**
 * The line under the button: every reason Set level is unavailable *except* a measurement running.
 *
 * <p>That one stays on the button's tooltip only. Printed in amber under the button it replaced the
 * last probe's result the moment RUN was pressed, so it read as RUN being refused -- reported
 * 2026-12-05 as "I get a message saying that I have to stop the measurement first" after a Set
 * level followed by RUN, when the run had started perfectly well. While a run goes on, the result
 * line is the thing worth reading: it is the level being played.</p>
 */
const settleNotice = computed<string | null>(() =>
  settling.value ? 'Setting the level…' : props.acquiring ? null : settleSetupReason.value,
)

/** The reasons that are about the stimulus and the form rather than about what the analyzer is doing. */
const settleSetupReason = computed<string | null>(() => {
  if (!generatorUsable.value) return rateCeilingNotice.value
  if (stagedReading.value === null) {
    return props.stimulus.kind.value === 'DcLevel'
      ? 'Both analyzer inputs are AC-coupled, so a DC level cannot be set from the DUT’s output.'
      : 'This stimulus has no output level to measure.'
  }
  if (!leftEnabled.value && !rightEnabled.value) return 'No channel is playing, so there is no level to set.'
  return levelInvalid(levelForm.value, loadOhms.value)
})

/**
 * Plays the staged stimulus, reads what the DUT puts out, and shifts every level box by the offset
 * the server settled on.
 *
 * <p>The offset is the whole contract, rather than a stimulus built server-side and mapped back
 * into this form field by field: a field missed in such a mapping is a silent default, which is a
 * fault this project has already paid for more than once.</p>
 */
async function settleLevel() {
  if (settleDisabledReason.value) return

  const staged = buildRequest()
  if (!staged) return

  props.stimulus.levelProbe.settling = true
  probeError.value = null
  try {
    const { value, unit } = activeLevel(levelForm.value)
    const result = await api.settleGeneratorLevel({
      left: staged.left,
      right: staged.right,
      snapToBin: staged.snapToBin,
      sampleRateHz: stagedRateHz.value ?? undefined,
      measuredChannel: measuredChannel.value,
      levelMode: levelForm.value.mode,
      levelValue: value,
      levelUnit: unit,
      loadOhms: loadOhms.value,
      ...(props.levelBandHz ? { bandLoHz: props.levelBandHz.loHz, bandHiHz: props.levelBandHz.hiHz } : {}),
    })

    offsetStimulusLevels(props.stimulus, result.offsetDb)

    const probe = props.stimulus.levelProbe
    probe.stimulusLevelDbv = result.stimulusLevelDbv
    probe.measuredDbv = result.measuredDbv
    probe.reading = result.reading

    // The levels really changed, so the measurement is dirty and -- where a generator is already
    // playing -- the device has to be told. Both ride on this one emit, as every other edit here does.
    emit('change')
  } catch (error) {
    probeError.value = error instanceof Error ? error.message : String(error)
  } finally {
    props.stimulus.levelProbe.settling = false
  }
}

/** What the probe settled on, for the line under the button. Null until it has run. */
const probeSummary = computed(() => {
  const probe = props.stimulus.levelProbe
  if (probe.stimulusLevelDbv === null) return null
  const settled = `Stimulus at ${probe.stimulusLevelDbv.toFixed(2)} dBV`
  // Null where the probe ran out of passes and the level it settled on was never actually measured:
  // said so rather than quoting the previous pass's figure, which would claim the DUT reached
  // something nobody verified.
  if (probe.measuredDbv === null) return `${settled} · not verified at this level`
  const reading = probe.reading === 'Fundamental' ? 'tone' : 'band RMS'
  return `${settled} · DUT read ${probe.measuredDbv.toFixed(2)} dBV (${reading})`
})
</script>

<template>
  <CollapsibleSection title="Generator" padding="p-4">
    <!-- A rate this analyzer cannot play takes the panel out of service: the title and its collapse
         control stay (so the rail's shape does not change under the user), and everything that would
         compose a stimulus is replaced by the reason. `v-show` and not `v-if` -- see buildRequest:
         the channel panel has to stay mounted to report the staged config it silences. -->
    <p
      v-if="rateCeilingNotice"
      class="text-sm text-amber-700 dark:text-amber-400"
    >
      {{ rateCeilingNotice }}
    </p>

    <div v-show="generatorUsable" class="contents">
      <!-- Which channel(s) play this stimulus once Run is pressed — the ADC always samples both.
           The same control as the Acquisition panel's "which are captured" and the display rail's
           "which are drawn", because all three ask one question about the same two channels. -->
      <div class="tb-field mb-3">
        <span class="tb-group">Play on</span>
        <ChannelPair v-model:left="leftEnabled" v-model:right="rightEnabled" group-label="Play on" />
      </div>

      <!-- Level mode: what the generator level is set *from*. Only where the screen stores it (see
           the levelModes prop), and above the Load row because a power target is what makes that
           row load-bearing rather than merely useful.

           Nothing here changes what is played. The mode arms "Set level", and that button writes
           the solved levels into the stimulus below -- so the boxes down there always show what is
           really going out, and the live generator path goes on carrying plain dBV. -->
      <div v-if="levelModes" class="mb-3 space-y-2 text-sm">
        <div class="tb-field">
          <label class="tb-group" for="gen-level-mode">Level mode</label>
          <select
            id="gen-level-mode"
            :value="levelMode"
            class="tb-input"
            title="Set the generator level directly, or solve it from the level the DUT puts out."
            @change="levelMode = ($event.target as HTMLSelectElement).value as SweepLevelMode"
          >
            <option v-for="mode in LEVEL_MODES" :key="mode.value" :value="mode.value">
              {{ mode.label }}
            </option>
          </select>
        </div>

        <!-- The target and its unit are one row: they are a single value, and a unit on a line of
             its own reads as a third setting. `tb-input` is `w-full`, so the select has to be given
             a basis of its own (`flex-1 min-w-0`) or it takes the whole line and wraps. The button
             then gets the row below it, this rail being 226 px wide. -->
        <div v-if="solvesLevel" class="space-y-2">
          <div class="flex items-center gap-2">
            <label class="tb-check-row shrink-0" for="gen-level-target">Target</label>
            <input
              id="gen-level-target"
              type="number"
              step="0.1"
              :value="levelValue"
              class="tb-input w-20 shrink-0"
              @change="levelValue = Number(($event.target as HTMLInputElement).value)"
            />
            <select
              :value="levelUnit"
              class="tb-input min-w-0 flex-1"
              aria-label="Target level unit"
              @change="levelUnit = ($event.target as HTMLSelectElement).value as SweepLevelUnit"
            >
              <option v-for="unit in levelUnits" :key="unit.value" :value="unit.value">
                {{ unit.label }}
              </option>
            </select>
          </div>
          <!-- The load a power target is reckoned into, where the screen has no shared Load row
               (the oscilloscope). Only under a power target, the one place it is read. -->
          <div v-if="showsTargetLoad" class="flex items-center gap-2">
            <label
              class="tb-check-row shrink-0"
              for="gen-level-load"
              title="The load the DUT drives, which turns the power target into a voltage. Saved with the measurement."
            >
              Load
            </label>
            <input
              id="gen-level-load"
              type="number"
              step="0.1"
              :value="loadOhms"
              class="tb-input w-20 shrink-0"
              @change="onTargetLoadChange($event.target as HTMLInputElement)"
            />
            <span class="text-neutral-600 dark:text-neutral-400">Ω</span>
          </div>
          <div class="flex">
            <button
              type="button"
              class="btn-chip ml-auto"
              :style="{ backgroundColor: 'var(--kind-blue-chip-bg)', color: 'var(--kind-blue-chip-fg)' }"
              :disabled="settleDisabledReason !== null"
              :title="settleDisabledReason ?? 'Play the stimulus, read what the DUT puts out, and correct the level until it reaches the target.'"
              @click="settleLevel"
            >
              {{ settling ? 'Setting…' : 'Set level' }}
            </button>
          </div>
        </div>

        <!-- Always rendered when the mode is output-referred, never inside a section a stimulus can
             hide: a refusal with nowhere to be seen is a button that looks as though it did nothing. -->
        <template v-if="solvesLevel">
          <p v-if="probeError" class="text-red-700 dark:text-red-400">{{ probeError }}</p>
          <p v-else-if="settleNotice" class="text-amber-700 dark:text-amber-400">
            {{ settleNotice }}
          </p>
          <p v-else-if="probeSummary" class="text-neutral-600 dark:text-neutral-400">{{ probeSummary }}</p>
          <p v-else-if="readingLabel" class="text-neutral-600 dark:text-neutral-400">
            Set level measures {{ readingLabel }} on the {{ measuredChannel.toLowerCase() }} input.
          </p>
        </template>
      </div>

      <div v-if="showLoad" class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <!-- `change` like every other field here: the load reaches no device, but the emit is
             also what marks the open measurement dirty (App.vue's applyGeneratorLive), and
             without it an edited load left the Save button hidden with autosave off and was
             then lost on the next measurement switch. Joost, 2026-10-16. -->
        <label class="tb-check-row" title="Amplifier load, used for both channels' power figures. Saved with the measurement.">
          Load
          <input
            type="number"
            min="0.1"
            step="0.1"
            v-model.number="loadOhms"
            class="w-16 rounded border border-neutral-300 px-1 py-0.5 dark:border-neutral-700"
            @change="emit('change')"
          />
          Ω
        </label>
      </div>

      <GeneratorChannelPanel
        ref="channelPanel"
        :load-state="restore?.left"
        :stimulus="props.stimulus"
        :measurement-hi-freq-hz="props.measurementHiFreqHz ?? undefined"
        @change="emit('change')"
      />

      <div class="mt-4 flex items-center gap-4">
        <!--
          A tone that doesn't land exactly on an FFT bin leaks across its neighbours whatever window is
          used. Snapping moves it to the nearest coherent bin — which depends on the FFT size, so the
          effective frequency changes when the analyzer is reconfigured. The frequency field above
          always shows what was typed; the label beneath it shows what's really playing once Run
          confirms it.
        -->
        <!-- A lit toggle rather than a checkbox (Joost, 2026-11-20), the way the display rail's own
             toggles read: lit is the accent and unlit the recessed track, so the state does not rest
             on colour alone and survives a monochrome screenshot. **It keeps its name beside the
             figure** (Joost, 2026-11-21), unlike that rail: there the figures bought height on a
             column of six, where this is one toggle alone on a row with the width to spare, and a
             reader scanning the generator panel has no second button to tell it from. The longer
             sentence stays on the title; the visible text is the accessible name, so there is no
             aria-label to disagree with it. -->
        <button
          type="button"
          class="flex h-[34px] items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition disabled:cursor-not-allowed disabled:opacity-40"
          :class="snapToBin && canSnapToBin ? 'btn-action' : 'btn-toggle-off'"
          :disabled="!canSnapToBin"
          :aria-pressed="snapToBin"
          :title="canSnapToBin
            ? 'Snap to bin — move each tone to the nearest coherent FFT bin, so it lands on exactly one bin with no leakage.'
            : 'Snap to bin — only applies to sine tones and the multitone comb. Noise and the chirp have no single frequency; a square or triangle has one, but it is quantised to a whole sample period instead (shown under the frequency box).'"
          @click="snapToBin = !snapToBin; emit('change')"
        >
          <ScopeToggleIcon name="snapToBin" />
          Snap to bin
        </button>
      </div>
    </div>
  </CollapsibleSection>
</template>

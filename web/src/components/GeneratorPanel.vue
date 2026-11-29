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
import { useLoadOhms } from '../composables/useLoadOhms'
import { useFilterChains } from '../filters/useFilterChains'
import { usePassthroughSettings } from '../generator/passthrough'
import { useGeneratorStimulus, type GeneratorStimulusStore } from '../composables/useGeneratorStimulus'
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
  }>(),
  { stimulus: () => useGeneratorStimulus(), showLoad: true, filtered: false, passthrough: false },
)

// Shared with both channels' Metrics panels — one amplifier load, edited here instead of twice.
const { loadOhms } = useLoadOhms()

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

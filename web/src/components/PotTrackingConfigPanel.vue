<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import type { PotTrackingParameters, PotTrackingReferenceMode, PotTrackingStartRequest, PotTrackingStoredReference } from '../api/client'
import { useProjects } from '../composables/useProjects'
import CollapsibleSection from './CollapsibleSection.vue'
import SegmentedToggle from './SegmentedToggle.vue'
import { vFrequency } from '../directives/frequency'
import { formatPotErrorDb } from '../potTracking/readings'

/**
 * A potentiometer-tracking run's settings, staged here and sent on Run: the tone, its level, how
 * long a record is, and what the attenuation is measured down from.
 *
 * <p><b>The tolerance is not here</b>: it is a judgement of the curve, so it sits with the display
 * settings and re-judges a run already on screen (see potTracking/display.ts). The run is handed it
 * all the same, so a saved result says what it was judged against.</p>
 */
const props = defineProps<{
  running: boolean
  /** The tolerance the display is set to, carried on the run so a saved result records it. */
  toleranceDb: number
  toleranceDownToDb: number
  /** The widest output range in dBV, the generator's ceiling on this bench. */
  outputRangesDbv?: readonly number[] | null
}>()

const emit = defineEmits<{
  run: [request: PotTrackingStartRequest]
  captureReference: [request: PotTrackingStartRequest]
}>()

const { types, currentTypeId, markDirty } = useProjects()
const currentType = computed(() => types.value.find((t) => t.id === currentTypeId.value) ?? null)

/** 48 kHz: the tone is one bin wherever it is, and a lower rate is a shorter record for the same resolution. */
const SAMPLE_RATE_HZ = 48000

/** The record lengths offered, by how fast a hand can turn the pot against how deep the floor sits. */
const RECORD_LENGTHS = [
  { value: 4096, label: 'Fast', title: '4096 points: about ten points a second, for turning briskly. The floor sits 3 dB higher than at Normal.' },
  { value: 8192, label: 'Normal', title: '8192 points: about five points a second, and the default.' },
  { value: 16384, label: 'Deep', title: '16384 points: about three points a second, turned slowly, with the floor 3 dB lower — the trace reaches a little further down.' },
] as const

const REFERENCE_MODES: { value: PotTrackingReferenceMode; label: string; title: string }[] = [
  {
    value: 'AtStart',
    label: 'At Run',
    title: 'Both channels’ levels when Run is pressed are 0 dB. Turn the pot to full volume first: whatever the amplifier and the analyzer add to a left/right difference is then taken out of every point.',
  },
  {
    value: 'Stored',
    label: 'Stored',
    title: 'A reference captured earlier — normally with the pot bypassed — and kept with this measurement. A run can then start with the pot anywhere.',
  },
  {
    value: 'None',
    label: 'None',
    title: 'No reference: both channels against the generator level. The amplifier’s and the analyzer’s own mismatch is then part of the error.',
  },
]

const form = reactive({
  frequencyHz: 1000,
  levelValue: -20,
  levelUnit: 'Dbv' as 'Dbv' | 'Volt' | 'MilliVolt',
  fftSize: 8192,
  referenceMode: 'AtStart' as PotTrackingReferenceMode,
  storedReference: null as PotTrackingStoredReference | null,
  floorMarginDb: 30,
  binWidthDb: 0.5,
})

let restoring = false

function applyStoredParams(paramsJson: string) {
  let stored: Partial<PotTrackingParameters>
  try {
    stored = JSON.parse(paramsJson) as Partial<PotTrackingParameters>
  } catch {
    return
  }

  restoring = true
  if (typeof stored.frequencyHz === 'number') form.frequencyHz = stored.frequencyHz
  if (typeof stored.levelValue === 'number') form.levelValue = stored.levelValue
  if (stored.levelUnit === 'Dbv' || stored.levelUnit === 'Volt' || stored.levelUnit === 'MilliVolt') form.levelUnit = stored.levelUnit
  if (typeof stored.fftSize === 'number') form.fftSize = stored.fftSize
  if (stored.referenceMode === 'AtStart' || stored.referenceMode === 'Stored' || stored.referenceMode === 'None') form.referenceMode = stored.referenceMode
  form.storedReference =
    typeof stored.storedReferenceLeftGainDb === 'number' && typeof stored.storedReferenceRightGainDb === 'number'
      ? { leftGainDb: stored.storedReferenceLeftGainDb, rightGainDb: stored.storedReferenceRightGainDb }
      : null
  if (typeof stored.floorMarginDb === 'number') form.floorMarginDb = stored.floorMarginDb
  if (typeof stored.binWidthDb === 'number') form.binWidthDb = stored.binWidthDb
  void nextTick(() => {
    restoring = false
  })
}

watch(
  () => currentType.value?.paramsJson,
  (paramsJson) => {
    if (paramsJson) applyStoredParams(paramsJson)
  },
  { immediate: true },
)

watch(
  form,
  () => {
    if (!restoring) markDirty()
  },
  { deep: true },
)

const levelDbv = computed(() => {
  switch (form.levelUnit) {
    case 'Volt':
      return 20 * Math.log10(form.levelValue)
    case 'MilliVolt':
      return 20 * Math.log10(form.levelValue / 1000)
    default:
      return form.levelValue
  }
})

const recordSeconds = computed(() => form.fftSize / SAMPLE_RATE_HZ)

const invalid = computed(() => {
  if (!(form.frequencyHz >= 20 && form.frequencyHz <= 20000)) return 'The tone must be between 20 Hz and 20 kHz.'
  if (!Number.isFinite(levelDbv.value)) return 'The level must be a positive voltage.'
  if (levelDbv.value < -60) return 'The generator level must be at least −60 dBV: every dB below that is a dB of depth lost to the floor.'
  const ceiling = props.outputRangesDbv?.length ? Math.max(...props.outputRangesDbv) : null
  if (ceiling !== null && levelDbv.value > ceiling + 0.01) return `The generator level is above the ${ceiling} dBV this bench can play.`
  if (!(form.floorMarginDb >= 6 && form.floorMarginDb <= 60)) return 'The floor margin must be between 6 and 60 dB.'
  if (!(form.binWidthDb >= 0.1 && form.binWidthDb <= 5)) return 'The bin width must be between 0.1 and 5 dB.'
  if (form.referenceMode === 'Stored' && !form.storedReference)
    return 'Reference mode Stored needs a stored reference: press Capture reference first, with the pot bypassed or at full volume.'
  return null
})

/** True while a Capture reference is on its way back. */
const capturing = ref(false)

function request(): PotTrackingStartRequest {
  return {
    frequencyHz: form.frequencyHz,
    levelValue: form.levelValue,
    levelUnit: form.levelUnit,
    fftSize: form.fftSize,
    sampleRateHz: SAMPLE_RATE_HZ,
    referenceMode: form.referenceMode,
    storedReferenceLeftGainDb: form.storedReference?.leftGainDb ?? null,
    storedReferenceRightGainDb: form.storedReference?.rightGainDb ?? null,
    floorMarginDb: form.floorMarginDb,
    binWidthDb: form.binWidthDb,
    toleranceDb: props.toleranceDb,
    toleranceDownToDb: props.toleranceDownToDb,
  }
}

function run() {
  if (invalid.value) return
  emit('run', request())
}

/** Asks for a reference; App.vue runs it and hands the answer back through `setStoredReference`. */
function captureReference() {
  if (capturing.value) return
  capturing.value = true
  emit('captureReference', { ...request(), referenceMode: 'AtStart', storedReferenceLeftGainDb: null, storedReferenceRightGainDb: null })
}

/** The reference a capture came back with, or null when it failed. Selects Stored, which is what it was captured for. */
function setStoredReference(reference: PotTrackingStoredReference | null) {
  capturing.value = false
  if (!reference) return
  form.storedReference = reference
  form.referenceMode = 'Stored'
}

/**
 * The form as `params_json`. Every field the server's PotTrackingParameters declares is written,
 * the tolerance included: the server binds constructor parameters and treats a missing one as an
 * error. App.vue merges the display fields over it.
 */
function buildParamsJson(): string {
  return JSON.stringify({
    frequencyHz: form.frequencyHz,
    levelValue: form.levelValue,
    levelUnit: form.levelUnit,
    fftSize: form.fftSize,
    sampleRateHz: SAMPLE_RATE_HZ,
    referenceMode: form.referenceMode,
    storedReferenceLeftGainDb: form.storedReference?.leftGainDb ?? null,
    storedReferenceRightGainDb: form.storedReference?.rightGainDb ?? null,
    floorMarginDb: form.floorMarginDb,
    binWidthDb: form.binWidthDb,
    toleranceDb: props.toleranceDb,
    toleranceDownToDb: props.toleranceDownToDb,
  })
}

defineExpose({ run, invalid, buildParamsJson, setStoredReference })
</script>

<template>
  <CollapsibleSection
    title="Tracking"
    icon="sine"
    tone="orange"
    hint="One tone on both outputs, both inputs read at the tone's own bin while you turn the pot. Run, then turn the pot slowly down to its end stop and back; Stop when the curve is drawn."
  >
    <div class="grid grid-cols-[2fr_1fr] items-end gap-2.5">
      <label class="tb-field" title="The tone played on both outputs. 1 kHz is where a volume control is normally judged.">
        Tone (Hz)
        <input v-frequency v-model.number="form.frequencyHz" type="text" :disabled="running" class="tb-input" />
      </label>
      <span></span>
    </div>

    <div class="grid grid-cols-[2fr_1fr] items-end gap-2.5">
      <label class="tb-field" title="The generator level, the same on both outputs. Louder reaches further down before the floor stops the trace.">
        Level
        <input v-model.number="form.levelValue" type="number" step="any" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-field">
        Unit
        <select v-model="form.levelUnit" :disabled="running" class="tb-input">
          <option value="Dbv">dBV</option>
          <option value="Volt">V</option>
          <option value="MilliVolt">mV</option>
        </select>
      </label>
    </div>

    <div class="tb-field" title="How long each record is: every record is one point on the curve.">
      Speed
      <SegmentedToggle
        v-model="form.fftSize"
        group-label="Record length"
        :options="RECORD_LENGTHS.map((r) => ({ value: r.value, label: r.label, title: r.title, disabled: running }))"
      />
    </div>

    <p v-if="invalid" class="text-xs text-red-600 dark:text-red-400">{{ invalid }}</p>

    <template #footer>
      <p class="leading-snug">
        Analysis: 48 kHz · {{ form.fftSize }} points · a point every {{ (recordSeconds * 1000).toFixed(0) }} ms or so
      </p>
    </template>
  </CollapsibleSection>

  <CollapsibleSection
    title="Reference"
    icon="target"
    tone="indigo"
    hint="What 0 dB is on both channels, so the amplifier's and the analyzer's own left/right difference is not read as the pot's."
  >
    <div class="tb-field">
      Measured from
      <SegmentedToggle
        v-model="form.referenceMode"
        group-label="Reference"
        :options="REFERENCE_MODES.map((m) => ({ ...m, disabled: running }))"
      />
    </div>

    <div class="flex flex-wrap items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300">
      <button
        type="button"
        class="btn-panel-accent w-auto px-3"
        :disabled="running || capturing"
        title="Measures both channels with the pot bypassed or at full volume and keeps the result with this measurement. Takes a second or two."
        @click="captureReference"
      >
        {{ capturing ? 'Capturing…' : 'Capture reference' }}
      </button>
      <span v-if="form.storedReference" data-pot-stored-reference>
        Stored: L {{ formatPotErrorDb(form.storedReference.leftGainDb) }}, R {{ formatPotErrorDb(form.storedReference.rightGainDb) }}
        re the generator
      </span>
      <span v-else class="text-neutral-400 dark:text-neutral-500">None stored yet.</span>
    </div>

    <div class="grid grid-cols-2 gap-2.5">
      <label
        class="tb-field"
        title="How far above its floor each channel must be for a record to count. Nearer the floor the difference of two levels is noise that looks like tracking error: at 30 dB it is about 0.2 dB."
      >
        Floor margin (dB)
        <input v-model.number="form.floorMarginDb" type="number" step="any" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-field" title="How finely the attenuation axis is divided. Every record in a bin is averaged into one point; the band shows their spread.">
        Bin width (dB)
        <input v-model.number="form.binWidthDb" type="number" step="0.1" :disabled="running" class="tb-input" />
      </label>
    </div>
  </CollapsibleSection>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, watch } from 'vue'
import type { InputNoiseParameters, InputNoiseStartRequest } from '../api/client'
import { useProjects } from '../composables/useProjects'
import { estimateAdaptiveDurationSeconds, logPerOctave } from '../sweep/points'
import CollapsibleSection from './CollapsibleSection.vue'
import RailItemPortal from './RailItemPortal.vue'
import { vFrequency } from '../directives/frequency'

/**
 * An input-noise run's settings, staged here and sent on Run, in two sections: <b>Gain</b>, the
 * stepped sine the noise is referred through, and <b>Noise</b>, the averaged capture with the
 * input shorted and what its figures are quoted over. One form (one `reactive`) for both, mounted
 * in the Gain item with the Noise section carried to its own item by `RailItemPortal`.
 *
 * <p><b>Generator voltage only</b>: a phono stage is specified at its input, and an output target
 * would have a probe hunting a level 40 dB up a RIAA slope. 48 kHz, every figure being inside the
 * audio band and the noise record then as long as possible for its resolution.</p>
 */
const props = defineProps<{
  running: boolean
  outputRangesDbv?: readonly number[] | null
}>()

const emit = defineEmits<{
  run: [request: InputNoiseStartRequest]
}>()

const { types, currentTypeId, markDirty } = useProjects()
const currentType = computed(() => types.value.find((t) => t.id === currentTypeId.value) ?? null)

const SAMPLE_RATE_HZ = 48000
const NOISE_RECORDS = [16384, 32768, 65536, 131072, 262144] as const

const form = reactive({
  startFreqHz: 20,
  endFreqHz: 20000,
  stepsPerOctave: 3,
  levelValue: -46,
  levelUnit: 'Dbv' as 'Dbv' | 'Volt' | 'MilliVolt',
  measureLeft: true,
  measureRight: true,
  averageCount: 1,
  noiseFftSize: 65536,
  noiseAverageCount: 32,
  bandLowHz: 20,
  bandHighHz: 20000,
  excludeMains: false,
  nominalInputMv: 5,
  measureAnalyzerFloor: false,
})

let restoring = false

function applyStoredParams(paramsJson: string) {
  let stored: Partial<InputNoiseParameters>
  try {
    stored = JSON.parse(paramsJson) as Partial<InputNoiseParameters>
  } catch {
    return
  }

  restoring = true
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
  if (num(stored.startFreqHz)) form.startFreqHz = stored.startFreqHz
  if (num(stored.endFreqHz)) form.endFreqHz = stored.endFreqHz
  if (num(stored.stepsPerOctave)) form.stepsPerOctave = stored.stepsPerOctave
  if (num(stored.levelValue)) form.levelValue = stored.levelValue
  if (stored.levelUnit === 'Dbv' || stored.levelUnit === 'Volt' || stored.levelUnit === 'MilliVolt') form.levelUnit = stored.levelUnit
  if (typeof stored.measureLeft === 'boolean') form.measureLeft = stored.measureLeft
  if (typeof stored.measureRight === 'boolean') form.measureRight = stored.measureRight
  if (num(stored.averageCount)) form.averageCount = stored.averageCount
  if (num(stored.noiseFftSize)) form.noiseFftSize = stored.noiseFftSize
  if (num(stored.noiseAverageCount)) form.noiseAverageCount = stored.noiseAverageCount
  if (num(stored.bandLowHz)) form.bandLowHz = stored.bandLowHz
  if (num(stored.bandHighHz)) form.bandHighHz = stored.bandHighHz
  if (typeof stored.excludeMains === 'boolean') form.excludeMains = stored.excludeMains
  if (num(stored.nominalInputMv)) form.nominalInputMv = stored.nominalInputMv
  if (typeof stored.measureAnalyzerFloor === 'boolean') form.measureAnalyzerFloor = stored.measureAnalyzerFloor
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

/** The top of the gain pass: the end asked for, or as near Nyquist as a tone is read (SteppedResponseRequest's 0.95). */
const gainTopHz = computed(() => Math.min(form.endFreqHz, 0.95 * SAMPLE_RATE_HZ / 2))

const frequencies = computed(() =>
  form.startFreqHz > 0 && form.endFreqHz > form.startFreqHz && form.stepsPerOctave >= 1
    ? logPerOctave(form.startFreqHz, gainTopHz.value, form.stepsPerOctave)
    : [],
)

const invalid = computed(() => {
  if (!(form.startFreqHz > 0) || !(form.endFreqHz > form.startFreqHz)) return 'The gain pass must run upwards from above 0 Hz.'
  if (!(form.stepsPerOctave >= 1 && form.stepsPerOctave <= 48 && Number.isInteger(form.stepsPerOctave))) return 'Steps per octave must be a whole number from 1 to 48.'
  if (!form.measureLeft && !form.measureRight) return 'Measure at least one input.'
  if (!Number.isFinite(levelDbv.value)) return 'The generator level must be a positive voltage.'
  const ceiling = props.outputRangesDbv?.length ? Math.max(...props.outputRangesDbv) : null
  if (ceiling !== null && levelDbv.value > ceiling + 0.01) return `The generator level is above the ${ceiling} dBV this bench can play.`
  if (!(form.averageCount >= 1 && form.averageCount <= 64 && Number.isInteger(form.averageCount))) return 'Averages per point must be a whole number from 1 to 64.'
  if (!(form.noiseAverageCount >= 1 && form.noiseAverageCount <= 256 && Number.isInteger(form.noiseAverageCount)))
    return 'Noise averages must be a whole number from 1 to 256.'
  if (!(form.bandLowHz > 0) || !(form.bandHighHz > form.bandLowHz)) return 'The noise band must run upwards from above 0 Hz.'
  if (form.bandLowHz < form.startFreqHz || form.bandHighHz > gainTopHz.value + 1e-6)
    return `The noise band must lie inside the gain pass (${form.startFreqHz} Hz – ${Math.round(gainTopHz.value)} Hz): an input-referred figure divides by the gain at every frequency it covers.`
  if (!(form.nominalInputMv > 0)) return 'The nominal input must be a positive voltage.'
  return null
})

const gainSeconds = computed(() =>
  estimateAdaptiveDurationSeconds(frequencies.value, SAMPLE_RATE_HZ, form.averageCount, 0.5, 0.1, { recordsBeforeAverages: 1, analysisTicks: 2 }),
)

const noiseSeconds = computed(() => ((1 + (form.noiseAverageCount - 1) * 0.5) * form.noiseFftSize) / SAMPLE_RATE_HZ)

function seconds(s: number): string {
  return s < 90 ? `${Math.round(s)} s` : `${(s / 60).toFixed(1)} min`
}

function request(): InputNoiseStartRequest {
  return {
    startFreqHz: form.startFreqHz,
    endFreqHz: form.endFreqHz,
    stepsPerOctave: form.stepsPerOctave,
    levelValue: form.levelValue,
    levelUnit: form.levelUnit,
    measureLeft: form.measureLeft,
    measureRight: form.measureRight,
    fftSize: 32768,
    averageCount: form.averageCount,
    sampleRateHz: SAMPLE_RATE_HZ,
    adaptiveResolution: true,
    noiseFftSize: form.noiseFftSize,
    noiseAverageCount: form.noiseAverageCount,
    bandLowHz: form.bandLowHz,
    bandHighHz: form.bandHighHz,
    excludeMains: form.excludeMains,
    nominalInputMv: form.nominalInputMv,
    measureAnalyzerFloor: form.measureAnalyzerFloor,
  }
}

function run() {
  if (invalid.value) return
  emit('run', request())
}

/** The form as `params_json`: every field the server's InputNoiseParameters declares. App.vue merges the display fields over it. */
function buildParamsJson(): string {
  return JSON.stringify(request())
}

defineExpose({ run, invalid, buildParamsJson })
</script>

<template>
  <CollapsibleSection
    title="Gain"
    icon="sine"
    tone="violet"
    hint="A stepped sine at the generator level below, read on each input: the gain the noise is then divided by. Drive the stage at its rated input — 5 mV is a moving-magnet cartridge at 1 kHz, 0.5 mV a moving coil."
  >
    <div class="grid grid-cols-2 gap-2.5">
      <label class="tb-field" title="Lowest frequency measured.">
        Start (Hz)
        <input v-frequency="{ below: form.endFreqHz }" v-model.number="form.startFreqHz" type="text" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-field" title="Highest frequency measured; above 95 % of Nyquist is dropped.">
        End (Hz)
        <input v-frequency="{ above: form.startFreqHz }" v-model.number="form.endFreqHz" type="text" :disabled="running" class="tb-input" />
      </label>
    </div>
    <div class="grid grid-cols-2 gap-2.5">
      <label class="tb-field" title="Points per octave. The gain is interpolated between them in log frequency.">
        Steps per octave
        <input v-model.number="form.stepsPerOctave" type="number" step="1" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-field" title="Records averaged at each point.">
        Averages per point
        <input v-model.number="form.averageCount" type="number" step="1" :disabled="running" class="tb-input" />
      </label>
    </div>
    <div class="grid grid-cols-[2fr_1fr] items-end gap-2.5">
      <label class="tb-field" title="The generator level the gain is measured at.">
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
    <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-700 dark:text-neutral-300">
      <label class="inline-flex items-center gap-1.5" title="The left output drives the DUT's left input; its output comes back on the left input.">
        <input v-model="form.measureLeft" type="checkbox" :disabled="running" /> Left
      </label>
      <label class="inline-flex items-center gap-1.5"><input v-model="form.measureRight" type="checkbox" :disabled="running" /> Right</label>
    </div>
    <p v-if="invalid" class="text-xs text-red-600 dark:text-red-400" data-input-noise-invalid>{{ invalid }}</p>
    <template #footer>
      <p class="leading-snug">Analysis: 48 kHz · {{ frequencies.length }} points, about {{ seconds(gainSeconds) }}</p>
    </template>
  </CollapsibleSection>

  <RailItemPortal item="noise">
    <CollapsibleSection
      title="Noise"
      icon="rangeY"
      tone="green"
      hint="With the DUT's input shorted, one long averaged capture of its output, divided by the gain bin by bin. The integrated figures are over the band below, flat and A-weighted; the S/N is against the nominal input, through the 1 kHz gain, the way a phono stage is quoted."
    >
      <div class="grid grid-cols-2 gap-2.5">
        <label class="tb-field" title="The noise record. Longer is a finer bin, so a hum line takes less of the band with it.">
          Record (points)
          <select v-model.number="form.noiseFftSize" :disabled="running" class="tb-input">
            <option v-for="n in NOISE_RECORDS" :key="n" :value="n">{{ n }}</option>
          </select>
        </label>
        <label class="tb-field" title="Records averaged, at half-record hops: the density's scatter falls as their square root.">
          Averages
          <input v-model.number="form.noiseAverageCount" type="number" step="1" :disabled="running" class="tb-input" />
        </label>
      </div>
      <div class="grid grid-cols-2 gap-2.5">
        <label class="tb-field" title="The bottom of the band the figures integrate over. Inside the gain pass.">
          Band from (Hz)
          <input v-frequency="{ below: form.bandHighHz, belowName: 'the upper band edge' }" v-model.number="form.bandLowHz" type="text" :disabled="running" class="tb-input" />
        </label>
        <label class="tb-field" title="The top of the band.">
          Band to (Hz)
          <input v-frequency="{ above: form.bandLowHz, aboveName: 'the lower band edge' }" v-model.number="form.bandHighHz" type="text" :disabled="running" class="tb-input" />
        </label>
      </div>
      <label class="tb-field" title="The input level the signal-to-noise ratio is quoted against: 5 mV for moving magnet, 0.5 mV for moving coil.">
        Nominal input (mV)
        <input v-model.number="form.nominalInputMv" type="number" step="any" :disabled="running" class="tb-input" />
      </label>
      <label class="tb-check-row" title="Leaves the mains lines out of the integrals, putting back the noise under them from their own column. The density curve keeps its lines.">
        <input v-model="form.excludeMains" type="checkbox" :disabled="running" class="tb-check" /> Exclude mains hum
      </label>
      <label class="tb-check-row" title="After the noise, the run waits again for the analyzer's own inputs to be shorted and captures its floor at the same range: a column within 6 dB of it is the analyzer as much as the DUT.">
        <input v-model="form.measureAnalyzerFloor" type="checkbox" :disabled="running" class="tb-check" /> Measure the analyzer floor too
      </label>
      <template #footer>
        <p class="leading-snug">Noise: {{ seconds(noiseSeconds) }}{{ form.measureAnalyzerFloor ? ', twice' : '' }}</p>
      </template>
    </CollapsibleSection>
  </RailItemPortal>
</template>

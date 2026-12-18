<script setup lang="ts">
/**
 * What the impulse response on screen was measured with — reference, gate, the resolution the gate
 * leaves, records and generator — the Measurement tab of that screen's results drawer
 * (layout/impulseRailItems.ts). Read off the runner's status, not the settings form: after a settings
 * change the form no longer describes the data on screen. Moved out of ImpulseResponseDisplayPanel
 * with the icon-rail port (2026-12-09), the panel now being three rail items.
 *
 * <p>Five equal cards (Joost's design of 2026-12-14, "Impulse response · Measurement + Acoustics
 * tabs"): an icon in the colour of the rail item that sets the fact, the value in mono with its unit
 * in grey, a tiny figure where one says more than the number — the gate around the peak, the
 * resolved band, the records — and a line on what it means. The DUT delay, which exists only for a
 * measured reference, is the Reference card's line then rather than a sixth card.</p>
 */
import { computed } from 'vue'
import { useImpulseResponse } from '../composables/useImpulseResponse'
import { gateFigure, resolvedFigure } from '../measurements/acousticsPlots'
import { impulseReferenceLabel } from '../measurements/impulseReadings'
import { impulsePolarity, polarityLabel, polarityMeaning } from '../measurements/polarity'
import CollapsibleSection from './CollapsibleSection.vue'

const { status, gateResolutionHz, running, impulse } = useImpulseResponse()

/** The DUT's polarity, off the impulse on screen (measurements/polarity.ts); null with none. */
const polarity = computed(() => impulsePolarity(impulse.value))
const polarityTone = computed(() =>
  polarity.value?.verdict === 'normal' ? 'green' : polarity.value?.verdict === 'inverted' ? 'red' : 'slate',
)

// Shared with the report's impulse chapter, which prints this same block (measurements/impulseReadings.ts).
const referenceLabel = computed(() => {
  const s = status.value
  if (!s) return null
  const label = impulseReferenceLabel(s.referenceMode, s.referenceCalibrationName)
  // "the generated sweep" reads as a sentence fragment; on a card it is a name.
  return label.replace(/^the /, '').replace(/^./, (c) => c.toUpperCase())
})

const referenceMeaning = computed(() => {
  const s = status.value
  if (!s) return ''
  if (s.latencySamples !== null && Number.isFinite(s.latencySamples) && s.sampleRateHz > 0) {
    const ms = (s.latencySamples / s.sampleRateHz) * 1000
    return `Measured, so the analyzer’s own path cancels. DUT delay ${s.latencySamples.toFixed(1)} samples (${ms.toFixed(3)} ms), removed.`
  }
  if (s.referenceMode === 'StoredLoopback') return 'A stored loopback divided out: the analyzer’s path as it was when that was captured.'
  if (s.referenceMode === 'RightChannel') return 'Measured, so the analyzer’s own path cancels.'
  return 'Divided out: the result includes the analyzer’s own converters and filters.'
})

const gate = computed(() => (status.value ? gateFigure(status.value.gatePreMs, status.value.gatePostMs) : null))
const resolvedAt = computed(() => (status.value ? resolvedFigure(gateResolutionHz.value, status.value.sampleRateHz) : null))

const recordsFraction = computed(() => {
  const s = status.value
  return s && s.averageCount > 0 ? Math.min(1, s.averagesTaken / s.averageCount) : 0
})
const recordsMeaning = computed(() => {
  const s = status.value
  if (!s) return ''
  if (running.value) return `Averaging · ${s.phase}…`
  if (s.averageCount <= 1) return s.averagesTaken >= 1 ? 'One record, not averaged' : 'Nothing recorded'
  if (s.averagesTaken >= s.averageCount) return 'Averaged · complete'
  return 'Averaged · stopped early'
})

/** Each card's accent: the tone of the rail item that sets it (layout/impulseRailItems.ts). */
const accent = (tone: string) => ({ boxShadow: `inset 3px 0 0 var(--kind-${tone}-chip-fg)` })
const tile = (tone: string) => ({ backgroundColor: `var(--kind-${tone}-chip-bg)`, color: `var(--kind-${tone}-chip-fg)` })
</script>

<template>
  <CollapsibleSection title="Measurement">
    <div class="@container flex flex-col gap-2">
      <p v-if="!status" class="text-[12px] text-neutral-500 dark:text-neutral-400">Nothing measured yet.</p>
      <template v-else>
        <p v-if="status.error" class="text-[12px] text-red-600 dark:text-red-400">{{ status.error }}</p>
        <!-- Read off the status, not the config form: this describes the data on screen, which after a
             settings change is not what the panel currently holds. -->
        <div class="grid grid-cols-1 gap-2.5 @md:grid-cols-2 @3xl:grid-cols-6" data-measurement-cards>
          <div class="flex min-w-0 flex-col gap-1.5 rounded-[10px] border border-neutral-200 px-3 py-2.5 dark:border-neutral-800" :style="accent('indigo')">
            <div class="flex items-center gap-[7px]">
              <span class="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md" :style="tile('indigo')">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0" />
                </svg>
              </span>
              <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Reference</span>
            </div>
            <span class="font-mono text-[17px] font-semibold text-neutral-900 dark:text-neutral-100 truncate" :title="referenceLabel ?? undefined">{{ referenceLabel }}</span>
            <span class="text-[11px] leading-[1.4] text-neutral-400 dark:text-neutral-500">{{ referenceMeaning }}</span>
          </div>

          <div class="flex min-w-0 flex-col gap-1.5 rounded-[10px] border border-neutral-200 px-3 py-2.5 dark:border-neutral-800" :style="accent('teal')">
            <div class="flex items-center gap-[7px]">
              <span class="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md" :style="tile('teal')">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 4v16M20 4v16M8 12h8M8 8l-2 4 2 4M16 8l2 4-2 4" />
                </svg>
              </span>
              <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Gate</span>
            </div>
            <span>
              <span class="font-mono text-[17px] font-semibold text-neutral-900 dark:text-neutral-100">−{{ status.gatePreMs }} / +{{ status.gatePostMs }}</span>
              <span class="font-mono text-[11.5px] text-neutral-400 dark:text-neutral-500"> ms</span>
            </span>
            <svg v-if="gate" class="block w-full max-w-[200px]" viewBox="0 0 200 22" aria-hidden="true">
              <path d="M6 16 H194" class="stroke-neutral-200 dark:stroke-neutral-700" stroke-width="2" />
              <rect
                :x="gate.x0"
                y="6"
                :width="Math.max(1, gate.x1 - gate.x0)"
                height="12"
                rx="3"
                :style="{ fill: 'var(--kind-teal-chip-bg)', stroke: 'var(--kind-teal-chip-fg)' }"
              />
              <path :d="`M${gate.peak} 2 V20`" class="stroke-neutral-900 dark:stroke-neutral-100" stroke-width="1.5" />
              <path
                :d="`M${gate.peak + 1} 16 l2 -12 l2 18 l2 -8 l3 3 l4 -1 l8 0`"
                class="stroke-neutral-900 dark:stroke-neutral-100"
                fill="none"
                stroke-width="1.2"
              />
            </svg>
            <span class="text-[11px] leading-[1.4] text-neutral-400 dark:text-neutral-500">Before / after the peak · {{ status.gatePreMs + status.gatePostMs }} ms in all</span>
          </div>

          <div class="flex min-w-0 flex-col gap-1.5 rounded-[10px] border border-neutral-200 px-3 py-2.5 dark:border-neutral-800" :style="accent('cyan')">
            <div class="flex items-center gap-[7px]">
              <span class="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md" :style="tile('cyan')">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" />
                </svg>
              </span>
              <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Resolved above</span>
            </div>
            <span>
              <span class="font-mono text-[17px] font-semibold text-neutral-900 dark:text-neutral-100">{{ gateResolutionHz.toFixed(0) }}</span>
              <span class="font-mono text-[11.5px] text-neutral-400 dark:text-neutral-500"> Hz</span>
            </span>
            <svg v-if="resolvedAt !== null" class="block w-full max-w-[200px]" viewBox="0 0 200 14" aria-hidden="true">
              <path d="M6 7 H194" class="stroke-amber-200 dark:stroke-amber-900" stroke-width="6" stroke-linecap="round" />
              <path :d="`M${resolvedAt} 7 H194`" :style="{ stroke: 'var(--kind-cyan-chip-fg)' }" stroke-width="6" stroke-linecap="round" />
              <path :d="`M${resolvedAt} 1 V13`" class="stroke-neutral-900 dark:stroke-neutral-100" stroke-width="1.5" />
            </svg>
            <span class="text-[11px] leading-[1.4] text-neutral-400 dark:text-neutral-500">Set by the {{ status.gatePreMs + status.gatePostMs }} ms gate: below this the window is too short</span>
          </div>

          <div class="flex min-w-0 flex-col gap-1.5 rounded-[10px] border border-neutral-200 px-3 py-2.5 dark:border-neutral-800" :style="accent('green')">
            <div class="flex items-center gap-[7px]">
              <span class="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md" :style="tile('green')">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 5h16v14H4zM8 9h8M8 13h5" />
                </svg>
              </span>
              <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Records</span>
            </div>
            <span class="font-mono text-[17px] font-semibold text-neutral-900 dark:text-neutral-100">{{ status.averagesTaken }} of {{ status.averageCount }}</span>
            <span
              class="block h-1.5 w-full max-w-[200px] overflow-hidden rounded-[3px] bg-[var(--surface-progress)]"
              role="progressbar"
              :aria-valuenow="status.averagesTaken"
              aria-valuemin="0"
              :aria-valuemax="status.averageCount"
            >
              <span class="block h-full bg-green-600 dark:bg-green-500" :style="{ width: `${recordsFraction * 100}%` }"></span>
            </span>
            <span class="text-[11px] leading-[1.4] text-neutral-400 dark:text-neutral-500">{{ recordsMeaning }}</span>
          </div>

          <div class="flex min-w-0 flex-col gap-1.5 rounded-[10px] border border-neutral-200 px-3 py-2.5 dark:border-neutral-800" :style="accent('orange')">
            <div class="flex items-center gap-[7px]">
              <span class="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md" :style="tile('orange')">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M2 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0" />
                </svg>
              </span>
              <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Generator</span>
            </div>
            <span>
              <span class="font-mono text-[17px] font-semibold text-neutral-900 dark:text-neutral-100">{{ status.generatorAmpDbv.toFixed(2).replace('-', '−') }}</span>
              <span class="font-mono text-[11.5px] text-neutral-400 dark:text-neutral-500"> dBV</span>
            </span>
            <span class="text-[11px] leading-[1.4] text-neutral-400 dark:text-neutral-500">Level the generator played</span>
          </div>

          <div
            class="flex min-w-0 flex-col gap-1.5 rounded-[10px] border border-neutral-200 px-3 py-2.5 dark:border-neutral-800"
            :style="accent(polarityTone)"
            data-polarity-card
          >
            <div class="flex items-center gap-[7px]">
              <span class="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md" :style="tile(polarityTone)">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M3 12h4l2-8 3 16 2-8h7" />
                </svg>
              </span>
              <span class="text-[11.5px] text-neutral-500 dark:text-neutral-400">Polarity</span>
            </div>
            <span class="font-mono text-[17px] font-semibold text-neutral-900 dark:text-neutral-100">{{ polarity ? polarityLabel(polarity.verdict) : '—' }}</span>
            <span class="text-[11px] leading-[1.4] text-neutral-400 dark:text-neutral-500">{{ polarity ? polarityMeaning(polarity) : 'No impulse to read' }}</span>
          </div>
        </div>
      </template>
    </div>
  </CollapsibleSection>
</template>


<script setup lang="ts">
/**
 * The run list: pick measurements of the project, run them one after another with each saved as a
 * History item, with a wiring prompt wherever the bench has to be cabled differently.
 *
 * One dialog with several faces, driven by `useRunList`'s state: the selection, a wiring prompt, a
 * runner's own pause, a failure to decide about, and the summary. While a measurement runs there is
 * no dialog at all -- the strip under the header says where the list is, so the chart can be watched.
 */
import { computed, ref, watch } from 'vue'
import Modal from './Modal.vue'
import MeasurementKindChip from './MeasurementKindChip.vue'
import { api, type MeasurementType } from '../api/client'
import { useProjects } from '../composables/useProjects'
import { kindLabel } from '../report/buildReport'
import { ineligibleReason, planSteps, rowFor, wiringPromptCount, type PlannedStep } from '../runList/plan'
import { useRunList } from '../runList/useRunList'
import type { Bench } from '../wiring/bench'
import { benchSummary } from '../wiring/bench'
import { PAUSE_SCENES, SETUP_SCENES } from '../wiring/scenes'
import { WIRING_SETUPS, isWiringSetupId, wiringInstruction, wiringSetup, type WiringSetupId } from '../wiring/setups'

const props = defineProps<{
  /** The bench the figures are drawn for. */
  bench: Bench
  /** Whether a balanced output drives the CMRR's cold leg; see CmrrDifferentialScene. */
  outputBalanced: boolean
  /** The simulator: nothing to cable, and the prompts say so. */
  simulated: boolean
  /** Why a list cannot start now (no analyzer, a measurement running), or null. */
  startBlocked: string | null
}>()
const emit = defineEmits<{ report: [resultIds: number[]] }>()

const { currentProject, types, loadTypes, confirmDiscardCurrentIfDirty } = useProjects()
const runList = useRunList()
const { state } = runList

const open = computed(() => state.face !== 'closed' && state.face !== 'running' && !state.aside)

// ---- the selection --------------------------------------------------------------------------

/** The listed measurements, and the setup chosen for each ('' for the proposed one). */
const chosen = ref(new Map<number, string>())
const runName = ref('')
const error = ref<string | null>(null)
const starting = ref(false)

function timestampName(): string {
  const d = new Date()
  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Reset from what is stored each time the selection opens: the list as it was last started. */
watch(
  () => state.face,
  (face, before) => {
    if (face !== 'setup' || before === 'setup') return
    const next = new Map<number, string>()
    for (const type of types.value) {
      if (type.runList && !ineligibleReason(type.kind, type.paramsJson)) next.set(type.id, type.runList.wiring ?? '')
    }
    chosen.value = next
    runName.value = timestampName()
    error.value = null
  },
  { immediate: true },
)

function reasonFor(type: MeasurementType): string | null {
  return ineligibleReason(type.kind, type.paramsJson)
}

function setListed(type: MeasurementType, listed: boolean) {
  const next = new Map(chosen.value)
  if (listed) next.set(type.id, next.get(type.id) ?? type.runList?.wiring ?? '')
  else next.delete(type.id)
  chosen.value = next
}

function setWiring(type: MeasurementType, wiring: string) {
  const next = new Map(chosen.value)
  next.set(type.id, wiring)
  chosen.value = next
}

/** The "for every listed measurement" select: sets them all, then shows nothing chosen again. */
const allWiring = ref('')
function applyAllWiring() {
  const next = new Map(chosen.value)
  for (const id of next.keys()) next.set(id, allWiring.value === 'auto' ? '' : allWiring.value)
  chosen.value = next
  allWiring.value = ''
}

const eligible = computed(() => types.value.filter((t) => reasonFor(t) === null))
const allListed = computed(() => eligible.value.length > 0 && eligible.value.every((t) => chosen.value.has(t.id)))

function setEverything(listed: boolean) {
  const next = new Map<number, string>()
  if (listed) for (const t of eligible.value) next.set(t.id, chosen.value.get(t.id) ?? t.runList?.wiring ?? '')
  chosen.value = next
}

function proposedLabel(type: MeasurementType): string {
  return wiringSetup(rowFor(type, null).proposed).label
}

/** The running order the selection gives, in the sidebar's order of first appearance. */
const steps = computed<PlannedStep[]>(() =>
  planSteps(
    types.value
      .filter((t) => chosen.value.has(t.id) && reasonFor(t) === null)
      .map((t) => rowFor(t, chosen.value.get(t.id) || null)),
  ),
)

/** The groups as the selection face lists them: a setup and the measurements it serves. */
const groups = computed(() => {
  const out: { setup: WiringSetupId; names: string[]; restore: boolean }[] = []
  for (const step of steps.value) {
    if (step.wire !== null || out.length === 0) out.push({ setup: step.row.setup, names: [], restore: step.wire === 'restore' })
    out[out.length - 1]!.names.push(step.row.name)
  }
  return out
})

const canStart = computed(
  () => steps.value.length > 0 && runName.value.trim().length > 0 && props.startBlocked === null && !starting.value,
)

async function startList() {
  if (!canStart.value || !currentProject.value) return
  starting.value = true
  error.value = null
  try {
    // The open measurement's own unsaved edits are asked about once, here; the list then moves
    // between measurements without asking (useProjects.selectType's runList path).
    if (!(await confirmDiscardCurrentIfDirty())) return
    const planned = steps.value
    const projectId = currentProject.value.id
    // Stored when it is started -- the list as it is about to run is the one the next open shows.
    await api.setRunList(
      projectId,
      [...chosen.value.entries()]
        .filter(([id]) => planned.some((s) => s.row.id === id))
        .map(([id, wiring]) => ({ id, wiring: isWiringSetupId(wiring) ? wiring : null })),
    )
    await loadTypes(projectId)
    void runList.start(planned, runName.value.trim())
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    starting.value = false
  }
}

// ---- while it runs --------------------------------------------------------------------------

const step = computed(() => runList.current.value)

/** The measurements the wiring on screen serves: this step and those after it up to the next prompt. */
const servedNow = computed(() => {
  const i = state.index
  const out: PlannedStep[] = []
  for (let j = i; j >= 0 && j < state.steps.length; j++) {
    if (j > i && state.steps[j]!.wire !== null) break
    out.push(state.steps[j]!)
  }
  return out
})

const wiringOrdinal = computed(() => {
  const i = state.index
  return { n: state.steps.slice(0, i + 1).filter((s) => s.wire !== null).length, of: wiringPromptCount(state.steps) }
})

const previousName = computed(() => state.steps[state.index - 1]?.row.name ?? '')

function sceneProps(setup: WiringSetupId) {
  return setup === 'cmrr'
    ? { bench: props.bench, caption: '', balanced: props.outputBalanced }
    : { bench: props.bench, caption: '' }
}

const notesOf = (id: number) => types.value.find((t) => t.id === id)?.notes?.trim() || null

const HIDE_TITLE =
  'Step aside to use the screen and the status bar; the strip under the header has Continue and brings this back'

const pauseScene = computed(() => (step.value ? PAUSE_SCENES[step.value.row.setup] : undefined))

// ---- the summary ----------------------------------------------------------------------------

const summary = computed(() =>
  state.steps.map((s, i) => ({ step: s, outcome: state.outcomes[i] ?? { status: 'not-run' as const } })),
)
const savedCount = computed(() => runList.savedIds.value.length)

/** Escape or the ×: closes the dialog, or while the list runs steps its question aside for the screen. */
function close() {
  if (state.active) runList.setAside(true)
  else runList.close()
}

const title = computed(() => {
  switch (state.face) {
    case 'wiring':
      return state.steps[state.index]?.wire === 'restore' ? 'Put the bench back' : 'Wire the bench'
    case 'pause':
      return `${step.value?.row.name ?? 'The measurement'} needs you`
    case 'failed':
      return `${step.value?.row.name ?? 'The measurement'} did not finish`
    case 'done':
      return 'Run list finished'
    default:
      return 'Run list'
  }
})
</script>

<template>
  <Modal :open="open" :title="title" icon="checklist" tone="green" size="lg" ground flush @close="close">
    <template v-if="state.face !== 'setup' && state.steps.length > 0" #title-after>
      <span class="rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 text-[12px] text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
        {{ state.name }}
      </span>
    </template>

    <!-- ── The selection ─────────────────────────────────────────────────────────────────── -->
    <div v-if="state.face === 'setup'" class="flex flex-col gap-3 p-4 text-[13px]" data-run-list-setup>
      <p class="px-0.5 text-[12.5px] leading-[1.5] text-neutral-600 dark:text-neutral-300">
        Each measurement runs as its own Single or Run sweep button would, with its own settings, and
        is saved as a History item. Measurements sharing a wiring run together; the list stops to
        show how to cable the bench before each group.
      </p>

      <section class="dialog-card flex min-h-0 flex-col">
        <div class="flex items-center gap-2 border-b border-neutral-200 px-3.5 py-2 dark:border-neutral-800">
          <span class="flex-1 text-[11px] font-semibold tracking-[0.06em] text-neutral-500 uppercase dark:text-neutral-400">
            Measurements
          </span>
          <select
            v-model="allWiring"
            class="tb-input w-auto py-0.5 text-[12px]"
            aria-label="Set the wiring of every listed measurement"
            :disabled="chosen.size === 0"
            @change="applyAllWiring"
          >
            <option value="" disabled>Set wiring for all…</option>
            <option value="auto">Automatic</option>
            <option v-for="s in WIRING_SETUPS" :key="s.id" :value="s.id">{{ s.label }}</option>
          </select>
          <button type="button" class="btn-chip-link" @click="setEverything(!allListed)">
            {{ allListed ? 'None' : 'Select all' }}
          </button>
        </div>

        <div class="max-h-[40vh] overflow-y-auto px-3.5">
          <p v-if="types.length === 0" class="py-3 text-[12px] text-neutral-500 dark:text-neutral-400">
            This project has no measurements yet.
          </p>
          <div
            v-for="type in types"
            :key="type.id"
            class="flex items-center gap-2.5 border-b border-neutral-100 py-2 last:border-b-0 dark:border-neutral-800"
            :data-run-list-row="type.id"
          >
            <input
              type="checkbox"
              class="tb-check"
              :checked="chosen.has(type.id)"
              :disabled="reasonFor(type) !== null"
              :aria-label="`Run ${type.name}`"
              @change="setListed(type, ($event.target as HTMLInputElement).checked)"
            />
            <MeasurementKindChip :kind="type.kind" :size="24" />
            <div class="min-w-0 flex-1">
              <div class="truncate text-[13.5px] font-semibold" :class="reasonFor(type) ? 'opacity-50' : ''">
                {{ type.name }}
              </div>
              <div class="truncate text-[12px] text-neutral-500 dark:text-neutral-400">
                {{ reasonFor(type) ?? kindLabel(type.kind) }}
              </div>
            </div>
            <select
              v-if="reasonFor(type) === null"
              class="tb-input w-64 shrink-0 py-0.5 text-[12px]"
              :value="chosen.get(type.id) ?? type.runList?.wiring ?? ''"
              :disabled="!chosen.has(type.id)"
              :aria-label="`Wiring for ${type.name}`"
              @change="setWiring(type, ($event.target as HTMLSelectElement).value)"
            >
              <option value="">Automatic — {{ proposedLabel(type) }}</option>
              <option v-for="s in WIRING_SETUPS" :key="s.id" :value="s.id">{{ s.label }}</option>
            </select>
          </div>
        </div>
      </section>

      <section v-if="groups.length > 0" class="dialog-card px-3.5 py-2.5" data-run-list-order>
        <div class="mb-1.5 text-[11px] font-semibold tracking-[0.06em] text-neutral-500 uppercase dark:text-neutral-400">
          Running order · {{ steps.length }} measurement{{ steps.length === 1 ? '' : 's' }},
          {{ groups.length }} wiring prompt{{ groups.length === 1 ? '' : 's' }}
        </div>
        <ol class="flex list-decimal flex-col gap-1 pl-5 text-[12.5px]">
          <li v-for="(g, i) in groups" :key="i">
            <span class="font-semibold">{{ g.restore ? `${wiringSetup(g.setup).label} again` : wiringSetup(g.setup).label }}</span>
            <span class="text-neutral-500 dark:text-neutral-400"> — {{ g.names.join(', ') }}</span>
          </li>
        </ol>
      </section>

      <section class="dialog-card flex flex-col gap-1.5 px-3.5 py-2.5">
        <label class="flex items-center gap-2.5">
          <span class="w-24 shrink-0 text-[12.5px]">Result name</span>
          <input v-model="runName" type="text" class="tb-input flex-1" aria-label="Result name" />
        </label>
        <p class="text-[12px] text-neutral-500 dark:text-neutral-400">
          Every result of this run is saved under this name, with its measurement's own notes. A run
          of a listed measurement that has not been saved is replaced.
        </p>
      </section>

      <p v-if="startBlocked" class="px-0.5 text-[12px] text-amber-700 dark:text-amber-400">{{ startBlocked }}</p>
      <p v-if="error" class="px-0.5 text-[12px] text-red-600 dark:text-red-400">{{ error }}</p>
    </div>

    <!-- ── A wiring prompt ───────────────────────────────────────────────────────────────── -->
    <div v-else-if="state.face === 'wiring' && step" class="flex flex-col gap-3 p-4 text-[13px]" data-run-list-wiring>
      <div class="flex items-baseline gap-2 px-0.5">
        <span class="text-[11px] font-semibold tracking-[0.06em] text-neutral-500 uppercase dark:text-neutral-400">
          Wiring {{ wiringOrdinal.n }} of {{ wiringOrdinal.of }}
        </span>
        <span class="text-[12px] text-neutral-500 dark:text-neutral-400">· {{ benchSummary(bench) }}</span>
      </div>

      <section class="dialog-card px-3.5 py-3">
        <div class="text-[14px] font-semibold">{{ wiringSetup(step.row.setup).label }}</div>
        <p v-if="step.wire === 'restore'" class="mt-1 text-[12.5px] text-amber-700 dark:text-amber-400">
          {{ previousName }} changed the cabling during its run. Put it back as shown.
        </p>
        <p class="mt-1 text-[12.5px] leading-[1.5] text-neutral-700 dark:text-neutral-300">
          {{ simulated ? 'The simulator needs no cabling; this is how a real bench would be wired. ' : '' }}{{ wiringInstruction(step.row.setup, bench) }}
        </p>
        <div v-if="wiringSetup(step.row.setup).drawn" class="mt-2">
          <component :is="SETUP_SCENES[step.row.setup as Exclude<WiringSetupId, 'custom'>]" v-bind="sceneProps(step.row.setup)" />
        </div>
        <template v-else>
          <p v-for="s in servedNow" :key="s.row.id" class="mt-2 text-[12.5px]">
            <span class="font-semibold">{{ s.row.name }}:</span>
            {{ notesOf(s.row.id) ?? 'no notes on this measurement.' }}
          </p>
        </template>
      </section>

      <section class="dialog-card px-3.5 py-2.5">
        <div class="mb-1 text-[11px] font-semibold tracking-[0.06em] text-neutral-500 uppercase dark:text-neutral-400">
          Runs with this wiring
        </div>
        <ul class="flex flex-col gap-0.5 text-[12.5px]">
          <li v-for="s in servedNow" :key="s.row.id" class="flex items-center gap-2">
            <MeasurementKindChip :kind="s.row.kind" :size="20" />
            <span>{{ s.row.name }}</span>
            <span v-if="s.row.recables" class="text-[12px] text-neutral-500 dark:text-neutral-400">— pauses for a change part way</span>
          </li>
        </ul>
      </section>
    </div>

    <!-- ── A runner's own pause ──────────────────────────────────────────────────────────── -->
    <div v-else-if="state.face === 'pause' && step" class="flex flex-col gap-3 p-4 text-[13px]" data-run-list-pause>
      <div class="rounded-lg border border-amber-400 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200">
        {{ state.message }}
      </div>
      <section v-if="pauseScene" class="dialog-card px-3.5 py-3">
        <component :is="pauseScene" v-bind="sceneProps(step.row.setup)" />
      </section>
    </div>

    <!-- ── A failure ─────────────────────────────────────────────────────────────────────── -->
    <div v-else-if="state.face === 'failed' && step" class="flex flex-col gap-3 p-4 text-[13px]" data-run-list-failed>
      <div class="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-red-900 dark:border-red-700 dark:bg-red-950/40 dark:text-red-200">
        {{ state.message }}
      </div>
      <p class="px-0.5 text-[12.5px] text-neutral-600 dark:text-neutral-300">
        Retry runs it again from the start; Skip leaves it out and goes on with the next measurement.
        Results already saved stay saved either way.
      </p>
    </div>

    <!-- ── The summary ───────────────────────────────────────────────────────────────────── -->
    <div v-else-if="state.face === 'done'" class="flex flex-col gap-3 p-4 text-[13px]" data-run-list-done>
      <section class="dialog-card px-3.5">
        <div
          v-for="{ step: s, outcome } in summary"
          :key="s.row.id"
          class="flex items-start gap-2.5 border-b border-neutral-100 py-2 last:border-b-0 dark:border-neutral-800"
        >
          <MeasurementKindChip :kind="s.row.kind" :size="22" />
          <div class="min-w-0 flex-1">
            <div class="truncate font-semibold">{{ s.row.name }}</div>
            <div v-if="outcome.status === 'saved' && outcome.warning" class="text-[12px] text-amber-700 dark:text-amber-400">
              {{ outcome.warning }}
            </div>
            <div v-else-if="outcome.status === 'skipped'" class="text-[12px] text-neutral-500 dark:text-neutral-400">
              {{ outcome.message }}
            </div>
          </div>
          <span
            class="shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-medium"
            :class="{
              'bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300': outcome.status === 'saved' && !outcome.warning,
              'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300': outcome.status === 'saved' && !!outcome.warning,
              'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300': outcome.status !== 'saved',
            }"
          >
            {{
              outcome.status === 'saved'
                ? outcome.resultIds.length > 1 ? `Saved · ${outcome.resultIds.length} results` : outcome.warning ? 'Saved, with a warning' : 'Saved'
                : outcome.status === 'skipped' ? 'Skipped' : outcome.status === 'stopped' ? 'Stopped' : 'Not run'
            }}
          </span>
        </div>
      </section>
    </div>

    <template #footer>
      <template v-if="state.face === 'setup'">
        <span class="flex-1"></span>
        <button type="button" class="btn-secondary" @click="close">Cancel</button>
        <button type="button" class="btn-primary" :disabled="!canStart" data-run-list-start @click="startList">Start</button>
      </template>
      <template v-else-if="state.face === 'wiring'">
        <button type="button" class="btn-secondary" :title="HIDE_TITLE" data-run-list-hide @click="runList.setAside(true)">Hide</button>
        <span class="flex-1"></span>
        <button type="button" class="btn-secondary" @click="runList.requestStop()">Stop list</button>
        <button type="button" class="btn-primary" data-run-list-continue @click="runList.answer(true)">Continue</button>
      </template>
      <template v-else-if="state.face === 'pause'">
        <button type="button" class="btn-secondary" :title="HIDE_TITLE" data-run-list-hide @click="runList.setAside(true)">Hide</button>
        <span class="flex-1"></span>
        <button type="button" class="btn-secondary" @click="runList.requestStop()">Stop list</button>
        <button type="button" class="btn-primary" data-run-list-continue @click="runList.answer(true)">Continue</button>
      </template>
      <template v-else-if="state.face === 'failed'">
        <button type="button" class="btn-secondary" :title="HIDE_TITLE" data-run-list-hide @click="runList.setAside(true)">Hide</button>
        <span class="flex-1"></span>
        <button type="button" class="btn-secondary" @click="runList.requestStop()">Stop list</button>
        <button type="button" class="btn-secondary" data-run-list-skip @click="runList.answer('skip')">Skip</button>
        <button type="button" class="btn-primary" data-run-list-retry @click="runList.answer('retry')">Retry</button>
      </template>
      <template v-else-if="state.face === 'done'">
        <span class="flex-1 text-[12px] text-neutral-500 dark:text-neutral-400">
          {{ savedCount }} result{{ savedCount === 1 ? '' : 's' }} saved
        </span>
        <button type="button" class="btn-secondary" @click="close">Close</button>
        <button
          type="button"
          class="btn-primary"
          :disabled="savedCount === 0"
          data-run-list-report
          @click="emit('report', runList.savedIds.value)"
        >
          Generate project report…
        </button>
      </template>
    </template>
  </Modal>
</template>

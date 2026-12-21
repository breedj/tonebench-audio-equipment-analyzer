<script setup lang="ts">
/**
 * The calculators: a launcher of tiles, and whichever one of them is open.
 *
 * <p><b>Standalone, and the signature says so.</b> `open` is the only prop and `close` the only
 * emit: nothing is passed in and nothing comes back, so no calculator can read the analyzer, write a
 * setting or touch the open project. That is what keeps the whole feature clear of the hazards the
 * rest of this app is full of — there is no refusal while a measurement runs, no `params_json`, no
 * owner to park, and no ordering trap at startup.
 *
 * <p><b>Nothing persists.</b> Not the server, not a config document, not `localStorage`. The dialog
 * opens on the grid every time: coming back to the calculator somebody picked three days ago reads
 * as the dialog having lost its place, and it matters more here than in the oscilloscope's pickers
 * because the grid is a menu of things the reader has mostly never seen. What <em>does</em> survive
 * is the typing and the recent list — both keyed in a component mounted for the life of the app, so
 * Back and forward does not wipe the figures you just entered, while a reload clears everything. The
 * arithmetic is cheap to redo; the typing is not.
 *
 * <p><b>All calculators goes back to where the grid was scrolled</b> (asked for 2026-12-21). The grid
 * is long enough that a calculator in the lower sections is two screens down, and coming back to it
 * at the top meant scrolling down again for every calculator tried in turn. The filter is left as it
 * was too, so the grid comes back the same height and the position still means the same tiles.
 * Reopening the dialog still starts at the top, by the rule above.</p>
 *
 * <p><b>It can be moved into a tab or a window of its own</b>, as the manual can (2026-12-21) --
 * `standalone` is that page, mounted alone by main.ts for `?calculators=`. See popOut.ts, which is
 * also how the figures typed so far go with it.</p>
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Modal from '../components/Modal.vue'
import PanelIcon from '../components/PanelIcon.vue'
import PickerSectionHeading from '../components/PickerSectionHeading.vue'
import { groupIntoSections } from '../panels/pickerSections'
import CalculatorForm from './bodies/CalculatorForm.vue'
import { CALCULATORS, calculatorById, matchesQuery, type CalculatorEntry } from './catalogue'
import { CALCULATOR_SECTIONS, calculatorSection } from './sections'
import { defaultValues } from './spec'
import {
  CALCULATORS_QUERY,
  CALCULATORS_WINDOW,
  CALCULATORS_WINDOW_FEATURES,
  calculatorIdFrom,
  calculatorsUrl,
  takeHandoff,
  writeHandoff,
} from './popOut'

const props = withDefaults(defineProps<{ open?: boolean; standalone?: boolean }>(), { open: false, standalone: false })
const emit = defineEmits<{ close: [] }>()

/** Null is the launcher grid. */
const openId = ref<string | null>(null)
const query = ref('')
const values = ref<Record<string, Record<string, number>>>({})
const touched = ref<Record<string, string[]>>({})

/**
 * The calculators opened this session, newest first.
 *
 * <p>Session-level on purpose, and compatible with the rule above rather than an exception to it:
 * the dialog still opens on the grid, so this does not decide what the reader sees — it is a short
 * way back to the two or three things they have been moving between, which on a bench is the whole
 * of what a recent list is for. A reload clears it, as it clears the typing.</p>
 */
const RECENT_MAX = 5
const recent = ref<string[]>([])

const recentEntries = computed(() =>
  recent.value.map((id) => calculatorById(id)).filter((entry): entry is CalculatorEntry => !!entry),
)

const filterRef = ref<HTMLInputElement | null>(null)

/**
 * The body's own content, whose parent is the element that scrolls: `Modal` puts its default slot
 * directly inside its one `overflow-y-auto` box. Read through the parent rather than a ref into
 * `Modal`, so nothing about this dialog's scrolling leaks into the twenty other dialogs.
 */
const contentRef = ref<HTMLElement | null>(null)
let gridScrollTop = 0

function scroller(): HTMLElement | null {
  return contentRef.value?.parentElement ?? null
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    openId.value = null
    query.value = ''
    gridScrollTop = 0
    // The filter is the one thing on the grid that is typed into, so it takes the caret.
    nextTick(() => filterRef.value?.focus())
  },
)

const current = computed(() => (openId.value === null ? null : (calculatorById(openId.value) ?? null)))

/** Shown: the dialog while open, the page always. */
const shown = computed(() => props.open || props.standalone)

/**
 * Moves the calculators out of the app, at the calculator that is open (or the grid), carrying the
 * figures typed so far. A blocked pop-up leaves the dialog where it is, rather than closing it on
 * nothing -- the manual's rule.
 */
function popOut(as: 'tab' | 'window') {
  writeHandoff({ values: values.value, touched: touched.value, recent: recent.value })
  const url = calculatorsUrl(window.location.href, openId.value)
  const opened = as === 'tab' ? window.open(url, '_blank') : window.open(url, CALCULATORS_WINDOW, CALCULATORS_WINDOW_FEATURES)
  if (!opened) return
  opened.focus()
  emit('close')
}

if (props.standalone) {
  const handoff = takeHandoff()
  if (handoff) {
    values.value = handoff.values
    touched.value = handoff.touched
    recent.value = handoff.recent.filter((id) => calculatorById(id)).slice(0, RECENT_MAX)
  }
  const wanted = calculatorIdFrom(window.location.search)
  const entry = wanted ? calculatorById(wanted) : undefined
  if (entry) openCalculator(entry)

  // The address follows the calculator, so a reload or a bookmark lands where the reader was.
  watch(
    current,
    (entry) => {
      const url = new URL(window.location.href)
      url.searchParams.set(CALCULATORS_QUERY, entry?.id ?? '')
      window.history.replaceState(null, '', url)
      document.title = entry ? `${entry.label} – Tonebench calculators` : 'Tonebench calculators'
    },
    { immediate: true },
  )

  // On a page of its own there is no dialog for the key to bubble to, so Ctrl K is the window's.
  const onWindowKeydown = (event: KeyboardEvent) => onKeydown(event)
  onMounted(() => {
    window.addEventListener('keydown', onWindowKeydown)
    if (openId.value === null) nextTick(() => filterRef.value?.focus())
  })
  onBeforeUnmount(() => window.removeEventListener('keydown', onWindowKeydown))
}

const matching = computed(() => CALCULATORS.filter((entry) => matchesQuery(entry, query.value)))

const sections = computed(() =>
  groupIntoSections(CALCULATOR_SECTIONS, matching.value, (entry) => entry.section),
)

function toneOf(entry: CalculatorEntry): string {
  return calculatorSection(entry.section)?.tone ?? 'blue'
}

const LAUNCHER_SUBTITLE =
  'Standalone arithmetic — nothing here reads or writes the analyzer or the project.'

/**
 * `Ctrl K` to reach the filter, and it is <b>scoped to this dialog</b> rather than to the window: it
 * cannot shadow the shortcut anywhere else in the app, and Chrome lets this one be prevented where
 * it refuses Ctrl+N, Ctrl+T and Ctrl+W outright. Only on the grid — the open calculator has no
 * filter to reach.
 *
 * <p>It is bound on `Modal` rather than on the body inside it, which Vue's fallthrough puts on the
 * `<dialog>` element itself. On the body it reached nothing in the commonest state there is: a
 * keypress goes to whatever has focus and bubbles <em>upward</em>, so with focus on the dialog or
 * on its close button — both outside that body — the event never passes the handler. Measured: it
 * did nothing at all until the pointer had been inside the grid.</p>
 */
function onKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented) return
  if (!(event.key === 'k' || event.key === 'K')) return
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return
  if (openId.value !== null) return
  event.preventDefault()
  filterRef.value?.focus()
  filterRef.value?.select()
}

function openCalculator(entry: CalculatorEntry) {
  // Seeded on first open rather than up front, so a session that never opens one builds nothing.
  if (!values.value[entry.id]) {
    values.value = { ...values.value, [entry.id]: defaultValues(entry.spec) }
  }
  // Opened from the grid (a tile or a Recent chip): remember where it was scrolled, and start the
  // calculator at its own top rather than wherever the grid had been.
  const box = scroller()
  if (openId.value === null && box) gridScrollTop = box.scrollTop
  openId.value = entry.id
  nextTick(() => {
    const opened = scroller()
    if (opened) opened.scrollTop = 0
  })
  recent.value = [entry.id, ...recent.value.filter((id) => id !== entry.id)].slice(0, RECENT_MAX)
}

/** All calculators: the grid, scrolled back to where it was when the calculator was opened. */
function backToGrid() {
  openId.value = null
  nextTick(() => {
    const box = scroller()
    if (box) box.scrollTop = gridScrollTop
  })
}

function set(entryId: string, fieldId: string, value: number) {
  values.value = {
    ...values.value,
    [entryId]: { ...(values.value[entryId] ?? {}), [fieldId]: value },
  }
  // Most recently committed last, each field once — which is what decides the knowns on a relation
  // calculator. `knownsFrom` would read a repeated id at its latest position anyway; dropping the
  // earlier one only keeps the array from growing for as long as the app is open.
  const order = (touched.value[entryId] ?? []).filter((id) => id !== fieldId)
  touched.value = { ...touched.value, [entryId]: [...order, fieldId] }
}
</script>

<template>
  <Modal
    :open="props.open"
    :page="props.standalone"
    size="xl"
    ground
    flush
    :icon="current ? current.icon : 'formula'"
    :tone="current ? (toneOf(current) as never) : 'teal'"
    :title="current ? current.label : 'Calculators'"
    :subtitle="current ? current.blurb : LAUNCHER_SUBTITLE"
    @close="emit('close')"
    @keydown="onKeydown"
  >
    <!-- Where the open calculator sits. A breadcrumb reads above the thing it locates, which is why
         `Modal` has an `eyebrow` slot at all: its `subtitle` renders underneath. -->
    <template v-if="current" #eyebrow>
      <p class="truncate text-[11.5px] text-neutral-500 dark:text-neutral-400">
        Calculators
        <span class="px-0.5" aria-hidden="true">›</span>
        <span class="font-semibold" :style="{ color: `var(--kind-${toneOf(current)}-chip-fg)` }">{{
          calculatorSection(current.section)?.label
        }}</span>
      </p>
    </template>

    <!-- The headline formula, beside the name rather than under it: it says what the calculator
         computes in the one notation that needs no sentence, and the subtitle is already the
         sentence. Absent on the calculators where a pill would be noise. -->
    <template v-if="current?.formula" #title-after>
      <code
        class="calc-formula-pill"
        :style="{
          backgroundColor: `var(--kind-${toneOf(current)}-chip-bg)`,
          color: `var(--kind-${toneOf(current)}-chip-fg)`,
        }"
        >{{ current.formula }}</code
      >
    </template>

    <!-- Navigation rather than an action, so it goes beside the title and not on the footer strip:
         the footer's convention here is a secondary button then a primary one, and a calculator has
         no Apply, so a strip holding only Back would be an orphan.

         FILLED rather than outlined (asked for 2026-11-29): on `--surface-panel` with a neutral
         border it was an outline on the same tone as the header it sits in, which is the one
         control in this dialog a reader has to find in order to get back. `.btn-primary` is this
         app's own spelling of a black button and carries both themes -- near-black on white in the
         light one, inverted in the dark, where a black button on a near-black header would be
         invisible. The two utilities after it narrow it to the header row's height: Tailwind orders
         utilities after components, so they beat what the class @applies. -->
    <template #header-right>
      <!-- Move the calculators out of the app, as the manual's header does. Not offered once out. -->
      <template v-if="!props.standalone">
        <button
          type="button"
          class="flex size-10 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          aria-label="Open the calculators in a new tab"
          title="Open in a new tab"
          @click="popOut('tab')"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 8a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            <path d="M12 11v5M9.5 13.5h5" />
          </svg>
        </button>
        <button
          type="button"
          class="flex size-10 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          aria-label="Open the calculators in a new window"
          title="Open in a new window"
          @click="popOut('window')"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M14 4h6v6M20 4l-8 8" />
            <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
          </svg>
        </button>
      </template>
      <button v-if="current" type="button" class="btn-primary mr-1 ml-1 h-8 px-2.5" @click="backToGrid">
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M15 18l-6-6 6-6" />
        </svg>
        All calculators
      </button>
    </template>

    <!-- Gated on `open`: the dialog is mounted for the life of the app, as every dialog here is, so
         without this the whole grid and its figures would render on every start for nothing. -->
    <div v-if="shown" ref="contentRef" class="flex flex-col gap-3.5 p-4">
      <CalculatorForm
        v-if="current"
        :key="current.id"
        :entry="current"
        :values="values[current.id] ?? {}"
        :touched="touched[current.id] ?? []"
        @set="(fieldId, value) => set(current!.id, fieldId, value)"
      />

      <template v-else>
        <label class="calc-filter">
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            class="shrink-0 text-neutral-400"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M16.5 16.5L21 21" />
          </svg>
          <input
            ref="filterRef"
            v-model="query"
            type="search"
            class="min-w-0 flex-1 border-none bg-transparent p-0 text-[13px] outline-none placeholder:text-neutral-400"
            placeholder="Filter — a name, a unit, or what you are working out"
            aria-label="Filter the calculators"
          />
          <kbd v-if="query === ''" class="calc-kbd">Ctrl K</kbd>
        </label>

        <!-- Only once something has been opened, and hidden while filtering: the chips are a way
             back to what you were just using, and a filtered grid is already a short list. -->
        <section v-if="recentEntries.length > 0 && query === ''" class="flex shrink-0 flex-col gap-1.5">
          <span class="text-[11px] font-semibold uppercase tracking-[0.06em] text-neutral-400 dark:text-neutral-500"
            >Recent</span
          >
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="entry in recentEntries"
              :key="entry.id"
              type="button"
              class="calc-chip"
              :title="entry.blurb"
              @click="openCalculator(entry)"
            >
              <PanelIcon :icon="entry.icon" :tone="(toneOf(entry) as never)" :size="20" />
              {{ entry.label }}
            </button>
          </div>
        </section>

        <section v-for="group in sections" :key="group.section.id" class="flex shrink-0 flex-col gap-2">
          <PickerSectionHeading :section="group.section" :count="group.items.length" />
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <!-- No PickerTileCheck: a calculator tile is a link, not a choice, so there is no
                 checked state for one to report. -->
            <button
              v-for="entry in group.items"
              :key="entry.id"
              type="button"
              class="calc-tile"
              :title="entry.blurb"
              @click="openCalculator(entry)"
            >
              <PanelIcon :icon="entry.icon" :tone="group.section.tone" :size="40" />
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span class="flex min-w-0 items-center gap-1.5">
                  <span class="calc-tile-name truncate">{{ entry.label }}</span>
                  <code
                    v-if="entry.formula"
                    class="shrink-0 rounded-[4px] px-1 py-px font-mono text-[10.5px] whitespace-nowrap"
                    :style="{
                      backgroundColor: `var(--kind-${group.section.tone}-chip-bg)`,
                      color: `var(--kind-${group.section.tone}-chip-fg)`,
                    }"
                    >{{ entry.formula }}</code
                  >
                </span>
                <span class="calc-tile-blurb">{{ entry.blurb }}</span>
              </span>
            </button>
          </div>
        </section>

        <p v-if="sections.length === 0" class="shrink-0 text-[13px] text-neutral-500 dark:text-neutral-400">
          No calculator matches that. Try a unit, or clear the box to see all of them.
        </p>
      </template>
    </div>
  </Modal>
</template>

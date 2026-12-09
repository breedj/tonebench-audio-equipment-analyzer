<script setup lang="ts">
/**
 * The results drawer under the chart (narrow design step 3; docs/design/Narrow design/HANDOVER.md
 * §2.7, board "Results drawer · how it works"). A docked card at the foot of the icon-rail frame's
 * chart column: a 38 px tab strip and one tab's body, as tall as that body's content and never
 * taller than one view. The rules — what a press does — are in layout/resultsDrawer.ts; this draws
 * them.
 *
 * <p><b>It opens downward and the chart keeps its size</b> (Joost, 2026-12-09). The chart's fit
 * (useResultChartHeight) reserves only this drawer's closed strip, so pressing a tab adds the body
 * below and the chart column scrolls. The handover had the two share the height instead; that was
 * built first and changed on review.</p>
 *
 * <p><b>Every tab stays mounted.</b> A tab's body is hidden with `v-show`, never unmounted, for the
 * frame's own reason: the spectrogram's history is collected by the mounted chart, a half-typed
 * note is in its box, and the panels App.vue holds refs into must not be rebuilt by a tab switch.</p>
 *
 * <p>The drawer's tab and open state are remembered per measurement kind on the frame's
 * configuration document (useRailPins).</p>
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import DrawerTabHost from './DrawerTabHost.vue'
import { useProjects } from '../composables/useProjects'
import { useRailPins } from '../composables/useRailPins'
import { useDrawerRequest } from '../composables/useDrawerRequest'
import {
  drawerTabPressed,
  drawerToggled,
  normaliseDrawer,
  type DrawerState,
  type DrawerTabSpec,
} from '../layout/resultsDrawer'

const props = defineProps<{
  tabs: readonly DrawerTabSpec[]
  /** Per tab: a count drawn as a mono badge, `'dot'` for the green "has something" dot, or nothing. */
  badges?: Record<string, number | 'dot' | null | undefined>
}>()

const { types, currentTypeId } = useProjects()
const currentKind = computed(() => types.value.find((type) => type.id === currentTypeId.value)?.kind ?? null)

const { load, drawerFor, setDrawer } = useRailPins()
void load()

/** The tabs the strip shows. Every tab's body is mounted, a hidden one's included. */
const offered = computed(() => props.tabs.filter((tab) => !tab.hidden))
const state = computed<DrawerState>(() => normaliseDrawer(drawerFor(currentKind.value), props.tabs))

function apply(next: DrawerState) {
  // 0 is the stored document's "default": the height is no longer chosen, the content decides it.
  void setDrawer(currentKind.value, { tab: next.tab, open: next.open, heightPx: 0 })
}

// ---- one view: the most the drawer may be ---------------------------------------------------------
const root = ref<HTMLElement | null>(null)
const viewPx = ref(560)
let observer: ResizeObserver | null = null

function measureView() {
  const column = root.value?.parentElement
  if (column) viewPx.value = column.clientHeight
}

onMounted(() => {
  measureView()
  const column = root.value?.parentElement
  if (column && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measureView)
    observer.observe(column)
  }
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})

// ---- tabs ---------------------------------------------------------------------------------------
const activeTab = computed(() => state.value.tab)

function pressTab(id: string) {
  apply(drawerTabPressed(state.value, id))
}

function toggle() {
  apply(drawerToggled(state.value))
}

/** Opens the drawer on one tab — what turning an extra view on in the View menu asks for. */
function openTab(id: string) {
  if (!offered.value.some((tab) => tab.id === id)) return
  apply({ ...state.value, tab: id, open: true })
}

defineExpose({ openTab })

// A view switched on in the View menu: its tab appears on the next render, so the open waits for it.
const { request } = useDrawerRequest()
watch(request, (next) => {
  if (next) void nextTick(() => openTab(next.tab))
})

/** Left/right arrows move between tabs, the tablist pattern; Home and End go to either end. */
function onTabKeydown(event: KeyboardEvent, index: number) {
  const count = offered.value.length
  let next = -1
  if (event.key === 'ArrowRight') next = (index + 1) % count
  else if (event.key === 'ArrowLeft') next = (index - 1 + count) % count
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = count - 1
  if (next < 0) return
  event.preventDefault()
  const id = offered.value[next]!.id
  apply({ ...state.value, tab: id })
  document.getElementById(`drawer-tab-${id}`)?.focus()
}

/** Each tab's tool area in the strip, handed to that tab's panels so they can put their header tools there. */
const toolEls = reactive<Record<string, HTMLElement | null>>({})

</script>

<template>
  <section
    ref="root"
    data-results-drawer
    aria-label="Results"
    class="panel-surface flex flex-col overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800"
    :style="{ maxHeight: `${viewPx}px` }"
  >
    <div class="flex h-[38px] shrink-0 items-center gap-0.5 pl-1 pr-1.5">
      <div role="tablist" aria-label="Results" class="flex min-w-0 items-center gap-0.5 overflow-x-auto">
        <button
          v-for="(tab, index) in offered"
          :id="`drawer-tab-${tab.id}`"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="state.open && activeTab === tab.id"
          :aria-controls="`drawer-panel-${tab.id}`"
          :tabindex="activeTab === tab.id ? 0 : -1"
          class="inline-flex h-[38px] shrink-0 items-center gap-1.5 border-b-2 px-3 text-[12.5px] whitespace-nowrap"
          :class="
            state.open && activeTab === tab.id
              ? 'font-semibold text-neutral-900 dark:text-neutral-100'
              : 'border-transparent font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
          "
          :style="state.open && activeTab === tab.id ? { borderBottomColor: tab.ink } : undefined"
          @click="pressTab(tab.id)"
          @keydown="onTabKeydown($event, index)"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            :stroke="tab.ink"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path v-for="(d, i) in tab.paths" :key="i" :d="d" />
          </svg>
          {{ tab.label }}
          <span
            v-if="badges?.[tab.id] === 'dot'"
            class="h-1.5 w-1.5 rounded-full bg-green-600"
            :title="`${tab.label} has text`"
          />
          <span
            v-else-if="typeof badges?.[tab.id] === 'number'"
            class="rounded-full bg-neutral-100 px-[5px] font-mono text-[10.5px] font-normal text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
          >
            {{ badges?.[tab.id] }}
          </span>
        </button>
      </div>
      <span class="flex-1" />
      <!-- Each tab's own tools, filled by its first panel (layout/drawerTabContext.ts). All are in
           the DOM so a panel can teleport into its tab's before that tab has ever been shown. -->
      <span
        v-for="tab in tabs"
        v-show="state.open && activeTab === tab.id"
        :key="tab.id"
        :ref="(el) => (toolEls[tab.id] = el as HTMLElement | null)"
        class="mr-1.5 flex min-w-0 items-center gap-2"
      />
      <button
        type="button"
        class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        :aria-expanded="state.open"
        :aria-label="state.open ? 'Close results' : 'Open results'"
        :title="state.open ? 'Close the results' : 'Open the results'"
        @click="toggle"
      >
        <svg
          class="h-4 w-4 transition-transform duration-150"
          :class="{ 'rotate-180': state.open }"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
    </div>

    <div
      v-for="tab in tabs"
      v-show="state.open && activeTab === tab.id"
      :id="`drawer-panel-${tab.id}`"
      :key="tab.id"
      role="tabpanel"
      :aria-labelledby="`drawer-tab-${tab.id}`"
      class="min-h-0 flex-auto overflow-y-auto border-t border-neutral-200 dark:border-neutral-800"
    >
      <DrawerTabHost :tools="toolEls[tab.id] ?? null">
        <slot :name="`tab-${tab.id}`" />
      </DrawerTabHost>
    </div>

  </section>
</template>

<script setup lang="ts">
/**
 * Shared panel chrome: a rounded card with a tinted round icon, its title, a disclosure chevron,
 * and the body underneath. Thirty-odd components render through this, so the panel language of
 * Joost's 2026-10-12 mockups is applied here once rather than in each of them.
 *
 * The icon and its accent come from the *title* by default (panels/panelIcons.ts), which is what
 * gave every panel in the app the new header without thirty-four template edits; a panel that wants
 * something else passes `icon` and `tone`, and a new panel should do that rather than add a row to
 * that table.
 *
 * Two layout rules the old version did not have, both from the mockup. The header carries its own
 * padding and the body carries its own, instead of one padding around the whole card — the header's
 * hover target then runs the full width of the card, and a collapsed panel is exactly its header
 * tall. And the title row is `h-11`, so a column of collapsed panels is a regular stack.
 *
 * `header-right` is still for controls that must stay clickable without toggling the body (date
 * pickers, a count badge, a numeric input) — see OtherPeaksTable.
 */
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import PanelIcon from './PanelIcon.vue'
import ToolbarIcon from './ToolbarIcon.vue'
import { panelIconFor, type PanelIconName } from '../panels/panelIcons'
import { panelSlug } from '../panels/panelOrder'
import { RAIL_ITEM_KEY } from '../layout/railItemContext'
import { DRAWER_TAB_KEY } from '../layout/drawerTabContext'
import { usePanelHost } from '../composables/usePanelHost'
import type { MeasurementKindTone } from '../measurements/kinds'

const props = withDefaults(
  defineProps<{
    title: string
    /**
     * A lighter-weight continuation of the title, set in grey beside it: the unit a range panel is
     * expressed in. "Gain range" + "(dB)" rather than one string, so the unit does not compete with
     * the name — the mockup's own treatment.
     */
    suffix?: string
    /** `xs` is the compact panel used inside a chart column: 24 px icon, 13 px title. */
    size?: 'xs' | 'sm'
    /** Kept for the four callers that asked for a roomier body; `p-4` widens the body's padding. */
    padding?: 'p-3' | 'p-4'
    defaultOpen?: boolean
    /** Override the title-derived icon. */
    icon?: PanelIconName
    /** Override the title-derived accent. */
    tone?: MeasurementKindTone
    /**
     * What the panel is, in a sentence, shown on hovering its icon.
     *
     * <p><b>Where a panel’s explanatory caption goes.</b> A rail whose sections each carry a
     * paragraph explaining how their controls work spends a great deal of height on text a reader
     * needs once — so the explanation moves here and the icon becomes the place to hover for it
     * (asked for 2026-11-19). What does <em>not</em> move is anything the panel is saying about the
     * present: a warning, a count, a state line. The rule is <b>state stays on screen, explanation
     * moves to the hint</b>, and it decides each case on its own.</p>
     *
     * <p>On a wrapper around the icon rather than on the header button, because that is what was
     * asked for and because <code>PanelIcon</code> is <code>aria-hidden</code> with no
     * <code>title</code> of its own — a title written at its call site would land on a hidden
     * element. The same sentence is repeated into a visually hidden span beside the title, so the
     * explanation is still in the accessibility tree rather than only in a tooltip.</p>
     */
    hint?: string
    /**
     * What this panel is called in the stored rail order, for the panels whose heading is
     * <em>computed</em>.
     *
     * <p>The default is a slug of the title, which is stable for the thirty-odd panels whose
     * heading is a constant. It is not stable for the handful that spell a setting into their
     * name — "dB range" against "Distortion range", "Time window (ms)" against "(µs)" — and
     * those must declare one here, or their place in the rail is lost the moment that setting
     * is touched. See panels/panelOrder.ts.</p>
     */
    panelId?: string
  }>(),
  { size: 'sm', padding: 'p-3', defaultOpen: true },
)

const open = ref(props.defaultOpen)

/**
 * Where this panel is drawn when it sits in the icon-rail frame (IconRailLayout.vue), or null on
 * every screen that does not use it — on those nothing below changes. Only the section that claims
 * the host's chrome gets a placement; a second section in the same host is an ordinary panel inside
 * it (layout/railItemContext.ts). Claimed in setup, synchronously, so the first section in the
 * template is the one that wins — and when it unmounts the next one still mounted takes over.
 */
const railItem = inject(RAIL_ITEM_KEY, null)
const railClaim = railItem?.claim() ?? null
const railPlacement = computed(() => (railClaim?.owns.value && railItem ? railItem.placement.value : null))
/** A fly-out is always open — it was opened to be read — and draws no frame of its own: the host is the card. */
const floating = computed(() => railPlacement.value === 'flyout')
/** Pinned on either side of the chart (Joost, 2026-12-11: a pinned panel can sit on the right). */
const isPinned = computed(() => railPlacement.value === 'pinned' || railPlacement.value === 'pinned-right')

/**
 * The first section in a results-drawer tab (layout/drawerTabContext.ts) is drawn bare: the tab
 * strip already names it, so it has no header, no border and no way to fold, and its header tools
 * are moved into the strip. Null on every other screen and in every other place.
 */
const drawerTab = railItem ? null : inject(DRAWER_TAB_KEY, null)
const bare = drawerTab?.claim() ?? false
const drawerTools = computed(() => (bare ? (drawerTab?.tools.value ?? null) : null))

function toggleOpen() {
  if (!floating.value) open.value = !open.value
}

const derived = computed(() => panelIconFor(props.title))
const icon = computed(() => props.icon ?? derived.value.icon)
const tone = computed(() => props.tone ?? derived.value.tone)

const bodyPadding = computed(() => (props.padding === 'p-4' ? 'px-4 pb-4' : 'px-3.5 pb-3.5'))

const id = computed(() => props.panelId ?? panelSlug(props.title))

const root = ref<HTMLElement | null>(null)

/**
 * Whether this panel can be dragged into a different place, which only the panels of a
 * measurement screen's two rails can.
 *
 * <p>Decided from the DOM at mount rather than from a prop. A prop would have to be threaded
 * through every one of the thirty-odd call sites. (This note used to say an injection could not
 * work either, slot content belonging to App.vue; that is wrong — a component's injections come
 * from whichever component <em>renders</em> it, which is how the icon-rail host reaches this panel,
 * measured 2026-12-08. The DOM test was kept because it already worked.) The rail marks itself,
 * and a panel asks whether it is in one. The second test is what keeps a section nested inside
 * another panel's body out of it.</p>
 */
const inRail = ref(false)
/**
 * In a panel window of its own (layout/panelWindows.ts) there is no rail to reorder in, and an HTML
 * drag started there drops into that window's own document, where nothing accepts it and Firefox
 * follows the dragged text as an address — the fault the Readouts tiles had (2026-12-11). So the
 * grip is not drawn there.
 */
const panelHost = usePanelHost()
const inPanelWindow = computed(() => panelHost.value !== window)

/**
 * True only while the grip is held, which is what makes the <em>grip</em> the handle rather
 * than the whole panel — the measurement sidebar's own rule, and for its reason: a draggable
 * card cannot have its text selected, and a press anywhere in a settings panel would start a
 * drag instead of working the control under it.
 */
const armed = ref(false)

function disarm() {
  armed.value = false
}

onMounted(() => {
  const el = root.value
  inRail.value =
    el?.closest('[data-panel-rail]') != null && el?.parentElement?.closest('[data-panel-id]') == null
  // On the window, because a press released outside the panel would otherwise leave it armed
  // for the next unrelated drag.
  window.addEventListener('mouseup', disarm)
})

onBeforeUnmount(() => {
  window.removeEventListener('mouseup', disarm)
  railClaim?.release()
  if (bare) drawerTab?.release()
})
</script>

<template>
  <section
    ref="root"
    class="panel-surface group/panel relative overflow-hidden"
    :class="floating || bare ? '' : 'rounded-xl border border-neutral-200 dark:border-neutral-800'"
    :data-panel-id="id"
    :draggable="armed ? 'true' : undefined"
  >
    <!-- The grip, and only in a rail. Two decisions. It appears on hovering the panel rather
         than standing there always, because thirty-odd panels each carrying a visible handle is
         a column of furniture — the measurement sidebar's own grip already works this way. And
         it is laid *over* the header's left padding rather than put in the row: a 20 px handle
         in the flow pushes the icon and the title of every rail panel across, which is a change
         to the look of every screen bought for a control that is not even visible most of the
         time. Absolutely positioned, nothing moves. -->
    <button
      v-if="inRail && !floating && !inPanelWindow"
      type="button"
      class="absolute left-0 top-0 z-10 flex w-3 cursor-grab items-center justify-center text-neutral-300 opacity-0 transition-opacity hover:text-neutral-500 focus-visible:opacity-100 group-hover/panel:opacity-100 dark:text-neutral-600 dark:hover:text-neutral-300"
      :class="size === 'xs' ? 'h-10' : 'h-11'"
      title="Drag to move this panel up or down the rail. The order is kept for every measurement of this kind."
      aria-label="Reorder this panel"
      @mousedown="armed = true"
    >
      <svg width="8" height="14" viewBox="0 0 8 14" fill="currentColor" aria-hidden="true">
        <circle cx="1.6" cy="2" r="1.1" /><circle cx="6.4" cy="2" r="1.1" />
        <circle cx="1.6" cy="7" r="1.1" /><circle cx="6.4" cy="7" r="1.1" />
        <circle cx="1.6" cy="12" r="1.1" /><circle cx="6.4" cy="12" r="1.1" />
      </svg>
    </button>
    <!-- Bare in a drawer tab: only the header's tools survive, moved into the tab strip. Rendered
         here, in place, for the moment before the strip exists, and moved once it does. -->
    <Teleport v-if="bare && $slots['header-right']" :to="drawerTools ?? 'body'" :disabled="drawerTools === null">
      <div class="flex min-w-0 items-center gap-2" :class="drawerTools === null ? 'px-3.5 pt-3' : ''">
        <slot name="header-right" />
      </div>
    </Teleport>
    <div v-if="!bare" class="flex items-center gap-2.5 pl-3 pr-1.5" :class="size === 'xs' ? 'h-10' : 'h-11'">
      <!-- The title and its icon are one button: the whole left of the header toggles the body,
           which is a far easier target than the chevron and is what the mockup implies by putting
           no affordance on the title itself. -->
      <button
        type="button"
        class="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        :class="floating ? 'cursor-default' : ''"
        @click="toggleOpen"
      >
        <!-- The hint hangs on a wrapper, not on PanelIcon: that component is aria-hidden and takes
             no title, so one written at its call site would land on a hidden element. The sr-only
             copy keeps the sentence in the accessibility tree, where a tooltip never is. -->
        <span v-if="hint" :title="hint" class="flex shrink-0 cursor-help">
          <PanelIcon :icon="icon" :tone="tone" :size="size === 'xs' ? 24 : 28" />
        </span>
        <PanelIcon v-else :icon="icon" :tone="tone" :size="size === 'xs' ? 24 : 28" />
        <h2
          class="min-w-0 truncate font-semibold text-neutral-900 dark:text-neutral-100"
          :class="size === 'xs' ? 'text-[13px]' : 'text-sm'"
        >
          {{ title }}
          <span v-if="suffix" class="font-normal text-neutral-500 dark:text-neutral-400">{{ suffix }}</span>
        </h2>
      </button>
      <!-- Outside the button on purpose: inside it, the sentence joins the toggle's accessible
           name, so a screen-reader user tabbing to a collapse control hears a whole paragraph. Out
           here it is read as the header's own text, where the explanation belongs. -->
      <span v-if="hint" class="sr-only">{{ hint }}</span>
      <div class="flex shrink-0 items-center gap-2">
        <slot name="header-right" />
        <!-- The icon-rail frame's pin: outlined in blue while pinned, the handover's own signal
             softened from the solid blue-600 the handover drew, which shouted on every pinned panel
             (Joost, 2026-12-10). Pinned, the
             panel keeps its chevron (a stack of pinned panels is a column you can fold), floating
             it takes the × instead, a fly-out having nothing to fold. -->
        <!-- Pinned on either side, or in a window of its own (layout/dock.ts): to the other side,
             and into or out of a window, where the frame offers them. -->
        <button
          v-if="isPinned && railItem?.toggleSide"
          type="button"
          class="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          :aria-label="railPlacement === 'pinned-right' ? `Move ${title} to the left of the chart` : `Move ${title} to the right of the chart`"
          :title="railPlacement === 'pinned-right' ? 'Move to the left of the chart' : 'Move to the right of the chart'"
          @click="railItem?.toggleSide?.()"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M7 7h13M16 3l4 4-4 4M17 17H4M8 13l-4 4 4 4" />
          </svg>
        </button>
        <button
          v-if="(isPinned || railPlacement === 'window') && railItem?.toggleWindow"
          type="button"
          class="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          :aria-label="railPlacement === 'window' ? `Put ${title} back beside the chart` : `Open ${title} in a window of its own`"
          :title="railPlacement === 'window' ? 'Back into the page, where it was' : 'In a window of its own, for a second monitor'"
          @click="railItem?.toggleWindow?.()"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path v-if="railPlacement === 'window'" d="M4 4h16v16H4zM9 15l6-6M9 9h6v6" />
            <path v-else d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
          </svg>
        </button>
        <button
          v-if="railPlacement !== null && railPlacement !== 'window'"
          type="button"
          class="flex h-8 w-8 items-center justify-center rounded-lg"
          :class="
            isPinned
              ? 'border border-blue-400 bg-blue-50 text-blue-600 hover:bg-blue-100 dark:border-blue-400/70 dark:bg-blue-400/10 dark:text-blue-300 dark:hover:bg-blue-400/20'
              : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100'
          "
          :aria-pressed="isPinned"
          :aria-label="isPinned ? `Unpin ${title}` : `Pin ${title} beside the chart`"
          :title="
            isPinned
              ? 'Unpin: the panel floats over the chart again and the chart takes the width back.'
              : 'Pin beside the chart: it stays open while you work and the chart makes room for it.'
          "
          @click="railItem?.togglePin()"
        >
          <ToolbarIcon name="pin" />
        </button>
        <button
          v-if="floating"
          type="button"
          class="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          :aria-label="`Close ${title}`"
          title="Close (Esc)"
          @click="railItem?.close()"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <button
          v-if="!floating"
          type="button"
          class="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          :aria-expanded="open"
          :title="open ? 'Collapse' : 'Expand'"
          @click="open = !open"
        >
          <svg
            class="h-4 w-4 transition-transform duration-150"
            :class="{ '-rotate-90': !open }"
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
    </div>
    <div v-show="open || floating || bare" class="flex flex-col gap-3" :class="bare ? 'px-3.5 py-3' : ['pt-0.5', bodyPadding]">
      <slot />
    </div>
    <!-- The footer strip of the mockup's settings panels: what the form adds up to — the analysis
         the sweep will run at, and how long it will take — on the page's own ground, bled out to
         the card's edges under a rule. It is deliberately outside the padded body, because a
         summary indented like a field reads as one more setting. -->
    <div
      v-if="$slots.footer"
      v-show="open || floating || bare"
      class="flex flex-col gap-1.5 border-t border-neutral-200 px-3.5 py-2.5 text-[12px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400"
      :style="{ backgroundColor: 'var(--surface-ground)' }"
    >
      <slot name="footer" />
    </div>
  </section>
</template>

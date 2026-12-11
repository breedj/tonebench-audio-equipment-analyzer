<script setup lang="ts">
/**
 * The ⋯ on a History row (Joost, 2026-12-09): the row's actions — Edit, Re-analyse, the CSV links,
 * Report and Delete — in one menu instead of a run of buttons, so a result is one row and its
 * actions do not take the width its name and date need.
 *
 * <p><b>Teleported to the page and positioned by hand</b>, as the stepper grid is: the list sits in
 * the results drawer's body, which scrolls, so a menu drawn inside it would be clipped at the
 * drawer's edge on the last rows. It opens below the button, or above it where the window has no
 * room, and closes on Esc, a press outside, or the page scrolling under it.</p>
 *
 * <p>Delete keeps the inline confirm the old row had: the first press turns the item into
 * <i>Move to trash</i> / <i>Cancel</i>, the second does it. It is a trash and can be restored, so a
 * confirm rather than a dialog.</p>
 */
import { nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'

const props = defineProps<{
  /** What the menu is for, for its button's accessible name. */
  name: string
  /** The CSV downloads: one for most kinds, three for an impulse response. */
  csvLinks: readonly { label: string; href: string; title?: string }[]
  /** Shown only for an imported simulation the screen can re-analyse. */
  canReanalyse: boolean
  reanalyseTitle?: string
}>()

const emit = defineEmits<{ edit: []; reanalyse: []; report: []; delete: [] }>()

const open = ref(false)
const confirming = ref(false)
const button = ref<HTMLButtonElement | null>(null)
const menu = ref<HTMLElement | null>(null)
const position = ref<Record<string, string>>({})
/**
 * The document the button is in: the app's own, or a panel window's when the History tab has been
 * moved into one (layout/panelWindows.ts). The list is teleported into that document's body and
 * listens to that window, or it would open on the other screen.
 */
const host = shallowRef<Document>(document)
const hostWindow = () => host.value.defaultView ?? window

/** Roughly the menu's height, for deciding whether it fits below; only the side is chosen by it. */
const ESTIMATED_MENU_PX = 230

function place() {
  const rect = button.value?.getBoundingClientRect()
  if (!rect) return
  const view = hostWindow()
  const right = `${Math.max(8, view.innerWidth - rect.right)}px`
  position.value =
    rect.bottom + 4 + ESTIMATED_MENU_PX <= view.innerHeight
      ? { top: `${rect.bottom + 4}px`, right }
      : { bottom: `${view.innerHeight - rect.top + 4}px`, right }
}

function items(): HTMLElement[] {
  return Array.from(menu.value?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
}

async function show() {
  host.value = button.value?.ownerDocument ?? document
  place()
  confirming.value = false
  open.value = true
  host.value.addEventListener('pointerdown', onOutside, true)
  hostWindow().addEventListener('keydown', onKey, true)
  hostWindow().addEventListener('scroll', close, true)
  hostWindow().addEventListener('resize', close)
  await nextTick()
  items()[0]?.focus()
}

function close() {
  if (!open.value) return
  open.value = false
  confirming.value = false
  host.value.removeEventListener('pointerdown', onOutside, true)
  hostWindow().removeEventListener('keydown', onKey, true)
  hostWindow().removeEventListener('scroll', close, true)
  hostWindow().removeEventListener('resize', close)
}

function toggle() {
  if (open.value) close()
  else void show()
}

function onOutside(event: PointerEvent) {
  const target = event.target as Node | null
  if (target && (menu.value?.contains(target) || button.value?.contains(target))) return
  close()
}

/** Esc closes this menu and nothing under it (captured and handled, the toolbar popovers' rule). */
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
    button.value?.focus()
    return
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    const list = items()
    if (list.length === 0) return
    event.preventDefault()
    const at = list.indexOf(host.value.activeElement as HTMLElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    list[(at + step + list.length) % list.length]?.focus()
  }
}

function choose(action: 'edit' | 'reanalyse' | 'report') {
  close()
  if (action === 'edit') emit('edit')
  else if (action === 'reanalyse') emit('reanalyse')
  else emit('report')
}

async function askDelete() {
  confirming.value = true
  await nextTick()
  items()[0]?.focus()
}

function confirmDelete() {
  close()
  emit('delete')
}

onBeforeUnmount(close)

</script>

<template>
  <button
    ref="button"
    type="button"
    class="flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
    :class="open ? 'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100' : ''"
    aria-haspopup="menu"
    :aria-expanded="open"
    :aria-label="`Actions for ${name}`"
    title="Edit, export, report or delete"
    @click="toggle"
  >
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
    </svg>
  </button>
  <Teleport :to="host.body">
    <div
      v-if="open"
      ref="menu"
      role="menu"
      :aria-label="`Actions for ${name}`"
      class="toolbar-popover panel-surface fixed z-50 flex min-w-[11rem] flex-col rounded-lg border border-neutral-200 p-1 text-[13px] dark:border-neutral-700"
      :style="position"
      data-history-row-menu
    >
      <template v-if="!confirming">
        <button type="button" role="menuitem" class="history-menu-item" @click="choose('edit')">Edit…</button>
        <button
          v-if="canReanalyse"
          type="button"
          role="menuitem"
          class="history-menu-item"
          :title="reanalyseTitle"
          @click="choose('reanalyse')"
        >
          Re-analyse…
        </button>
        <a
          v-for="link in csvLinks"
          :key="link.href"
          role="menuitem"
          class="history-menu-item"
          :href="link.href"
          :title="link.title"
          download
          @click="close"
        >
          {{ link.label }}
        </a>
        <button type="button" role="menuitem" class="history-menu-item" title="A PDF report of this stored result." @click="choose('report')">
          Report…
        </button>
        <div class="my-1 border-t border-neutral-200 dark:border-neutral-700" role="separator" />
        <button
          type="button"
          role="menuitem"
          class="history-menu-item text-red-700 dark:text-red-400"
          title="Moves this result to the trash, where it can be restored."
          @click="askDelete"
        >
          Delete
        </button>
      </template>
      <template v-else>
        <p class="px-2.5 py-1.5 text-[12px] text-neutral-500 dark:text-neutral-400">Move "{{ name }}" to the trash?</p>
        <button type="button" role="menuitem" class="history-menu-item font-semibold text-red-700 dark:text-red-400" @click="confirmDelete">
          Move to trash
        </button>
        <button type="button" role="menuitem" class="history-menu-item" @click="confirming = false">Cancel</button>
      </template>
    </div>
  </Teleport>
</template>

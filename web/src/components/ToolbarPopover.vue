<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'

/**
 * A chart-toolbar button with a panel hanging under it — the narrow-design frame's Set axis popover
 * and View menu (HANDOVER.md §2.5): white, 12 px radius, the popover shadow, right-aligned to its
 * button so it never runs off the card's right edge.
 *
 * <p><b>Esc and click-outside close it, and the Esc is taken in the capture phase and
 * <code>preventDefault</code>ed</b>, which is what keeps one key press from also closing a rail
 * fly-out: <code>IconRailLayout</code> listens on the window in the bubble phase and ignores a
 * key somebody has already handled. A press inside an open dialog or outside the app root (a
 * teleported popover of a control inside this one) is not "outside".</p>
 *
 * <p>The panel is rendered only while open — unlike the rail's panels, it holds nothing that must
 * survive being closed: every control in it is a view of a store, and its drafts are reseeded each
 * time it opens.</p>
 */
const props = defineProps<{
  /** What the panel is, for its `aria-label`. */
  label: string
  /** `menu` for a list of switches, `dialog` for a small form. */
  role?: 'menu' | 'dialog'
  /** The panel's width in px. */
  width?: number
  /**
   * Which edge of the button the panel lines up with. Right by default, for a toolbar button at the
   * right of a card; left for one near the card's left edge, a legend chip say, where a
   * right-aligned panel would run off the card.
   */
  align?: 'left' | 'right'
}>()

const emit = defineEmits<{ opened: []; closed: [] }>()

const open = ref(false)
const root = ref<HTMLElement | null>(null)

function toggle() {
  open.value = !open.value
}
function close() {
  open.value = false
}

/**
 * The document the popover is in: the app's own, or a panel window's (layout/panelWindows.ts),
 * whose root also carries `id="app"`. Taken when it opens, so its listeners go on the window the
 * press and the key will happen in.
 */
let host: Document = document

function onPointerDown(event: PointerEvent) {
  const target = event.target
  // `Element` is per window: a press in a panel window is an element of that window's realm.
  if (!target || typeof (target as Element).closest !== 'function') return
  const el = target as Element
  if (root.value?.contains(el)) return
  if (el.closest('dialog')) return
  if (!host.getElementById('app')?.contains(el)) return
  close()
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented) return
  if (host.querySelector('dialog[open]')) return
  event.preventDefault()
  close()
}

watch(open, (isOpen) => {
  if (isOpen) {
    host = root.value?.ownerDocument ?? document
    host.addEventListener('pointerdown', onPointerDown, true)
    ;(host.defaultView ?? window).addEventListener('keydown', onKeydown, true)
    emit('opened')
  } else {
    host.removeEventListener('pointerdown', onPointerDown, true)
    ;(host.defaultView ?? window).removeEventListener('keydown', onKeydown, true)
    emit('closed')
  }
})

onBeforeUnmount(() => {
  host.removeEventListener('pointerdown', onPointerDown, true)
  ;(host.defaultView ?? window).removeEventListener('keydown', onKeydown, true)
})

defineExpose({ close })
</script>

<template>
  <div ref="root" class="relative shrink-0">
    <slot name="button" :open="open" :toggle="toggle" />
    <div
      v-if="open"
      :role="props.role ?? 'dialog'"
      :aria-label="props.label"
      class="toolbar-popover absolute top-full z-30 mt-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700"
      :class="props.align === 'left' ? 'left-0' : 'right-0'"
      :style="{ width: `${props.width ?? 260}px`, backgroundColor: 'var(--surface-panel)' }"
    >
      <slot :close="close" />
    </div>
  </div>
</template>

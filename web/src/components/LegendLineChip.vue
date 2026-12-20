<script setup lang="ts">
import { computed } from 'vue'
import {
  LINE_ROLES,
  resolveLineStyle,
  resolvedDashName,
  resultLineKey,
  type LineDash,
  type LineStyleOverride,
} from '../charts/lineStyles'
import { useAppTheme } from '../composables/useAppTheme'
import { useLineStyles } from '../composables/useLineStyles'
import type { OverlayEntry } from '../composables/useMeasurements'
import { SWEEP_OVERLAY_DASH, dashAttr, familyRunDash, familyRunDashName } from '../measurements/sweepOverlayStyles'
import LineStylePicker from './LineStylePicker.vue'

/**
 * One chip on a legend row (the curve screens -- CMRR, input noise, monitor, wow & flutter, pot
 * tracking -- and the impulse screen's curve views):
 * the line's sample, which opens its picker, then the chip's own text -- a switch where `pressed`
 * is given, a plain label where it is not.
 *
 * <p>Either a <b>role</b> (charts/lineStyles.ts), changed on the open measurement under that role's
 * key, or a <b>stored run</b>, whose style -- and only its style, the colour being its input's -- is
 * changed under `result:<id>:run` and follows it to whatever slot it is drawn in. A run that is not
 * drawn has no picker, only the dash it would take, as on the impedance card.</p>
 */
const props = withDefaults(
  defineProps<{
    role?: string
    /**
     * A stored run: its id, the screen's drawn list, whether a live run is drawn, the role run 0
     * stands in for, and the family whose `<family>.run.N` roles it takes (`curve` where absent).
     */
    run?: { id: number; drawn: OverlayEntry[]; liveDrawn: boolean; quantityRole: string; family?: string } | null
    /** True / false: a switch in that state. Absent: a label, not a switch. */
    pressed?: boolean
    title: string
    /** The picker's heading where it should not be the role's own label: a stored run's name. */
    label?: string
  }>(),
  { role: undefined, run: null, pressed: undefined, label: undefined },
)

const emit = defineEmits<{ toggle: [] }>()

const { isDark } = useAppTheme()
const { settings, overrides, setOverride } = useLineStyles()

const CHIP = 'inline-flex h-[26px] shrink-0 items-center gap-0 rounded-full border pl-1 pr-2.5 text-[12px] font-medium'
const CHIP_ON = 'border-neutral-300 text-neutral-800 dark:border-neutral-600 dark:text-neutral-100'
const CHIP_OFF = 'border-neutral-200 text-neutral-400 dark:border-neutral-800 dark:text-neutral-500'

const line = computed(() => {
  const run = props.run
  if (run) {
    const key = resultLineKey(run.id, 'run')
    const family = run.family ?? 'curve'
    const dash = familyRunDash(family, run.drawn, run.id, run.liveDrawn, run.quantityRole, settings.value, overrides.value)
    return {
      key,
      label: props.label ?? 'Stored run',
      color: 'currentColor',
      dash: dash ?? undefined,
      dashName: familyRunDashName(family, run.drawn, run.id, run.liveDrawn, run.quantityRole, settings.value, overrides.value) as LineDash,
      overridden: overrides.value[key]?.dash != null,
      colourOnly: false,
      styleOnly: true,
      // A run not drawn takes no slot, so it has no dash of its own yet: the first one's, as before.
      drawn: dash !== null,
    }
  }
  const role = props.role!
  const resolved = resolveLineStyle(role, isDark.value, settings.value, overrides.value)
  return {
    key: role,
    label: props.label ?? LINE_ROLES[role]?.label ?? role,
    color: resolved.color,
    dash: resolved.dash,
    dashName: resolvedDashName(role, settings.value, overrides.value),
    overridden: overrides.value[role] !== undefined,
    colourOnly: LINE_ROLES[role]?.colourOnly === true,
    styleOnly: LINE_ROLES[role]?.styleOnly === true,
    drawn: true,
  }
})

function change(override: LineStyleOverride) {
  const l = line.value
  const picked = l.styleOnly ? { dash: override.dash } : l.colourOnly ? { color: override.color } : override
  setOverride(l.key, { ...overrides.value[l.key], ...picked })
}
</script>

<template>
  <span :class="[CHIP, pressed === false ? CHIP_OFF : CHIP_ON]" :title="title">
    <LineStylePicker
      v-if="line.drawn"
      :label="line.label"
      :color="line.color"
      :dash="line.dash"
      :dash-name="line.dashName"
      :colour-only="line.colourOnly"
      :style-only="line.styleOnly"
      :overridden="line.overridden"
      @change="change"
      @reset="setOverride(line.key, null)"
    />
    <svg v-else width="16" height="6" viewBox="0 0 16 6" aria-hidden="true" class="mx-1 shrink-0 overflow-visible">
      <line x1="0" y1="3" x2="16" y2="3" stroke="currentColor" stroke-width="1.5" :stroke-dasharray="dashAttr(SWEEP_OVERLAY_DASH[0])" />
    </svg>
    <button
      v-if="pressed !== undefined"
      type="button"
      class="ml-1 flex h-full min-w-0 items-center gap-1 truncate"
      :aria-pressed="pressed"
      @click="emit('toggle')"
    >
      <slot />
    </button>
    <span v-else class="ml-1 flex min-w-0 items-center gap-1 truncate"><slot /></span>
  </span>
</template>

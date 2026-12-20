<script setup lang="ts">
import { ref } from 'vue'
import { LINE_DASHES, LINE_ROLES, dashArrayAttr, lineRoleGroups, resolveLineStyle, resolvedDashName, type LineDash } from '../charts/lineStyles'
import { useLineStyles } from '../composables/useLineStyles'
import { useAppTheme } from '../composables/useAppTheme'

/**
 * Configuration ▸ Chart lines: the bench's own colour and style for every line a chart draws
 * (charts/lineStyles.ts). A measurement's own choices, made from the legend chips on its chart, win
 * over these; Reset puts a row back on the built-in colour.
 *
 * <p>Two colours per row because a report and a screenshot are always drawn in the light theme: a
 * colour chosen to read on the dark well could vanish on paper, so each theme gets its own. Every
 * change is written at once — this is a list of independent settings, not a form with a Save.</p>
 */
const { settings, setSetting, resetAll } = useLineStyles()
// The sample beside each name is drawn in the theme on screen, a light-theme near-black THD being
// invisible on the dark page; the two colour boxes beside it say both.
const { isDark } = useAppTheme()
const groups = lineRoleGroups()
const error = ref<string | null>(null)
const openGroups = ref<Record<string, boolean>>({ [groups[0]?.group ?? '']: true })

async function write(action: () => Promise<void>) {
  error.value = null
  try {
    await action()
  } catch (e) {
    error.value = `Could not save the line styles: ${(e as Error).message}`
  }
}

function colorOf(role: string, dark: boolean): string {
  return resolveLineStyle(role, dark, settings.value).color
}
function setColor(role: string, theme: 'light' | 'dark', value: string) {
  void write(() => setSetting(role, { ...settings.value[role], [theme]: value }))
}
function setDash(role: string, value: string) {
  void write(() => setSetting(role, { ...settings.value[role], dash: value as LineDash }))
}
function swatchDash(role: string): string | undefined {
  return dashArrayAttr(resolveLineStyle(role, false, settings.value).dash)
}
</script>

<template>
  <div class="flex flex-col gap-3" data-chart-lines-settings>
    <p class="text-[12px] text-neutral-600 dark:text-neutral-400">
      The colour and line style every chart draws each line in. A measurement can still change a line for itself from the
      swatch on its chart's legend, which wins over these. The light colour is also what reports and screenshots use.
    </p>

    <section v-for="g in groups" :key="g.group" class="rounded-lg border border-neutral-200 dark:border-neutral-700">
      <button
        type="button"
        class="flex w-full items-center justify-between px-3 py-2 text-left text-[12.5px] font-semibold"
        :aria-expanded="openGroups[g.group] === true"
        @click="openGroups[g.group] = !openGroups[g.group]"
      >
        {{ g.group }}
        <span class="text-[11px] font-normal text-neutral-500">{{ openGroups[g.group] ? 'Hide' : `${g.roles.length} lines` }}</span>
      </button>
      <table v-if="openGroups[g.group]" class="w-full border-t border-neutral-100 text-[12px] dark:border-neutral-800">
        <thead>
          <tr class="text-left text-[11px] uppercase tracking-[0.05em] text-neutral-500">
            <th class="px-3 py-1.5 font-semibold">Line</th>
            <th class="px-2 py-1.5 font-semibold">Light</th>
            <th class="px-2 py-1.5 font-semibold">Dark</th>
            <th class="px-2 py-1.5 font-semibold">Style</th>
            <th class="px-2 py-1.5"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="{ id, role } in g.roles" :key="id" class="border-t border-neutral-100 dark:border-neutral-800">
            <td class="px-3 py-1">
              <span class="inline-flex items-center gap-2">
                <svg width="34" height="6" viewBox="0 0 34 6" aria-hidden="true" class="overflow-visible">
                  <line x1="0" y1="3" x2="34" y2="3" :stroke="role.styleOnly ? 'currentColor' : colorOf(id, isDark)" :stroke-width="role.styleOnly ? 1.5 : 2.5" :stroke-dasharray="swatchDash(id)" />
                </svg>
                {{ role.label }}
              </span>
            </td>
            <td class="px-2 py-1">
              <span v-if="role.styleOnly" class="text-[11px] text-neutral-500" :title="role.note?.title ?? 'Drawn in each quantity\'s own colour; told apart by its style.'">{{ role.note?.text ?? 'By quantity' }}</span>
              <input
                v-else
                type="color"
                :value="colorOf(id, false)"
                :aria-label="`${role.label}, light theme`"
                class="h-6 w-10 cursor-pointer rounded border border-neutral-300 p-0.5 dark:border-neutral-600"
                @change="setColor(id, 'light', ($event.target as HTMLInputElement).value)"
              />
            </td>
            <td class="px-2 py-1">
              <span v-if="role.styleOnly" class="text-[11px] text-neutral-500" title="Drawn in each quantity's own colour; told apart by its style."></span>
              <input
                v-else
                type="color"
                :value="colorOf(id, true)"
                :aria-label="`${role.label}, dark theme`"
                class="h-6 w-10 cursor-pointer rounded border border-neutral-300 p-0.5 dark:border-neutral-600"
                @change="setColor(id, 'dark', ($event.target as HTMLInputElement).value)"
              />
            </td>
            <td class="px-2 py-1">
              <select
                v-if="!role.colourOnly"
                :value="resolvedDashName(id, settings)"
                :aria-label="`${role.label}, line style`"
                class="w-28 rounded border border-neutral-300 px-1.5 py-0.5 dark:border-neutral-700"
                @change="setDash(id, ($event.target as HTMLSelectElement).value)"
              >
                <option v-for="d in LINE_DASHES" :key="d.id" :value="d.id">{{ d.label }}</option>
              </select>
              <span v-else class="text-[11px] text-neutral-500" :title="role.note?.title ?? 'This line\'s style is set by what it shows, such as which input it is.'">{{ role.note?.text ?? 'By channel' }}</span>
            </td>
            <td class="px-2 py-1 text-right">
              <button
                type="button"
                class="rounded border border-neutral-300 px-2 py-0.5 text-[11.5px] disabled:opacity-40 dark:border-neutral-700"
                :disabled="!settings[id]"
                :title="`Back to the built-in ${LINE_ROLES[id]?.light}.`"
                @click="write(() => setSetting(id, null))"
              >
                Reset
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <div class="flex items-center justify-between gap-3">
      <p v-if="error" class="text-[12px] text-red-600 dark:text-red-400">{{ error }}</p>
      <span v-else></span>
      <button
        type="button"
        class="rounded border border-neutral-300 px-2.5 py-1 text-[12px] disabled:opacity-40 dark:border-neutral-700"
        :disabled="Object.keys(settings).length === 0"
        @click="write(resetAll)"
      >
        Reset all to built-in
      </button>
    </div>
  </div>
</template>

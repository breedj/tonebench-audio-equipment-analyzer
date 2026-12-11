<script setup lang="ts">
import { computed } from 'vue'
import type { DeviceStatus } from '../api/client'
import type { MeasurementKindTone } from '../measurements/kinds'
import { deviceIdentityRows } from '../device/statusReadout'
import PanelIcon from './PanelIcon.vue'

/**
 * What the open analyzer called itself — name, serial number, firmware — at the top of the QA40x and
 * sound-card settings dialogs. On the status bar until 2026-12-11 (Joost): read once at connect and
 * never changing, they spent the bar's width on figures nobody reads twice, and the analyzer's own
 * dialog is where somebody looking for its serial number goes.
 *
 * The rows are `deviceIdentityRows`, which is where which rows exist is decided and tested. Fed the
 * app's own status, never a poll of its own.
 */
const props = defineProps<{ status: DeviceStatus | null; tone: MeasurementKindTone }>()

const rows = computed(() => deviceIdentityRows(props.status))
</script>

<template>
  <section class="sc-section">
    <div class="sc-head">
      <PanelIcon icon="info" :tone="props.tone" />
      <h3 class="m-0 flex-1 text-sm font-semibold text-neutral-900 dark:text-neutral-100">Connected analyzer</h3>
    </div>
    <div class="sc-body">
      <div v-for="row in rows" :key="row.key" class="sc-row" :title="row.title">
        <span class="sc-label">{{ row.label }}</span>
        <span class="min-w-0 break-words font-mono text-neutral-900 dark:text-neutral-100">{{ row.value }}</span>
      </div>
      <p v-if="rows.length === 0" class="sc-note m-0">
        No analyzer is open. Its name, serial number and firmware are shown here once it is connected.
      </p>
    </div>
  </section>
</template>

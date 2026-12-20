<script setup lang="ts">
/**
 * Project ▸ Backups…: the copies Tonebench makes of each project when it is opened.
 *
 * Every project's copies are listed, not only the open one's, and the dialog opens with nothing
 * open as well: the copies of a project that was deleted or lost are exactly what somebody comes
 * here for. The open project's set comes first and is the only one shown expanded.
 *
 * A restore writes a copy of the backup to a file the user names and opens that; the backup itself
 * is never opened (the server refuses it), so the set stays as it was however the restored copy is
 * then used.
 */
import { computed, ref, watch } from 'vue'
import { api, type ProjectBackupConfig, type ProjectBackupEntry, type ProjectBackups, type ProjectBackupSet } from '../api/client'
import {
  commitBackupKeep,
  PROJECT_BACKUP_DEFAULT_KEEP,
  PROJECT_BACKUP_MAX_KEEP,
  PROJECT_BACKUP_MIN_KEEP,
  restoredFileName,
  totalBytes,
} from '../projects/backups'
import { parentPath } from '../projects/projectFile'
import { formatBytes } from '../projects/transferSelection'
import { formatWithPreference } from '../composables/useDateTimeFormat'
import { useProjectSession } from '../composables/useProjectSession'
import FileBrowserDialog from './FileBrowserDialog.vue'
import Modal from './Modal.vue'

const props = defineProps<{ open: boolean; projectOpen: boolean }>()
const emit = defineEmits<{ close: [] }>()

const session = useProjectSession()

const backups = ref<ProjectBackups | null>(null)
const settings = ref<ProjectBackupConfig>({ enabled: true, keep: PROJECT_BACKUP_DEFAULT_KEEP })
const keepDraft = ref(String(PROJECT_BACKUP_DEFAULT_KEEP))
const loading = ref(false)
const working = ref(false)
const error = ref<string | null>(null)
const notice = ref<string | null>(null)
/** The other projects' sets the user has opened up, by folder. */
const expanded = ref(new Set<string>())

/** The backup being restored, while the file dialog asks where its copy goes. */
const restoring = ref<{ set: ProjectBackupSet; entry: ProjectBackupEntry } | null>(null)

const openSet = computed(() => backups.value?.sets.find((s) => s.isOpenProject) ?? null)
const otherSets = computed(() => backups.value?.sets.filter((s) => !s.isOpenProject) ?? [])

async function load() {
  loading.value = true
  error.value = null
  try {
    const [list, config] = await Promise.all([api.getProjectBackups(), api.getProjectBackupConfig()])
    backups.value = list
    settings.value = config
    keepDraft.value = String(config.keep)
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      notice.value = null
      void load()
    }
  },
  { immediate: true },
)

async function saveSettings(next: ProjectBackupConfig) {
  error.value = null
  try {
    settings.value = await api.setProjectBackupConfig(next)
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
  keepDraft.value = String(settings.value.keep)
}

function onEnabledChange(event: Event) {
  void saveSettings({ ...settings.value, enabled: (event.target as HTMLInputElement).checked })
}

function onKeepChange() {
  void saveSettings({ ...settings.value, keep: commitBackupKeep(keepDraft.value) })
}

async function backUpNow() {
  working.value = true
  error.value = null
  notice.value = null
  try {
    const entry = await api.backUpProjectNow()
    notice.value = `Backed up: ${entry.fileName} (${formatBytes(entry.bytes)}).`
    await load()
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    working.value = false
  }
}

async function openFolder() {
  error.value = null
  try {
    await api.openProjectBackupsFolder()
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
}

function toggle(set: ProjectBackupSet) {
  const next = new Set(expanded.value)
  if (next.has(set.directory)) next.delete(set.directory)
  else next.add(set.directory)
  expanded.value = next
}

function startRestore(set: ProjectBackupSet, entry: ProjectBackupEntry) {
  error.value = null
  restoring.value = { set, entry }
}

const restoreFolder = computed(() => {
  const set = restoring.value?.set
  return set && set.projectPath ? parentPath(set.projectPath) : null
})
const restoreName = computed(() => {
  const r = restoring.value
  return r ? restoredFileName(r.set.projectPath, r.set.projectName, r.entry.createdUtc) : 'restored'
})

async function finishRestore(path: string) {
  const r = restoring.value
  restoring.value = null
  if (!r) return
  working.value = true
  error.value = null
  try {
    if (await session.restoreBackup(r.entry.path, path)) emit('close')
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    working.value = false
  }
}

function when(entry: ProjectBackupEntry): string {
  return formatWithPreference(new Date(entry.createdUtc))
}
</script>

<template>
  <FileBrowserDialog
    :open="restoring !== null"
    mode="save"
    :start-path="restoreFolder"
    :suggested-name="restoreName"
    title="Restore the backup as"
    remember-as="projectBackupRestore"
    @close="restoring = null"
    @select="finishRestore"
  />

  <Modal
    :open="props.open && restoring === null"
    title="Project backups"
    icon="shield"
    tone="blue"
    size="lg"
    ground
    flush
    @close="emit('close')"
  >
    <div class="flex flex-col gap-3 p-4 text-[13px]">
      <p class="shrink-0 px-0.5 text-[12.5px] leading-[1.5] text-neutral-600 dark:text-neutral-300">
        Each time a project is opened, Tonebench first copies it here, if it changed since its last
        copy. A restore opens a copy of the backup under a new name; the backup itself is left as it
        was, and the original project file is not touched.
      </p>

      <section class="dialog-card shrink-0 p-3.5">
        <label class="flex items-center gap-2">
          <input type="checkbox" :checked="settings.enabled" @change="onEnabledChange" />
          Back up each project when it is opened
        </label>
        <div class="mt-2.5 flex flex-wrap items-center gap-2">
          <label class="flex items-center gap-2" :class="settings.enabled ? '' : 'opacity-50'">
            Copies to keep per project
            <input
              v-model="keepDraft"
              type="number"
              inputmode="numeric"
              class="tb-input w-20"
              :max="PROJECT_BACKUP_MAX_KEEP"
              :disabled="!settings.enabled"
              :title="`${PROJECT_BACKUP_MIN_KEEP} to ${PROJECT_BACKUP_MAX_KEEP}. The oldest copy goes once there are more.`"
              @change="onKeepChange"
            />
          </label>
          <span class="flex-1"></span>
          <button type="button" class="btn-secondary" @click="openFolder">Open folder</button>
        </div>
        <p v-if="backups" class="mt-2 truncate font-mono text-[11px] text-neutral-500 dark:text-neutral-400" :title="backups.rootDirectory">
          {{ backups.rootDirectory }}
        </p>
      </section>

      <p v-if="loading && !backups" class="shrink-0 px-0.5 text-[12px] text-neutral-500 dark:text-neutral-400">Loading…</p>

      <!-- The open project's copies: first, expanded, and the only set "Back up now" adds to. -->
      <section v-if="props.projectOpen" class="dialog-card shrink-0 p-3.5">
        <div class="flex items-center gap-2.5">
          <div class="min-w-0 flex-1">
            <p class="truncate text-[13px] font-semibold">This project{{ openSet ? ` — ${openSet.projectName}` : '' }}</p>
            <p v-if="openSet" class="text-[11.5px] text-neutral-500 dark:text-neutral-400">
              {{ openSet.entries.length }} cop{{ openSet.entries.length === 1 ? 'y' : 'ies' }} ·
              {{ formatBytes(totalBytes(openSet.entries)) }}
            </p>
          </div>
          <button type="button" class="btn-secondary" :disabled="working" @click="backUpNow">Back up now</button>
        </div>
        <p v-if="!openSet && !loading" class="mt-2 text-[12px] text-neutral-500 dark:text-neutral-400">
          No copies yet. One is made the next time this project is opened, if it changed — or press
          Back up now.
        </p>
        <ul v-if="openSet" class="mt-2 divide-y divide-neutral-200 dark:divide-neutral-700">
          <li v-for="entry in openSet.entries" :key="entry.path" class="flex items-center gap-3 py-1.5">
            <span class="flex-1 tabular-nums" :title="entry.fileName">{{ when(entry) }}</span>
            <span class="tabular-nums text-neutral-500 dark:text-neutral-400">{{ formatBytes(entry.bytes) }}</span>
            <button type="button" class="btn-secondary" :disabled="working" @click="startRestore(openSet, entry)">Restore…</button>
          </li>
        </ul>
      </section>

      <section v-if="otherSets.length > 0" class="dialog-card shrink-0 p-3.5">
        <p class="text-[13px] font-semibold">{{ props.projectOpen ? 'Other projects' : 'Projects' }}</p>
        <ul class="mt-1.5 divide-y divide-neutral-200 dark:divide-neutral-700">
          <li v-for="set in otherSets" :key="set.directory" class="py-1.5">
            <button
              type="button"
              class="flex w-full items-center gap-2 text-left"
              :aria-expanded="expanded.has(set.directory)"
              @click="toggle(set)"
            >
              <span class="w-3 text-neutral-500">{{ expanded.has(set.directory) ? '▾' : '▸' }}</span>
              <span class="min-w-0 flex-1">
                <span class="block truncate font-medium">{{ set.projectName }}</span>
                <span class="block truncate font-mono text-[11px] text-neutral-500 dark:text-neutral-400" :title="set.projectPath">
                  {{ set.projectPath || set.directory }}
                </span>
              </span>
              <span
                v-if="!set.projectExists"
                class="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                title="The project file is no longer where it was: these copies may be all that is left of it."
              >file gone</span>
              <span class="tabular-nums text-[12px] text-neutral-500 dark:text-neutral-400">
                {{ set.entries.length }} · {{ formatBytes(totalBytes(set.entries)) }}
              </span>
            </button>
            <ul v-if="expanded.has(set.directory)" class="ml-5 mt-1 divide-y divide-neutral-200 dark:divide-neutral-700">
              <li v-for="entry in set.entries" :key="entry.path" class="flex items-center gap-3 py-1.5">
                <span class="flex-1 tabular-nums" :title="entry.fileName">{{ when(entry) }}</span>
                <span class="tabular-nums text-neutral-500 dark:text-neutral-400">{{ formatBytes(entry.bytes) }}</span>
                <button type="button" class="btn-secondary" :disabled="working" @click="startRestore(set, entry)">Restore…</button>
              </li>
            </ul>
          </li>
        </ul>
      </section>

      <p v-if="backups && backups.sets.length === 0 && !props.projectOpen" class="shrink-0 px-0.5 text-[12px] text-neutral-500 dark:text-neutral-400">
        No backups yet. The first is made when a project is opened.
      </p>

      <p v-if="notice" class="shrink-0 px-0.5 text-[12px] text-emerald-700 dark:text-emerald-400">{{ notice }}</p>
      <p v-if="error" class="shrink-0 px-0.5 text-[12px] text-red-600 dark:text-red-400">{{ error }}</p>
    </div>

    <template #footer>
      <span v-if="working" class="flex-1 truncate text-[12px] text-neutral-500 dark:text-neutral-400">Copying…</span>
      <span v-else class="flex-1"></span>
      <button type="button" class="btn-primary" @click="emit('close')">Close</button>
    </template>
  </Modal>
</template>

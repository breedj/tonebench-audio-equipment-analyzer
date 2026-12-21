import { ref } from 'vue'
import { api, type RecentProject } from '../api/client'
import { sortRecent } from '../projects/recent'
import { useConfirm } from './useConfirm'

/**
 * The welcome screen's list: the ten project files opened most recently, as the server keeps them
 * in the configuration database (a project file copied to another bench must not carry this
 * machine's list). Module-level singleton like the other shared stores here. Reloaded after every
 * session change by useProjectSession, since every open, create and delete moves it.
 */
const recent = ref<RecentProject[]>([])
const error = ref<string | null>(null)

export function useRecentProjects() {
  async function load() {
    try {
      recent.value = sortRecent(await api.listRecentProjects())
      error.value = null
    } catch (e) {
      error.value = (e as Error).message
    }
  }

  /** Forgets one entry — the user's call, since a missing file may just be on a drive that is unplugged. */
  async function remove(path: string) {
    try {
      await api.removeRecentProject(path)
      recent.value = recent.value.filter((e) => e.path !== path)
      error.value = null
    } catch (e) {
      error.value = (e as Error).message
    }
  }

  /**
   * The list's ×: asks whether to delete the file too, where there is a project file to delete.
   * Three answers -- remove from the list (the focused one, and what × always did), delete the file
   * as well, or nothing. A missing file, or one that is not a project, is only ever taken off the
   * list, so for those nothing is asked.
   */
  async function removeAsking(entry: RecentProject) {
    try {
      const target = entry.exists ? await api.inspectProjectTarget(entry.path) : null
      if (!target?.isProject || target.isOpen) {
        await remove(entry.path)
        return
      }

      const after = target.keepsBackup
        ? 'A copy is kept in its automatic backups, and can be restored from Project ▸ Backups….'
        : 'Deleting cannot be undone.'
      const choice = await useConfirm().choose({
        title: 'Remove from recent projects',
        message:
          `Take "${entry.name}" off this list, or delete its file ${entry.path} as well? `
          + `Deleting it deletes every measurement stored in it. ${after}`,
        alternativeLabel: 'Remove from list',
        confirmLabel: 'Delete file',
        danger: true,
      })
      if (choice === 'alternative') {
        await remove(entry.path)
      } else if (choice === 'confirm') {
        await api.removeRecentProject(entry.path, true)
        recent.value = recent.value.filter((e) => e.path !== entry.path)
        error.value = null
      }
    } catch (e) {
      error.value = (e as Error).message
    }
  }

  return { recent, error, load, remove, removeAsking }
}

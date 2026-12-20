import { commitNumber } from '../config/numberField'
import { fileNameOf, sanitizeFileName } from './projectFile'

/**
 * The automatic project backups, as the Backups dialog shows them.
 *
 * The bounds mirror `Tonebench.App.Services.ProjectBackupConfig`; the server refuses anything
 * outside them with a 400, so clamping here keeps a typo from becoming an error line.
 */
export const PROJECT_BACKUP_MIN_KEEP = 1
export const PROJECT_BACKUP_MAX_KEEP = 100
export const PROJECT_BACKUP_DEFAULT_KEEP = 10

/**
 * The number of copies to keep, as the dialog's box commits it. An emptied box is the default.
 *
 * Takes a number as well as a string: `v-model` on a `type="number"` box hands back a number once
 * something is typed, and an empty string while it is cleared.
 */
export function commitBackupKeep(raw: string | number): number {
  return Math.round(
    commitNumber(String(raw), {
      min: PROJECT_BACKUP_MIN_KEEP,
      max: PROJECT_BACKUP_MAX_KEEP,
      fallback: PROJECT_BACKUP_DEFAULT_KEEP,
    }),
  )
}

/** A date as yyyy-mm-dd in local time, for a file name: sortable, and free of characters a path cannot hold. */
function isoDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * The file name a restore suggests: the original's name with the backup's date, so the copy sits
 * beside the original in its folder without being mistaken for it. A restore never writes over the
 * original — the server refuses a file that exists — so a name that clashes would only be refused.
 */
export function restoredFileName(projectPath: string, projectName: string, backupCreatedUtc: string): string {
  const stem = projectPath ? fileNameOf(projectPath).replace(/\.(tbench|qa403)$/i, '') : projectName
  return sanitizeFileName(`${stem} (restored ${isoDay(new Date(backupCreatedUtc))})`)
}

/** What a set of copies takes on disk. */
export function totalBytes(entries: readonly { bytes: number }[]): number {
  return entries.reduce((sum, e) => sum + e.bytes, 0)
}

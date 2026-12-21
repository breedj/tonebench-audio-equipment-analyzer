import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type ProjectFileTarget, type RecentProject } from '../api/client'
import { useConfirm } from './useConfirm'
import { useRecentProjects } from './useRecentProjects'

const amp: RecentProject = { path: 'C:\\P\\amp.tbench', name: 'GM70 amp', lastOpenedUtc: '2026-12-20T10:00:00Z', exists: true }
const other: RecentProject = { path: 'C:\\P\\other.tbench', name: 'other', lastOpenedUtc: '2026-12-19T10:00:00Z', exists: true }

function target(over: Partial<ProjectFileTarget> = {}): ProjectFileTarget {
  return { path: amp.path, exists: true, isProject: true, isOpen: false, keepsBackup: true, ...over }
}

/**
 * The welcome screen's ×: three answers where there is a project file to delete, none where there
 * is not. The list is module-level, hence the reload in beforeEach.
 */
describe('useRecentProjects.removeAsking', () => {
  beforeEach(async () => {
    vi.restoreAllMocks()
    vi.spyOn(api, 'listRecentProjects').mockResolvedValue([amp, other])
    await useRecentProjects().load()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function ask(entry: RecentProject, answer: 'confirm' | 'alternative' | 'cancel') {
    const pending = useRecentProjects().removeAsking(entry)
    await vi.waitFor(() => expect(useConfirm().state.value).not.toBeNull())
    const state = useConfirm().state.value
    useConfirm().answer(answer)
    await pending
    return state
  }

  it('Remove from list is the focused answer and only forgets the entry', async () => {
    vi.spyOn(api, 'inspectProjectTarget').mockResolvedValue(target())
    const remove = vi.spyOn(api, 'removeRecentProject').mockResolvedValue(undefined)

    const state = await ask(amp, 'alternative')

    expect(state?.alternativeLabel).toBe('Remove from list')
    expect(state?.confirmLabel).toBe('Delete file')
    expect(state?.danger).toBe(true)
    expect(remove).toHaveBeenCalledWith(amp.path)
    expect(useRecentProjects().recent.value).toEqual([other])
  })

  it('Delete file deletes it as well, and says where the copy is kept', async () => {
    vi.spyOn(api, 'inspectProjectTarget').mockResolvedValue(target())
    const remove = vi.spyOn(api, 'removeRecentProject').mockResolvedValue(undefined)

    const state = await ask(amp, 'confirm')

    expect(state?.message).toContain(amp.path)
    expect(state?.message).toContain('Project ▸ Backups')
    expect(remove).toHaveBeenCalledWith(amp.path, true)
    expect(useRecentProjects().recent.value).toEqual([other])
  })

  it('Cancel changes nothing', async () => {
    vi.spyOn(api, 'inspectProjectTarget').mockResolvedValue(target({ keepsBackup: false }))
    const remove = vi.spyOn(api, 'removeRecentProject')

    const state = await ask(amp, 'cancel')

    expect(state?.message).toContain('cannot be undone')
    expect(remove).not.toHaveBeenCalled()
    expect(useRecentProjects().recent.value).toEqual([amp, other])
  })

  it.each([
    ['a missing file', { ...amp, exists: false }, null],
    ['a file that is not a project', amp, target({ isProject: false })],
    ['the open project', amp, target({ isOpen: true })],
  ])('asks nothing for %s, and only takes it off the list', async (_, entry, answer) => {
    const inspect = vi.spyOn(api, 'inspectProjectTarget').mockResolvedValue(answer ?? target())
    const remove = vi.spyOn(api, 'removeRecentProject').mockResolvedValue(undefined)

    await useRecentProjects().removeAsking(entry)

    expect(useConfirm().state.value).toBeNull()
    expect(remove).toHaveBeenCalledWith(entry.path)
    if (!entry.exists) expect(inspect).not.toHaveBeenCalled()
  })

  it('a refused delete is shown on the list rather than thrown', async () => {
    vi.spyOn(api, 'inspectProjectTarget').mockResolvedValue(target())
    vi.spyOn(api, 'removeRecentProject').mockRejectedValue(new Error('held by another process'))

    await ask(amp, 'confirm')

    expect(useRecentProjects().error.value).toBe('held by another process')
    expect(useRecentProjects().recent.value).toEqual([amp, other])
  })
})

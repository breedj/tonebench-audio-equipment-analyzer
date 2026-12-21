import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type Project, type ProjectFileTarget, type ProjectSession } from '../api/client'
import { useConfirm } from './useConfirm'
import { useProjects } from './useProjects'
import { useProjectSession } from './useProjectSession'

const amp: Project = { id: 1, name: 'GM70 amp', notes: null, createdUtc: '2026-09-19T10:00:00Z' }

function free(path: string): ProjectFileTarget {
  return { path, exists: false, isProject: false, isOpen: false, keepsBackup: false }
}

function session(project: Project | null, path: string | null): ProjectSession {
  return { open: project !== null, path, project }
}

/**
 * The composable's job is sequencing: ask about unsaved changes, stop the run, call the server,
 * then refresh the session and the recent list. Every server call is a spy; the state that
 * matters afterwards is useProjects' (module-level, hence the reset in beforeEach).
 */
describe('useProjectSession', () => {
  let current: ProjectSession

  beforeEach(async () => {
    vi.restoreAllMocks()
    current = session(null, null)
    vi.spyOn(api, 'getProjectSession').mockImplementation(async () => current)
    vi.spyOn(api, 'listMeasurementTypes').mockResolvedValue([])
    vi.spyOn(api, 'listRecentProjects').mockResolvedValue([])
    vi.spyOn(api, 'cancelRuns').mockResolvedValue(undefined as never)
    vi.spyOn(api, 'stopAcquisition').mockResolvedValue(undefined as never)
    vi.spyOn(api, 'setGenerator').mockResolvedValue(undefined as never)
    vi.spyOn(api, 'inspectProjectTarget').mockImplementation(async (path) => free(path))
    await useProjects().refreshSession()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('open: calls the server, then reflects the open project and reloads the recent list', async () => {
    const open = vi.spyOn(api, 'openProject').mockImplementation(async (path) => {
      current = session(amp, path)
      return current
    })
    const recent = vi.spyOn(api, 'listRecentProjects').mockResolvedValue([
      { path: 'C:\\P\\amp.tbench', name: amp.name, lastOpenedUtc: '2026-09-19T10:00:00Z', exists: true },
    ])

    expect(await useProjectSession().open('C:\\P\\amp.tbench')).toBe(true)

    expect(open).toHaveBeenCalledWith('C:\\P\\amp.tbench')
    expect(useProjects().currentProject.value).toEqual(amp)
    expect(useProjects().currentProjectId.value).toBe(1)
    expect(recent).toHaveBeenCalled()
  })

  it('open: with no project open, nothing is stopped first', async () => {
    vi.spyOn(api, 'openProject').mockImplementation(async (path) => {
      current = session(amp, path)
      return current
    })
    await useProjectSession().open('C:\\P\\amp.tbench')
    expect(api.stopAcquisition).not.toHaveBeenCalled()
  })

  it('close: stops the run, closes, and leaves nothing open', async () => {
    current = session(amp, 'C:\\P\\amp.tbench')
    await useProjects().refreshSession()
    const close = vi.spyOn(api, 'closeProject').mockImplementation(async () => {
      current = session(null, null)
    })

    expect(await useProjectSession().close()).toBe(true)

    expect(api.stopAcquisition).toHaveBeenCalled()
    expect(close).toHaveBeenCalled()
    expect(useProjects().currentProject.value).toBeNull()
  })

  it('close: a dirty measurement asks first, and Cancel aborts without touching the server', async () => {
    current = session(amp, 'C:\\P\\amp.tbench')
    vi.spyOn(api, 'listMeasurementTypes').mockResolvedValue([
      { id: 7, projectId: 1, kind: 'FftSpectrum', name: 'noise', notes: null, paramsJson: '{}', sortOrder: 0, createdUtc: '' },
    ])
    await useProjects().refreshSession()
    useProjects().currentTypeId.value = 7
    // As selectType would have left it: a type only counts as dirty once its settings loaded.
    useProjects().appliedTypeId.value = 7
    useProjects().markDirty()
    const close = vi.spyOn(api, 'closeProject').mockResolvedValue(undefined)

    const pending = useProjectSession().close()
    // The question is on screen; answer it the way the dialog would.
    expect(useConfirm().state.value?.title).toBe('Unsaved changes')
    useConfirm().answer(false)

    expect(await pending).toBe(false)
    expect(close).not.toHaveBeenCalled()
    expect(useProjects().currentProject.value).toEqual(amp)
  })

  it('delete: confirms with the path, then deletes that path', async () => {
    current = session(amp, 'C:\\P\\amp.tbench')
    await useProjects().refreshSession()
    const del = vi.spyOn(api, 'deleteProject').mockImplementation(async () => {
      current = session(null, null)
    })

    vi.spyOn(api, 'getProjectBackups').mockResolvedValue({ rootDirectory: 'B', sets: [] })

    const pending = useProjectSession().remove()
    await vi.waitFor(() => expect(useConfirm().state.value).not.toBeNull())
    expect(useConfirm().state.value?.danger).toBe(true)
    expect(useConfirm().state.value?.message).toContain('C:\\P\\amp.tbench')
    expect(useConfirm().state.value?.message).toContain('This cannot be undone.')
    useConfirm().answer(true)

    expect(await pending).toBe(true)
    expect(del).toHaveBeenCalledWith('C:\\P\\amp.tbench')
    expect(useProjects().currentProject.value).toBeNull()
  })

  it('delete: where the project has automatic backups, says they are kept instead of "cannot be undone"', async () => {
    current = session(amp, 'C:\\P\\amp.tbench')
    await useProjects().refreshSession()
    vi.spyOn(api, 'deleteProject').mockResolvedValue(undefined)
    const entry = { path: 'B\\x.tbench', fileName: 'x.tbench', createdUtc: '2026-12-20T09:00:00Z', bytes: 1 }
    vi.spyOn(api, 'getProjectBackups').mockResolvedValue({
      rootDirectory: 'B',
      sets: [{ directory: 'B\\amp-1', projectPath: 'C:\\P\\amp.tbench', projectName: 'GM70 amp', isOpenProject: true, projectExists: true, entries: [entry, entry, entry] }],
    })

    const pending = useProjectSession().remove()
    await vi.waitFor(() => expect(useConfirm().state.value).not.toBeNull())
    const message = useConfirm().state.value?.message ?? ''
    expect(message).toContain('Its 3 automatic backups are kept')
    expect(message).not.toContain('cannot be undone')
    useConfirm().answer(false)
    expect(await pending).toBe(false)
  })

  it('restore: a switch like Open, writing the copy where it was asked to', async () => {
    current = session(amp, 'C:\\P\\amp.tbench')
    await useProjects().refreshSession()
    const restore = vi.spyOn(api, 'restoreProjectBackup').mockImplementation(async (_backup, path) => {
      current = session({ ...amp, id: 2 }, path)
      return current
    })

    expect(await useProjectSession().restoreBackup('B\\amp-1\\amp 2026.tbench', 'C:\\P\\amp (restored).tbench')).toBe(true)

    expect(api.stopAcquisition).toHaveBeenCalled()
    expect(restore).toHaveBeenCalledWith('B\\amp-1\\amp 2026.tbench', 'C:\\P\\amp (restored).tbench')
    expect(useProjects().currentProjectId.value).toBe(2)
  })

  it('save as: saves dirty types first, then switches to the copy', async () => {
    current = session(amp, 'C:\\P\\amp.tbench')
    await useProjects().refreshSession()
    const order: string[] = []
    const saveAs = vi.spyOn(api, 'saveProjectAs').mockImplementation(async (req) => {
      order.push('saveAs')
      current = session({ ...amp, name: req.name }, req.path)
      return current
    })

    const done = await useProjectSession().saveAs(
      { name: 'copy', notes: null, path: 'C:\\P\\copy.tbench', includeResults: true },
      async () => {
        order.push('saveDirty')
      },
    )

    expect(done).toBe(true)
    expect(order).toEqual(['saveDirty', 'saveAs'])
    expect(saveAs).toHaveBeenCalledWith({ name: 'copy', notes: null, path: 'C:\\P\\copy.tbench', includeResults: true, overwrite: false })
    expect(useProjects().currentProject.value?.name).toBe('copy')
  })

  it('properties: updates the name in place without reloading the types', async () => {
    current = session(amp, 'C:\\P\\amp.tbench')
    await useProjects().refreshSession()
    const listTypes = vi.spyOn(api, 'listMeasurementTypes').mockResolvedValue([])
    vi.spyOn(api, 'updateProjectProperties').mockImplementation(async (req) => {
      current = session({ ...amp, name: req.name, notes: req.notes }, current.path)
      return current
    })

    await useProjectSession().updateProperties({ name: 'renamed', notes: 'd' })

    expect(useProjects().currentProject.value?.name).toBe('renamed')
    expect(listTypes).not.toHaveBeenCalled()
  })
  describe('a project file already at the path', () => {
    const taken = (keepsBackup: boolean): ProjectFileTarget =>
      ({ path: 'C:\\P\\amp.tbench', exists: true, isProject: true, isOpen: false, keepsBackup })

    it('new: asks before replacing it, and sends overwrite only once Replace is pressed', async () => {
      vi.spyOn(api, 'inspectProjectTarget').mockResolvedValue(taken(true))
      const create = vi.spyOn(api, 'createProject').mockImplementation(async (req) => {
        current = session(amp, req.path)
        return current
      })

      const pending = useProjectSession().create({ name: 'new', notes: null, path: 'C:\\P\\amp' })
      await vi.waitFor(() => expect(useConfirm().state.value?.title).toBe('Replace project'))
      expect(useConfirm().state.value?.danger).toBe(true)
      expect(useConfirm().state.value?.message).toContain('C:\\P\\amp.tbench already exists')
      expect(useConfirm().state.value?.message).toContain('Project ▸ Backups')
      useConfirm().answer(true)

      expect(await pending).toBe(true)
      expect(create).toHaveBeenCalledWith({ name: 'new', notes: null, path: 'C:\\P\\amp', overwrite: true })
    })

    it('new: cancelling the question creates nothing', async () => {
      vi.spyOn(api, 'inspectProjectTarget').mockResolvedValue(taken(false))
      const create = vi.spyOn(api, 'createProject')

      const pending = useProjectSession().create({ name: 'new', notes: null, path: 'C:\\P\\amp' })
      await vi.waitFor(() => expect(useConfirm().state.value).not.toBeNull())
      expect(useConfirm().state.value?.message).toContain('This cannot be undone.')
      useConfirm().answer(false)

      expect(await pending).toBe(false)
      expect(create).not.toHaveBeenCalled()
    })

    it('save as: asks before anything is saved or stopped', async () => {
      current = session(amp, 'C:\\P\\open.tbench')
      await useProjects().refreshSession()
      vi.spyOn(api, 'inspectProjectTarget').mockResolvedValue(taken(true))
      const saveAs = vi.spyOn(api, 'saveProjectAs')
      const saveDirty = vi.fn(async () => {})

      const pending = useProjectSession().saveAs(
        { name: 'copy', notes: null, path: 'C:\\P\\amp', includeResults: true }, saveDirty)
      await vi.waitFor(() => expect(useConfirm().state.value).not.toBeNull())
      useConfirm().answer(false)

      expect(await pending).toBe(false)
      expect(saveDirty).not.toHaveBeenCalled()
      expect(saveAs).not.toHaveBeenCalled()
    })

    it('is not asked about where it cannot be replaced -- the server says why instead', async () => {
      vi.spyOn(api, 'inspectProjectTarget').mockResolvedValue({ ...taken(true), isProject: false })
      const create = vi.spyOn(api, 'createProject').mockRejectedValue(new Error('not a Tonebench project file'))

      await expect(useProjectSession().create({ name: 'n', notes: null, path: 'C:\\P\\amp' })).rejects.toThrow('not a Tonebench')
      expect(useConfirm().state.value).toBeNull()
      expect(create).toHaveBeenCalledWith({ name: 'n', notes: null, path: 'C:\\P\\amp', overwrite: false })
    })
  })
})

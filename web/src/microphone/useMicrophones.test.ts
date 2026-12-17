import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, type MicrophoneLibrary } from '../api/client'
import { useMicrophones } from './useMicrophones'

function library(fields: Partial<MicrophoneLibrary> = {}): MicrophoneLibrary {
  return {
    entries: [{ name: 'UMIK-1', points: [{ freqHz: 20, gainDb: 0 }, { freqHz: 20000, gainDb: 1 }] }],
    unreadableNames: [],
    unparseable: false,
    inputs: { enabled: true, left: 'UMIK-1', right: null },
    maxEntries: 50,
    ...fields,
  }
}

describe('useMicrophones', () => {
  beforeEach(() => vi.restoreAllMocks())
  afterEach(() => vi.restoreAllMocks())

  it('is one store, whoever asks for it', async () => {
    vi.spyOn(api, 'getMicrophones').mockResolvedValue(library())
    await useMicrophones().load()
    expect(useMicrophones().entries.value.map((e) => e.name)).toEqual(['UMIK-1'])
    expect(useMicrophones().inputs.value.left).toBe('UMIK-1')
    expect(useMicrophones().loaded.value).toBe(true)
  })

  it('assigns one input and sends the other and the switch as they were', async () => {
    vi.spyOn(api, 'getMicrophones').mockResolvedValue(library({ inputs: { enabled: true, left: 'UMIK-1', right: null } }))
    const set = vi
      .spyOn(api, 'setMicrophoneInputs')
      .mockResolvedValue(library({ inputs: { enabled: true, left: 'UMIK-1', right: 'UMIK-1' } }))
    const store = useMicrophones()
    await store.load()

    expect(await store.assign('right', 'UMIK-1')).toBe(true)
    expect(set).toHaveBeenCalledWith({ enabled: true, left: 'UMIK-1', right: 'UMIK-1' })
    expect(store.inputs.value.right).toBe('UMIK-1')
  })

  it('switches correction off without forgetting the assignment', async () => {
    vi.spyOn(api, 'getMicrophones').mockResolvedValue(library())
    const set = vi.spyOn(api, 'setMicrophoneInputs').mockResolvedValue(library({ inputs: { enabled: false, left: 'UMIK-1', right: null } }))
    const store = useMicrophones()
    await store.load()

    await store.setEnabled(false)
    expect(set).toHaveBeenCalledWith({ enabled: false, left: 'UMIK-1', right: null })
  })

  it('shows a refusal in the server’s own words and keeps what it had', async () => {
    vi.spyOn(api, 'getMicrophones').mockResolvedValue(library())
    const refused = 'Not while a measurement is running.'
    vi.spyOn(api, 'deleteMicrophone').mockRejectedValue(new ApiError(409, refused, 'DELETE /api/microphones', refused))
    const store = useMicrophones()
    await store.load()

    expect(await store.remove('UMIK-1')).toBe(false)
    expect(store.error.value).toBe(refused)
    expect(store.entries.value.map((e) => e.name)).toEqual(['UMIK-1'])
    expect(store.busy.value).toBe(false)
  })

  it('finds an entry case-insensitively, as the server compares names', async () => {
    vi.spyOn(api, 'getMicrophones').mockResolvedValue(library())
    const store = useMicrophones()
    await store.load()
    expect(store.find(' umik-1 ')?.name).toBe('UMIK-1')
    expect(store.find('')).toBeNull()
    expect(store.find(null)).toBeNull()
  })

  it('is full at the server’s cap, which refuses rather than evicting', async () => {
    vi.spyOn(api, 'getMicrophones').mockResolvedValue(library({ maxEntries: 1 }))
    const store = useMicrophones()
    await store.load()
    expect(store.full.value).toBe(true)
  })
})

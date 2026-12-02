import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, type FilterLibrary, type NamedFilterChain } from '../api/client'
import { useFilterLibrary } from './useFilterLibrary'

function entry(name: string, freqHz = 1000): NamedFilterChain {
  return {
    name,
    chain: {
      blocks: [{ kind: 'LowPass', frequencyHz: freqHz, q: 0.707, gainDb: 0, order: 2, bypassed: false }],
      bypassed: false,
      name,
    },
    savedUtc: '2026-11-25T20:00:00.000Z',
  }
}

function library(...names: string[]): FilterLibrary {
  return { entries: names.map((n) => entry(n)) }
}

/** What the client hands a caller for a refusal: the server's own words, no plumbing in front. */
function refusal(message: string): ApiError {
  return new ApiError(400, message, 'PUT /api/filters/library/x', message)
}

/**
 * The store is a module-level singleton, so each test re-establishes it — the idiom the `useTrash`
 * and `useProjects` suites use, and the arrangement `useFilterChains` documents at some length.
 */
describe('useFilterLibrary', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('reads the library on every open, since another window may have saved one', async () => {
    const get = vi.spyOn(api, 'getFilterLibrary').mockResolvedValue(library('Hum notch', 'Tweeter guard'))
    const store = useFilterLibrary()

    await store.load()
    await store.load()

    expect(get).toHaveBeenCalledTimes(2)
    expect(store.entries.value.map((e) => e.name)).toEqual(['Hum notch', 'Tweeter guard'])
    expect(store.error.value).toBeNull()
    expect(store.busy.value).toBe(false)
  })

  it('carries the names of entries the server kept but could not read, from every answer', async () => {
    // One bad entry used to empty the whole library; now it is kept and named, and the dropdown
    // lists it disabled so the library does not look shorter than it is.
    vi.spyOn(api, 'getFilterLibrary').mockResolvedValue({ ...library('Hum notch'), unreadable: ['Shelf'] })
    const store = useFilterLibrary()

    await store.load()
    expect(store.entries.value.map((e) => e.name)).toEqual(['Hum notch'])
    expect(store.unreadable.value).toEqual(['Shelf'])
    expect(store.documentUnreadable.value).toBe(false)

    vi.spyOn(api, 'saveFilterChain').mockResolvedValue({ ...library('Tweeter', 'Hum notch'), unreadable: ['Shelf'] })
    await store.save('Tweeter', { blocks: [] })
    expect(store.unreadable.value).toEqual(['Shelf'])

    vi.spyOn(api, 'getFilterLibrary').mockResolvedValue({ entries: [], documentUnreadable: true })
    await store.load()
    expect(store.documentUnreadable.value).toBe(true)
    expect(store.unreadable.value).toEqual([])
  })

  /**
   * An empty library and an unreadable one must not look alike: the first invites saving and the
   * second invites looking at the log.
   */
  it('says so when it could not be read, rather than looking empty', async () => {
    vi.spyOn(api, 'getFilterLibrary').mockRejectedValue(refusal('The configuration database is locked.'))
    const store = useFilterLibrary()

    await store.load()

    expect(store.entries.value).toEqual([])
    expect(store.error.value).toBe('The configuration database is locked.')
    expect(store.busy.value).toBe(false)
  })

  it('takes the whole library back from a save rather than patching the list', async () => {
    vi.spyOn(api, 'saveFilterChain').mockResolvedValue(library('Hum notch', 'Tweeter guard'))
    const store = useFilterLibrary()

    const saved = await store.save('Hum notch', { blocks: [] })

    expect(saved).toBe(true)
    expect(store.entries.value.map((e) => e.name)).toEqual(['Hum notch', 'Tweeter guard'])
  })

  it('reports a refused save in the server’s own words and leaves the list alone', async () => {
    vi.spyOn(api, 'getFilterLibrary').mockResolvedValue(library('Hum notch'))
    vi.spyOn(api, 'saveFilterChain').mockRejectedValue(
      refusal('The filter library holds 50 chains, which is its limit. Delete one to make room.'),
    )
    const store = useFilterLibrary()
    await store.load()

    const saved = await store.save('One too many', { blocks: [] })

    expect(saved).toBe(false)
    expect(store.error.value).toContain('Delete one to make room')
    expect(store.entries.value.map((e) => e.name)).toEqual(['Hum notch'])
    expect(store.busy.value).toBe(false)
  })

  it('takes the library back from a delete, and reports one that was not there', async () => {
    const store = useFilterLibrary()

    vi.spyOn(api, 'deleteFilterChain').mockResolvedValue({ entries: [] })
    expect(await store.remove('Hum notch')).toBe(true)
    expect(store.entries.value).toEqual([])

    vi.spyOn(api, 'deleteFilterChain').mockRejectedValue(
      refusal('There is no saved filter chain called "Nope".'),
    )
    expect(await store.remove('Nope')).toBe(false)
    expect(store.error.value).toContain('no saved filter chain')
  })

  /** The next call starts clean, or a refusal somebody has already read sits under a later one. */
  it('clears the previous error when a call starts', async () => {
    const store = useFilterLibrary()

    vi.spyOn(api, 'getFilterLibrary').mockRejectedValue(refusal('Nope.'))
    await store.load()
    expect(store.error.value).toBe('Nope.')

    vi.spyOn(api, 'getFilterLibrary').mockResolvedValue(library('Hum notch'))
    await store.load()
    expect(store.error.value).toBeNull()
  })

  /**
   * Case-insensitively, which is the server's own comparison. A client that thought two spellings
   * were two entries would offer to save one and silently replace the other.
   */
  it('finds an entry whatever its case, and nothing for a blank name', async () => {
    vi.spyOn(api, 'getFilterLibrary').mockResolvedValue(library('Hum notch'))
    const store = useFilterLibrary()
    await store.load()

    expect(store.find('hum NOTCH')?.name).toBe('Hum notch')
    expect(store.find('  Hum notch  ')?.name).toBe('Hum notch')
    expect(store.find('Tweeter guard')).toBeNull()
    expect(store.find('   ')).toBeNull()
    expect(store.find('')).toBeNull()
  })
})

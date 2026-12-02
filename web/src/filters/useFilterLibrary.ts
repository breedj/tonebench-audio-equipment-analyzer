/**
 * The bench's library of named filter patches.
 *
 * <p><b>A palette, never a reference.</b> What a measurement stores is the chain itself, by value,
 * with the entry's name beside it as provenance — nothing here is looked up when a measurement is
 * applied, which is what keeps an imported one correct on a bench whose library is empty. The
 * server-side rule and the two faults it avoids are written up on `NamedFilterChain`.</p>
 *
 * <p><b>A module singleton, like every ref in `useFilterChains`.</b> State declared inside the
 * function is a fresh copy per caller, which is the fault measured on 2026-11-25 when the canvas
 * and the dialog read different `insertAt`s. Here it would split the list between the rail's panel
 * and the dialog that writes it.</p>
 *
 * <p><b>Every call answers the whole library back</b>, so the list is replaced from the response
 * rather than patched locally: one round trip per action, and no way for the list on screen to
 * disagree with the document. That is also why `save` and `remove` do not re-read.</p>
 */
import { ref } from 'vue'
import { api, type FilterChainRequest, type FilterLibrary, type NamedFilterChain } from '../api/client'

/** Newest saved first, which is the order the server keeps them in. */
const entries = ref<NamedFilterChain[]>([])

/**
 * The names of entries the server kept but could not read, and whether it could read the document
 * at all. See `FilterLibrary.unreadable`: these are not lost, and the list has to say they exist.
 */
const unreadable = ref<string[]>([])
const documentUnreadable = ref(false)

/** Takes a whole answer, which every call returns. */
function take(library: FilterLibrary): void {
  entries.value = library.entries ?? []
  unreadable.value = library.unreadable ?? []
  documentUnreadable.value = library.documentUnreadable === true
}

/** A call is in flight. One flag for all three, since the control disables as a whole. */
const busy = ref(false)

/**
 * What went wrong, in the server's own words.
 *
 * <p>Surfaced rather than swallowed, which is the opposite of `useCaptureDelay`'s choice and right
 * for the opposite reason: a setting that could not be read has a sensible default, where a save
 * somebody just asked for either happened or has to say why not.</p>
 */
const error = ref<string | null>(null)

function message(err: unknown): string {
  // `ApiError.message` is already the server's bare text — the client strips the method and path
  // off it precisely so a refusal reads as an answer rather than as a fault in the app.
  return err instanceof Error ? err.message : String(err)
}

export function useFilterLibrary() {
  /**
   * Reads the library.
   *
   * <p>On every open rather than once a session: the document is a few kilobytes, and a session
   * that cached it would not see a chain saved in another window. A failed read leaves the list
   * empty and says so, which is honest — an empty list and an unreadable one must not look alike,
   * because the first invites saving and the second invites looking at the log.</p>
   */
  async function load(): Promise<void> {
    busy.value = true
    error.value = null
    try {
      take(await api.getFilterLibrary())
    } catch (err) {
      entries.value = []
      unreadable.value = []
      documentUnreadable.value = false
      error.value = message(err)
    } finally {
      busy.value = false
    }
  }

  /** Saves a patch under a name. Answers true when it landed, so the caller can close its form. */
  async function save(name: string, chain: FilterChainRequest): Promise<boolean> {
    busy.value = true
    error.value = null
    try {
      take(await api.saveFilterChain(name, chain))
      return true
    } catch (err) {
      error.value = message(err)
      return false
    } finally {
      busy.value = false
    }
  }

  /** Deletes an entry by name. Answers true when it is gone. */
  async function remove(name: string): Promise<boolean> {
    busy.value = true
    error.value = null
    try {
      take(await api.deleteFilterChain(name))
      return true
    } catch (err) {
      error.value = message(err)
      return false
    } finally {
      busy.value = false
    }
  }

  /**
   * The entry of that name, or null. Case-insensitive, which is the server's own comparison — a
   * client that thought two spellings were two entries would offer to save one and replace the
   * other.
   */
  function find(name: string): NamedFilterChain | null {
    const wanted = name.trim().toLowerCase()
    if (wanted === '') return null
    return entries.value.find((e) => e.name.toLowerCase() === wanted) ?? null
  }

  return { entries, unreadable, documentUnreadable, busy, error, load, save, remove, find }
}

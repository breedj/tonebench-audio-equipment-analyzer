/**
 * The bench's microphones and which one is on each input.
 *
 * <p><b>A module singleton</b>, like `useFilterLibrary`: the bar's popover, the library dialog and
 * the Configuration switch all read and write this one copy, and state declared inside the function
 * would be a copy per caller that disagree after the first write.</p>
 *
 * <p><b>Every call answers the whole library back</b>, so the state is replaced from the response
 * and never patched locally — one round trip per action and no way for the screen to disagree with
 * the document. The bar's chip reads the polled device status rather than this, so a change made in
 * another window still reaches it within a poll.</p>
 */
import { computed, ref } from 'vue'
import { api, type MicrophoneEntry, type MicrophoneInputs, type MicrophoneLibrary } from '../api/client'

const entries = ref<MicrophoneEntry[]>([])
const unreadableNames = ref<string[]>([])
const unparseable = ref(false)
const inputs = ref<MicrophoneInputs>({ enabled: false, left: null, right: null })
const maxEntries = ref(50)

/** Read at least once, so a caller can tell "an empty library" from "not asked yet". */
const loaded = ref(false)

/** A call is in flight. One flag for every action, the controls disabling as a whole. */
const busy = ref(false)

/** What went wrong, in the server's own words — a refusal is an answer the user has to see. */
const error = ref<string | null>(null)

function take(library: MicrophoneLibrary): void {
  entries.value = library.entries ?? []
  unreadableNames.value = library.unreadableNames ?? []
  unparseable.value = library.unparseable === true
  inputs.value = library.inputs ?? { enabled: false, left: null, right: null }
  maxEntries.value = library.maxEntries ?? 50
  loaded.value = true
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** Runs one call, takes its answer, and says whether it landed. */
async function run(call: () => Promise<MicrophoneLibrary>): Promise<boolean> {
  busy.value = true
  error.value = null
  try {
    take(await call())
    return true
  } catch (err) {
    error.value = message(err)
    return false
  } finally {
    busy.value = false
  }
}

export function useMicrophones() {
  /** Reads the library. On every open rather than once a session: another window may have written it. */
  const load = () => run(() => api.getMicrophones())

  /** Imports a calibration file under a name (the file's own name when blank). */
  const importFile = (path: string, name: string | null, replace = false) =>
    run(() => api.importMicrophone(path, name, replace))

  const update = (
    name: string,
    edit: { name: string; sensitivityMvPerPa: number | null; serial: string | null; notes: string | null },
  ) => run(() => api.updateMicrophone(name, edit))

  const remove = (name: string) => run(() => api.deleteMicrophone(name))

  /** The switch and both assignments, written together — the document holds them as one. */
  const setInputs = (next: MicrophoneInputs) => run(() => api.setMicrophoneInputs(next))

  /** One input's microphone changed, the other and the switch left as they are. */
  const assign = (channel: 'left' | 'right', name: string | null) =>
    setInputs({ ...inputs.value, [channel]: name })

  const setEnabled = (enabled: boolean) => setInputs({ ...inputs.value, enabled })

  /** The entry of that name, or null. Case-insensitive, the server's own comparison. */
  function find(name: string | null | undefined): MicrophoneEntry | null {
    const wanted = name?.trim().toLowerCase() ?? ''
    if (wanted === '') return null
    return entries.value.find((e) => e.name.toLowerCase() === wanted) ?? null
  }

  const full = computed(() => entries.value.length >= maxEntries.value)

  /**
   * Re-reads the library when the polled device status names a switch or an assignment this copy
   * does not hold — a page just loaded, or another window wrote it. The dB SPL axis reads each
   * input's sensitivity from here, so without this a reload would draw no sound pressure at all
   * until somebody opened the popover. A read already in flight is not doubled.
   */
  async function followStatus(status: { enabled: boolean; left: string | null; right: string | null }): Promise<void> {
    if (busy.value) return
    const held = inputs.value
    const same =
      loaded.value &&
      held.enabled === status.enabled &&
      (held.left ?? null)?.toLowerCase() === (status.left ?? null)?.toLowerCase() &&
      (held.right ?? null)?.toLowerCase() === (status.right ?? null)?.toLowerCase()
    if (same || (!status.enabled && !loaded.value)) return
    await load()
  }

  return {
    entries,
    unreadableNames,
    unparseable,
    inputs,
    maxEntries,
    loaded,
    busy,
    error,
    full,
    load,
    importFile,
    update,
    remove,
    setInputs,
    assign,
    setEnabled,
    find,
    followStatus,
  }
}

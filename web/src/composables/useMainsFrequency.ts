import { ref } from 'vue'
import { api } from '../api/client'

/**
 * The grid frequency this bench runs on, for the measurements that leave mains hum out of their
 * noise figures.
 *
 * <p>Module-level singleton like the other shared stores here, stored in the server's configuration
 * database (`acquisition.mainsFrequency`) — a bench constant, so it belongs beside the capture delay
 * and the external gain rather than with any one measurement. The <em>switch</em> that uses it is
 * per measurement and travels in `params_json`, because it changes what that measurement's figures
 * mean; the frequency is the wall socket's, so a project file taken from a 60 Hz bench to a 50 Hz
 * one re-measures on 50 Hz instead of carrying the sender's grid.</p>
 *
 * <p>Nothing in the browser computes anything from it. It is exposed for the Configuration dialog's
 * select and for the panel that names the frequency beside its checkbox; the analyzer reads its own
 * copy, filled in server-side when a spectrum configuration is merged.</p>
 */
/** The frequency a bench that has never set one is assumed to be on — `MainsFrequencyConfig.Default`. */
export const DEFAULT_MAINS_FREQUENCY_HZ = 50

const mainsFrequencyHz = ref<number>(DEFAULT_MAINS_FREQUENCY_HZ)
let loadPromise: Promise<void> | null = null

/** The two the Configuration dialog offers. Anything else is legal on the wire but not worth a row. */
export const MAINS_FREQUENCY_OPTIONS = [
  { value: 50, label: '50 Hz' },
  { value: 60, label: '60 Hz' },
] as const

export function useMainsFrequency() {
  async function load() {
    if (loadPromise) return loadPromise
    loadPromise = (async () => {
      try {
        mainsFrequencyHz.value = (await api.getMainsFrequency()).mainsFrequencyHz
      } catch {
        // A setting that could not be read is not worth an error on screen: 50 Hz is what a fresh
        // install has, and the next edit writes a fresh document.
      }
    })()
    return loadPromise
  }

  async function set(hz: number) {
    const value = Number.isFinite(hz) && hz > 0 ? hz : DEFAULT_MAINS_FREQUENCY_HZ
    mainsFrequencyHz.value = value
    await api.setMainsFrequency({ mainsFrequencyHz: value })
  }

  return { mainsFrequencyHz, load, set }
}

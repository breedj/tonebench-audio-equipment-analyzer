import { ref } from 'vue'

/**
 * A request to open the results drawer on one tab, from somewhere that cannot reach the drawer — the
 * chart toolbar's View menu, two components away, when a reader switches an extra view on: the view
 * is a drawer tab, so switching it on should show it rather than leave a tab appearing in a closed
 * drawer. Module-level, like the display store it sits beside; the drawer on screen watches it.
 *
 * <p>Only a press asks. A measurement whose stored display has the spectrogram on opens with the
 * tab there and the drawer as it was left, because restoring a setting is not asking to look at it.</p>
 */
const request = ref<{ tab: string; seq: number } | null>(null)
let seq = 0

export function useDrawerRequest() {
  function requestDrawerTab(tab: string) {
    request.value = { tab, seq: ++seq }
  }
  return { request, requestDrawerTab }
}

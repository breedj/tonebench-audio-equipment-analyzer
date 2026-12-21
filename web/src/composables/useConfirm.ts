import { ref } from 'vue'

export interface ConfirmOptions {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  /** Red confirm button, for the one thing here that cannot be undone. */
  danger?: boolean
  /**
   * A third button between Cancel and confirm, for a question with two ways forward -- the recent
   * list's "Remove from list" beside "Delete file". It takes the focus, so Enter does the milder
   * of the two. Only `choose` can tell it apart from Cancel.
   */
  alternativeLabel?: string
}

/** Which button answered a `choose` question. Escape and the dialog's close are `cancel`. */
export type ConfirmChoice = 'confirm' | 'alternative' | 'cancel'

interface ConfirmState extends ConfirmOptions {
  resolve: (choice: ConfirmChoice) => void
}

/**
 * A yes/no question as a promise, rendered by the one ConfirmDialog mounted in App.vue — the
 * replacement for window.confirm, which the browser draws in its own style over the app's and
 * which some browsers let the user silence for the page. Module-level singleton like the other
 * shared stores here; a second question asked while one is showing answers the first with "no"
 * rather than stacking, since nothing in the app asks two at once.
 */
const state = ref<ConfirmState | null>(null)

export function useConfirm() {
  function choose(options: ConfirmOptions): Promise<ConfirmChoice> {
    state.value?.resolve('cancel')
    return new Promise<ConfirmChoice>((resolve) => {
      state.value = { ...options, resolve }
    })
  }

  async function confirm(options: ConfirmOptions): Promise<boolean> {
    return (await choose(options)) === 'confirm'
  }

  /** `true` and `false` are the two-button dialog's answers; a choice names any of the three. */
  function answer(choice: boolean | ConfirmChoice) {
    const pending = state.value
    state.value = null
    pending?.resolve(choice === true ? 'confirm' : choice === false ? 'cancel' : choice)
  }

  return { state, choose, confirm, answer }
}

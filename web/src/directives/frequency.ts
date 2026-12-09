import type { Directive } from 'vue'
import { parseFrequency } from '../charts/setAxis'

/**
 * `v-frequency` — a frequency box that reads "2.5k", "2k5" and "11k.3" (Joost, 2026-12-09).
 *
 * <p>A `type="number"` input cannot hold a k at all, so every frequency box is a text box carrying
 * this directive, and the directive is what makes the text box behave like the number box it
 * replaced — <b>whatever the box is bound with</b>. On commit (`change`) it rewrites the box's text to
 * the plain number in hertz and fires an `input` event, before any other `change` listener runs:</p>
 * <ul>
 *   <li>a `v-model.number` takes that `input` and sets the number, so an owner's `@change` already
 *       reads the new value — exactly as with the number box;</li>
 *   <li>a `:value` + `@change` owner reads `event.target.value`, which is now "2500".</li>
 * </ul>
 * <p>The rewrite has to beat the owner's own listener, and it does by listening in the <b>capture</b>
 * phase, which at the target runs before every non-capturing listener the template attached.</p>
 *
 * <p>Something it cannot read ("abc", "2kk") puts back what the box held when it was focused,
 * rather than leaving text no number can be made of — a number box would have held nothing.
 * While typing, the keystrokes go on to `v-model` as before: "2k" reads as 2 until committed, the way
 * "2" did on the way to "2000". A keystroke that leaves no leading number at all (a lone "k") is
 * held back, so a model never holds a string.</p>
 *
 * <p>`v-frequency.int` rounds to whole hertz, for the sweep chart's axis; `v-frequency.signed`
 * takes a minus, for the pole–zero window, the one place a frequency below zero means something. The arrow keys step by the
 * box's `step` (1 where there is none or it is "any"), which the number box's spinner used to do.</p>
 */

const MARK = Symbol('frequencyCommit')

type Marked = Event & { [MARK]?: true }

interface State {
  focusValue: string
  onFocus: () => void
  onInput: (event: Event) => void
  onChange: () => void
  onKeyDown: (event: KeyboardEvent) => void
}

const states = new WeakMap<HTMLInputElement, State>()

/** The number a box shows for a frequency: plain, no grouping, no exponent below 1e21. */
export function frequencyText(hz: number): string {
  return String(hz)
}

/**
 * What a commit makes of the typed text, or null to put the old text back. Negative only where the
 * box is `signed` — the pole–zero window's σ and jω bounds — with either minus sign.
 */
export function commitFrequencyText(text: string, integer: boolean, signed = false): string | null {
  const trimmed = text.trim()
  const negative = signed && /^[-−]/.test(trimmed)
  const magnitude = parseFrequency(negative ? trimmed.slice(1) : trimmed)
  if (magnitude === null || magnitude < 0) return null
  const hz = negative ? -magnitude : magnitude
  // `|| 0` turns a "-0" back into 0.
  return frequencyText((integer ? Math.round(hz) : hz) || 0)
}

function fireInput(el: HTMLInputElement) {
  const event: Marked = new Event('input', { bubbles: true })
  event[MARK] = true
  el.dispatchEvent(event)
}

export const vFrequency: Directive<HTMLInputElement, unknown, 'int' | 'signed'> = {
  mounted(el, binding) {
    el.setAttribute('inputmode', 'decimal')
    el.setAttribute('autocomplete', 'off')
    el.spellcheck = false
    const integer = () => binding.modifiers.int === true
    const signed = () => binding.modifiers.signed === true

    const state: State = {
      focusValue: el.value,
      onFocus: () => {
        state.focusValue = el.value
      },
      onInput: (event: Event) => {
        if ((event as Marked)[MARK]) return
        // A lone "k" or "." is no number yet; a number box would have reported nothing for it.
        const text = el.value.trim()
        if (text !== '' && !Number.isFinite(Number.parseFloat(text))) event.stopImmediatePropagation()
      },
      onChange: () => {
        const text = el.value.trim()
        const next = text === '' ? null : commitFrequencyText(text, integer(), signed())
        el.value = next ?? state.focusValue
        state.focusValue = el.value
        fireInput(el)
      },
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
        if (event.altKey || event.ctrlKey || event.metaKey || el.disabled || el.readOnly) return
        const typed = commitFrequencyText(el.value, false, signed())
        if (typed === null) return
        const current = Number(typed)
        const stepAttr = Number(el.getAttribute('step'))
        const step = Number.isFinite(stepAttr) && stepAttr > 0 ? stepAttr : 1
        const moved = current + (event.key === 'ArrowUp' ? step : -step)
        if (moved < 0 && !signed()) return
        event.preventDefault()
        // Rounded to the step's own decimals, or 0.1 + 0.2 lands in the box.
        const decimals = (String(step).split('.')[1] ?? '').length
        el.value = frequencyText(Number(moved.toFixed(decimals)))
        el.dispatchEvent(new Event('change', { bubbles: true }))
      },
    }
    states.set(el, state)
    el.addEventListener('focus', state.onFocus)
    el.addEventListener('input', state.onInput, { capture: true })
    el.addEventListener('change', state.onChange, { capture: true })
    el.addEventListener('keydown', state.onKeyDown)
  },
  beforeUnmount(el) {
    const state = states.get(el)
    if (!state) return
    el.removeEventListener('focus', state.onFocus)
    el.removeEventListener('input', state.onInput, { capture: true })
    el.removeEventListener('change', state.onChange, { capture: true })
    el.removeEventListener('keydown', state.onKeyDown)
    states.delete(el)
  },
}

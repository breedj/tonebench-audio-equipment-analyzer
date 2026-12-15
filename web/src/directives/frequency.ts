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
 * <p>A box that is one end of a range takes the other end as its value —
 * `v-frequency="{ above: form.startFreqHz }"` on an end box, `{ below: form.endFreqHz }` on a start
 * box — and a commit that would cross it is refused the same way: the old figure goes back and a
 * note under the box names the other end (Joost, 2026-12-15: "it shouldn't be possible to enter an
 * end frequency lower than the start frequency"). Equal is a crossing too, a sweep from 1 kHz to
 * 1 kHz having no band. The value is read at the commit, so it is the other end as it is now.</p>
 *
 * <p>`v-frequency.int` rounds to whole hertz, for the sweep chart's axis; `v-frequency.signed`
 * takes a minus, for the pole–zero window, the one place a frequency below zero means something. The arrow keys step by the
 * box's `step` (1 where there is none or it is "any"), which the number box's spinner used to do.</p>
 */

const MARK = Symbol('frequencyCommit')

type Marked = Event & { [MARK]?: true }

/** The other end of a range, for a box that is one end of it. Null or absent bounds nothing. */
export interface FrequencyBounds {
  /** This box must stay above it: an end, a high tone, a band's top. */
  above?: number | null
  /** This box must stay below it: a start, a low tone, a band's bottom. */
  below?: number | null
  /** How the note names the other end. Defaults to "the start frequency" / "the end frequency". */
  aboveName?: string
  belowName?: string
}

/** Why a committed figure crosses the other end of its range, or null where it does not. */
export function crossingMessage(hz: number, bounds: FrequencyBounds | null | undefined): string | null {
  if (!bounds) return null
  const { above, below } = bounds
  if (typeof above === 'number' && Number.isFinite(above) && !(hz > above)) {
    return `Must be above ${bounds.aboveName ?? 'the start frequency'} (${frequencyText(above)} Hz).`
  }
  if (typeof below === 'number' && Number.isFinite(below) && !(hz < below)) {
    return `Must be below ${bounds.belowName ?? 'the end frequency'} (${frequencyText(below)} Hz).`
  }
  return null
}

interface State {
  bounds: FrequencyBounds | null | undefined
  note: HTMLElement | null
  noteTimer: ReturnType<typeof setTimeout> | null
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

function clearNote(state: State) {
  if (state.noteTimer !== null) clearTimeout(state.noteTimer)
  state.noteTimer = null
  state.note?.remove()
  state.note = null
}

/**
 * The refusal, shown under the box for a few seconds. Drawn by hand rather than with a class, the
 * directive having no template, and hung in the box's own `<dialog>` where it has one — a modal
 * dialog is in the top layer and would cover a note on the body — and in the box's own document,
 * a panel in a window of its own being in another one.
 */
function showNote(el: HTMLInputElement, state: State, message: string) {
  clearNote(state)
  const doc = el.ownerDocument
  const rect = el.getBoundingClientRect()
  const note = doc.createElement('div')
  note.setAttribute('role', 'alert')
  note.setAttribute('data-frequency-refusal', '')
  note.textContent = message
  Object.assign(note.style, {
    position: 'fixed',
    left: `${Math.round(rect.left)}px`,
    top: `${Math.round(rect.bottom + 4)}px`,
    maxWidth: '260px',
    zIndex: '1000',
    padding: '4px 8px',
    borderRadius: '6px',
    font: '500 11.5px/1.35 system-ui, sans-serif',
    color: '#fff',
    background: '#dc2626',
    boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
    pointerEvents: 'none',
  })
  ;(el.closest('dialog') ?? doc.body).appendChild(note)
  state.note = note
  state.noteTimer = setTimeout(() => clearNote(state), 4000)
}

function fireInput(el: HTMLInputElement) {
  const event: Marked = new Event('input', { bubbles: true })
  event[MARK] = true
  el.dispatchEvent(event)
}

export const vFrequency: Directive<HTMLInputElement, FrequencyBounds | null | undefined, 'int' | 'signed'> = {
  mounted(el, binding) {
    el.setAttribute('inputmode', 'decimal')
    el.setAttribute('autocomplete', 'off')
    el.spellcheck = false
    const integer = () => binding.modifiers.int === true
    const signed = () => binding.modifiers.signed === true

    const state: State = {
      bounds: binding.value,
      note: null,
      noteTimer: null,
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
        let next = text === '' ? null : commitFrequencyText(text, integer(), signed())
        const refusal = next === null ? null : crossingMessage(Number(next), state.bounds)
        if (refusal !== null) {
          next = null
          showNote(el, state, refusal)
        } else {
          clearNote(state)
        }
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
  updated(el, binding) {
    const state = states.get(el)
    if (state) state.bounds = binding.value
  },
  beforeUnmount(el) {
    const state = states.get(el)
    if (!state) return
    clearNote(state)
    el.removeEventListener('focus', state.onFocus)
    el.removeEventListener('input', state.onInput, { capture: true })
    el.removeEventListener('change', state.onChange, { capture: true })
    el.removeEventListener('keydown', state.onKeyDown)
    states.delete(el)
  },
}

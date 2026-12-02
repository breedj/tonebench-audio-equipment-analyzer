<script setup lang="ts">
/**
 * The filter editor: a response curve above the patch that produces it.
 *
 * <p><b>The curve is a strip across the top and the canvas fills what is left</b> — which is one
 * decision rather than two. The requirement is that the response redraws <em>while</em> a slider is
 * dragged, so both have to be in view at once; and a slider now lives on a node <em>on</em> the
 * canvas, so the canvas needs the width and the height while the curve needs the width (its axis is
 * three decades of log frequency, which a 340 px column cannot carry). Beside each other, one of
 * them would be too narrow. This is also the shape a patch editor usually has: the picture above,
 * the patch below.</p>
 *
 * <p>Earlier it was a curve beside a 320 px column of cards, which is what the artboards showed —
 * the right answer while the editor <em>was</em> that column, and the card is unchanged in the move:
 * it is the node's body now.</p>
 *
 * <p><b>All four positions are applied, and they are not the same kind of thing — which the footer
 * says per position rather than once.</b> A generator patch is filtered into the stimulus before it
 * reaches the DAC: it changes what the DUT is driven with. An analysis patch is applied to the
 * capture before the FFT: it changes what every reading on the screen <i>is</i> — a low-pass takes
 * H3 down further than H2, so the THD figure reads low, and a notch on the fundamental leaves
 * nothing to measure against. That one is amber for the same reason the external gain is: a setting
 * nobody remembers switching on is this feature's real hazard.</p>
 */
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import FilterResponseChart, { type ResponseView } from './FilterResponseChart.vue'
import FilterPositionBar from './FilterPositionBar.vue'
import Modal from './Modal.vue'
import SegmentedToggle from './SegmentedToggle.vue'
import { useFilterLibrary } from '../filters/useFilterLibrary'
import { useNumberDrafts } from '../composables/useNumberDrafts'
import type { SegmentedOption } from '../panels/segmented'
import {
  chainBreadcrumb,
  chainSummary,
  clampDbWindow,
  FILTER_KIND_GROUPS,
  ALL_FILTER_GROUPS,
  FILTER_POSITIONS,
  positionBreadcrumb,
  positionsInGroups,
  SCRATCH_POSITION,
  kindFigurePath,
  kindSpec,
  kindToneStyle,
  kindsInGroup,
  maxFrequencyHz,
  parseNumber,
  RESPONSE_DB_DEFAULT,
  type FilterPosition,
  type FilterPositionGroup,
} from '../filters/chain'
import { kernelVersion } from '../filters/convolution'
import { blockTransfer, patchResponder, responderOf, validatePatch } from '../filters/graph'
import { fromStoredChain, toChainRequest, useFilterChains } from '../filters/useFilterChains'
import type { StoredFilterChain } from '../api/client'

/**
 * Vue Flow and its four d3 packages are some 130 kB that most sessions never open, so the canvas is
 * loaded on demand — the same arrangement the decay surface's charting engine already has.
 */
const FilterPatchCanvas = defineAsyncComponent(() => import('./FilterPatchCanvas.vue'))

const props = defineProps<{
  open: boolean
  /** The rate the preview is computed at — a filter is only ever a filter at a stated rate. */
  sampleRateHz: number
  /**
   * Compose and save to the library, applying nothing.
   *
   * <p>The whole of what this changes is <b>which workspace is edited</b>: the scratch one, which
   * is not a position, so it reaches no measurement and no analyzer by construction rather than by
   * a check — see `SCRATCH_POSITION`. The strip goes with it, there being one workspace to
   * show, and the footer says what is and is not happening.</p>
   *
   * <p>Everything else is the same editor: the same canvas, the same curve, the same palette and
   * the same library control, because the thing being composed is the same thing.</p>
   */
  designer?: boolean
  /**
   * Which ends of the analyzer the screen that opened this has.
   *
   * <p>Both by default. The oscilloscope passes the generator alone, for the reason
   * <code>ALL_FILTER_GROUPS</code> gives: an analysis patch composed there would filter nothing,
   * reach no analyzer and be stored in no measurement.</p>
   */
  groups?: readonly FilterPositionGroup[]
}>()

const emit = defineEmits<{ close: [] }>()

const {
  chains,
  wires,
  bypassAll,
  terminals: allTerminals,
  chainName,
  noteLoadedFrom,
  loadInto,
  selectedId,
  add,
  armInsert,
  insert,
  insertAt,
  toggleAll,
  update,
  reset,
  copyTo,
  undo,
  redo,
  undoLabel,
  redoLabel,
  applyError,
} = useFilterChains()

const {
  entries: savedChains,
  unreadable: unreadableSaved,
  documentUnreadable: libraryUnreadable,
  busy: libraryBusy,
  error: libraryError,
  load: readLibrary,
  save: saveToLibrary,
  remove: removeFromLibrary,
  find: findSaved,
} = useFilterLibrary()

/** The server's own limit, so the box cannot be filled past what a save would refuse. */
const MAX_CHAIN_NAME = 60

/**
 * What the Load dropdown says about the library as a whole, including the two states its options
 * cannot: entries kept but not readable by this build, and a document that would not parse.
 */
const libraryTitle = computed(() => {
  if (libraryUnreadable.value) {
    return 'The saved filter chains could not be read. They are left as they are: saving and deleting are refused until the library can be read.'
  }
  const kept =
    unreadableSaved.value.length > 0
      ? ` ${unreadableSaved.value.length} saved patch${unreadableSaved.value.length === 1 ? '' : 'es'} could not be read by this version and ${unreadableSaved.value.length === 1 ? 'is' : 'are'} kept as ${unreadableSaved.value.length === 1 ? 'it is' : 'they are'}.`
      : ''
  return savedChains.value.length === 0
    ? `Nothing has been saved to the library yet.${kept}`
    : `Load a saved patch into this position.${kept}`
})

/** For "Save as..." and "Load saved...", where a literal "..." would be three full stops. */
const HELLIP = '\u2026'

// The first position of the first group this screen offers -- `generatorLeft` on both screens
// today, derived rather than written so a screen offering only the analysis end would open on it
// rather than on a position its own strip does not draw.
const position = ref<FilterPosition>(
  props.designer ? SCRATCH_POSITION : (positionsInGroups(props.groups ?? ALL_FILTER_GROUPS)[0]?.position ?? 'generatorLeft'),
)
const view = ref<ResponseView>('magnitude')

/**
 * The canvas, for the one thing this dialog has to tell it: that the patch under it has just been
 * emptied.
 *
 * <p>Everything else the canvas can see for itself — a position change is a prop, and the dialog
 * opening is the pane gaining a size. A reset is neither: the nodes it leaves are the <i>same</i>
 * two terminals the empty patch always has, so nothing the canvas watches changes shape, and the
 * viewport is left framing wherever the blocks that were just thrown away used to be.</p>
 */
const canvas = ref<{ fit: () => Promise<void> } | null>(null)

/** Empty this position's patch, and reframe the canvas on what is left of it. */
function resetPatch(): void {
  reset(position.value)
  void canvas.value?.fit()
}

/**
 * Undo and Redo, for this position's patch — added 2026-12-02. Reset, a block's ✕ and a library
 * load each took a patch in one press until then, with nothing to bring it back.
 *
 * <p>The canvas is reframed after either, for `resetPatch`'s reason: an undo can bring back blocks
 * the viewport is not framing, or take away the ones it is.</p>
 */
const undoText = computed(() => undoLabel(position.value))
const redoText = computed(() => redoLabel(position.value))

function undoEdit(): void {
  if (undo(position.value)) void canvas.value?.fit()
}

function redoEdit(): void {
  if (redo(position.value)) void canvas.value?.fit()
}

/**
 * Ctrl+Z and Ctrl+Shift+Z / Ctrl+Y while this dialog is open — and never while focus is in a box
 * somebody types into, where the browser's own undo of the text is what those keys mean.
 */
function onUndoKey(event: KeyboardEvent): void {
  if (!props.open || !(event.ctrlKey || event.metaKey) || event.altKey) return
  const target = event.target as HTMLElement | null
  if (target?.isContentEditable || target?.nodeName === 'TEXTAREA') return
  if (target?.nodeName === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes((target as HTMLInputElement).type)) return

  const key = event.key.toLowerCase()
  if (key === 'z' && !event.shiftKey) {
    event.preventDefault()
    undoEdit()
  } else if ((key === 'z' && event.shiftKey) || key === 'y') {
    event.preventDefault()
    redoEdit()
  }
}

onMounted(() => document.addEventListener('keydown', onUndoKey))
onBeforeUnmount(() => document.removeEventListener('keydown', onUndoKey))

/**
 * The other channel of this position's stage, for "Copy to …" — and null on the designer's
 * scratch workspace, which has no other channel.
 */
const otherChannel = computed<FilterPosition | null>(() => {
  const spec = FILTER_POSITIONS.find((p) => p.position === position.value)
  if (!spec) return null
  return FILTER_POSITIONS.find((p) => p.group === spec.group && p.channel !== spec.channel)?.position ?? null
})

const otherChannelLabel = computed(
  () => FILTER_POSITIONS.find((p) => p.position === otherChannel.value)?.label ?? '',
)

/** Puts a copy of this patch on the other channel, replacing what is there — undoable over there. */
function copyToOtherChannel(): void {
  if (!otherChannel.value) return
  copyTo(position.value, otherChannel.value)
  notify(`Copied to ${otherChannelLabel.value}. Undo on that position takes it back.`, 'note')
}

/**
 * The library: which saved patch this position holds, and the three things you can do about it.
 *
 * <p><b>It lives in this row and must not make it taller.</b> The body's height is
 * `calc(100vh-220px)` against a measured 178 px of chrome, so a control that grew the header would
 * push the canvas off the bottom — which is why this is a select and two buttons at the end of
 * a row that already exists rather than a section of its own.</p>
 */
const naming = ref(false)
const draftName = ref('')

/**
 * What the library has just said, shown over the patch for a few seconds.
 *
 * <p><b>A notification rather than a line in the header row</b> (asked for 2026-11-26). That row's
 * height is load-bearing — the body is sized against a measured 178 px of chrome — so a
 * message there had to be one truncated line, and the refusals worth reading are the long ones:
 * <i>Saved channel, filter block 2: an impulse re…</i> is not something anybody can act on.</p>
 *
 * <p>It is <b>absolutely positioned over the body</b> for the same reason: in the flow it would
 * take its height off the canvas every time it appeared, which is the `recordFlag` rule one dialog
 * along.</p>
 *
 * <p><b>Four seconds, and a click dismisses it.</b> Two was asked for; four is what the longest
 * message needs at an ordinary reading speed — "The filter library holds 50 chains, which is
 * its limit. Delete one to make room." is seventeen words, and a refusal nobody finished reading
 * is a refusal that did not happen. The click is there so it is never in the way.</p>
 */
const toast = ref<{
  text: string
  tone: 'error' | 'note'
  /** One action the message offers — the library delete's Undo, which is the one place it is used. */
  action?: { label: string; run: () => void }
} | null>(null)
const TOAST_MS = 4000
/** Longer when there is something to press: eight seconds to read a line and reach for its button. */
const TOAST_WITH_ACTION_MS = 8000
let toastTimer: ReturnType<typeof setTimeout> | undefined

function notify(text: string, tone: 'error' | 'note', action?: { label: string; run: () => void }): void {
  toast.value = { text, tone, action }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast.value = null
  }, action ? TOAST_WITH_ACTION_MS : TOAST_MS)
}

function runToastAction(): void {
  const action = toast.value?.action
  dismissToast()
  action?.run()
}

function dismissToast(): void {
  clearTimeout(toastTimer)
  toast.value = null
}

/**
 * The store's own refusals, raised as one.
 *
 * <p>Only while this dialog is open: both instances of it exist at once — the rail's and the
 * designer's — and they share the module-level store, so without the guard a refusal would
 * start a timer in the one nobody is looking at.</p>
 */
watch(
  () => libraryError.value,
  (message) => {
    if (message && props.open) notify(message, 'error')
  },
)

/**
 * And what the <i>analyzer</i> said when the edited patch was pushed to it.
 *
 * <p><b>The same mechanism for the same reason, one layer out.</b> A chain the analyzer cannot
 * apply is refused with a message — a corner this rate cannot carry, an impulse response whose
 * file has gone, a stimulus with no period to filter — and App.vue reports it on the status bar,
 * which is behind this dialog's backdrop. So the refusal was invisible for exactly as long as the
 * editor was open, and a block switched on under a stimulus that could not take it read as doing
 * nothing at all: reported in those words from a bench, 2026-11-27.</p>
 *
 * <p>Guarded on <code>props.open</code> like the one above, and for the same reason: both
 * instances of this dialog exist at once and share the store.</p>
 */
watch(
  () => applyError.value,
  (message) => {
    if (message && props.open) notify(message, 'error')
  },
)

onBeforeUnmount(() => clearTimeout(toastTimer))

/** The entry this position holds, or null once it has been edited into something else. */
const loadedName = computed(() => chainName(position.value))

/** Nothing composed is nothing to save, so the button says so rather than the endpoint. */
const nothingToSave = computed(() => blocks.value.length === 0)

/**
 * Read on every open, because another window may have saved one — and the naming form is closed
 * with it, so the dialog never opens half way through an interaction nobody started.
 */
watch(
  () => props.open,
  (open) => {
    if (!open) return
    naming.value = false
    dismissToast()
    void readLibrary()
  },
  { immediate: true },
)

/** A different position is a different patch, so whatever was being typed about the last one goes. */
watch(position, () => {
  naming.value = false
  dismissToast()
})

/**
 * Loads the picked entry into this position.
 *
 * <p>The select is put back to its placeholder straight away: it is an action, not a value — it
 * says "load this", and leaving a name selected would read as "this position is that entry", which
 * is what the name beside the buttons says and may stop being true the moment a slider moves.</p>
 */
function pickSaved(event: Event): void {
  const select = event.target as HTMLSelectElement
  const found = findSaved(select.value)
  select.value = ''
  if (!found) return

  const dropped = loadInto(position.value, found.chain, found.name)
  if (dropped.length > 0) {
    notify(
      `Loaded without ${dropped.length === 1 ? 'a block' : 'blocks'} this build does not know (${dropped.join(', ')}).`,
      'note',
    )
  }
  void canvas.value?.fit()
}

function beginNaming(): void {
  draftName.value = loadedName.value ?? ''
  naming.value = true
}

/** Saves this position's patch under the typed name, and records that it now holds that entry. */
async function confirmName(): Promise<void> {
  const name = draftName.value.trim()
  if (name === '') return

  const request = toChainRequest(
    blocks.value, allOff.value, patchWires.value, allTerminals.value[position.value])
  if (!request) return

  if (await saveToLibrary(name, request)) {
    noteLoadedFrom(position.value, name)
    naming.value = false
  }
}

/**
 * Deletes the entry this position was loaded from. The patch itself is left exactly as it is.
 *
 * <p><b>With an Undo on the message</b>, which re-saves the entry exactly as it was — it is in
 * hand, having just been read. A named chain is somebody's design work; the library already refuses
 * to evict one to make room for that reason, and a delete one click away from the Load menu was the
 * one way to lose one with no way back.</p>
 */
async function deleteSaved(): Promise<void> {
  const name = loadedName.value
  if (!name) return

  const entry = findSaved(name)
  const at = position.value
  if (!(await removeFromLibrary(name))) return
  noteLoadedFrom(at, null)

  if (!entry) return
  notify(`Deleted the saved patch ${name}.`, 'note', {
    label: 'Undo',
    run: () => void restoreSaved(entry.name, entry.chain, at),
  })
}

/** Saves a deleted entry back under its own name, and gives the position its provenance back. */
async function restoreSaved(name: string, chain: StoredFilterChain, at: FilterPosition): Promise<void> {
  let id = 1
  const read = fromStoredChain(chain, () => id++)
  const request = toChainRequest(read.blocks, read.bypassed, read.wires, read.terminals, name)
  if (!request) return
  if (await saveToLibrary(name, request)) noteLoadedFrom(at, name)
}

const blocks = computed(() => chains.value[position.value])
const patchWires = computed(() => wires.value[position.value])
const allOff = computed(() => bypassAll.value[position.value])
/** Undefined on the scratch workspace, which is not one of the four. Read behind the strip's own v-if. */
const positionSpec = computed(() => FILTER_POSITIONS.find((p) => p.position === position.value))
const isAnalysis = computed(() => position.value.startsWith('analysis'))

/**
 * The insert: the one position whose two ends are different halves of the analyzer.
 *
 * <p>Its own flag rather than a third arm of <code>isAnalysis</code>, because the questions are
 * different ones. That one asks "does this change what every reading is"; this asks "is this in the
 * signal path" — and a pass-through is in the path while changing no reading at all.</p>
 */
const isPassthrough = computed(() => position.value.startsWith('passthrough'))

/**
 * Which positions hold at least one block, for the strip's dots.
 *
 * <p>Blocks rather than wires, and a <em>bypassed</em> block still counts: the dot says "there is
 * something composed here", which is the thing a reader cannot otherwise find without switching to
 * each position in turn. Whether it is in the path is the rail's summary's question, not this
 * one's.</p>
 */
const filledPositions = computed(
  () =>
    new Set(
      FILTER_POSITIONS.filter((spec) => chains.value[spec.position].length > 0).map(
        (spec) => spec.position,
      ),
    ),
)

const viewOptions: SegmentedOption<ResponseView>[] = [
  { value: 'magnitude', label: 'Magnitude', title: 'Level against frequency, in dB' },
  { value: 'phase', label: 'Phase', title: 'Phase against frequency, wrapped into ±180°' },
  {
    value: 'groupdelay',
    label: 'Group delay',
    title:
      'How long each frequency is held up, in seconds — the slope of the phase, which the wrapped phase view cannot be read for',
  },
]

/**
 * The selected block, or null. Chosen by id rather than by index so it survives a removal above it,
 * and cleared when the block it names has gone — a selection pointing at nothing would draw the
 * teal curve from a block the reader can no longer see.
 */
const selected = computed(() => blocks.value.find((b) => b.id === selectedId.value) ?? null)

/**
 * <b>Only while this dialog is open</b>, which is the whole of a fault found 2026-12-02: two
 * instances of this dialog are mounted at once — the rail's and the global designer's — and they
 * share the store's `selectedId`. The designer, closed, sits on its empty scratch workspace, so
 * every selection made in the rail's dialog named a block <i>its</i> patch did not hold, and it
 * cleared it within a microtask. Selecting a card did nothing: no ring, no teal curve, no corner
 * handle, from the day the designer was mounted (2026-11-25). Measured by calling the node's own
 * `select()` — the id was set, and gone before the next tick.
 */
watch([blocks, selectedId], () => {
  if (!props.open) return
  if (selectedId.value !== null && !blocks.value.some((b) => b.id === selectedId.value)) {
    selectedId.value = null
  }
})

// Switching position is switching to a different patch, so a selection from the old one is not
// meaningful in the new one. Guarded on `open` for the watcher above's reason.
watch(position, () => {
  if (!props.open) return
  selectedId.value = null
  // An armed wire belongs to the patch being left: its ids mean nothing in the new one, which is
  // `selectedId`'s own reason one line up.
  armInsert(null)
})

/**
 * The patch's responder, built once per edit and read by both the curve and the transfer below.
 *
 * <p>It used to be built twice — once for each — and building one designs every block in the
 * patch, so every slider step paid the whole patch's design twice for the sake of two views of one
 * object. kernelVersion is read so a loaded impulse response's taps arriving redraws this: the
 * kernel cache is a plain Map on purpose (see convolution.ts), so that counter is the
 * dependency.</p>
 */
const chainResponder = computed(
  () => (
    kernelVersion.value,
    patchResponder(blocks.value, patchWires.value, props.sampleRateHz, allOff.value)
  ),
)

const chainCurve = computed(() => chainResponder.value.responseAt)

/**
 * The selected block alone — and it is drawn even when it is bypassed or the whole patch is, which
 * is the point of having it: a bypassed block's own curve is what a reader looks at before deciding
 * to switch it back on.
 *
 * <p>Built from one transfer, for `chainResponder`'s reason: the curve and the transfer are two
 * readings of one design.</p>
 */
const soloTransfer = computed(() =>
  // kernelVersion for the reason chainResponder reads it.
  selected.value ? (kernelVersion.value, blockTransfer({ ...selected.value, bypassed: false }, props.sampleRateHz)) : null,
)

const soloCurve = computed(() => {
  const transfer = soloTransfer.value
  return transfer ? responderOf(transfer) : null
})

/**
 * The patch's complex transfer, which the group-delay view reads and the other two do not.
 *
 * <p>A separate computed rather than a field on the response, so a magnitude redraw pays for one
 * evaluation per column and not two — see the chart's own `chainTransfer` note.</p>
 */
const chainTransfer = computed(() => chainResponder.value.transferAt)

/**
 * The corner the chart draws a draggable handle for: the selected block's, where it has one.
 *
 * <p>Null for the kinds that have no frequency at all — a level, a delay, a graphic
 * equaliser, a drawn response, a measured impulse — which is `hasFrequency`, the same
 * flag the card reads to decide whether to show a Frequency slider. Two answers to one question
 * is how a handle comes to sit on a block that has no corner to move.</p>
 */
const draggableCornerHz = computed(() =>
  selected.value && kindSpec(selected.value.kind).hasFrequency ? selected.value.frequencyHz : null,
)

function onCornerDragged(freqHz: number) {
  if (!selected.value) return
  update(position.value, selected.value.id, { frequencyHz: freqHz })
}

const soloLabel = computed(() =>
  selected.value ? `${kindSpec(selected.value.kind).label} alone` : 'Select a block',
)

const summary = computed(() => chainSummary(blocks.value, allOff.value, patchWires.value))

/**
 * The footer's signal path: the source, every live block in order, and the sink.
 *
 * <p><b>Null where the patch is not a single path</b>, and then the footer falls back to
 * {@link summary} — a breadcrumb asserts an order, and a patch that splits and rejoins has none.
 * Both read `singlePathOrder`, so the two can never disagree about whether this patch has a
 * path.</p>
 */
const breadcrumb = computed(() =>
  allOff.value
    ? null
    : chainBreadcrumb(blocks.value, patchWires.value, terminals.value.source, terminals.value.sink),
)

/**
 * What is wrong with the patch, if anything. It should never say anything — the canvas refuses the
 * gesture that would make a loop, rather than the patch — so this is the backstop, and it is on
 * screen because a patch the server would refuse has to say so before Run does.
 */
const problem = computed(() => validatePatch(blocks.value, patchWires.value))

/**
 * What the two ends of the patch are, in this position's own words.
 *
 * <p>The notes are a terminal card's <b>second line</b> since 2026-11-25, not only its tooltip, so
 * they are four words rather than a sentence: the card is 164 px wide and anything longer is
 * truncated, which says less than the short form does. What they have to answer is which side of
 * the patch this end is — the one thing a label like "Analysis" cannot, since it is also the name
 * of the position.</p>
 */
const terminals = computed(() =>
  isPassthrough.value
    ? {
        source: 'ADC in',
        sink: 'DAC out',
        sourceNote: 'from the analyzer',
        sinkNote: 'to the amplifier',
      }
    : isAnalysis.value
    ? {
        source: 'ADC in',
        sink: 'Analysis',
        sourceNote: 'from the analyzer',
        sinkNote: 'to the FFT',
      }
    : {
        source: 'Generator',
        sink: 'DAC out',
        sourceNote: 'from the generator',
        sinkNote: 'to the analyzer',
      },
)

/**
 * The palette's own press: append at the output, or drop into the wire whose <b>+</b> is armed.
 *
 * <p>One handler rather than two buttons, because it is the same question answered in two places:
 * the palette says <i>what</i> and the canvas has already said <i>where</i>. Arming is cleared by
 * `insert` itself, so a second press appends again rather than stacking blocks into one wire —
 * the wire it named no longer exists after the first.</p>
 */
function addBlock(kind: Parameters<typeof add>[1]) {
  const target = insertAt.value
  const block = target
    ? insert(position.value, kind, props.sampleRateHz, target)
    : add(position.value, kind, props.sampleRateHz)
  selectedId.value = block.id
}

/**
 * The response chart’s level window, and the two boxes that set it.
 *
 * <p>Asked for 2026-11-24. <b>Here rather than in the chart</b>, because the chart draws what it is
 * handed and a control that lived inside it would be a setting the dialog could not read — which
 * is what the phase view needs, since it has no such pair and must not grow one.</p>
 *
 * <p><b>Session state, deliberately not stored.</b> It is where somebody is looking while composing
 * a filter, not a property of the filter: storing it would put a field in `params_json` that the
 * arithmetic never reads, which is the same argument the terminals’ own positions lost — and
 * unlike those, nothing on screen is missing when it resets.</p>
 */
const dbWindow = ref<{ top: number; bottom: number }>({ ...RESPONSE_DB_DEFAULT })
const drafts = useNumberDrafts()

/**
 * A typed bound committed, with the pair held legal in `clampDbWindow` — one value, never two
 * assignments.
 *
 * <p>The box is written back from the committed pair whatever happened, so one the clamp pushed
 * shows the figure the axis really has rather than what was typed into it: the `clampNumberField`
 * pattern every number box on a rail already follows.</p>
 */
function commitDb(which: 'top' | 'bottom', event: Event) {
  drafts.end(which)
  // `parseNumber`, never `Number`: `Number('')` is ZERO, so an emptied box would commit 0 dB
  // rather than leaving the axis alone -- measured in the app, where clearing Top took the window
  // to 0. Unreadable means "no change", which is what every other number box in this editor does.
  const typed = parseNumber((event.target as HTMLInputElement).value)
  if (typed !== null) {
    dbWindow.value = clampDbWindow(
      which === 'top' ? typed : dbWindow.value.top,
      which === 'bottom' ? typed : dbWindow.value.bottom,
      which,
    )
  }
  ;(event.target as HTMLInputElement).value = String(dbWindow.value[which])
}

const ceilingNote = computed(
  () => `Preview at ${(props.sampleRateHz / 1000).toFixed(0)} kS/s · corners up to ${
    maxFrequencyHz(props.sampleRateHz) >= 1000
      ? `${(maxFrequencyHz(props.sampleRateHz) / 1000).toFixed(1)} kHz`
      : `${maxFrequencyHz(props.sampleRateHz).toFixed(0)} Hz`
  }`,
)
</script>

<template>
  <Modal
    :open="props.open"
    :title="props.designer ? 'Filter designer' : 'Filter patch'"
    icon="sliders"
    tone="violet"
    size="full"
    ground
    flush
    @close="emit('close')"
  >
    <template #under-header>
      <div class="flex flex-col gap-1.5 px-4 py-2">
        <div class="flex items-center gap-3">
          <!-- One workspace in the designer, so there is nothing to choose between. Hidden rather
               than disabled, unlike the controls a reader comes back from: a strip of six positions
               none of which this patch is would be a question with no answer. -->
          <FilterPositionBar
            v-if="!props.designer"
            v-model="position"
            :filled="filledPositions"
            :groups="props.groups ?? ALL_FILTER_GROUPS"
          />

          <!-- Saved patches. A palette: picking one loads it here, and what a measurement stores is
               still the patch itself with the name beside it as provenance. -->
          <div class="ml-auto flex shrink-0 items-center gap-1.5">
            <template v-if="naming">
              <input
                v-model="draftName"
                type="text"
                class="tb-input h-7 w-40 text-[12px]"
                :maxlength="MAX_CHAIN_NAME"
                placeholder="Name this patch"
                aria-label="Name for the saved patch"
                @keyup.enter="confirmName"
                @keyup.esc="naming = false"
              />
              <button
                type="button"
                class="tb-segment h-7 shrink-0"
                :disabled="libraryBusy || draftName.trim() === ''"
                :title="
                  findSaved(draftName)
                    ? 'Replace the saved patch of that name'
                    : 'Save this patch under that name'
                "
                @click="confirmName"
              >
                {{ findSaved(draftName) ? 'Replace' : 'Save' }}
              </button>
              <button type="button" class="tb-segment h-7 shrink-0" @click="naming = false">
                Cancel
              </button>
            </template>

            <template v-else>
              <!-- `:value="''"` rather than a v-model: this is an action, so it goes back to its
                   placeholder the moment it is used. A name left selected would read as "this
                   position is that entry", which is what the label beside it says and which stops
                   being true as soon as a slider moves. -->
              <select
                :value="''"
                class="tb-input h-7 w-40 text-[12px]"
                :disabled="libraryBusy || (savedChains.length === 0 && unreadableSaved.length === 0)"
                aria-label="Load a saved filter patch"
                :title="libraryTitle"
                @change="pickSaved"
              >
                <option value="">
                  {{ savedChains.length === 0 ? 'No saved patches' : 'Load saved' + HELLIP }}
                </option>
                <option v-for="saved in savedChains" :key="saved.name" :value="saved.name">
                  {{ saved.name }}
                </option>
                <!-- Kept in the library and written back by every save, but not loadable by this
                     build. Inside the dropdown rather than as a line under the header, whose height
                     the dialog's own calc depends on. -->
                <option v-for="name in unreadableSaved" :key="`unreadable:${name}`" disabled :value="`unreadable:${name}`">
                  {{ name }} (cannot be read)
                </option>
              </select>

              <!-- Which entry this position holds, and nothing when it holds none. Truncated rather
                   than wrapped, this row's height being what it is. -->
              <span
                v-if="loadedName"
                class="max-w-[140px] truncate text-[12px] font-semibold"
                :title="`This patch is the saved chain ${loadedName}. Editing it stops it being that one.`"
                >{{ loadedName }}</span
              >

              <button
                type="button"
                class="tb-segment h-7 shrink-0"
                :disabled="libraryBusy || nothingToSave"
                :title="
                  nothingToSave
                    ? 'There is nothing in this patch to save'
                    : 'Save this patch to the library under a name'
                "
                @click="beginNaming"
              >
                Save as{{ HELLIP }}
              </button>

              <button
                v-if="loadedName"
                type="button"
                class="tb-segment h-7 shrink-0"
                :disabled="libraryBusy"
                :title="`Delete the saved chain ${loadedName}. This patch is left exactly as it is.`"
                @click="deleteSaved"
              >
                Delete
              </button>
            </template>
          </div>
        </div>

        <!-- What the selected position is and what it does to the signal, on a line of its own.
             Its own row rather than beside the strip, which is what buys the strip the width to lay
             its chevrons out instead of drawing them over the blocks either side -- and the
             breadcrumb is load-bearing now: the strip's buttons are a badge and no words, so this
             is the one place the channel is written out. -->
        <div class="flex items-center gap-2 text-[12.5px] text-neutral-500">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            class="shrink-0"
            :style="{ color: 'var(--kind-blue-chip-fg)' }"
            aria-hidden="true"
          >
            <path
              d="M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 11v5M12 8h.01"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>

          <!-- Truncated rather than wrapped: this strip's height is what the dialog's chrome is
               measured at, and the refusals worth reading in full are notifications over the patch
               instead. -->
          <span class="truncate">
            <template v-if="props.designer"
              >Composing only. Save a patch to the library, then load it where you want it
              applied.</template
            >
            <template v-else>
              <strong class="font-semibold text-neutral-700 dark:text-neutral-200">{{
                positionBreadcrumb(position)
              }}</strong>
              &mdash; {{ positionSpec?.note }}
            </template>
          </span>

          <!-- The key to the strip's dot, which nothing else on screen explains. -->
          <span
            v-if="!props.designer"
            class="ml-auto inline-flex shrink-0 items-center gap-1.5 text-[12px] text-neutral-500"
          >
            <span
              class="h-1.5 w-1.5 rounded-full"
              :style="{ background: 'var(--kind-violet-chip-fg)' }"
            ></span>
            has a patch
          </span>
        </div>
      </div>
    </template>

    <!-- The height is asked for here and nowhere else, because `size="full"` is a WIDTH:
         `Modal` sizes to its content, so a body of `h-full` resolves against a parent that has no
         height of its own and the canvas comes out at zero — which is exactly what it did.

         The figure is the viewport less the chrome rather than a fraction of it, and the parts are
         measured rather than guessed: the user agent caps a dialog at `calc(100% - 38px)`, and the
         header (61), the position strip (81) and the footer (63) come to 205 — 243 in all, so 248
         leaves a little. A fraction instead (78vh, which this had first) fits a tall window and
         overflows a short one by whatever the cap took off, and `max-h-full` does NOT catch that:
         the body's own height depends on this element, so the percentage has nothing definite to
         resolve against. Re-measured 2026-11-29, the strip having gained its breadcrumb line: at
         220 the body was clamped by `max-h-full` instead of fitting, which is the state this
         figure exists to avoid — so a change to the strip's height is a change to this number. -->
    <div class="relative flex h-[calc(100vh-248px)] max-h-full min-h-0 flex-col gap-3 p-3">
      <!-- Over the body rather than in it, so it costs the canvas no height; `pointer-events-none`
           on the lane so it never swallows a click meant for the patch underneath, and
           `pointer-events-auto` back on the message itself so dismissing it works. -->
      <Transition name="filter-toast">
        <div
          v-if="toast"
          class="pointer-events-none absolute inset-x-0 top-2 z-20 flex justify-center px-3"
        >
          <div
            class="pointer-events-auto flex max-w-[560px] items-center gap-3 rounded-lg border px-3 py-2 text-[12px] leading-snug shadow-lg"
            :class="
              toast.tone === 'error'
                ? 'border-red-300 text-red-800 dark:border-red-500/40 dark:text-red-200'
                : 'border-amber-300 text-amber-900 dark:border-amber-500/40 dark:text-amber-100'
            "
            :style="{ background: 'var(--surface-panel)' }"
          >
            <button
              type="button"
              class="min-w-0 text-left"
              :title="`${toast.text} (click to dismiss)`"
              @click="dismissToast"
            >
              {{ toast.text }}
            </button>
            <button
              v-if="toast.action"
              type="button"
              class="tb-segment shrink-0 font-semibold"
              @click="runToastAction"
            >
              {{ toast.action.label }}
            </button>
          </div>
        </div>
      </Transition>

      <!-- The curve, above the patch rather than beside it: it has to stay in view while a slider on
           a node is dragged, and its axis needs the full width to carry three decades. -->
      <section class="dialog-card flex h-[244px] shrink-0 flex-col gap-2 p-3">
        <div class="flex items-center gap-2">
          <h2 class="shrink-0 text-[13px] font-semibold">Response</h2>

          <!-- Magnitude only. Phase is atan2's own (−180°, 180°], which is the whole range the
               quantity has rather than a choice, so a window for it could only hide part of a
               curve that is already complete. -->
          <div
            v-if="view === 'magnitude'"
            class="ml-3 flex shrink-0 items-center gap-1.5 text-[11px] text-neutral-500"
          >
            <span>Range</span>
            <label class="flex items-center gap-1">
              <span class="sr-only">Top</span>
              <!-- A number input, so it carries the browser's own up/down pair (asked for
                   2026-11-25, step 5). `min` and `max` are literals rather than bindings so that
                   `numberField.test.ts` can see them: it fails on a `min` that is not a multiple
                   of `step`, which is the fault that makes a spinner offer -199 and -194 instead
                   of the round figures it looks like it is offering.

                   The draft is not belt and braces here. The curve redraws on every step, so this
                   box is re-rendered while a figure is being typed into it, and Vue's own carve-out
                   re-stamps a `:value`-bound input between keystrokes -- the scope mask's Time box,
                   one dialog along. -->
              <input
                type="number"
                class="tb-field-value w-[64px] rounded-md px-1 text-right"
                :style="{ background: 'var(--surface-control)' }"
                :value="drafts.show('top', dbWindow.top)"
                min="-200"
                max="200"
                step="5"
                aria-label="Response top, dB"
                @input="drafts.type('top', $event)"
                @change="commitDb('top', $event)"
                @blur="commitDb('top', $event)"
              />
            </label>
            <label class="flex items-center gap-1">
              <span aria-hidden="true">to</span>
              <span class="sr-only">Bottom</span>
              <input
                type="number"
                class="tb-field-value w-[64px] rounded-md px-1 text-right"
                :style="{ background: 'var(--surface-control)' }"
                :value="drafts.show('bottom', dbWindow.bottom)"
                min="-200"
                max="200"
                step="5"
                aria-label="Response bottom, dB"
                @input="drafts.type('bottom', $event)"
                @change="commitDb('bottom', $event)"
                @blur="commitDb('bottom', $event)"
              />
            </label>
            <span>dB</span>
          </div>

          <span class="ml-auto"></span>
          <span class="flex items-center gap-1.5 text-[11px] text-neutral-500">
            <span
              class="h-[3px] w-4 rounded-full"
              style="background: var(--kind-violet-chip-fg)"
              aria-hidden="true"
            ></span>
            Whole patch
          </span>
          <span
            class="flex items-center gap-1.5 text-[11px] text-neutral-500"
            :class="selected ? '' : 'opacity-50'"
          >
            <span
              class="h-[2px] w-4 rounded-full"
              style="background: var(--kind-teal-chip-fg)"
              aria-hidden="true"
            ></span>
            {{ soloLabel }}
          </span>
          <div class="ml-3 w-[252px]">
            <SegmentedToggle v-model="view" :options="viewOptions" group-label="Response view" />
          </div>
        </div>
        <div class="min-h-0 flex-1">
          <FilterResponseChart
            :chain="chainCurve"
            :solo="soloCurve"
            :chain-transfer="chainTransfer"
            :solo-transfer="soloTransfer"
            :solo-label="selected ? kindSpec(selected.kind).label : null"
            :solo-frequency-hz="draggableCornerHz"
            :max-frequency-hz="maxFrequencyHz(props.sampleRateHz)"
            @update:solo-frequency-hz="onCornerDragged"
            :view="view"
            :db-top="dbWindow.top"
            :db-bottom="dbWindow.bottom"
            :sample-rate-hz="props.sampleRateHz"
          />
        </div>
      </section>

      <section class="dialog-card flex min-h-0 flex-1 flex-col gap-2 p-3">
        <!-- The design's TWO rows: what this card is, then what can be put in it.
             One row for both is what the palette outgrew -- nine tiles beside a heading, a note
             and a button overran at any ordinary dialog width, reported from the bench as the
             text and the buttons overlapping. Both rows still wrap, since a tile carries a figure
             and a label and so cannot be squeezed. -->
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <h2 class="shrink-0 text-[13px] font-semibold">Patch</h2>
          <span class="shrink-0 text-[11px] text-neutral-500">{{ ceilingNote }}</span>
          <span v-if="problem" class="min-w-0 truncate text-[11px] text-amber-700 dark:text-amber-400">{{
            problem
          }}</span>
          <span class="ml-auto"></span>
          <button
            type="button"
            class="tb-segment shrink-0"
            :class="allOff ? 'tb-segment-on' : ''"
            :aria-pressed="allOff"
            title="Switch the whole patch out of the path, keeping every block and wire as it is"
            @click="toggleAll(position)"
          >
            Bypass all
          </button>
        </div>

        <!-- Grouped, because nine tiles in a row is a list to be read rather than a set to be
             scanned -- the `pickerSections.ts` argument one control along. The heading says what
             its members have in common, which is the thing a reader is choosing by and the thing
             no tile can say about itself. Each tile is drawn in its kind's own hue, which is the
             same hue its card, its selection ring, its curve and its footer pill take. -->
        <div class="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5">
          <template v-for="group in FILTER_KIND_GROUPS" :key="group">
            <span class="flex min-w-0 flex-wrap items-center gap-1.5">
              <span
                class="mr-0.5 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-neutral-400"
                >{{ group }}</span
              >
              <button
                v-for="spec in kindsInGroup(group)"
                :key="spec.kind"
                type="button"
                class="flex h-[30px] shrink-0 items-center gap-1.5 rounded-lg border border-neutral-200 py-1 pl-1 pr-2 text-left text-[12px] dark:border-neutral-700"
                :style="{ background: 'var(--surface-panel)' }"
                :title="`Add: ${spec.title}`"
                @click="addBlock(spec.kind)"
              >
                <span
                  class="flex h-[20px] w-[30px] shrink-0 items-center justify-center rounded"
                  :style="kindToneStyle(spec.tone)"
                >
                  <svg width="26" height="13" viewBox="0 0 40 16" aria-hidden="true">
                    <path
                      :d="kindFigurePath(spec.kind, 40, 16)"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linejoin="round"
                      stroke-linecap="round"
                    />
                  </svg>
                </span>
                <span class="truncate">{{ spec.label }}</span>
              </button>
            </span>
          </template>
        </div>

        <!-- The canvas is always rendered, empty patch or not: it is where the two terminals
             say what this position's signal is, and a section that swapped a line of text for a
             canvas would change height the moment the first block landed. -->
        <div class="min-h-0 flex-1">
          <FilterPatchCanvas
            ref="canvas"
            :position="position"
            :sample-rate-hz="props.sampleRateHz"
            :source-label="terminals.source"
            :sink-label="terminals.sink"
            :source-note="terminals.sourceNote"
            :sink-note="terminals.sinkNote"
          />
        </div>
      </section>
    </div>

    <template #footer>
      <!-- The signal path as pills, each in its kind's own hue -- the same hue that kind's tile,
           card, selection ring and curve take, so a block is recognised here without reading it.
           The two ends are not blocks and carry no hue.

           It falls back to the summary line wherever there is no single path to draw, which is
           also the one state a row of pills could not express. -->
      <span
        v-if="breadcrumb"
        class="flex min-w-0 flex-1 flex-wrap items-center gap-1 text-[12px]"
        :title="summary"
      >
        <template v-for="(crumb, i) in breadcrumb" :key="`${i}-${crumb.label}`">
          <span v-if="i > 0" class="shrink-0 text-neutral-400" aria-hidden="true">&rarr;</span>
          <span
            class="max-w-[220px] truncate rounded-full px-2 py-0.5 font-semibold"
            :style="
              crumb.tone
                ? kindToneStyle(crumb.tone)
                : { background: 'var(--surface-control)', color: 'inherit' }
            "
            >{{ crumb.label }}</span
          >
        </template>
      </span>
      <span v-else class="min-w-0 flex-1 truncate text-[12px] text-neutral-500" :title="summary">{{
        summary
      }}</span>
      <!-- Per position rather than one line for the dialog, because the two halves differ: a
           generator patch is filtered into the stimulus, and an analysis patch changes what every
           reading is. It says what the note beside the tabs does not -- that note already says
           where the patch is applied, so repeating it here would spend the footer on a second copy
           of one sentence. -->
      <span
        class="text-[11px]"
        :class="
          (isAnalysis || isPassthrough) && !props.designer
            ? 'text-amber-700 dark:text-amber-400'
            : 'text-neutral-500'
        "
        >{{
          props.designer
            ? 'Applied to nothing. This patch belongs to no measurement until you save it and load it into one.'
            : isPassthrough
              ? 'In the signal path: this is what reaches the amplifier. Changes no reading. Saved with this measurement; no measurement run plays a pass-through.'
              : isAnalysis
                ? 'Changes what every reading is. Saved with this measurement; no measurement run is filtered.'
                : 'Saved with this measurement. No measurement run is ever filtered.'
        }}</span
      >
      <!-- Undo and Redo for this position's patch, named in their own tooltips. Disabled with
           nothing to do rather than hidden, so the footer keeps its width. -->
      <button
        type="button"
        class="tb-segment h-8 shrink-0"
        :disabled="!undoText"
        :title="undoText ? `Undo: ${undoText} (Ctrl+Z)` : 'Nothing to undo'"
        :aria-label="undoText ? `Undo ${undoText}` : 'Undo'"
        @click="undoEdit"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <button
        type="button"
        class="tb-segment h-8 shrink-0"
        :disabled="!redoText"
        :title="redoText ? `Redo: ${redoText} (Ctrl+Shift+Z)` : 'Nothing to redo'"
        :aria-label="redoText ? `Redo ${redoText}` : 'Redo'"
        @click="redoEdit"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <button
        v-if="otherChannel"
        type="button"
        class="btn-secondary shrink-0"
        :disabled="blocks.length === 0"
        :title="
          blocks.length === 0
            ? 'There is nothing in this patch to copy'
            : `Put a copy of this patch on ${otherChannelLabel}, replacing what is there. Undo on ${otherChannelLabel} takes it back.`
        "
        @click="copyToOtherChannel"
      >
        Copy to {{ otherChannelLabel.slice(-1) }}
      </button>
      <button type="button" class="btn-secondary" @click="resetPatch">Reset</button>
      <button type="button" class="btn-primary" @click="emit('close')">Done</button>
    </template>
  </Modal>
</template>

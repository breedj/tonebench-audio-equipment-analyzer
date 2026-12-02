<script setup lang="ts">
/**
 * The patch canvas: blocks as nodes, wires between them, and the two terminals that say where the
 * signal comes from and goes to.
 *
 * <p><b>A junction sums, and that is why there is no Sum block.</b> Many wires out of one output is
 * a split, many wires into one input is a sum, and every node stays a filter — which is what keeps
 * the block card, the kinds and the arithmetic below exactly as they were. The one consequence a
 * reader has to be told rather than shown is that two parallel branches of unity come to +6 dB; the
 * curve above draws it the instant the second wire lands.</p>
 *
 * <p><b>A refused wire is refused as a gesture</b>, not as a patch: `isValidConnection` asks
 * `wireIsAllowed` for every handle the pointer passes over, so the handle says no before the drop
 * and the footer says why while the drag is still going. A patch that was accepted and then
 * reported invalid would leave a reader to work out which of several wires is the problem.</p>
 *
 * <p><b>Vue Flow's own theme is deliberately not imported</b> — only its base stylesheet, which is
 * layout. This app's rule is four surface tones and no `dark:bg-*` anywhere, and a canvas carrying
 * a library's default palette would be the one thing on screen that does not follow the page. The
 * handles, the wires and the pane are styled in `style.css` under `.filter-patch`.</p>
 */
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import {
  ConnectionMode,
  Panel,
  Position,
  useVueFlow,
  VueFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
} from '@vue-flow/core'
import { Background } from '@vue-flow/background'
// The BASE stylesheet only -- layout, transforms and hit areas. `theme-default.css` is a palette
// and is deliberately never imported; see the `.filter-patch` rules in style.css.
import '@vue-flow/core/dist/style.css'
import FilterPatchNode from './FilterPatchNode.vue'
import FilterPatchWire from './FilterPatchWire.vue'
import FilterPatchTerminal from './FilterPatchTerminal.vue'
import { useAppTheme } from '../composables/useAppTheme'
import type { FilterPosition } from '../filters/chain'
import {
  isTerminal,
  NODE_GAP_X,
  PATCH_SINK_ID,
  PATCH_SOURCE_ID,
  patchIdOf,
  patchNodeIdOf,
  patchWireIdOf,
  patchWireOf,
  NODE_HEIGHT,
  NODE_WIDTH,
  TERMINAL_HEIGHT,
  TERMINAL_WIDTH,
  wireIsAllowed,
  type FilterWire,
} from '../filters/graph'
import { useFilterChains } from '../filters/useFilterChains'
import { REMOVE_WIRE } from '../filters/patchContext'

const props = defineProps<{
  position: FilterPosition
  sampleRateHz: number
  /** What the source and the sink are, at this position — the stimulus or the capture. */
  sourceLabel: string
  sinkLabel: string
  sourceNote: string
  sinkNote: string
}>()

const { chains, wires, connect, disconnect, insertAt, move, remove, terminals, placeTerminal } =
  useFilterChains()
const { isDark } = useAppTheme()
const { zoomIn, zoomOut, fitView, getSelectedEdges } = useVueFlow()

/**
 * Taking a wire out — the one edit the canvas had no gesture for until 2026-12-02.
 *
 * <p>Delete was unbound (see the key handler below for why it is not simply bound again), and
 * nothing else called `disconnect`, so a parallel wire, once drawn, could only be got rid of by
 * Reset or by deleting a block it touched — while the manual told a reader to click it and press
 * Delete. Every wire now carries a <b>×</b> beside its <b>+</b>, and a selected wire answers the
 * Delete key.</p>
 */
function removeWire(wire: FilterWire): void {
  disconnect(props.position, wire)
  refusal.value = null
}

provide(REMOVE_WIRE, removeWire)

/**
 * Delete and Backspace take out the selected wires — <b>only while this canvas is on screen, and
 * deliberately not through Vue Flow's `delete-key-code`</b>.
 *
 * <p>The library listens for that key on the whole document with no further test, and this canvas
 * is mounted for the life of the screen with its dialog closed. A wire clicked once and left
 * selected would then be deleted by a Backspace pressed anywhere else in the app, with the dialog
 * shut and nothing on screen to show it had happened. So the listener asks {@link paneVisible},
 * which is true exactly while the dialog around this canvas is open — and that dialog is modal, so
 * a key pressed then is pressed at it.</p>
 *
 * <p><b>Not a listener on the canvas's own element</b>, which was the first version and did
 * nothing: clicking a wire selects it without focusing it, so focus stays on the dialog and a key
 * never reaches the canvas. Measured, 2026-12-02 — `document.activeElement` was the
 * <code>&lt;dialog&gt;</code> with the wire selected.</p>
 *
 * <p>A key in a text box is left alone, the same test the library applies, so Backspace still
 * edits a number.</p>
 */
function onKeydown(event: KeyboardEvent): void {
  if (!paneVisible) return
  if (event.key !== 'Delete' && event.key !== 'Backspace') return

  const target = event.target as HTMLElement | null
  if (target && (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.nodeName) || target.isContentEditable)) {
    return
  }

  const selected = getSelectedEdges.value
  if (selected.length === 0) return

  event.preventDefault()
  for (const edge of selected) removeWire(patchWireOf(edge.source, edge.target))
}

/**
 * How every fit frames the patch — the <b>Fit</b> button's and the automatic ones alike, so the
 * two can never land in different places and pressing Fit after opening does nothing.
 *
 * <p><b>`maxZoom` is the default viewport's own zoom</b>, which is the rule rather than a number:
 * a fit should zoom <i>out</i> to bring a large patch into view and never <i>in</i> past the
 * working zoom just because the patch is small. Without it an empty patch — two terminals a few
 * hundred pixels apart — is blown up to the 1.4 maximum.</p>
 */
const FIT = { padding: 0.15, maxZoom: 0.8 } as const

/** The pane itself, watched for the moment it gains a size. See {@link fit}. */
const root = ref<HTMLElement | null>(null)

/**
 * Frame the patch, once the nodes it is made of have actually been laid out.
 *
 * <p><b>`fit-view-on-init` cannot do this and the reason is the dialog.</b> This canvas is always
 * rendered — see its mount site — and the dialog around it is a `&lt;dialog&gt;`, so while it is
 * closed the pane is `display: none` and measures <b>0 × 0</b>. The one fit Vue Flow performs on
 * init therefore frames nothing, and what a reader meets on opening is the raw graph coordinates
 * at the default zoom: the source terminal sits at a negative x and is clipped off the left edge.
 * Reported from a bench 2026-11-25 in exactly those words.</p>
 *
 * <p>Two frames of waiting, and both are needed: `nextTick` for the nodes a change has just
 * produced to reach Vue Flow, and a rendering frame for it to measure them. A fit taken before the
 * measurement frames the nodes at zero size, which is the same fault one step along.</p>
 */
async function fit(): Promise<void> {
  await nextTick()
  requestAnimationFrame(() => fitView(FIT))
}

defineExpose({ fit })

/**
 * A different position is a different patch, so the view that framed the last one says nothing
 * about this one — an empty analysis patch viewed through a generator patch's panned viewport is
 * off screen entirely.
 */
watch(() => props.position, fit)

/**
 * The pane going from no size to a size <i>is</i> the dialog opening, which is the one event this
 * component can see and the parent cannot hand it cleanly: the dialog's `open` is several
 * components above and the canvas is never remounted.
 *
 * <p>Only the transition, never every resize — refitting on each one would throw away a pan the
 * reader had made every time the window moved. Going back to no size arms it again, so the next
 * open fits too.</p>
 */
let paneObserver: ResizeObserver | null = null
let paneVisible = false

onMounted(() => {
  document.addEventListener('keydown', onKeydown)
  if (!root.value || typeof ResizeObserver === 'undefined') return

  paneObserver = new ResizeObserver((entries) => {
    const box = entries[0]?.contentRect
    const visible = !!box && box.width > 0 && box.height > 0
    if (visible === paneVisible) return

    paneVisible = visible
    if (visible) void fit()
  })
  paneObserver.observe(root.value)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  paneObserver?.disconnect()
  paneObserver = null
})

/** Why the wire under the pointer cannot be made, while a connection is being dragged. */
const refusal = ref<string | null>(null)

/**
 * Whether a wire is being dragged right now.
 *
 * <p>Needed because `isValidConnection` is <b>not</b> only asked about a candidate — see its own
 * remarks — so without this the refusal line would appear while the store was merely rebuilding
 * its edges, which is on every change to the patch.</p>
 */
const connecting = ref(false)

const blocks = computed(() => chains.value[props.position])
const patchWires = computed(() => wires.value[props.position])

/**
 * A block arriving or going reframes the patch (asked for 2026-11-25).
 *
 * <p>It is the <b>count</b> and not the positions, which is the whole of what makes this safe to
 * do on every change: a block the reader is <i>dragging</i> moves within the same set and must not
 * pull the view out from under the pointer, where one that has just appeared is the thing they are
 * looking for. The same reasoning leaves a dragged terminal alone.</p>
 *
 * <p>Declared here rather than beside the position watcher above because `watch` runs its getter
 * at once to collect its dependencies, and `blocks` is a `const` declared on the line above this
 * one — reaching for it any earlier is the temporal dead zone, which Vue swallows into a caught
 * error and a screen that silently stops updating.</p>
 */
watch(() => blocks.value.length, fit)

/**
 * The line along the foot of the canvas: what the gestures are, in the order a reader meets them.
 *
 * <p>It names the <b>+</b> only while there is a wire to press one on, and says what an armed one
 * is waiting for — which is the half a bare "+" cannot say, the gesture being two presses in two
 * different places.</p>
 */
const hint = computed(() => {
  if (insertAt.value) return 'Now pick a kind from the palette — it goes into the highlighted wire'
  if (blocks.value.length === 0) return 'Drag the background to pan, scroll to zoom'
  return 'Press a wire’s + to insert a block into it, its × to remove it · drag a card by its grip to move it'
})

// The id convention lives in graph.ts, because the wire component reads it back as well -- see
// `patchWireOf`, which is what made one spelling necessary.
const SOURCE_ID = PATCH_SOURCE_ID
const SINK_ID = PATCH_SINK_ID
const idOf = patchIdOf
const nodeIdOf = patchNodeIdOf
const wireId = patchWireIdOf

/**
 * Where a terminal sits when nobody has put it anywhere: outside the patch’s own extent, at its
 * vertical middle, so it follows the blocks as they are added and moved.
 *
 * <p><b>Derived is the default and a dragged position overrides it</b> (asked for 2026-11-24).
 * Until then they were derived and nothing else, on the argument that a stored position would be a
 * field the arithmetic never reads sitting in the record that says what the filter is — which
 * was already untrue of `Layout`, whose whole job is that. What is true, and is why they are two
 * fields of their own rather than two more entries in it, is that a terminal is not a block: that
 * array is parallel to `Blocks` by index and its length is checked against it.</p>
 *
 * <p>A derived terminal is still the ordinary case, and the one a patch opens in.</p>
 */
const extent = computed(() => {
  if (blocks.value.length === 0) {
    return { left: -(TERMINAL_WIDTH + NODE_GAP_X), right: NODE_GAP_X, middle: 0 }
  }
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const block of blocks.value) {
    minX = Math.min(minX, block.x)
    maxX = Math.max(maxX, block.x)
    minY = Math.min(minY, block.y)
    maxY = Math.max(maxY, block.y)
  }
  return {
    left: minX - TERMINAL_WIDTH - NODE_GAP_X,
    right: maxX + NODE_WIDTH + NODE_GAP_X,
    middle: (minY + maxY + NODE_HEIGHT) / 2 - TERMINAL_HEIGHT / 2,
  }
})

/** The placed position if there is one, otherwise where the extent puts it. */
const placed = computed(() => terminals.value[props.position])

/**
 * The one node-data object every block on this canvas shares, replaced only when what it carries
 * changes.
 *
 * <p>Part of what keeps {@link nodes} still while a slider is dragged — see {@link blockNode}.</p>
 */
const nodeData = computed(() => ({ position: props.position, sampleRateHz: props.sampleRateHz }))

/**
 * Each block's node object, kept while the block is where it was.
 *
 * <p><b>Why a cache.</b> `blocks` is a new array on every edit — the store replaces rather than
 * mutates, which is what every watcher here relies on — so a plain map over it built a fresh node
 * object, with a fresh `data` object, for <i>every</i> block on every slider step, and Vue Flow
 * re-rendered its own wrapper for every node. A node is now rebuilt only when its block's place or
 * the shared data changes.</p>
 *
 * <p><b>Measured, 2026-12-02</b> — four blocks, a 20-step drag on the first one's Frequency
 * slider, renders counted by wrapping each component's `render`: Vue Flow's node wrappers went from
 * <b>4 renders a step to 0</b>. What it did <i>not</i> change, and what this comment first claimed
 * it would: the block cards rendered <b>1 a step</b> before and after, only the dragged one, their
 * props being unchanged; and our own `FilterPatchNode` rendered <b>4 a step</b> before and after,
 * each one reading the whole patch from the store.</p>
 */
const nodeCache = new Map<number, { x: number; y: number; data: unknown; node: Node }>()

function blockNode(block: { id: number; x: number; y: number }): Node {
  const data = nodeData.value
  const cached = nodeCache.get(block.id)
  if (cached && cached.x === block.x && cached.y === block.y && cached.data === data) return cached.node

  const node: Node = {
    id: String(block.id),
    type: 'block',
    position: { x: block.x, y: block.y },
    data,
    dragHandle: '.patch-grip',
    /**
     * NOT selectable, like the terminals -- and that is what makes a drag move one card.
     *
     * Vue Flow drags every SELECTED node along with whichever one is grabbed, so a block left
     * selected came with the terminal: measured, dragging the source 223 px moved the selected
     * block by the same 223, and the sink followed it because a derived terminal tracks the
     * blocks' own extent. Reported from a bench 2026-11-25 as "if I drag one of the endpoints
     * some other blocks also move".
     *
     * The editor has its OWN selection -- `selectedId` in the store, which is what rings a card
     * and what the response chart draws its dashed curve for -- so Vue Flow's is a second,
     * parallel one that nothing here reads. What it added was this.
     */
    selectable: false,
  }
  nodeCache.set(block.id, { x: block.x, y: block.y, data, node })
  return node
}

// A position switch is a different patch, whose ids may coincide with this one's.
watch(() => props.position, () => nodeCache.clear())

const nodes = computed<Node[]>(() => [
  {
    id: SOURCE_ID,
    type: 'terminal',
    position: placed.value.source ?? { x: extent.value.left, y: extent.value.middle },
    data: { kind: 'source', label: props.sourceLabel, note: props.sourceNote },
    // Draggable by its own grip, as a block is: a terminal is a wide target and a press anywhere
    // on it would drag instead of working the handle a wire is pulled from.
    draggable: true,
    dragHandle: '.patch-grip',
    deletable: false,
    selectable: false,
    connectable: true,
  },
  {
    id: SINK_ID,
    type: 'terminal',
    position: placed.value.sink ?? { x: extent.value.right, y: extent.value.middle },
    data: { kind: 'sink', label: props.sinkLabel, note: props.sinkNote },
    draggable: true,
    dragHandle: '.patch-grip',
    deletable: false,
    selectable: false,
    connectable: true,
  },
  // The node data carries only what the node cannot read for itself, so a slider being dragged
  // never travels through Vue Flow's diff -- see FilterPatchNode, and blockNode for the cache that
  // keeps each node object the same object while its block stays put.
  ...blocks.value.map(blockNode),
])

const edges = computed<Edge[]>(() =>
  patchWires.value.map<Edge>((wire) => ({
    id: wireId(wire),
    source: nodeIdOf(wire.from, 'from'),
    target: nodeIdOf(wire.to, 'to'),
    // The dry path is drawn dashed, because it is the one wire that carries the signal rather than
    // a filtered copy of it -- and because it runs the whole width of the patch behind everything
    // else, where a solid line would read as a block's own output.
    class: isTerminal(wire.from) && isTerminal(wire.to) ? 'patch-wire-dry' : '',
    // Our own edge, which draws the same bezier and adds the + that inserts into it. It carries
    // no `data`: it reads its own two ends back off `source`/`target`, which are the props its
    // path is drawn from -- see `patchWireOf`.
    type: 'wire',
  })),
)

/**
 * Whether this wire may exist — asked of a candidate during a drag, and <b>of every wire in the
 * patch each time Vue Flow rebuilds its edges</b>.
 *
 * <p>That second half is a library behaviour worth knowing, because getting it wrong is silent:
 * `setEdges` hands each edge to this predicate through `createGraphEdges`, and an edge that
 * answers false is <i>dropped</i> with an error on a hook nothing here listens to by default — no
 * console warning, no exception, just a canvas with nodes and no wires. Which is exactly what this
 * did at first, because `wireIsAllowed` adds the candidate to the patch and asks whether the result
 * is valid: for a wire that is <b>already there</b> that is a duplicate, so every stored wire
 * refused itself.</p>
 *
 * <p>So a wire the patch already holds passes by definition — it is there. `onConnect` keeps the
 * strict check, so dropping a duplicate adds nothing rather than a second copy.</p>
 */
function isValidConnection(connection: Connection): boolean {
  const wire: FilterWire = { from: idOf(connection.source), to: idOf(connection.target) }
  if (patchWires.value.some((w) => w.from === wire.from && w.to === wire.to)) return true

  const problem = wireIsAllowed(blocks.value, patchWires.value, wire)
  if (connecting.value) refusal.value = problem
  return problem === null
}

function onConnectStart() {
  connecting.value = true
  refusal.value = null
}

function onConnectEnd() {
  connecting.value = false
  refusal.value = null
}

/**
 * A wire Vue Flow refused to create, said out loud.
 *
 * <p>Its error hook is where a dropped edge goes, and nothing listens to it by default — which is
 * how a canvas can end up with every node and no wires and say nothing at all. This is the backstop
 * that makes that state report itself rather than having to be measured.</p>
 */
function onFlowError(error: Error) {
  refusal.value = `The canvas refused a wire: ${error.message}`
}

function onConnect(connection: Connection) {
  const wire: FilterWire = { from: idOf(connection.source), to: idOf(connection.target) }
  if (wireIsAllowed(blocks.value, patchWires.value, wire) !== null) return
  connect(props.position, wire)
  refusal.value = null
}

/**
 * Where each node has got to during the drag in progress, so the drop can commit it.
 *
 * <p><b>This exists because the drop carries no position</b>, which is not what it looks like from
 * the handler below. Vue Flow emits a position change <i>per pointer move</i> with
 * <code>dragging: true</code> and the position on it, and then on drag stop emits one with
 * <code>dragging: false</code> and <b>no position at all</b> — `updateNodePositions(dragItems,
 * false, false)`, where the second argument is `changed` and is what attaches it.</p>
 *
 * <p>So a handler that waits for `dragging === false && change.position` matches <b>neither</b>,
 * and that is what this one did from the day the canvas was written: <b>a node dragged by hand was
 * never stored</b>, on screen for the session and back where it started on the next reload, with
 * the `Layout` the record carries dead weight. Found 2026-11-24 by measuring it — the block moved
 * to (38.75, 45) on screen while `params_json` still read `[{x: 0, y: 0}]` — rather than by
 * reading either side, because each reads correctly on its own.</p>
 *
 * <p>Keeping the last moved position and committing it on the drop is the original intent, which
 * was right: the store is what the curve and the layout read, and writing per frame would recompute
 * both on every pointer move.</p>
 */
const draggingTo = new Map<string, { x: number; y: number }>()

function onNodesChange(changes: NodeChange[]) {
  for (const change of changes) {
    if (change.type === 'position') {
      if (change.position) {
        draggingTo.set(change.id, { x: change.position.x, y: change.position.y })
      }

      if (change.dragging === false) {
        const at = draggingTo.get(change.id)
        draggingTo.delete(change.id)
        // A drop that moved nothing -- a click on the grip -- has nothing to write.
        if (!at) continue

        // A terminal writes to its own record rather than through `move`, which is indexed by block
        // id -- and `Number(SOURCE_ID)` is NaN, so without this arm a dragged terminal would be
        // written against a block that does not exist.
        if (change.id === SOURCE_ID || change.id === SINK_ID) {
          placeTerminal(props.position, change.id === SOURCE_ID ? 'source' : 'sink', at)
        } else {
          move(props.position, Number(change.id), at.x, at.y)
        }
      }
    }

    if (change.type === 'remove' && change.id !== SOURCE_ID && change.id !== SINK_ID) {
      remove(props.position, Number(change.id))
      draggingTo.delete(change.id)
    }
  }
}

function onEdgesChange(changes: EdgeChange[]) {
  for (const change of changes) {
    if (change.type !== 'remove') continue
    const parts = change.id.split(':')
    if (parts.length !== 3) continue
    disconnect(props.position, { from: Number(parts[1]), to: Number(parts[2]) })
  }
}

/** Dots in the page's own ink rather than a literal, which `patternColor` cannot take as a variable. */
const dotColor = computed(() => (isDark.value ? '#3a4150' : '#d8d5d0'))
</script>

<template>
  <div
    ref="root"
    class="filter-patch h-full w-full overflow-hidden rounded-lg"
    :style="{ background: 'var(--surface-plot)' }"
  >
    <VueFlow
      :nodes="nodes"
      :edges="edges"
      :connection-mode="ConnectionMode.Strict"
      :is-valid-connection="isValidConnection"
      :delete-key-code="null"
      :min-zoom="0.3"
      :max-zoom="1.4"
      :default-viewport="{ zoom: 0.8 }"
      :connection-position="Position.Right"
      fit-view-on-init
      @connect="onConnect"
      @connect-start="onConnectStart"
      @connect-end="onConnectEnd"
      @error="onFlowError"
      @nodes-change="onNodesChange"
      @edges-change="onEdgesChange"
    >
      <Background variant="dots" :gap="22" :size="1.4" :pattern-color="dotColor" />

      <template #node-block="nodeProps">
        <FilterPatchNode :id="nodeProps.id" :data="nodeProps.data" />
      </template>

      <template #node-terminal="nodeProps">
        <FilterPatchTerminal :data="nodeProps.data" />
      </template>

      <template #edge-wire="edgeProps">
        <FilterPatchWire v-bind="edgeProps" />
      </template>

      <!-- Our own controls rather than @vue-flow/controls: they are chrome, and this app has its
           own button idiom, so a library's would be the one row on screen that does not match. -->
      <Panel position="bottom-right">
        <div class="flex items-center gap-1">
          <!-- An aria-label as well as the title: a title is not in the accessibility tree, and a
               bare − or + read aloud names nothing. -->
          <button type="button" class="tb-segment" title="Zoom out" aria-label="Zoom out" @click="zoomOut()">−</button>
          <button type="button" class="tb-segment" title="Zoom in" aria-label="Zoom in" @click="zoomIn()">+</button>
          <button
            type="button"
            class="tb-segment"
            title="Frame the whole patch"
            aria-label="Frame the whole patch"
            @click="fitView(FIT)"
          >
            Fit
          </button>
        </div>
      </Panel>

      <Panel v-if="blocks.length === 0" position="top-center">
        <span
          class="rounded-md px-3 py-1.5 text-[12px] text-neutral-500"
          :style="{ background: 'var(--surface-panel)' }"
        >
          Nothing in this patch yet. Add a block above — it arrives wired between the source and the
          output.
        </span>
      </Panel>

      <Panel position="bottom-left">
        <span class="px-1 text-[11px] text-neutral-400 dark:text-neutral-500">
          {{ hint }}
        </span>
      </Panel>

      <Panel v-if="refusal" position="top-left">
        <span
          class="rounded-md px-2 py-1 text-[11px] text-amber-700 dark:text-amber-400"
          :style="{ background: 'var(--surface-panel)' }"
          >{{ refusal }}</span
        >
      </Panel>
    </VueFlow>
  </div>
</template>

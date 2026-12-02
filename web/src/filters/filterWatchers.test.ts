import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { GENERATOR_FILTER_GROUPS } from './chain'

/**
 * App.vue's two filter watchers, read as text.
 *
 * <p><b>A control bound outside the panel that watches it has to be added to the watcher by hand,
 * and this project has paid for forgetting three times</b> — the oscilloscope's accumulation
 * models, its math axes, and the FFT screen's Load field. The symptom is always the same shape and
 * always quiet: with autosave off the Save button never appears, the edit is discarded at the next
 * measurement switch, and nothing on screen says so.</p>
 *
 * <p>The wires are the fourth candidate and the worst of them, because a rewire changes the filter
 * as much as a slider does: drag away the one wire that reaches the output and the patch becomes
 * pass-through with every block still on screen. Left out of the <i>generator</i> watcher the
 * stimulus goes on being filtered by a patch that is no longer wired; left out of the
 * <i>analysis</i> one the analyzer does.</p>
 *
 * <p>As text, because the fault lives in a `.vue` and the suite runs on `environment: 'node'` —
 * the same technique `display.test.ts` uses for the scope's own dirty watcher and
 * `storedDisplayDefaults.test.ts` for the display restores.</p>
 */
const APP = readFileSync(new URL('../App.vue', import.meta.url), 'utf8')

/** The body of the `watch([...], ...)` whose source list mentions this field. */
function watcherNaming(field: string): string {
  const at = APP.indexOf(`() => filterChains.value.${field},`)
  expect(at, `no watcher reads filterChains.${field}`).toBeGreaterThan(-1)
  const open = APP.lastIndexOf('watch(', at)
  const close = APP.indexOf('\n)', at)
  expect(open).toBeGreaterThan(-1)
  expect(close).toBeGreaterThan(open)
  return APP.slice(open, close)
}

/**
 * One function's body, found by brace balance from its declaration so a nested object literal or an
 * arrow does not cut it short. The same technique the server's own source audits use.
 */
function bodyOf(name: string): string {
  const start = APP.indexOf(`function ${name}(`)
  expect(start, name).toBeGreaterThan(0)

  const open = APP.indexOf('{', start)
  let depth = 0
  for (let i = open; i < APP.length; i++) {
    if (APP[i] === '{') depth++
    else if (APP[i] === '}' && --depth === 0) return APP.slice(open, i + 1)
  }

  throw new Error(`${name}'s body is unbalanced; this audit needs rewriting.`)
}

describe('the filter watchers', () => {
  it.each([
    ['generatorLeft', 'generatorRight'],
    ['passthroughLeft', 'passthroughRight'],
    ['analysisLeft', 'analysisRight'],
  ])('watches the wires of %s and %s as well as their blocks', (left, right) => {
    const body = watcherNaming(left)

    for (const position of [left, right]) {
      expect(body).toContain(`() => filterChains.value.${position},`)
      expect(body).toContain(`() => filterWires.value.${position},`)
      expect(body).toContain(`() => filterBypassAll.value.${position},`)
    }
  })

  /**
   * <b>And which saved chain each patch came from</b>, which was the first field added after this
   * suite was written and went straight into the hole it guards.
   *
   * <p>Saving a patch to the library under a name writes only the provenance: none of the three
   * above changes, so neither watcher fired. And `MeasurementSaveService` reads the <i>session's</i>
   * chain rather than this store, so a name that never reached the analyzer never reached
   * `params_json` either — measured in the running app, where a patch saved as "Hum notch"
   * stored `name: null`.</p>
   */
  it.each([
    ['generatorLeft', 'generatorRight'],
    ['passthroughLeft', 'passthroughRight'],
    ['analysisLeft', 'analysisRight'],
  ])('watches which saved chain %s and %s came from', (left, right) => {
    const body = watcherNaming(left)

    for (const position of [left, right]) {
      expect(body).toContain(`() => filterChainNames.value.${position},`)
    }
  })

  it('reads each source as its own getter rather than as one array', () => {
    // A fresh tuple compares unequal every time, so the watcher would fire on every re-run of the
    // effect whatever the values -- the mistake the s-plane chart's zoom watcher made once.
    const body = watcherNaming('generatorLeft')
    expect(body).not.toMatch(/\[\s*filterChains\.value/)
    // Four sources per position: the blocks, the wires, the bypass and the saved name.
    expect(body.match(/\(\) => filter/g)?.length).toBe(8)
  })

  it('gates every watcher on the measurement that is open', () => {
    // A restore writes the store, so without the gate selecting a measurement would mark it dirty
    // and push its own patch straight back at the server.
    for (const field of ['generatorLeft', 'passthroughLeft', 'analysisLeft']) {
      expect(watcherNaming(field)).toContain('filterChainsAreTheOpenMeasurements()')
    }
  })

  it('marks the measurement dirty from every one, so a rewire is a change that can be saved', () => {
    for (const field of ['generatorLeft', 'passthroughLeft', 'analysisLeft']) {
      expect(watcherNaming(field)).toContain('markDirty()')
    }
  })

  /**
   * The insert's watcher also carries the queue choice, which is not a chain and is not stored —
   * but it rides on the same request, so a tick of the checkbox has to reach the analyzer the same
   * way a block does. The rule this project has paid for three times, one field along.
   */
  it('watches the pass-through queue choice, which rides on the same request', () => {
    expect(watcherNaming('passthroughLeft')).toContain('() => passthroughLowLatency.value,')
  })

  /**
   * And it pushes through its <b>own</b> call rather than the generator's.
   *
   * <p><code>applyGeneratorLive</code>'s gate is "something is already playing", which is right for
   * a stimulus and wrong for an insert's chain: the session has to be holding it <i>before</i> Run,
   * or the first block of audio reaches the amplifier unfiltered.</p>
   */
  it('pushes the insert through a call whose gate is not "already playing"', () => {
    expect(watcherNaming('passthroughLeft')).toContain("pushFilteredStimulus('passthrough', applyPassthroughLive)")

    const body = bodyOf('applyPassthroughLive')
    expect(body).not.toContain('acquiring')
  })

  /**
   * Every write from the FFT screen carries the insert's chain, because the field is read as "leave
   * it alone" when absent: a live edit that omitted it would leave the analyzer filtering by a
   * patch the reader has since cleared.
   */
  it.each(['applyGeneratorLive', 'applyPassthroughLive'])(
    'sends the pass-through chain from %s',
    (fn) => {
      const body = bodyOf(fn)
      expect(body).toContain('passthroughFilter: generator.passthroughFilter')
      expect(body).toContain('passthroughLowLatency: generator.passthroughLowLatency')
    },
  )
})

/**
 * And the rail panel really renders what the restore reported, read the same way and for the same
 * reason: a value a store computes and nothing renders passes its own test — which is exactly how
 * the eye view’s four readings reached the client and stopped, formatted by a function nothing
 * imported.
 */
describe('a stored kind this build does not know', () => {
  const PANEL = readFileSync(new URL('../components/FilterChainPanel.vue', import.meta.url), 'utf8')

  it('is read from the store by the panel', () => {
    expect(PANEL).toMatch(/useFilterChains\(\)/)
    expect(PANEL).toContain('droppedKinds')
  })

  it('is named on screen rather than counted, and says that saving loses it', () => {
    const at = PANEL.indexOf('droppedKinds.length > 0')
    expect(at, 'the panel never tests whether anything was dropped').toBeGreaterThan(-1)

    const line = PANEL.slice(at, PANEL.indexOf('</p>', at))
    // The names themselves, since they are the only clue to what went.
    expect(line).toContain('droppedKinds.join')
    // And what it costs, which a reader has to be told BEFORE the next save rather than after.
    expect(line).toMatch(/[Ss]aving/)
  })
})

/**
 * The canvas has to frame its own patch, and the three events that call for it are all invisible
 * to anything a unit test can reach — so this reads the two components as text, which is the only
 * thing that can.
 *
 * The fault it is written against: the canvas is always rendered inside a `<dialog>`, so while
 * that dialog is closed its pane is `display: none` and measures 0 x 0. Vue Flow's
 * `fit-view-on-init` therefore frames nothing, and what a reader meets on opening is the raw
 * graph coordinates at the default zoom — the source terminal at a negative x, clipped off the
 * left edge. Reported from a bench 2026-11-25.
 */
describe('the patch canvas frames itself', () => {
  const CANVAS = readFileSync(new URL('../components/FilterPatchCanvas.vue', import.meta.url), 'utf8')
  const DIALOG = readFileSync(new URL('../components/FilterChainDialog.vue', import.meta.url), 'utf8')

  it('fits when the pane gains a size, which is the dialog opening', () => {
    expect(CANVAS).toContain('new ResizeObserver')
    expect(CANVAS).toContain('paneObserver.observe(root.value)')

    // Only the transition, or a pan is thrown away on every window resize.
    expect(CANVAS).toContain('if (visible === paneVisible) return')

    // And it is disconnected, since this canvas outlives nothing but is mounted for a session.
    expect(CANVAS).toContain('paneObserver?.disconnect()')
  })

  it('fits when the position changes, since that is a different patch entirely', () => {
    expect(CANVAS).toMatch(/watch\(\(\) => props\.position, fit\)/)
  })

  it('fits when a block arrives or goes, on the COUNT rather than the positions', () => {
    // The count is what makes this safe to do on every change: a block being dragged moves within
    // the same set and must not pull the view out from under the pointer, where one that has just
    // appeared is the thing the reader is looking for.
    expect(CANVAS).toMatch(/watch\(\(\) => blocks\.value\.length, fit\)/)
    expect(CANVAS).not.toMatch(/watch\(\(\) => blocks\.value,/)
  })

  it('declares blocks before the watcher that reads it', () => {
    // `watch` runs its getter at once to collect dependencies, so a watcher placed above the
    // `const` it names is a temporal dead zone -- which Vue swallows into a caught error and a
    // screen that silently stops updating. The scopeViewWindow fault, in this file.
    const declared = CANVAS.indexOf('const blocks = computed(')
    expect(declared).toBeGreaterThan(-1)
    expect(CANVAS.indexOf('watch(() => blocks.value.length, fit)')).toBeGreaterThan(declared)
  })

  it('fits when the patch is reset, which is the one case the canvas cannot see', () => {
    // A reset leaves the SAME two terminals an empty patch always has, so nothing the canvas
    // watches changes shape -- the dialog has to say so.
    expect(CANVAS).toContain('defineExpose({ fit })')
    expect(DIALOG).toContain('ref="canvas"')
    expect(DIALOG).toMatch(/function resetPatch\(\)/)
    expect(DIALOG).toContain('canvas.value?.fit()')
    expect(DIALOG).toContain('@click="resetPatch"')

    // And the old direct call is gone, or Reset empties the patch without reframing it.
    expect(DIALOG).not.toContain('@click="reset(position)"')
  })

  it('waits for the nodes to be laid out before measuring them', () => {
    // nextTick for the nodes to reach Vue Flow, a rendering frame for it to measure them. A fit
    // taken before the measurement frames them at zero size, which is the same fault one step on.
    const body = CANVAS.slice(CANVAS.indexOf('async function fit('))
    expect(body.slice(0, 200)).toContain('await nextTick()')
    expect(body.slice(0, 200)).toContain('requestAnimationFrame')
  })

  it('drags one card at a time, because nothing on it is selectable', () => {
    // Vue Flow drags every SELECTED node along with whichever one is grabbed, so a block left
    // selected came with the terminal: measured, dragging the source 223 px moved the selected
    // block by the same 223, and the sink followed because a derived terminal tracks the blocks'
    // own extent. Reported 2026-11-25 as "if I drag one of the endpoints some other blocks also
    // move".
    //
    // The editor has its OWN selection -- `selectedId` in the store, which rings a card and draws
    // the response chart's dashed curve -- so Vue Flow's is a second one that nothing reads.
    const selectable = CANVAS.match(/selectable: (true|false)/g) ?? []
    expect(selectable.length, 'both terminals and every block should say').toBe(3)
    expect(selectable.every((s) => s === 'selectable: false')).toBe(true)

    // Vue Flow's own Delete binding stays off: it listens on the whole DOCUMENT, and this canvas is
    // mounted with its dialog closed, so a wire left selected would be deleted by a Backspace
    // pressed anywhere in the app. The canvas answers the key on its own root instead.
    expect(CANVAS).toContain(':delete-key-code="null"')
  })

  it('can take a wire out, by its own button and by Delete on a selected one', () => {
    // Until 2026-12-02 nothing called `disconnect` at all: a parallel wire, once drawn, could only
    // be removed by Reset or by deleting a block it touched, while the manual said "press Delete".
    const WIRE = readFileSync(new URL('../components/FilterPatchWire.vue', import.meta.url), 'utf8')
    expect(WIRE).toContain('inject(REMOVE_WIRE')
    expect(WIRE).toContain('aria-label="Remove this wire"')
    expect(WIRE).toMatch(/@click\.stop="remove"/)

    expect(CANVAS).toContain('provide(REMOVE_WIRE, removeWire)')
    expect(CANVAS).toMatch(/function removeWire\([^)]*\)[^{]*\{\s*disconnect\(props\.position/)

    // The key only acts while this canvas is on screen -- its dialog open -- and leaves a text box
    // alone so Backspace still edits a number. Not a listener on the canvas element: clicking a wire
    // selects it without focusing it, so a key never reached the canvas.
    expect(CANVAS).toContain("document.addEventListener('keydown', onKeydown)")
    expect(CANVAS).toContain("document.removeEventListener('keydown', onKeydown)")
    expect(CANVAS).not.toContain('@keydown="onKeydown"')
    const handler = CANVAS.slice(CANVAS.indexOf('function onKeydown('))
    expect(handler.slice(0, 200)).toContain('if (!paneVisible) return')
    expect(handler.slice(0, 600)).toContain("'Delete'")
    expect(handler.slice(0, 600)).toContain("'Backspace'")
    expect(handler.slice(0, 600)).toContain("'INPUT'")
    expect(handler.slice(0, 800)).toContain('getSelectedEdges')
  })

  it('uses one fit everywhere, and never zooms in past the working zoom', () => {
    // The Fit button and the automatic fits have to land in the same place, or pressing Fit after
    // opening moves the view.
    expect(CANVAS).toMatch(/const FIT = \{ padding: [\d.]+, maxZoom: ([\d.]+) \} as const/)
    expect(CANVAS).toContain('fitView(FIT)')
    expect(CANVAS).not.toMatch(/fitView\(\{/)

    // maxZoom is the default viewport's own zoom: a fit zooms OUT for a large patch and never in
    // past the working zoom for a small one -- an empty patch would otherwise hit the 1.4 cap.
    const fitZoom = CANVAS.match(/maxZoom: ([\d.]+) \} as const/)?.[1]
    const defaultZoom = CANVAS.match(/:default-viewport="\{ zoom: ([\d.]+) \}"/)?.[1]
    expect(fitZoom).toBeDefined()
    expect(fitZoom).toBe(defaultZoom)
  })
})

/**
 * And the global designer, which is safe for one reason: it edits a workspace neither watcher
 * reads.
 */
describe('the global filter designer', () => {
  it('is opened from the header and applies to nothing', () => {
    expect(APP).toContain('aria-label="Filter designer"')
    expect(APP).toContain('filterDesignerOpen')
    // `designer` is what points the dialog at the scratch workspace.
    expect(APP).toMatch(/<FilterChainDialog[\s\S]*?designer[\s\S]*?\/>/)
  })

  it('edits a workspace neither watcher names', () => {
    // The whole of why a designer edit reaches no measurement. A flag the watchers checked instead
    // would be a thing to forget; a position they never mention cannot be forgotten.
    for (const field of ['generatorLeft', 'analysisLeft']) {
      expect(watcherNaming(field)).not.toContain('scratch')
    }
  })

  it('hides the position strip, there being one workspace to show', () => {
    const DIALOG = readFileSync(new URL('../components/FilterChainDialog.vue', import.meta.url), 'utf8')
    // Both decisions branch on `designer`, which is the one flag that says this dialog applies to
    // nothing: the strip is not drawn, and the position it opens on is the workspace. Matched as
    // a pattern rather than as exact text because the tag now takes the groups its screen has and
    // so spans several lines -- what is being pinned is which flag decides, not the formatting.
    expect(DIALOG).toMatch(/<FilterPositionBar\s+v-if="!props\.designer"/)
    expect(DIALOG).toContain('props.designer ? SCRATCH_POSITION :')
  })

})

describe('the oscilloscope’s generator patch', () => {
  const PANEL = readFileSync(new URL('../components/FilterChainPanel.vue', import.meta.url), 'utf8')

  it('says when the pass-through is filtered, rather than "Nothing filtered"', () => {
    // The rail summed the analysis and generator rows only, so a live insert patch -- the one
    // stage whose output somebody is listening to -- read as nothing being in the path.
    expect(PANEL).toContain("liveIn('passthrough')")
    expect(PANEL).toContain('v-else-if="passthroughCount > 0"')
    // Ahead of the generator line and behind the analysis one.
    expect(PANEL.indexOf('analysisCount > 0"')).toBeLessThan(PANEL.indexOf('passthroughCount > 0"'))
    expect(PANEL.indexOf('passthroughCount > 0"')).toBeLessThan(PANEL.indexOf('generatorCount > 0"'))
  })

  it('offers the generator end alone on the oscilloscope', () => {
    // The scope's capture is taken in PumpAsync before the analysis pipeline, so an analysis patch
    // composed there would filter nothing, be pushed nowhere and be stored in no measurement --
    // a control that silently does not work. The rail panel is what narrows it, and the dialog it
    // opens inherits the same groups, so the two cannot come to offer different sets.
    expect(APP).toMatch(/<FilterChainPanel :groups="GENERATOR_FILTER_GROUPS" \/>/)
    expect(PANEL).toContain(':groups="props.groups"')
    expect(GENERATOR_FILTER_GROUPS).toEqual(['generator'])
  })

  it('restores the scope measurement\u2019s own chain, including when it has none', () => {
    // Unconditional within the kind rather than behind the paramsJson guard beside it: the store
    // is shared with the FFT screen, so arriving at an unfiltered scope measurement has to clear
    // what the last one left, or its stimulus is filtered by another measurement's patch.
    expect(APP).toContain('if (isOscilloscope.value) applyStoredGeneratorFilter(scopeGeneratorFilterFromParams(paramsJson))')
    // And the panel actually sends it: without `filtered` the chain reaches neither the device nor
    // the start request, and the editor beside it would be a control with nothing behind it.
    expect(APP).toMatch(/ref="scopeGeneratorPanel"[\s\S]{0,600}?\sfiltered\s/)
  })
})

describe('the editor’s Undo and Redo', () => {
  const DIALOG = readFileSync(new URL('../components/FilterChainDialog.vue', import.meta.url), 'utf8')

  it('are buttons that name what they would do, and keys that leave a text box alone', () => {
    expect(DIALOG).toContain('@click="undoEdit"')
    expect(DIALOG).toContain('@click="redoEdit"')
    expect(DIALOG).toContain(':aria-label="undoText ? `Undo ${undoText}` : \'Undo\'"')

    // Ctrl+Z in a number box is the browser undoing the typing, which is what the reader meant.
    const handler = DIALOG.slice(DIALOG.indexOf('function onUndoKey('))
    const body = handler.slice(0, handler.indexOf('\n}\n'))
    expect(body).toContain('if (!props.open')
    expect(body).toContain("'TEXTAREA'")
    expect(body).toContain("target?.nodeName === 'INPUT'")
    expect(DIALOG).toContain("document.addEventListener('keydown', onUndoKey)")
    expect(DIALOG).toContain("document.removeEventListener('keydown', onUndoKey)")
  })

  it('offers an Undo on a library delete, which re-saves the entry it had in hand', () => {
    const del = DIALOG.slice(DIALOG.indexOf('async function deleteSaved('))
    const body = del.slice(0, del.indexOf('\n}\n'))
    expect(body).toContain('findSaved(name)')
    expect(body).toContain("label: 'Undo'")
    expect(DIALOG).toContain('async function restoreSaved(')
  })
})

describe('the selected block', () => {
  const DIALOG = readFileSync(new URL('../components/FilterChainDialog.vue', import.meta.url), 'utf8')

  it('is only cleared by the dialog that is open, since the designer shares the store', () => {
    // Two instances are mounted at once and share `selectedId`. The closed designer sits on its
    // empty scratch patch, so without the guard it cleared every selection the rail's dialog made
    // within a microtask -- selecting a card did nothing at all, 2026-11-25 to 2026-12-02.
    const at = DIALOG.indexOf('watch([blocks, selectedId]')
    expect(at).toBeGreaterThan(-1)
    expect(DIALOG.slice(at, at + 200)).toContain('if (!props.open) return')

    expect(DIALOG).toMatch(/watch\(position, \(\) => \{\s*if \(!props\.open\) return\s*selectedId\.value = null/)
  })
})

describe('a stored block of a kind this build does not know, on the FFT screen', () => {
  it('is named from what the server dropped, once, after all three restores', () => {
    // The server drops such a block before the document can be read (StoredFilterChains), so only
    // its answer can name it; and each restore replaces the list with its own pair's, so naming it
    // between them would be undone by the next.
    const at = APP.indexOf('applyStoredPassthroughFilter(params?.passthroughFilter)')
    expect(at).toBeGreaterThan(-1)
    const after = APP.slice(at, at + 700)
    expect(after).toContain('noteDroppedFilterKinds(params?.droppedFilterKinds ?? [])')
    expect(APP.indexOf('applyStoredGeneratorFilter(params?.generatorFilter)')).toBeLessThan(at)
  })
})

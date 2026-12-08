import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { liveSpan, referenceWindow, referenceZoom, spanMoved } from './referenceWindow'

describe('referenceWindow', () => {
  const live = { fromS: -0.005, toS: 0.015 }

  it('cuts an unzoomed chart’s references to the live record, never to their own whole record', () => {
    // The reported case: a 245 ms simulation under a 20 ms live record. "Whole" was the
    // simulation's 245 ms decimated to the column budget, drawn as a staircase.
    expect(referenceWindow(null, live)).toEqual(live)
  })

  it('keeps the window a zoomed chart asked for', () => {
    const zoom = { fromS: -0.0002, toS: 0.0007 }
    expect(referenceWindow(zoom, live)).toEqual(zoom)
  })

  it('asks for the whole record only when there is no live record to cut to', () => {
    expect(referenceWindow(null, null)).toBeNull()
  })
})

describe('liveSpan', () => {
  it('is the record’s own span', () => {
    expect(liveSpan({ fromS: -0.005, toS: 0.015 })).toEqual({ fromS: -0.005, toS: 0.015 })
  })

  it('is null for no record and for an empty one', () => {
    expect(liveSpan(null)).toBeNull()
    expect(liveSpan({ fromS: 0, toS: 0 })).toBeNull()
    expect(liveSpan({ fromS: Number.NaN, toS: 1 })).toBeNull()
  })
})

describe('referenceZoom', () => {
  const live = { fromS: -0.005, toS: 0.015 }

  it('is the view when the chart is zoomed into the span -- with nothing captured too', () => {
    // The reported band: 4.5–6.5 ms dragged on a chart that had captured nothing.
    expect(referenceZoom({ fromS: 0.0045, toS: 0.0065 }, live, 870)).toEqual({ fromS: 0.0045, toS: 0.0065 })
  })

  it('is null when the view shows the whole span, rounding and all', () => {
    expect(referenceZoom(live, live, 870)).toBeNull()
    expect(referenceZoom({ fromS: -0.005 + 1e-12, toS: 0.015 - 1e-12 }, live, 870)).toBeNull()
  })

  it('cuts to the view when there is no span to compare against', () => {
    expect(referenceZoom({ fromS: 0, toS: 0.001 }, null, 870)).toEqual({ fromS: 0, toS: 0.001 })
  })
})

describe('spanMoved', () => {
  const span = { fromS: -0.005, toS: 0.015 }

  it('ignores the picosecond drift a record’s span has from one capture to the next', () => {
    // Otherwise every reference is refetched on every record, forty-eight a second.
    expect(spanMoved(span, { fromS: -0.005 + 1.3e-12, toS: 0.015 + 1.3e-12 }, 776)).toBe(false)
  })

  it('sees a new timebase', () => {
    expect(spanMoved(span, { fromS: -0.01, toS: 0.03 }, 776)).toBe(true)
  })

  it('sees a record arriving and one going', () => {
    expect(spanMoved(null, span, 776)).toBe(true)
    expect(spanMoved(span, null, 776)).toBe(true)
    expect(spanMoved(null, null, 776)).toBe(false)
  })
})

describe('the references follow the live span in App.vue', () => {
  const app = readFileSync(new URL('../App.vue', import.meta.url), 'utf8')

  it('asks for the references through referenceWindow, not with the bare window', () => {
    expect(app).not.toMatch(/setScopeOverlayWindow\(window, columns\)/)
    expect(app).toMatch(/setScopeOverlayWindow\(\s*referenceWindow\(/)
  })

  it('re-cuts them when the live record’s span moves', () => {
    expect(app).toMatch(/spanMoved\(/)
  })

  it('judges a drag zoom for the references against the span, not the captured record', () => {
    expect(app).toMatch(/referenceZoom\(view, liveSpan\(scopeStripBounds\.value\)/)
  })
})

describe('the window a reference is cut to is shared by every useMeasurements()', () => {
  it('is module-level, beside the overlay list', () => {
    // App.vue sets it and the History panel's own instance fetches a ticked reference. Declared
    // inside the function, each caller had a copy, and the panel's was never told the window.
    const source = readFileSync(new URL('../composables/useMeasurements.ts', import.meta.url), 'utf8')
    for (const name of ['scopeOverlayWindow', 'scopeOverlayColumns', 'scopeOverlayKey'])
      expect(source.split(/\r?\n/).some((line) => line.startsWith(`let ${name}:`) || line.startsWith(`let ${name} =`))).toBe(true)
  })
})

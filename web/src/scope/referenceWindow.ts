/**
 * Which stretch of a stored capture a reference trace is cut to.
 *
 * <p>A zoomed chart names its window, and the references are cut to it. An unzoomed chart named
 * nothing, and "nothing" reached the server as "the whole record" — the <b>reference's</b> whole
 * record, decimated to the column budget and then placed under the live trace by time. That is
 * right only while the reference is about as long as the live record, which every saved capture
 * is. An imported simulation is not: a 245 ms LTspice run under a 20 ms record came back as 776
 * columns of 0.32 ms each, a third of a 1 kHz period, and drew as a staircase of min/max bars where
 * the waveform should have been. So an unzoomed chart cuts its references to the span it is in fact
 * showing: the live record's, or before anything is captured the one the settings are about to
 * capture — the moment somebody opens a measurement just to look at a simulation, where "whole"
 * drew a 1 kHz sine as an aliased triangle wave.</p>
 */

export interface TimeSpan {
  fromS: number
  toS: number
}

/** The live record's span, or null when there is none worth cutting to. */
export function liveSpan(record: { fromS: number; toS: number } | null | undefined): TimeSpan | null {
  if (!record) return null
  const { fromS, toS } = record
  return Number.isFinite(fromS) && Number.isFinite(toS) && toS > fromS ? { fromS, toS } : null
}

/** The window the references are cut to: the one the chart asked for, else the live record's. */
export function referenceWindow(asked: TimeSpan | null, live: TimeSpan | null): TimeSpan | null {
  return asked ?? live
}

/**
 * The zoom a chart showing <code>view</code> asks its references for: null where the view covers
 * the whole live span, else the view itself.
 *
 * <p>Asked of the <b>live span</b>, not of the live record, and that is the whole point of it. The
 * live slice's own test is "does the view cover the record", and with no record captured it is
 * always yes — there is nothing to zoom into. A reference has something: a drag zoom on a chart
 * that has captured nothing yet left the references cut to the whole 20 ms span, 22 µs a column,
 * which a 2 ms zoom then drew as min/max columns nine pixels wide. That is the band a simulated sine
 * was reported as being drawn with.</p>
 */
export function referenceZoom(view: TimeSpan, live: TimeSpan | null, columns: number): TimeSpan | null {
  if (!live) return { fromS: view.fromS, toS: view.toS }
  const slack = (live.toS - live.fromS) / Math.max(1, columns) / 4
  return view.fromS <= live.fromS + slack && view.toS >= live.toS - slack ? null : { fromS: view.fromS, toS: view.toS }
}

/**
 * Whether the live span has moved far enough to cut the references again.
 *
 * <p>A record's span is arithmetic on its own sample clock and drifts by picoseconds from one
 * capture to the next, so an exact comparison would refetch every reference on every record —
 * forty-eight a second. A quarter of a column is the least move that could change a drawn pixel.</p>
 */
export function spanMoved(previous: TimeSpan | null, next: TimeSpan | null, columns: number): boolean {
  if (previous === null || next === null) return previous !== next
  const tolerance = (next.toS - next.fromS) / Math.max(1, columns) / 4
  return Math.abs(next.fromS - previous.fromS) > tolerance || Math.abs(next.toS - previous.toS) > tolerance
}

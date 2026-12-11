/**
 * The sweep point a pointer is on: the one nearest it **on screen**, in pixels (Joost, 2026-12-11:
 * "fix the pin so it lands on the point I click").
 *
 * <p>Two faults made the pin land elsewhere, and both are uPlot's `cursor.idx`, which the chart used
 * for the hover and the pin alike:</p>
 * <ul>
 *   <li><b>It picks the nearest x by value, not by position.</b> On a logarithmic axis that leans
 *   toward the lower neighbour: between points at 100 Hz and 1 kHz a pointer at 400 Hz is nearer
 *   1 kHz on screen (log 400 is past half way) and 300 Hz from 100 against 600 from 1 kHz, so uPlot
 *   answered 100 Hz. The sparser the sweep, the further off.</li>
 *   <li><b>It is the index of the last mouse move</b>, so a click read it rather than where the click
 *   was — whatever had last moved the cursor. Read from the click's own position here instead.</li>
 * </ul>
 *
 * <p>`xs` must be ascending (the chart's shared x array is) and `toPx` the axis's own mapping, so a
 * linear axis and a log one are both right. Only points drawn inside the plot (`0`…`widthPx`) are
 * candidates — a zoom must not pin a point the reader cannot see.</p>
 */
export function nearestIndexOnScreen(
  xs: readonly number[],
  pointerPx: number,
  toPx: (x: number) => number,
  widthPx: number,
): number {
  if (!Number.isFinite(pointerPx) || pointerPx < 0 || pointerPx > widthPx) return -1
  let best = -1
  let bestDist = Infinity
  for (let i = 0; i < xs.length; i++) {
    const px = toPx(xs[i]!)
    if (!Number.isFinite(px) || px < 0 || px > widthPx) continue
    const dist = Math.abs(px - pointerPx)
    if (dist < bestDist) {
      bestDist = dist
      best = i
    }
  }
  return best
}

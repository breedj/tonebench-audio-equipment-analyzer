/**
 * A panel's id, and where it lands when the icon rail's pinned column is dragged into a new order.
 *
 * <p>Until 2026-12-09 this also placed the panels of the two fixed rails by CSS <code>order</code>;
 * those rails went with <code>MeasurementLayout</code>, and the pinned column stores its order as
 * the pin list itself (<code>useRailPins</code>).</p>
 *
 * <p>Here rather than in a component for this project's usual reason: nothing in a
 * <code>.vue</code> is testable under the node environment vitest runs in.</p>
 */

/**
 * A panel's id from its heading, for the panels that declare none.
 *
 * <p>Stable for a fixed title, which is what nearly every panel has. A panel whose title is
 * <em>computed</em> — "dB range" against "Distortion range", "Time window (ms)" against "(µs)" —
 * must declare an id of its own, or its stored place is lost the moment the setting that spells
 * its name is touched.</p>
 */
export function panelSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * The stored order with one panel moved to where it was dropped.
 *
 * <p>Expressed on the <em>panel</em> list rather than on the rail's children, because that is what
 * is stored and what <code>moveItem</code>'s indices mean. The caller supplies the ids in the order
 * they are drawn and which one is being dragged over, which is all the DOM can say.</p>
 */
export function panelOrderAfterDrop(
  drawn: readonly string[],
  dragged: string,
  over: string,
  after: boolean,
): string[] {
  const from = drawn.indexOf(dragged)
  const target = drawn.indexOf(over)
  if (from < 0 || target < 0) return drawn.slice()

  const to = after ? target + 1 : target
  const next = drawn.slice()
  const [moved] = next.splice(from, 1)
  next.splice(from < to ? to - 1 : to, 0, moved)
  return next
}

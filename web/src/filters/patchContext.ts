import type { InjectionKey } from 'vue'
import type { FilterWire } from './graph'

/**
 * How a wire takes itself out of the patch it is drawn in.
 *
 * <p><b>Provided by the canvas rather than read by the wire from the store</b>, because removing a
 * wire needs the <i>position</i> it belongs to and an edge is handed nothing but its two ends. The
 * canvas knows its position; the wire does not, and should not have to be told it through Vue
 * Flow's `data`, which is a second copy written at a different moment — see `patchWireOf`.</p>
 *
 * <p><b>Called directly rather than through Vue Flow's `removeEdges`</b>, whose change event is
 * applied to the library's own copy of the edges as well as emitted: the canvas's edges are a
 * computed of the store, so the one write that matters is the store's, and going through the
 * library would make the outcome depend on which of the two copies settled last.</p>
 */
export const REMOVE_WIRE: InjectionKey<(wire: FilterWire) => void> = Symbol('removeWire')

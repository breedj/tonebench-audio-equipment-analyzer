import type { ComputedRef, InjectionKey } from 'vue'
import type { RailPlacement } from './iconRail'

/**
 * What a panel inside an icon-rail host (RailItemHost.vue) is told about where it is drawn, and the
 * two things it may ask for. CollapsibleSection reads it to put a pin and a close button in its own
 * header — one header per panel, rather than a second one drawn above it by the frame, which would
 * spell the title twice and lose the controls some panels carry on the right of theirs.
 *
 * <p><b>Why `provide` reaches the panel here.</b> Vue 3 resolves a component's injections from
 * whichever component <em>renders</em> it, so a provide from the host that calls
 * <code>&lt;slot /&gt;</code> is what the panel inherits, although App.vue wrote the slot content.
 * Measured in the browser on 2026-12-08: the fly-out's pin and close buttons are this context at
 * work.</p>
 *
 * <p><b>One panel per host takes the chrome.</b> A host can hold more than one section — the FFT
 * screen's Annotations item holds up to three — and three pin buttons for one rail item would be
 * three controls doing one thing. The first section to mount calls {@link RailItemContext.claim} and
 * gets it; the others are drawn as ordinary sections inside the same fly-out.</p>
 */
export interface RailItemContext {
  /** Where the host is drawn right now. */
  placement: ComputedRef<RailPlacement>
  /** True for the first caller only: the section that carries the pin and the close button. */
  claim(): boolean
  /** Gives the chrome back when the section that claimed it unmounts. */
  release(): void
  togglePin(): void
  close(): void
}

export const RAIL_ITEM_KEY: InjectionKey<RailItemContext> = Symbol('railItem')

import { computed, shallowRef, type ComputedRef, type InjectionKey } from 'vue'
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
 * three controls doing one thing. Every section calls {@link RailItemContext.claim} as it mounts and
 * the <b>oldest one still mounted</b> holds the chrome; the others are drawn as ordinary sections
 * inside the same fly-out. Reactive rather than first-come-for-ever because a host's sections can come
 * and go: the frequency response's Range item holds a level window only under Bode, so when that
 * section — the one that claimed first — is taken off by a projection change, the frequency window
 * under it has to take the pin and the close button over, or the fly-out has no way to be closed.</p>
 */
export interface RailItemContext {
  /** Where the host is drawn right now. */
  placement: ComputedRef<RailPlacement>
  /**
   * Registers a section; the claim's `owns` is true while it is the oldest one still registered,
   * i.e. the section that carries the pin and the close button. `release` when it unmounts.
   */
  claim(): RailChromeClaim
  togglePin(): void
  close(): void
  /** A pinned panel to the other column (Joost, 2026-12-11). Absent where the frame offers none. */
  toggleSide?: () => void
  /**
   * Into a window of its own, or back out of one. Absent for a panel that cannot be one
   * (layout/dock.ts, WINDOW_ITEMS); must be called from a click, a pop-up blocker's one condition.
   */
  toggleWindow?: () => void
}

export interface RailChromeClaim {
  owns: ComputedRef<boolean>
  release(): void
}

export const RAIL_ITEM_KEY: InjectionKey<RailItemContext> = Symbol('railItem')

/**
 * One item's context, built by the frame (IconRailLayout) rather than by its host, so that a section
 * living in <em>another</em> item's panel can be handed it too — see {@link RAIL_ITEM_REGISTRY_KEY}.
 * The claimants list is here: the sections that have claimed the chrome, oldest first.
 */
export function createRailItemContext(
  placement: ComputedRef<RailPlacement>,
  togglePin: () => void,
  close: () => void,
  extra: Pick<RailItemContext, 'toggleSide' | 'toggleWindow'> = {},
): RailItemContext {
  const claimants = shallowRef<readonly symbol[]>([])
  return {
    ...extra,
    placement,
    claim() {
      const token = Symbol('railSection')
      claimants.value = [...claimants.value, token]
      return {
        owns: computed(() => claimants.value[0] === token),
        release: () => {
          claimants.value = claimants.value.filter((t) => t !== token)
        },
      }
    },
    togglePin,
    close,
  }
}

/**
 * Every item's context by id, provided by the frame. **What it is for is a panel that is one form
 * but several rail items** — the impedance settings, whose Fixture, Calibration and Advanced
 * sections are rail items of their own while the form behind them is one `reactive` in one
 * component (2026-12-09). Splitting the component would be four copies of that form; instead each
 * section is wrapped in RailItemPortal, which provides the other item's context to it (so its pin and
 * close button act on that item) and teleports it into that item's host
 * (<code>[data-rail-portal="&lt;id&gt;"]</code>). The component stays mounted once, in its own item.
 */
export interface RailItemRegistry {
  /** The context of an item on this screen; null for an id the screen does not offer. */
  contextFor(id: string): RailItemContext | null
}

export const RAIL_ITEM_REGISTRY_KEY: InjectionKey<RailItemRegistry> = Symbol('railItemRegistry')

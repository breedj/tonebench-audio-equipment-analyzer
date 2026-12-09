import type { InjectionKey, Ref } from 'vue'

/**
 * What a panel inside a results-drawer tab (ResultsDrawer.vue) is told, so it can drop the card it
 * is drawn as everywhere else. The tab strip already names the tab, so a section header spelling the
 * name again under it is a second title for one thing — and the header's tools belong at the right
 * of the strip, which is where the handover puts each tab's own tools (§2.7).
 *
 * <p>It reaches the panel the way the icon rail's context does (railItemContext.ts): the drawer
 * renders each tab's slot itself, and a component's injections come from whichever component
 * renders it. <b>The first section in a tab claims it</b> and is drawn bare — no border, no header,
 * always open, its header tools moved into the strip. A second section in the same tab (History
 * details under the History list, the spectrogram's and the oscilloscope's Annotations under the
 * spectrum's) stays an ordinary card inside the tab, its own title being the only thing that says
 * which of the two it is.</p>
 */
export interface DrawerTabContext {
  /** The strip's tool area for this tab; null until the strip has rendered. */
  tools: Ref<HTMLElement | null>
  /** True for the first caller only. */
  claim(): boolean
  release(): void
}

export const DRAWER_TAB_KEY: InjectionKey<DrawerTabContext> = Symbol('drawerTab')

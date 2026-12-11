import { inject, onBeforeUnmount, shallowRef, watch, type InjectionKey, type Ref } from 'vue'

/**
 * The browser window a panel is drawn in: the app's own, or a panel window of its own
 * (layout/panelWindows.ts) after the panel was moved there.
 *
 * <p><b>Why a component needs to know.</b> A panel in a window is the same component instance
 * teleported into another document, and everything it does through the global <code>window</code>
 * or <code>document</code> still happens in the main one: a listener for the mouse-up that ends a
 * drag, or for Esc, hears the main window and never the one the pointer is in; a
 * <code>ResizeObserver</code> made by the main window reports during the main window's rendering,
 * which a browser stops while that window is minimised or covered — exactly when a panel on a
 * second monitor is being watched. So a chart that listens or observes asks for its host and does
 * it there, and moves when the host changes, which it does without the component being
 * remounted.</p>
 *
 * <p>Provided by whatever renders a movable panel's slot (DrawerTabHost, RailItemHost), the way the
 * drawer tab's and the rail item's own contexts are. Outside one it is always the main window.</p>
 */
export const PANEL_HOST_KEY: InjectionKey<Readonly<Ref<Window>>> = Symbol('panelHost')

export function usePanelHost(): Readonly<Ref<Window>> {
  return inject(PANEL_HOST_KEY, null) ?? shallowRef(window)
}

type Target = 'window' | 'document'

/**
 * A listener on the host window (or its document), moved to the new host when the panel moves and
 * removed on unmount.
 */
export function useHostListener<E extends Event = Event>(
  host: Readonly<Ref<Window>>,
  target: Target,
  type: string,
  handler: (event: E) => void,
  options?: boolean | AddEventListenerOptions,
): void {
  let bound: EventTarget | null = null
  const listener = handler as EventListener
  const bind = (win: Window) => {
    bound?.removeEventListener(type, listener, options)
    bound = target === 'window' ? win : win.document
    bound.addEventListener(type, listener, options)
  }
  watch(host, bind, { immediate: true })
  onBeforeUnmount(() => {
    bound?.removeEventListener(type, listener, options)
    bound = null
  })
}

/**
 * A ResizeObserver made by the element's host window, re-made when the panel moves to another
 * one. Made by the window the element is in because an observer reports during its own window's
 * rendering: one made by the main window goes quiet when the main window is minimised, however
 * visible the panel's own window is.
 */
export function useHostResizeObserver(
  host: Readonly<Ref<Window>>,
  el: Readonly<Ref<Element | null | undefined>>,
  callback: () => void,
): void {
  let observer: ResizeObserver | null = null
  const stop = watch(
    [host, el],
    ([win, element]) => {
      observer?.disconnect()
      observer = null
      if (!element) return
      const Observer = (win as Window & { ResizeObserver?: typeof ResizeObserver }).ResizeObserver ?? ResizeObserver
      observer = new Observer(callback)
      observer.observe(element)
    },
    { immediate: true, flush: 'post' },
  )
  onBeforeUnmount(() => {
    stop()
    observer?.disconnect()
    observer = null
  })
}

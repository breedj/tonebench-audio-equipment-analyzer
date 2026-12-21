import { createApp } from 'vue'
import './style.css'
// Side-effect import: sets the <html>.dark class from the stored/OS theme before first paint,
// same reasoning as importing style.css itself before App.
import './composables/useAppTheme'

// `?manual=<page id>` is the manual moved out of the app into a tab or a window of its own (the
// buttons in the manual's header). It mounts the manual alone, and not the app: the manual reads
// nothing from the bench, so a second copy of the app there would only open a second stream and
// restore a second set of settings for a page nobody is measuring on. The page id is read by the
// dialog itself; an empty or unknown one is the contents.
//
// `?calculators=<id>` is the calculators the same way (calculators/popOut.ts), for the same reason:
// they read nothing from the bench either.
const query = new URLSearchParams(window.location.search)
if (query.has('manual')) {
  const { default: ManualDialog } = await import('./manual/ManualDialog.vue')
  createApp(ManualDialog, { standalone: true }).mount('#app')
} else if (query.has('calculators')) {
  const { default: CalculatorsDialog } = await import('./calculators/CalculatorsDialog.vue')
  createApp(CalculatorsDialog, { standalone: true }).mount('#app')
} else {
  const { default: App } = await import('./App.vue')
  createApp(App).mount('#app')
}

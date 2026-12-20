import { computed, type ComputedRef } from 'vue'
import { useAppTheme } from './useAppTheme'
import { useLineStyles } from './useLineStyles'
import { scopeInks, type ScopeInks } from '../scope/traceInks'

/**
 * The inks for the open measurement in the screen's theme, for a component that names a source by
 * its trace's colour (the math dialog, its figures, the measurement picker): a dot there in another
 * colour than the trace is two names for one thing.
 */
export function useScopeInks(): ComputedRef<ScopeInks> {
  const { isDark } = useAppTheme()
  const { settings, overrides } = useLineStyles()
  return computed(() => scopeInks(isDark.value, settings.value, overrides.value))
}

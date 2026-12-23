import { useEffect } from 'react'
import { useIsFocused } from 'expo-router'

/**
 * Runs each time the screen comes into view. Pass a useCallback.
 * The router's own useFocusEffect waits for an event that never comes when signing in swaps the
 * screens, which left Home on its placeholders until the app was reopened.
 */
export function useOnFocus(effect: () => void | (() => void)) {
  const focused = useIsFocused()
  useEffect(() => (focused ? effect() : undefined), [focused, effect])
}

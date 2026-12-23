import { useState, type ReactNode } from 'react'
import { View } from 'react-native'

/** Web views that fit their contents also shrink sideways, so they are told how wide to be. */
export function FullWidth({ children }: { children: (width: number) => ReactNode }) {
  const [width, setWidth] = useState(0)
  return (
    <View
      style={{ alignSelf: 'stretch' }}
      onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}
    >
      {width > 0 && children(width)}
    </View>
  )
}

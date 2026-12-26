import { Children, useState, type ReactNode } from 'react'
import { useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native'

/** Room for two columns. A tablet sharing its screen with another app can be narrower than this. */
export const useWide = () => useWindowDimensions().width >= 760
/** The widest that text and its controls stay comfortable to read. */
export const READING = 720

/** Keeps controls in line with the text above them on a wide screen. */
export function Centered({
  children,
  style,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View style={[{ width: '100%', maxWidth: READING, alignSelf: 'center' }, style]}>
      {children}
    </View>
  )
}

/** Side by side when there is room, otherwise one above the other. Turning the tablet resets nothing. */
export function Split({ children, sizes }: { children: ReactNode; sizes?: number[] }) {
  const wide = useWide()
  return (
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 24 : 16 }}>
      {Children.toArray(children).map((part, i) => (
        <View key={i} style={[{ gap: 16 }, wide && { flex: sizes?.[i] ?? 1 }]}>
          {part}
        </View>
      ))}
    </View>
  )
}

const GAP = 16
/** Cards in as many equal columns as fit. */
export function Grid({ children, min = 320 }: { children: ReactNode; min?: number }) {
  const [width, setWidth] = useState(0)
  const columns = Math.max(1, Math.floor((width + GAP) / (min + GAP)))
  const each = columns > 1 ? Math.floor((width - GAP * (columns - 1)) / columns) : '100%'
  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}
    >
      {Children.toArray(children).map((child, i) => (
        <View key={i} style={{ width: each }}>
          {child}
        </View>
      ))}
    </View>
  )
}

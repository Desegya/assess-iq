import { Pressable } from 'react-native'
import { font } from '@/lib/theme'
import { T } from './ui'

/** A quiet line with one tappable part, e.g. "New to NightKlass? Create an account". */
export function TextLink({
  lead,
  label,
  onPress,
  right,
}: {
  lead?: string
  label: string
  onPress: () => void
  right?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={lead ? `${lead} ${label}` : label}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: 'center',
        alignSelf: right ? 'flex-end' : 'stretch',
        opacity: pressed ? 0.55 : 1,
      })}
    >
      <T kind="small" tone="muted" center>
        {lead ? `${lead} ` : ''}
        <T kind="small" tone="accent" style={{ fontFamily: font.bold }}>
          {label}
        </T>
      </T>
    </Pressable>
  )
}

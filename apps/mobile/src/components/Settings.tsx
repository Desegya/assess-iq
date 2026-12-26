import { Children, Fragment, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useColors } from '@/lib/theme'
import { Icon, T, type IconName } from './ui'

/** Related settings in one box, with a hairline between rows. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  const c = useColors()
  return (
    <View style={{ gap: 8 }}>
      {title && (
        <T kind="label" tone="muted" accessibilityRole="header" style={{ paddingHorizontal: 4 }}>
          {title}
        </T>
      )}
      <View
        style={{
          backgroundColor: c.surface,
          borderColor: c.line,
          borderWidth: 1,
          borderRadius: 20,
          overflow: 'hidden',
        }}
      >
        {Children.toArray(children).map((row, i) => (
          <Fragment key={i}>
            {i > 0 && (
              <View
                style={{
                  height: StyleSheet.hairlineWidth,
                  marginLeft: 62,
                  backgroundColor: c.lineStrong,
                }}
              />
            )}
            {row}
          </Fragment>
        ))}
      </View>
    </View>
  )
}

export function Row({
  icon,
  label,
  detail,
  end,
  danger,
  onPress,
}: {
  icon: IconName
  label: string
  detail?: string
  /** What sits on the right. Rows that open a page get an arrow by default. */
  end?: ReactNode
  danger?: boolean
  onPress?: () => void
}) {
  const c = useColors()
  const inside = (
    <>
      <View style={[styles.icon, { backgroundColor: danger ? c.badSoft : c.tint }]}>
        <Icon name={icon} size={18} color={danger ? c.bad : c.accent} />
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <T style={{ lineHeight: 22 }} tone={danger ? 'bad' : 'ink'}>
          {label}
        </T>
        {!!detail && (
          <T kind="small" tone="muted">
            {detail}
          </T>
        )}
      </View>
      {end === undefined && onPress ? (
        <Icon name="chevron-forward" size={18} color={c.muted} />
      ) : (
        end
      )}
    </>
  )
  if (!onPress) return <View style={styles.row}>{inside}</View>
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}. ${detail}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.tint }]}
    >
      {inside}
    </Pressable>
  )
}

/** A few short choices side by side, one always picked. */
export function Segments<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: V
  /** A dot marks something waiting there. */
  options: { value: V; label: string; icon?: IconName; dot?: boolean }[]
  onChange: (value: V) => void
}) {
  const c = useColors()
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{ flexDirection: 'row', gap: 4, padding: 6 }}
    >
      {options.map((option) => {
        const on = option.value === value
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.dot ? `${option.label}, needs your attention` : option.label}
            accessibilityState={{ checked: on }}
            onPress={() => onChange(option.value)}
            style={[
              styles.segment,
              option.icon && { minHeight: 58 },
              on && { backgroundColor: c.tintStrong },
            ]}
          >
            {option.icon && <Icon name={option.icon} size={19} color={on ? c.accent : c.muted} />}
            {option.dot && <View style={[styles.dot, { backgroundColor: c.bad }]} />}
            <T kind="label" tone={on ? 'accent' : 'muted'} maxFontSizeMultiplier={1.4} center>
              {option.label}
            </T>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  icon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 7, right: 9, width: 8, height: 8, borderRadius: 4 },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    paddingVertical: 8,
    gap: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
})

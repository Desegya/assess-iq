import { useState, type ComponentProps, type ReactNode, type Ref } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useOffline } from '@/lib/offline'
import { font, useColors, type Colors } from '@/lib/theme'
import { Centered } from './Wide'

export type IconName = ComponentProps<typeof Ionicons>['name']
export function Icon({
  name,
  size = 20,
  color,
}: {
  name: IconName
  size?: number
  color?: string
}) {
  const c = useColors()
  return <Ionicons name={name} size={size} color={color ?? c.accent} />
}

const TEXT = {
  display: { fontFamily: font.serif, fontSize: 36, lineHeight: 41 },
  title: { fontFamily: font.serif, fontSize: 27, lineHeight: 32 },
  heading: { fontFamily: font.bold, fontSize: 17, lineHeight: 23 },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 24 },
  strong: { fontFamily: font.bold, fontSize: 16, lineHeight: 23 },
  small: { fontFamily: font.regular, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: font.medium, fontSize: 13, lineHeight: 18 },
} as const
type Tone = 'ink' | 'muted' | 'accent' | 'good' | 'warn' | 'bad' | 'onButton'

export function T({
  kind = 'body',
  tone = 'ink',
  center,
  style,
  ...props
}: TextProps & { kind?: keyof typeof TEXT; tone?: Tone; center?: boolean }) {
  const c = useColors()
  const heading = kind === 'display' || kind === 'title' || kind === 'heading'
  return (
    <Text
      accessibilityRole={heading ? 'header' : undefined}
      // Very large phone text still fits because layouts wrap; only display sizes are capped
      maxFontSizeMultiplier={kind === 'display' || kind === 'title' ? 1.4 : 2}
      {...props}
      style={[TEXT[kind], { color: c[tone] }, center && { textAlign: 'center' }, style]}
    />
  )
}

export function Screen({
  children,
  top = false,
  refresh,
  refreshing = false,
  footer,
  wide,
}: {
  children: ReactNode
  /** For pages of cards, which use a tablet's width. Text and forms stay narrow. */
  wide?: boolean
  /** Leave room for the status bar on screens with no header. */
  top?: boolean
  refresh?: () => void
  refreshing?: boolean
  footer?: ReactNode
}) {
  const c = useColors()
  const inset = useSafeAreaInsets()
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.page }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={top ? 0 : inset.top + 44}
    >
      <ScrollView
        contentContainerStyle={[
          styles.screen,
          wide && { maxWidth: 1080 },
          { paddingTop: top ? inset.top + 16 : 16, paddingBottom: footer ? 24 : inset.bottom + 32 },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        refreshControl={
          refresh ? (
            <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.accent} />
          ) : undefined
        }
      >
        <OfflineNote />
        {children}
      </ScrollView>
      {footer && (
        <View
          style={[
            styles.footer,
            {
              borderTopColor: c.line,
              backgroundColor: c.surface,
              paddingBottom: Math.max(12, inset.bottom),
            },
          ]}
        >
          <Centered style={{ gap: 8 }}>{footer}</Centered>
        </View>
      )}
    </KeyboardAvoidingView>
  )
}

function OfflineNote() {
  const { offline, pending } = useOffline()
  const c = useColors()
  if (!offline) return null
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
    >
      <Icon name="cloud-offline-outline" size={17} color={c.muted} />
      <T kind="label" tone="muted" style={{ flex: 1 }}>
        You’re offline.{pending ? ' What you finish is saved and sent later.' : ''}
      </T>
    </View>
  )
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon,
  busy,
  disabled,
  style,
  accessibilityLabel,
}: {
  label: string
  onPress: () => void
  kind?: 'primary' | 'secondary' | 'quiet' | 'danger'
  icon?: IconName
  busy?: boolean
  disabled?: boolean
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
}) {
  const c = useColors()
  const color = kind === 'primary' ? c.onButton : kind === 'danger' ? c.bad : c.accent
  const off = disabled || busy
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        kind === 'primary' && { backgroundColor: c.button },
        kind === 'secondary' && {
          backgroundColor: c.surface,
          borderWidth: 1,
          borderColor: c.lineStrong,
        },
        kind === 'danger' && { backgroundColor: c.badSoft },
        (pressed || (disabled && !busy)) && { opacity: 0.55 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        icon && <Ionicons name={icon} size={18} color={color} />
      )}
      <Text style={[TEXT.strong, { color, flexShrink: 1, textAlign: 'center' }]}>{label}</Text>
    </Pressable>
  )
}

export function Card({
  children,
  onPress,
  tint,
  style,
  accessibilityLabel,
}: {
  children: ReactNode
  onPress?: () => void
  tint?: boolean
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
}) {
  const c = useColors()
  const look = [
    styles.card,
    { backgroundColor: tint ? c.tint : c.surface, borderColor: tint ? c.lineTint : c.line },
    style,
  ]
  if (!onPress) return <View style={look}>{children}</View>
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [look, pressed && { backgroundColor: c.tint }]}
    >
      {children}
    </Pressable>
  )
}

export function Field({
  label,
  hint,
  style,
  secureTextEntry,
  ...props
}: TextInputProps & { label: string; hint?: string; ref?: Ref<TextInputInstance> }) {
  const c = useColors()
  const [focused, setFocused] = useState(false)
  const [visible, setVisible] = useState(false)
  return (
    <View style={{ gap: 6 }}>
      <T kind="label">{label}</T>
      <View>
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={hint}
          placeholderTextColor={c.muted}
          maxFontSizeMultiplier={1.6}
          {...props}
          secureTextEntry={secureTextEntry && !visible}
          onFocus={(event) => {
            setFocused(true)
            props.onFocus?.(event)
          }}
          onBlur={(event) => {
            setFocused(false)
            props.onBlur?.(event)
          }}
          style={[
            styles.input,
            {
              color: c.ink,
              backgroundColor: c.surface,
              borderColor: focused ? c.accent : c.lineStrong,
            },
            props.multiline && { minHeight: 120, textAlignVertical: 'top', paddingTop: 13 },
            secureTextEntry && { paddingRight: 68 },
            style,
          ]}
        />
        {secureTextEntry && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Hide password' : 'Show password'}
            onPress={() => setVisible(!visible)}
            style={styles.reveal}
          >
            <T kind="label" tone="accent">
              {visible ? 'Hide' : 'Show'}
            </T>
          </Pressable>
        )}
      </View>
      {hint && (
        <T kind="small" tone="muted">
          {hint}
        </T>
      )}
    </View>
  )
}

export function Choice<V extends string | number>({
  label,
  value,
  options,
  onChange,
  bare,
}: {
  label: string
  /** Leaves the label out where the choices explain themselves. Screen readers still say it. */
  bare?: boolean
  value: V | null
  options: { value: V; label: string }[]
  onChange: (value: V) => void
}) {
  const c = useColors()
  return (
    <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {!bare && <T kind="label">{label}</T>}
      <View style={styles.wrap}>
        {options.map((option) => {
          const on = option.value === value
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => onChange(option.value)}
              style={[
                styles.chip,
                {
                  backgroundColor: on ? c.button : c.surface,
                  borderColor: on ? c.button : c.lineStrong,
                },
              ]}
            >
              <T kind="label" tone={on ? 'onButton' : 'ink'}>
                {option.label}
              </T>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

export function Notice({
  children,
  tone = 'bad',
  retry,
}: {
  children: ReactNode
  tone?: 'bad' | 'good' | 'warn'
  retry?: () => void
}) {
  const c = useColors()
  const soft: Record<typeof tone, keyof Colors> = {
    bad: 'badSoft',
    good: 'goodSoft',
    warn: 'warnSoft',
  }
  return (
    <View
      accessibilityRole={tone === 'bad' ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
      style={[styles.notice, { backgroundColor: c[soft[tone]] as string }]}
    >
      <T kind="small" tone={tone} style={{ flex: 1 }}>
        {children}
      </T>
      {retry && (
        <Pressable accessibilityRole="button" onPress={retry} hitSlop={12}>
          <T kind="label" tone={tone} style={{ textDecorationLine: 'underline' }}>
            Try again
          </T>
        </Pressable>
      )}
    </View>
  )
}

export function Bar({ percent, thin }: { percent: number; thin?: boolean }) {
  const c = useColors()
  return (
    <View
      style={[
        styles.bar,
        { backgroundColor: c.tintStrong },
        thin && { height: 2, borderRadius: 0 },
      ]}
    >
      <View
        style={{
          width: `${Math.max(0, Math.min(100, percent))}%`,
          height: '100%',
          borderRadius: 4,
          backgroundColor: c.button,
        }}
      />
    </View>
  )
}

export function Badge({
  label,
  tone = 'accent',
}: {
  label: string
  tone?: 'accent' | 'good' | 'warn' | 'bad' | 'muted'
}) {
  const c = useColors()
  const back = {
    accent: c.tint,
    good: c.goodSoft,
    warn: c.warnSoft,
    bad: c.badSoft,
    muted: c.soft,
  }[tone]
  return (
    <View style={[styles.badge, { backgroundColor: back }]}>
      <T kind="label" tone={tone} style={{ fontSize: 12, lineHeight: 16 }}>
        {label}
      </T>
    </View>
  )
}

export function Loading({ rows = 3 }: { rows?: number }) {
  const c = useColors()
  return (
    <View
      accessible
      accessibilityLabel="Loading"
      accessibilityRole="progressbar"
      style={{ gap: 12 }}
    >
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ height: 96, borderRadius: 20, backgroundColor: c.soft }} />
      ))}
    </View>
  )
}

export function Empty({
  icon,
  title,
  body,
  action,
}: {
  icon: IconName
  title: string
  body: string
  action?: ReactNode
}) {
  const c = useColors()
  return (
    <Card tint style={{ alignItems: 'center', paddingVertical: 32, gap: 10 }}>
      <View style={[styles.round, { backgroundColor: c.tintStrong }]}>
        <Icon name={icon} size={26} />
      </View>
      <T kind="title" center>
        {title}
      </T>
      <T tone="muted" center>
        {body}
      </T>
      {action && <View style={{ alignSelf: 'stretch', marginTop: 8 }}>{action}</View>}
    </Card>
  )
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: 20, gap: 16, width: '100%', maxWidth: 680, alignSelf: 'center' },
  footer: { borderTopWidth: 1, paddingHorizontal: 20, paddingTop: 12, gap: 8 },
  button: {
    minHeight: 50,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  card: { borderRadius: 20, borderWidth: 1, padding: 18, gap: 8 },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 15,
    paddingVertical: 12,
    fontFamily: font.regular,
    fontSize: 16,
  },
  reveal: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 15,
    justifyContent: 'center',
  },
  notice: { borderRadius: 14, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' },
  bar: { height: 7, borderRadius: 4, overflow: 'hidden' },
  badge: { alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  round: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
})

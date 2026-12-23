import { useState } from 'react'
import { Platform, Pressable, View } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { useColors } from '@/lib/theme'
import { T } from './ui'

const two = (n: number) => String(n).padStart(2, '0')
/** Uses the phone's own calendar and clock. Values are YYYY-MM-DD or HH:MM, in the phone's time. */
export function PickDate({
  label,
  mode,
  value,
  placeholder = 'Not set',
  minimum,
  onChange,
}: {
  label: string
  mode: 'date' | 'time'
  value: string | null
  placeholder?: string
  minimum?: Date
  onChange: (value: string) => void
}) {
  const c = useColors()
  const [open, setOpen] = useState(false)
  const date = value
    ? new Date(mode === 'date' ? `${value}T12:00:00` : `2000-01-01T${value}:00`)
    : (minimum ?? new Date())
  const shown = !value
    ? placeholder
    : mode === 'time'
      ? value
      : date.toLocaleDateString('en-GB', {
          weekday: 'short',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
  return (
    <View style={{ gap: 6 }}>
      <T kind="label">{label}</T>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${shown}`}
        onPress={() => setOpen(!open)}
        style={{
          minHeight: 50,
          borderWidth: 1,
          borderRadius: 14,
          paddingHorizontal: 15,
          justifyContent: 'center',
          borderColor: open ? c.accent : c.lineStrong,
          backgroundColor: c.surface,
        }}
      >
        <T tone={value ? 'ink' : 'muted'}>{shown}</T>
      </Pressable>
      {open && (
        <DateTimePicker
          value={date}
          mode={mode}
          is24Hour
          minimumDate={minimum}
          minuteInterval={mode === 'time' && Platform.OS === 'ios' ? 15 : undefined}
          display={Platform.OS === 'ios' ? (mode === 'date' ? 'inline' : 'spinner') : 'default'}
          accentColor={c.button}
          themeVariant={c.dark ? 'dark' : 'light'}
          onDismiss={() => setOpen(false)}
          onValueChange={(_, d) => {
            // iPhone clocks keep turning; everything else is a single choice
            if (Platform.OS !== 'ios' || mode === 'date') setOpen(false)
            onChange(
              mode === 'date'
                ? `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
                : `${two(d.getHours())}:${two(d.getMinutes())}`,
            )
          }}
        />
      )}
    </View>
  )
}

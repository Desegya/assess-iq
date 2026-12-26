import { useKeepAwake } from 'expo-keep-awake'
import { router } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'
import { listening, useListening } from '@/lib/listening'
import type { Listening } from '@/lib/listening-core'
import { useColors } from '@/lib/theme'
import { Bar, Icon, T, type IconName } from './ui'
import { Centered } from './Wide'

const progress = ({ problem, waiting, blocks, index }: Listening) =>
  problem ||
  (waiting
    ? 'Getting the Nigerian voice ready…'
    : blocks
      ? `Part ${index + 1} of ${blocks.length}`
      : 'Getting ready…')

/** The full controls, under the lesson being read aloud. */
export function LessonPlayer({ now }: { now: Listening }) {
  useKeepAwake()
  const c = useColors()
  const { blocks, index, speed, problem } = now
  return (
    <View
      style={{
        backgroundColor: c.surface,
        borderTopWidth: 1,
        borderTopColor: c.line,
        paddingHorizontal: 16,
        paddingTop: 12,
      }}
    >
      <Centered style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <T kind="strong" numberOfLines={1}>
              {blocks?.[index]?.title ?? 'Read aloud'}
            </T>
            <T kind="small" tone={problem ? 'bad' : 'muted'}>
              {progress(now)}
            </T>
          </View>
          <Control icon="close" label="Stop listening" onPress={listening.stop} />
        </View>
        {blocks && (
          <>
            <Bar percent={((index + 1) / blocks.length) * 100} />
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Speed, ${speed} times`}
                onPress={() => listening.nextSpeed()}
                style={{ minWidth: 56, minHeight: 46, justifyContent: 'center' }}
              >
                <T kind="strong" tone="accent">
                  {speed}×
                </T>
              </Pressable>
              <Control
                icon="play-skip-back"
                label="Previous part"
                disabled={index === 0}
                onPress={() => listening.go(index - 1)}
              />
              <PlayButton now={now} size={54} />
              <Control
                icon="play-skip-forward"
                label="Next part"
                disabled={index === blocks.length - 1}
                onPress={() => listening.go(index + 1)}
              />
              <View style={{ minWidth: 56 }} />
            </View>
          </>
        )}
      </Centered>
    </View>
  )
}

/** A slim bar on every other screen, so a lesson can go on while the student does something else. */
export function MiniPlayer({ bottom = 0 }: { bottom?: number }) {
  const now = useListening()
  const c = useColors()
  if (!now) return null
  const { blocks, index, problem } = now
  return (
    <View
      style={{
        backgroundColor: c.surface,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: c.lineStrong,
        paddingBottom: bottom,
      }}
    >
      {blocks && <Bar percent={((index + 1) / blocks.length) * 100} thin />}
      <Centered
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 16, padding: 6 }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open the lesson, ${now.title}. ${progress(now)}`}
          onPress={() =>
            router.push({
              pathname: '/topics/[id]',
              params: { id: now.topicId, ...(now.version && { version: now.version }) },
            })
          }
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 46,
            justifyContent: 'center',
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <T kind="strong" numberOfLines={1} maxFontSizeMultiplier={1.4}>
            {now.title}
          </T>
          <T
            kind="label"
            tone={problem ? 'bad' : 'muted'}
            numberOfLines={problem ? 2 : 1}
            maxFontSizeMultiplier={1.4}
          >
            {progress(now)}
          </T>
        </Pressable>
        {blocks && <PlayButton now={now} size={44} />}
        <Control icon="close" label="Stop listening" onPress={listening.stop} />
      </Centered>
    </View>
  )
}

function PlayButton({ now, size }: { now: Listening; size: number }) {
  const c = useColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={now.playing ? 'Pause' : 'Play'}
      onPress={now.playing ? listening.pause : listening.resume}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: c.button,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Icon name={now.playing ? 'pause' : 'play'} size={size * 0.44} color={c.onButton} />
    </Pressable>
  )
}

function Control({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: IconName
  label: string
  disabled?: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{
        width: 46,
        height: 46,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.35 : 1,
      }}
    >
      <Icon name={icon} size={22} />
    </Pressable>
  )
}

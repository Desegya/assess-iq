import { useEffect, useRef, useState, type RefObject } from 'react'
import { Pressable, View } from 'react-native'
import { useKeepAwake } from 'expo-keep-awake'
import { LockScreen } from '@/lib/lock-screen'
import { type Narrator, type Place, WHOLE_LESSON } from '@/lib/narrator'
import { box } from '@/lib/offline'
import { useColors } from '@/lib/theme'
import type { Speech } from '@/lib/types'
import { Bar, Icon, T, type IconName } from './ui'

const SPEEDS = [0.75, 1, 1.25, 1.5]
interface Saved extends Place {
  index: number
  total?: number
}

/** Reads the whole lesson aloud, part by part, and remembers where the student stopped. */
export function LessonPlayer({
  lessonId,
  narrator,
  onPart,
  onClose,
  yieldRef,
}: {
  lessonId: string
  narrator: Narrator
  onPart: (blockId: string | null) => void
  onClose: () => void
  /** Lets something else, such as a diagram, take over the voice at once. */
  yieldRef: RefObject<(() => void) | null>
}) {
  useKeepAwake()
  const c = useColors()
  const [blocks, setBlocks] = useState<Speech['blocks'] | null>(null)
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [problem, setProblem] = useState('')
  const run = useRef(0)
  const at = useRef(0)
  const total = useRef(0)
  const [waiting, setWaiting] = useState(false)
  const [controls] = useState(() => new LockScreen())
  const from = useRef<Place>({ sentence: 0, time: 0 })

  const save = () =>
    box?.note(`listen-${lessonId}`, {
      index: at.current,
      total: total.current,
      ...from.current,
    } satisfies Saved)

  async function play(
    list: Speech['blocks'],
    start: number,
    place: Place = { sentence: 0, time: 0 },
  ) {
    const mine = ++run.current
    void controls.play(list[start]!.title)
    setPlaying(true)
    setProblem('')
    for (let i = start; i < list.length; i++) {
      at.current = i
      from.current = i === start ? place : { sentence: 0, time: 0 }
      setIndex(i)
      controls.setTitle(list[i]!.title)
      onPart(list[i]!.onPage ?? list[i]!.id)
      save()
      const heard = await narrator.say(WHOLE_LESSON, i, '', from.current)
      if (mine !== run.current) return
      if (!heard) {
        controls.pause()
        setPlaying(false)
        setProblem('Your phone couldn’t read this aloud. Check that it has a voice installed.')
        return
      }
    }
    // Finished: the next listen starts from the top
    controls.pause()
    setPlaying(false)
    onPart(null)
    at.current = 0
    from.current = { sentence: 0, time: 0 }
    setIndex(0)
    save()
  }
  function pause() {
    if (!playing) return
    from.current = { ...narrator.place }
    run.current++ // before the voice stops, so the next part does not start
    controls.pause()
    void narrator.hush()
    setPlaying(false)
    save()
  }
  const go = (to: number) => {
    if (!blocks || to < 0 || to >= blocks.length) return
    if (playing) return void play(blocks, to)
    at.current = to
    from.current = { sentence: 0, time: 0 }
    setIndex(to)
    onPart(blocks[to]!.onPage ?? blocks[to]!.id)
    save()
  }

  useEffect(() => {
    let active = true
    narrator.onWaiting = setWaiting
    const usual = box?.noted<number>('listen-speed')
    if (usual) {
      setSpeed(usual)
      narrator.setRate(usual)
    }
    void narrator.script(WHOLE_LESSON).then((script) => {
      if (!active) return
      if (!script?.blocks.length)
        return setProblem('Read-aloud needs the internet the first time you use it.')
      setBlocks(script.blocks)
      total.current = script.blocks.length
      const last = box?.noted<Saved>(`listen-${lessonId}`)
      // A different number of parts means the saved one is no longer the same place
      const start = last && last.total === script.blocks.length ? last : null
      void play(script.blocks, start?.index ?? 0, start ?? undefined)
    })
    return () => {
      active = false
      narrator.onWaiting = null
      run.current++
      from.current = { ...narrator.place }
      save()
      onPart(null)
      controls.close()
      void narrator.hush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId])

  useEffect(() => {
    yieldRef.current = pause
    controls.onPause = pause
    controls.onPlay = () => blocks && void play(blocks, at.current, from.current)
    return () => void (yieldRef.current = null)
  })

  const block = blocks?.[index]
  return (
    <View
      style={{
        backgroundColor: c.surface,
        borderTopWidth: 1,
        borderTopColor: c.line,
        paddingHorizontal: 16,
        paddingTop: 12,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <T kind="strong" numberOfLines={1}>
            {block?.title ?? (problem ? 'Read aloud' : 'Getting ready…')}
          </T>
          <T kind="small" tone={problem ? 'bad' : 'muted'}>
            {problem ||
              (waiting
                ? 'Getting the Nigerian voice ready…'
                : blocks
                  ? `Part ${index + 1} of ${blocks.length}`
                  : ' ')}
          </T>
        </View>
        <Control icon="close" label="Stop listening" onPress={onClose} />
      </View>
      {blocks && (
        <>
          <Bar percent={((index + 1) / blocks.length) * 100} />
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Speed, ${speed} times`}
              onPress={() => {
                const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!
                setSpeed(next)
                narrator.setRate(next)
                box?.note('listen-speed', next)
              }}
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
              onPress={() => go(index - 1)}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={playing ? 'Pause' : 'Play'}
              onPress={() => (playing ? pause() : void play(blocks, index, from.current))}
              style={{
                width: 54,
                height: 54,
                borderRadius: 27,
                backgroundColor: c.button,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name={playing ? 'pause' : 'play'} size={24} color={c.onButton} />
            </Pressable>
            <Control
              icon="play-skip-forward"
              label="Next part"
              disabled={index === blocks.length - 1}
              onPress={() => go(index + 1)}
            />
            <View style={{ minWidth: 56 }} />
          </View>
        </>
      )}
    </View>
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

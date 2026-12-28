import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { router } from 'expo-router'
import { PickDate } from '@/components/PickDate'
import { Button, Card, Choice, Icon, Loading, Notice, Screen, T } from '@/components/ui'
import { arrangeTopics } from '@/lib/arrange-topics'
import { api, messageOf } from '@/lib/api'
import { formatDay, formatMinutes } from '@/lib/study-week'
import { useColors } from '@/lib/theme'
import type { Course, PlanPreview, PlanSettings, Timetable } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const numbers = (values: number[], unit = '') =>
  values.map((value) => ({ value, label: `${value}${unit}` }))
/** Keeps a value set on the website choosable even when it is not one of our usual options. */
const including = (values: number[], value: number) =>
  values.includes(value) ? values : [...values, value].sort((a, b) => a - b)

export default function EditPlan() {
  const courses = useLoad<Course[]>('/courses')
  const current = useLoad<Timetable | null>('/study/timetables/current')
  if (courses.data && current.loaded)
    return <Planner courses={courses.data} current={current.data} />
  const error = courses.error ?? current.error
  return (
    <Screen>
      {error ? (
        <Notice
          retry={() => {
            void courses.reload()
            void current.reload()
          }}
        >
          {error}
        </Notice>
      ) : (
        <Loading />
      )}
    </Screen>
  )
}

function Planner({ courses, current }: { courses: Course[]; current: Timetable | null }) {
  const c = useColors()
  const [settings, setSettings] = useState<PlanSettings>(() => {
    const saved = current?.settings
    const known = saved?.courses?.filter((s) => courses.some((course) => course.id === s.courseId))
    return {
      startDay: 'TODAY',
      schedulingStyle: 'DAILY',
      weeklyHours: 8,
      maxCoursesPerDay: 2,
      dailyMinutes: 180,
      weeks: 13,
      studyDays: [1, 2, 3, 4, 5, 6],
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Lagos',
      autoAdjust: true,
      startTime: '18:00',
      endTime: '21:00',
      ...saved,
      courses: known?.length ? known : courses.map((course) => ({ courseId: course.id })),
    }
  })
  const [more, setMore] = useState(false)
  const [preview, setPreview] = useState<PlanPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const change = (patch: Partial<PlanSettings>) => {
    setSettings((all) => ({ ...all, ...patch }))
    setError('')
  }
  const problem = !settings.courses.length
    ? 'Choose at least one course.'
    : !settings.studyDays.length
      ? 'Choose at least one study day.'
      : settings.schedulingStyle === 'TIMED' && settings.startTime >= settings.endTime
        ? 'Your study time must end after it starts.'
        : ''

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  if (preview)
    return (
      <Screen
        key="preview"
        footer={
          <>
            {!!error && <Notice>{error}</Notice>}
            <Button
              label={current ? 'Use this new plan' : 'Use this plan'}
              busy={busy}
              disabled={!preview.canApply}
              onPress={() =>
                void run(async () => {
                  await api.post('/study/timetables/apply', settings)
                  router.dismissTo('/plan')
                })
              }
            />
            <Button
              label="Change something"
              kind="quiet"
              disabled={busy}
              onPress={() => setPreview(null)}
            />
          </>
        }
      >
        <T kind="title">Your week, shared out</T>
        {preview.warnings.map((warning) => (
          <Notice key={warning} tone="warn">
            {warning}
          </Notice>
        ))}
        <Card style={{ gap: 14 }}>
          {preview.courses.map((course) => (
            <View key={course.courseId} style={{ gap: 2 }}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <T kind="strong" style={{ flex: 1 }}>
                  {course.title}
                </T>
                <T kind="strong" tone="accent">
                  {formatMinutes(course.weeklyMinutes)}
                </T>
              </View>
              <T kind="small" tone="muted">
                {course.reason}
              </T>
            </View>
          ))}
          <T kind="small" tone="muted">
            Times are for each week.
          </T>
        </Card>
        {preview.days.length > 0 && <T kind="heading">Your first days</T>}
        {preview.days.slice(0, 7).map((day) => (
          <Card key={day.date}>
            <T kind="label" tone="accent">
              {formatDay(day.date, { weekday: 'long', day: 'numeric', month: 'short' })}
            </T>
            {day.sessions.map((s, i) => (
              <View key={i}>
                <T kind="strong">{s.topicName}</T>
                <T kind="small" tone="muted">
                  {s.courseTitle} · {s.estimatedMinutes} min
                  {s.startTime && s.endTime ? ` · ${s.startTime}–${s.endTime}` : ''}
                </T>
              </View>
            ))}
          </Card>
        ))}
      </Screen>
    )

  return (
    <Screen
      key="settings"
      footer={
        <>
          {!!(error || problem) && <Notice>{error || problem}</Notice>}
          <Button
            label="See my plan"
            busy={busy}
            disabled={!!problem}
            onPress={() =>
              void run(async () => {
                await arrangeTopics(settings.courses.map((course) => course.courseId))
                setPreview(await api.post<PlanPreview>('/study/timetables/preview', settings))
              })
            }
          />
        </>
      }
    >
      <T tone="muted">
        Pick your hours and days. We share the time across your courses and put topics in the order
        that makes them easiest to understand.
      </T>
      <Choice
        label="Hours a week, for all your courses"
        value={settings.weeklyHours}
        options={numbers(including([3, 5, 8, 10, 14, 18, 21], settings.weeklyHours))}
        onChange={(weeklyHours) => change({ weeklyHours })}
      />
      <View style={{ gap: 8 }}>
        <T kind="label">Study days</T>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {[1, 2, 3, 4, 5, 6, 0].map((day) => {
            const on = settings.studyDays.includes(day)
            return (
              <Pressable
                key={day}
                accessibilityRole="checkbox"
                accessibilityLabel={DAYS[day]}
                accessibilityState={{ checked: on }}
                onPress={() =>
                  change({
                    studyDays: on
                      ? settings.studyDays.filter((d) => d !== day)
                      : [...settings.studyDays, day],
                  })
                }
                style={{
                  flex: 1,
                  minHeight: 46,
                  borderRadius: 12,
                  borderWidth: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: on ? c.button : c.surface,
                  borderColor: on ? c.button : c.lineStrong,
                }}
              >
                <T kind="label" tone={on ? 'onButton' : 'muted'} maxFontSizeMultiplier={1.2}>
                  {DAYS[day]}
                </T>
              </Pressable>
            )
          })}
        </View>
      </View>
      <Choice
        label="When in the day?"
        value={settings.schedulingStyle}
        options={[
          { value: 'DAILY', label: 'Whenever I can' },
          { value: 'TIMED', label: 'At set times' },
        ]}
        onChange={(schedulingStyle) => change({ schedulingStyle })}
      />
      {settings.schedulingStyle === 'TIMED' && (
        <>
          <PickDate
            label="From"
            mode="time"
            value={settings.startTime}
            onChange={(startTime) => change({ startTime })}
          />
          <PickDate
            label="Until"
            mode="time"
            value={settings.endTime}
            onChange={(endTime) => change({ endTime })}
          />
        </>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: more }}
        onPress={() => setMore(!more)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 }}
      >
        <T kind="strong" style={{ flex: 1 }}>
          Courses and more options
        </T>
        <T kind="small" tone="muted">
          {settings.courses.length} of {courses.length}
        </T>
        <Icon name={more ? 'chevron-up' : 'chevron-down'} size={18} />
      </Pressable>
      {more && (
        <>
          <Card style={{ gap: 4 }}>
            {courses.map((course) => {
              const choice = settings.courses.find((s) => s.courseId === course.id)
              const others = settings.courses.filter((s) => s.courseId !== course.id)
              return (
                <View key={course.id} style={{ gap: 8, paddingVertical: 6 }}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: !!choice }}
                    onPress={() =>
                      change({ courses: choice ? others : [...others, { courseId: course.id }] })
                    }
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}
                  >
                    <Icon name={choice ? 'checkmark-circle' : 'ellipse-outline'} size={22} />
                    <T kind="strong" style={{ flex: 1 }}>
                      {course.title}
                    </T>
                  </Pressable>
                  {choice && (
                    <Choice
                      label="How hard is it for you?"
                      value={choice.difficulty ?? 0}
                      options={[
                        { value: 0, label: 'Not sure' },
                        { value: 1, label: 'Easy' },
                        { value: 3, label: 'Medium' },
                        { value: 5, label: 'Hard' },
                      ]}
                      onChange={(difficulty) =>
                        change({
                          courses: settings.courses.map((s) =>
                            s.courseId === course.id
                              ? { courseId: s.courseId, ...(difficulty && { difficulty }) }
                              : s,
                          ),
                        })
                      }
                    />
                  )}
                </View>
              )
            })}
          </Card>
          <Choice
            label="Courses in one day, at most"
            value={settings.maxCoursesPerDay}
            options={numbers([1, 2, 3, 4, 5, 6])}
            onChange={(maxCoursesPerDay) => change({ maxCoursesPerDay })}
          />
          <Choice
            label="Study in one day, at most"
            value={settings.dailyMinutes}
            options={including([30, 60, 90, 120, 180], settings.dailyMinutes).map((value) => ({
              value,
              label: formatMinutes(value),
            }))}
            onChange={(dailyMinutes) => change({ dailyMinutes })}
          />
          <Choice
            label="How many weeks?"
            value={settings.weeks}
            options={numbers(including([4, 8, 13, 16, 26], settings.weeks))}
            onChange={(weeks) => change({ weeks })}
          />
          <Choice
            label="Start"
            value={settings.startDay}
            options={[
              { value: 'TODAY', label: 'Today' },
              { value: 'TOMORROW', label: 'Tomorrow' },
            ]}
            onChange={(startDay) => change({ startDay })}
          />
          <Choice
            label="Adjust the plan as I study?"
            value={settings.autoAdjust ? 'yes' : 'no'}
            options={[
              { value: 'yes', label: 'Yes, keep it up to date' },
              { value: 'no', label: 'No, leave it alone' },
            ]}
            onChange={(value) => change({ autoAdjust: value === 'yes' })}
          />
        </>
      )}
    </Screen>
  )
}

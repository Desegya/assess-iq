import { useState } from 'react'
import { View } from 'react-native'
import type { ExamFormat } from '@/lib/types'
import { Card, Icon, T } from './ui'

/** What our mocks leave out. Always offered, so a practice score is not mistaken for a real one. */
export function LeavesOut({ format }: { format?: ExamFormat }) {
  const [open, setOpen] = useState(false)
  if (!format) return null
  return (
    <Card onPress={() => setOpen(!open)}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <T kind="strong" style={{ flex: 1 }}>
          How this differs from the real paper
        </T>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} />
      </View>
      {open && (
        <>
          <T kind="small" tone="muted">
            {format.summary}
          </T>
          {format.notIncluded.map((item) => (
            <T key={item} kind="small" tone="muted">
              • {item}
            </T>
          ))}
        </>
      )}
    </Card>
  )
}

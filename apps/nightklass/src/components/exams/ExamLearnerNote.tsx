'use client'

import { useEffect, useState } from 'react'
import { useApi } from '@/hooks/use-api'
import type { AcademicProfile } from '@/lib/profile'

/** Guide advice that only concerns learners on the WAEC/JAMB pathway. */
export function ExamLearnerNote() {
  const api = useApi()
  const [show, setShow] = useState(false)
  useEffect(() => {
    let active = true
    api
      .get<AcademicProfile>('/users/me/profile')
      .then((profile) => {
        if (active) setShow(profile.studyPathway === 'EXAM_PREPARATION')
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [api])
  if (!show) return null
  return (
    <p className="text-sm leading-relaxed text-slate-600">
      For WAEC/JAMB, use Edit subjects on your exam goal to change the subject selection first. Its
      study workspace can then be deleted from My Courses.
    </p>
  )
}

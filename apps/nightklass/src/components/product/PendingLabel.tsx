'use client'

import type { ReactNode } from 'react'
import { useLinkStatus } from 'next/link'

/** Goes inside a Link: swaps its content while the next page is still on its way. */
export function PendingLabel({ pending: label, children }: { pending: string; children: ReactNode }) {
  const { pending } = useLinkStatus()
  return pending ? label : children
}

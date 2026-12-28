'use client'

import { useEffect, useState } from 'react'
import { inviteCode, rememberInvite } from '@/lib/invite'

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1'

/** Reads ?ref= from an invite link and says who sent it. */
export function InviteNote() {
  const [invite, setInvite] = useState<{ name: string; friendPercent: number } | null>(null)

  useEffect(() => {
    const fromLink = new URLSearchParams(window.location.search).get('ref')?.trim()
    if (fromLink && /^[A-Za-z0-9]{4,20}$/.test(fromLink)) rememberInvite(fromLink)
    const code = inviteCode()
    if (!code) return
    fetch(`${API_URL}/referrals/invite/${encodeURIComponent(code)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((found) => found?.valid && setInvite(found))
      .catch(() => undefined)
  }, [])

  if (!invite) return null
  return (
    <p role="status" className="mb-6 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
      <strong>{invite.name}</strong> invited you.
      {invite.friendPercent > 0 && ` Sign up and get ${invite.friendPercent}% off your first Premium pass.`}
    </p>
  )
}

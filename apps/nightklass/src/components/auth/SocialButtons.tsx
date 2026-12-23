'use client'

import { useEffect, useRef, useState } from 'react'
import {
  APPLE_CLIENT_ID,
  askApple,
  drawGoogleButton,
  GOOGLE_CLIENT_ID,
  prepareApple,
  type SocialProof,
} from '@/lib/social'

/** The Google and Apple buttons. Hands back proof of who tapped, and leaves the rest to the page. */
export function SocialButtons({
  onProof,
  onError,
  disabled,
  only,
}: {
  onProof: (proof: SocialProof) => void
  onError: (message: string) => void
  disabled?: boolean
  /** Show just these, for confirming it is the same person. */
  only?: SocialProof['provider'][]
}) {
  const google = useRef<HTMLDivElement>(null)
  const latest = useRef(onProof)
  const [failed, setFailed] = useState(false)
  const [appleReady, setAppleReady] = useState(false)
  const showGoogle = !!GOOGLE_CLIENT_ID && (!only || only.includes('GOOGLE'))
  const showApple = !!APPLE_CLIENT_ID && (!only || only.includes('APPLE'))

  useEffect(() => {
    latest.current = onProof
  }, [onProof])
  useEffect(() => {
    let current = true
    const fail = () => {
      if (current) setFailed(true)
    }
    if (showGoogle && google.current)
      drawGoogleButton(google.current, (proof) => latest.current(proof)).catch(fail)
    if (showApple)
      prepareApple()
        .then(() => {
          if (current) setAppleReady(true)
        })
        .catch(fail)
    return () => {
      current = false
    }
  }, [showGoogle, showApple])

  if (!showGoogle && !showApple) return null
  return (
    <div className="space-y-3" aria-busy={disabled}>
      {showGoogle && (
        <div
          ref={google}
          className={`flex min-h-11 justify-center [color-scheme:light] ${disabled ? 'pointer-events-none opacity-60' : ''}`}
        />
      )}
      {showApple && (
        <button
          type="button"
          disabled={disabled || !appleReady}
          onClick={() =>
            askApple()
              .then((proof) => {
                if (proof) onProof(proof)
              })
              .catch((err: Error) => onError(err.message))
          }
          className="mx-auto flex h-11 w-full max-w-[400px] items-center justify-center gap-2 rounded-full border border-black bg-black text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="h-[18px] w-[18px]"
            fill="currentColor"
          >
            <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09ZM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25Z" />
          </svg>
          Continue with Apple
        </button>
      )}
      {failed && (
        <p role="status" className="text-center text-xs text-slate-500">
          Google or Apple sign-in could not load. You can still use your email.
        </p>
      )}
    </div>
  )
}

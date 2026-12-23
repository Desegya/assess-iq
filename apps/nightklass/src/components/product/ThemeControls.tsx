'use client'

import { useSyncExternalStore } from 'react'
import {
  getThemeChoice,
  isDark,
  setThemeChoice,
  subscribeToTheme,
  type ThemeChoice,
} from '@/lib/theme'
import { Icon } from './Icon'

/** One tap between light and dark, from any page. */
export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribeToTheme, isDark, () => false)
  return (
    <button
      type="button"
      onClick={() => setThemeChoice(dark ? 'light' : 'dark')}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="flex h-11 w-11 items-center justify-center rounded-xl text-nk-muted hover:bg-nk-tint"
    >
      <Icon name={dark ? 'sun' : 'moon'} />
    </button>
  )
}

const CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'Match my device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

export function ThemeSettings() {
  const choice = useSyncExternalStore(subscribeToTheme, getThemeChoice, () => 'system')
  return (
    <fieldset className="card space-y-2 p-5">
      <legend className="sr-only">Appearance</legend>
      <h2 className="font-semibold">Appearance</h2>
      <div className="flex flex-wrap gap-x-6">
        {CHOICES.map(({ value, label }) => (
          <label key={value} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="radio"
              name="theme"
              checked={choice === value}
              onChange={() => setThemeChoice(value)}
            />
            {label}
          </label>
        ))}
      </div>
      <p className="text-xs text-slate-500">Saved on this device only.</p>
    </fieldset>
  )
}

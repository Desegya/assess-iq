'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { AuthGuard } from '@/components/auth/AuthGuard'
import { Brand } from '@/components/product/Brand'
import { ProductTheme } from '@/components/product/ProductTheme'
import { ThemeToggle } from '@/components/product/ThemeControls'
import { Icon as ProductIcon } from '@/components/product/Icon'
import { Avatar } from '@/components/ui/Avatar'
import { useAuth } from '@/contexts/auth-context'
import { useApi } from '@/hooks/use-api'
import type { AcademicProfile } from '@/lib/profile'
import { useStudyFocus } from '@/hooks/use-study-focus'

function Icon({ d, className = 'w-5 h-5' }: { d: string; className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d={d} />
    </svg>
  )
}

const ICONS = {
  home: 'M3 12l9-9 9 9M5 10v10a1 1 0 001 1h4a1 1 0 001-1v-4h2v4a1 1 0 001 1h4a1 1 0 001-1V10',
  courses:
    'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253',
  today: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
  plan: 'M4 5h16M4 12h10M4 19h7m5-2 2 2 4-4',
  weak: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  flashcards: 'M4 6a2 2 0 012-2h9l5 5v9a2 2 0 01-2 2H6a2 2 0 01-2-2V6z M14 4v5h5',
  gpa: 'M9 7h6m-6 4h6m-6 4h3M5 3h14a1 1 0 011 1v16a1 1 0 01-1 1H5a1 1 0 01-1-1V4a1 1 0 011-1z',
  profile: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z',
  refer: 'M20 12v9H4v-9M2 7h20v5H2zM12 21V7m0 0H7.5a2.5 2.5 0 110-5C11 2 12 7 12 7zm0 0h4.5a2.5 2.5 0 100-5C13 2 12 7 12 7z',
  premium: 'M5 16l-2-9 5 4 4-7 4 7 5-4-2 9H5zm0 4h14',
}

// Grouped per docs/nightklass/02-onboarding-and-curriculum.md §18 — only pages that exist are listed
const NAV_SECTIONS = [
  {
    label: 'Main',
    items: [
      { href: '/dashboard', label: 'Home', icon: ICONS.home },
      { href: '/courses', label: 'My Courses', icon: ICONS.courses },
      // Shown only to learners on the exam pathway; university students never see it
      { href: '/exam-preparation', label: 'My Subjects', icon: ICONS.courses },
      { href: '/today', label: 'Today', icon: ICONS.today },
      { href: '/study-plan', label: 'Study Plan', icon: ICONS.plan },
    ],
  },
  {
    label: 'Learning',
    items: [
      { href: '/weak-topics', label: 'Weak Areas', icon: ICONS.weak },
      { href: '/flashcards', label: 'Flashcards', icon: ICONS.flashcards },
    ],
  },
  {
    label: 'Progress',
    items: [{ href: '/gpa', label: 'GPA / Grades', icon: ICONS.gpa }],
  },
  {
    label: 'Account',
    items: [
      { href: '/onboarding', label: 'Profile', icon: ICONS.profile },
      { href: '/premium', label: 'Premium', icon: ICONS.premium },
      // Shown only while refer and earn is running, or to someone with earnings
      { href: '/refer', label: 'Refer & earn', icon: ICONS.refer },
      { href: '/account', label: 'Account & privacy', icon: ICONS.profile },
      { href: '/guide', label: 'Quick guide', icon: ICONS.courses },
    ],
  },
]

// The mobile tab bar has room for five; GPA moves to the top bar
const MOBILE_NAV = [
  { href: '/dashboard', label: 'Home', icon: ICONS.home },
  { href: '/courses', label: 'Courses', icon: ICONS.courses },
  { href: '/today', label: 'Today', icon: ICONS.today },
  { href: '/weak-topics', label: 'Weak', icon: ICONS.weak },
  { href: '/flashcards', label: 'Cards', icon: ICONS.flashcards },
]

function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { user, logout } = useAuth()
  const api = useApi()
  const [dueCount, setDueCount] = useState(0)
  const [examLearner, setExamLearner] = useState(false)
  const [referOpen, setReferOpen] = useState(false)
  const studyRoute =
    /^\/topics\/[^/]+\/(learn|quiz)$/.test(pathname) ||
    ['/today', '/flashcards', '/exam-preparation/practice', '/exam-preparation/mocks'].includes(
      pathname,
    )
  const focus = useStudyFocus(studyRoute)

  useEffect(() => {
    let active = true
    api
      .get<AcademicProfile>('/users/me/profile')
      .then((profile) => {
        if (active) setExamLearner(profile.studyPathway === 'EXAM_PREPARATION')
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [api, pathname])

  useEffect(() => {
    api
      .get<{ open: boolean }>('/referrals/open')
      .then((r) => setReferOpen(r.open === true))
      .catch(() => undefined)
  }, [api])

  const navSections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) =>
      item.href === '/refer'
        ? referOpen
        : examLearner
        ? item.href !== '/gpa' && item.href !== '/courses'
        : item.href !== '/exam-preparation',
    ),
  }))
  const mobileNav = MOBILE_NAV.map((item) =>
    examLearner && item.href === '/courses'
      ? { ...item, href: '/exam-preparation', label: 'Subjects' }
      : item,
  )

  useEffect(() => {
    api
      .get<unknown[]>('/study/flashcards/due')
      .then((cards) => setDueCount(cards.length))
      .catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  function isActive(href: string) {
    return pathname === href || pathname.startsWith(`${href}/`)
  }

  return (
    <div
      data-study-focus={focus.active ? 'true' : 'false'}
      className="min-h-dvh bg-nk-page lg:flex"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-white focus:p-4"
      >
        Skip to content
      </a>
      <aside
        data-app-navigation
        className="fixed inset-y-0 left-0 hidden w-[248px] flex-col border-r border-nk-line bg-white lg:flex"
      >
        <Link
          href="/dashboard"
          className="mx-6 mb-8 mt-8 inline-flex min-h-11 items-center"
          aria-label="NightKlass home"
        >
          <Brand />
        </Link>
        <nav aria-label="Main navigation" className="flex-1 space-y-6 overflow-y-auto px-4 pb-6">
          {navSections.map((section) => (
            <div key={section.label}>
              <p className="mb-2 px-3 text-[10px] font-medium uppercase tracking-[.14em] text-nk-muted">
                {section.label}
              </p>
              <div className="space-y-1">
                {section.items.map((item) => {
                  const active = isActive(item.href)
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${active ? 'bg-nk-tint-strong text-nk-accent' : 'text-nk-muted hover:bg-nk-soft hover:text-nk-accent'}`}
                    >
                      <Icon d={item.icon} />
                      <span className="flex-1">{item.label}</span>
                      {item.href === '/flashcards' && dueCount > 0 && (
                        <span className="rounded-lg bg-nk-accent px-1.5 py-0.5 text-[11px] text-white">
                          {dueCount}
                        </span>
                      )}
                    </Link>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>
        <div className="mx-4 mb-5 rounded-2xl border border-nk-line-tint bg-nk-soft p-4">
          <p className="product-display !text-[26px]">One topic at a time.</p>
          <p className="mt-1 text-xs leading-relaxed text-nk-muted">
            Small study sessions add up.
          </p>
          <Link
            href="/today"
            className="mt-3 inline-flex min-h-11 items-center gap-2 text-xs font-semibold text-violet-700"
          >
            See today’s plan <ProductIcon name="arrow" className="h-4 w-4" />
          </Link>
        </div>
        <div className="flex items-center gap-3 border-t border-nk-line p-5">
          <Avatar name={user?.name ?? '?'} size={36} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{user?.name}</p>
            <p className="text-xs text-nk-muted">Your study space</p>
          </div>
          <button
            onClick={() => void logout()}
            aria-label="Log out"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-nk-muted hover:bg-nk-tint"
          >
            <ProductIcon name="logout" />
          </button>
        </div>
      </aside>
      <div className={`min-w-0 flex-1 ${focus.active ? '' : 'lg:ml-[248px]'}`}>
        <header
          data-app-navigation
          className="sticky top-0 z-20 flex min-h-[72px] items-center justify-between gap-3 border-b border-nk-line bg-white/95 px-4 backdrop-blur-sm sm:px-8"
        >
          <Link href="/dashboard" className="lg:hidden" aria-label="NightKlass home">
            <Brand />
          </Link>
          <p className="hidden text-xs font-medium uppercase tracking-[.12em] text-nk-muted lg:block">
            Your personal study coach
          </p>
          <div className="flex items-center gap-1 sm:gap-3">
            <ThemeToggle />
            {!examLearner && (
              <Link
                href="/gpa"
                aria-label="GPA calculator"
                aria-current={isActive('/gpa') ? 'page' : undefined}
                className="hidden h-11 items-center gap-2 rounded-xl px-2 text-xs font-medium text-nk-muted min-[360px]:flex hover:bg-nk-tint"
              >
                <ProductIcon name="chart" className="h-4 w-4" />
                <span className="hidden sm:inline">GPA & grades</span>
              </Link>
            )}
            <Link
              href="/onboarding"
              aria-label="Academic profile"
              className="flex h-11 w-11 items-center justify-center"
            >
              <Avatar name={user?.name ?? '?'} size={32} />
            </Link>
            <button
              onClick={() => void logout()}
              aria-label="Log out"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-nk-muted hover:bg-nk-tint lg:hidden"
            >
              <ProductIcon name="logout" />
            </button>
          </div>
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className={`mx-auto px-4 sm:px-8 lg:px-10 ${focus.active ? 'max-w-[1050px] pb-10 pt-3' : 'max-w-[1200px] pb-[calc(112px+env(safe-area-inset-bottom))] pt-7 sm:pt-10 lg:pb-12'}`}
        >
          {studyRoute && (
            <div
              role="toolbar"
              aria-label="Study view controls"
              className={`sticky z-20 mb-5 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 backdrop-blur-sm ${focus.active ? 'top-0' : 'top-[72px]'}`}
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  {focus.active ? 'Focus mode' : 'Make room to study'}
                  <span className="hidden sm:inline">
                    {focus.active
                      ? ' · Press Esc to exit'
                      : ' · Hide navigation and try fullscreen'}
                  </span>
                </p>
                <div className="flex items-center gap-1">
                  {/* The header, and its toggle, are hidden in focus mode */}
                  {focus.active && <ThemeToggle />}
                  <button
                    ref={focus.buttonRef}
                    type="button"
                    aria-pressed={focus.active}
                    onClick={focus.toggle}
                    className="btn-secondary"
                  >
                    {focus.active ? 'Exit focus mode' : 'Enter focus mode'}
                  </button>
                </div>
              </div>
              {focus.notice && (
                <p role="status" className="mt-2 text-xs text-slate-500">
                  {focus.notice}
                </p>
              )}
            </div>
          )}
          {children}
          {/* Phones have no side menu, so Home carries the pages missing from the tab bar */}
          {pathname === '/dashboard' && (
            <nav aria-label="More pages" className="card mt-8 divide-y divide-nk-line lg:hidden">
              {navSections
                .flatMap((section) => section.items)
                .filter((item) => ['/study-plan', '/premium', '/refer', '/account'].includes(item.href))
                .map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex min-h-14 items-center gap-3 px-5 text-sm font-medium"
                  >
                    <Icon d={item.icon} />
                    <span className="flex-1">{item.label}</span>
                    <ProductIcon name="arrow" className="h-4 w-4 text-nk-muted" />
                  </Link>
                ))}
            </nav>
          )}
        </main>
      </div>
      <nav
        data-app-navigation
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-20 flex items-center border-t border-nk-line bg-white px-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {mobileNav.map((item) => {
          const active = isActive(item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-[72px] min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium ${active ? 'text-nk-accent' : 'text-nk-muted'}`}
            >
              <span
                className={`flex h-8 w-12 items-center justify-center rounded-xl ${active ? 'bg-nk-tint-strong' : ''}`}
              >
                <Icon d={item.icon} />
              </span>
              {item.label}
              {item.href === '/flashcards' && dueCount > 0 && (
                <span
                  aria-label={`${dueCount} cards due`}
                  className="absolute right-[30%] top-3 h-2 w-2 rounded-full bg-nk-accent"
                />
              )}
            </Link>
          )
        })}
      </nav>
    </div>
  )
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProductTheme>
      <AuthGuard>
        <AppShell>{children}</AppShell>
      </AuthGuard>
    </ProductTheme>
  )
}

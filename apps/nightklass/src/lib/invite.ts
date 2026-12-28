const KEY = 'nightklass:invite'
const KEEP_DAYS = 30

/** Remembers a friend's code from an invite link, so it survives reading around before signing up. */
export function rememberInvite(code: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }))
  } catch {
    /* Private browsing: the code can still be typed at checkout */
  }
}

export function inviteCode(): string | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { code: string; at: number } | null
    if (saved && Date.now() - saved.at < KEEP_DAYS * 86_400_000) return saved.code
  } catch {
    /* Nothing usable saved */
  }
  return undefined
}

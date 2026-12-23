import type { KeyboardEvent } from 'react'

/**
 * Enter sends the message and Shift+Enter starts a new line. Phone and tablet keyboards have no
 * practical Shift+Enter, so there Enter keeps adding lines and the send button sends.
 */
export function submitOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
  if (window.matchMedia('(pointer: coarse)').matches) return
  event.preventDefault()
  const form = event.currentTarget.form
  // Goes through the button so an empty, over-long or already sending message is not submitted.
  form?.querySelector<HTMLButtonElement>('button[type="submit"]:not(:disabled)')?.click()
}

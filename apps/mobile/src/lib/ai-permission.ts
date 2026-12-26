import { router } from 'expo-router'
import { box } from './offline'
import { ApiError } from './session'

const NOTE = 'ai-allowed'
/** Kept with this student's saved study, so each account on a shared phone is asked for itself. */
export const aiAllowed = () => box?.noted<boolean>(NOTE) === true
export const setAiAllowed = (allowed: boolean) => box?.note(NOTE, allowed)

let asking: { done: Promise<boolean>; answer: (allowed: boolean) => void } | null = null
/** Shows the permission screen. Closing it any other way counts as no. */
export function askForAi(): Promise<boolean> {
  if (aiAllowed()) return Promise.resolve(true)
  if (!asking) {
    let answer: (allowed: boolean) => void = () => {}
    const done = new Promise<boolean>((resolve) => (answer = resolve))
    asking = { done, answer }
    router.push('/ai-permission')
  }
  return asking.done
}
export function answerAi(allowed: boolean) {
  if (allowed) setAiAllowed(true)
  asking?.answer(allowed)
  asking = null
}

/** Stops here unless the student has agreed to their study being sent to the AI provider. */
export async function needAi() {
  if (!(await askForAi()))
    throw new ApiError(
      'This needs AI, which is off for your account on this device. Try again to turn it on.',
      403,
    )
}

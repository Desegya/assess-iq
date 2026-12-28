import { aiAllowed } from './ai-permission'
import { api } from './api'

/**
 * Asks for each course's topics in the order that is easiest to learn. A bonus, so it never asks for AI
 * permission or reports a problem: without it, the plan follows the outline as written.
 * With no courses named, the current study plan is put in order.
 */
export async function arrangeTopics(courseIds?: string[]) {
  if (!aiAllowed()) return
  await api.post('/study/topic-order', courseIds ? { courseIds } : {}).catch(() => undefined)
}

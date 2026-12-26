/**
 * Plan limits in the app's own words. The server's mention passes sold on the website, which the
 * stores do not allow an app to point to until it sells them itself.
 */
export function limitMessage(feature: string, limit: number) {
  const many = (one: string) => `${limit} ${one}${limit === 1 ? '' : 's'}`
  const today = 'You’ve reached today’s limit for this. You’ll have more tomorrow.'
  switch (feature) {
    case 'courses':
      return `You can have up to ${many('course')}. Remove one you no longer need to add another.`
    case 'subjects':
      return `You can have up to ${many('exam subject')}. Remove one to add another.`
    case 'offlineCourses':
      return `You can keep up to ${many('course')} saved at a time. Remove one to save another.`
    case 'documents':
    case 'documentsPerCourse':
    case 'storageBytes':
      return 'There’s no room for another file. Remove one you no longer need, then try again.'
    case 'uploadBytes':
      return 'This file is too big. Try a smaller one.'
    default:
      return limit === 0 ? 'This isn’t available in the app right now.' : today
  }
}
/** For any other message that talks about buying something. */
export const withoutSelling = (message: string) =>
  /premium|your pass\b|upgrade/i.test(message)
    ? 'This isn’t available in the app right now.'
    : message

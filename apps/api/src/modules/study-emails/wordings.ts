/**
 * What reminders and tips say. {blanks} are filled with the learner's own facts, so a wording
 * may only use the blanks its situation has. An owner can add more in the admin area.
 */
export const SITUATIONS = {
  exam: { blanks: ['course', 'days', 'topic'], about: 'An exam is close. {days} is a phrase like "12 days".' },
  streak: { blanks: ['streak', 'topic'], about: 'They have studied several days in a row but not yet today. {streak} is a phrase like "5 days".' },
  comeback: { blanks: ['done', 'topic'], about: 'They have not studied for a week or more. {done} is what they finished so far, like "6 topics". Make coming back feel easy.' },
  cards: { blanks: ['cards'], about: 'Flashcards are due. {cards} is a phrase like "8 flashcards".' },
  weak: { blanks: ['topic', 'score'], about: 'They scored low on a recent quiz. {score} is like "40%". Encourage another try without making them feel bad.' },
  today: { blanks: ['topic', 'course'], about: 'They have a topic planned for today.' },
  start: { blanks: [], about: 'They signed up but have not added a course yet. Adding one takes a course title or their notes.' },
  tip: { blanks: [], about: 'A study tip: one practical idea a student can try today, 2 to 4 short paragraphs. Only well-known, uncontroversial study advice.' },
} as const satisfies Record<string, { blanks: readonly string[]; about: string }>

export type Situation = keyof typeof SITUATIONS
export interface Wording {
  id: string
  heading: string
  body: string
  /** Tips only: send this one first to learners it fits */
  fits?: 'exam' | 'weak' | 'cards' | 'away'
}

/** The blanks a wording uses that its situation cannot fill. */
export function unknownBlanks(situation: Situation, text: string) {
  const allowed: readonly string[] = SITUATIONS[situation].blanks
  return [...text.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]!).filter((b) => !allowed.includes(b))
}

export const fill = (text: string, facts: Partial<Record<string, string>>) =>
  text.replace(/\{([a-z]+)\}/g, (_, blank: string) => facts[blank] ?? '')

export const BUILT_IN: Record<Situation, Wording[]> = {
  exam: [
    { id: 'exam-1', heading: '{days} to your {course} exam', body: 'You still have time, and today counts. {topic} is a good place to start. Get that one done and tonight will feel lighter.' },
    { id: 'exam-2', heading: 'Let’s get you ready for {course}', body: 'Your exam is {days} away. No need to cover everything today. Just {topic}, then you can rest.' },
    { id: 'exam-3', heading: '{course} is getting close', body: 'You have {days}. We’ve kept today’s plan simple: start with {topic}, and take it one step at a time.' },
    { id: 'exam-4', heading: 'One less topic to worry about', body: 'With {days} left before {course}, every topic you finish now is one you won’t be rushing later. {topic} is next.' },
  ],
  streak: [
    { id: 'streak-1', heading: '{streak} in a row. Nice work', body: 'You’ve been showing up, and it adds up. {topic} is next if you’d like to keep it going today.' },
    { id: 'streak-2', heading: 'You’re on a roll', body: 'That’s {streak} of studying without a break. A short session on {topic} makes it one more.' },
    { id: 'streak-3', heading: 'Keep the good run going', body: '{streak} already! Even a few minutes on {topic} counts for today.' },
  ],
  comeback: [
    { id: 'comeback-1', heading: 'Your notes kept your seat', body: 'Life gets busy, and that’s fine. The {done} you finished are still here. When you’re ready, {topic} is a gentle way back in.' },
    { id: 'comeback-2', heading: 'Pick up where you stopped', body: 'You’ve already done {done}, so you’re not starting from zero. Try {topic} today and we’ll arrange the rest around you.' },
    { id: 'comeback-3', heading: 'Good to see you again, whenever that is', body: 'No catching up all at once. Open {topic}, do a little, and the plan will adjust itself.' },
  ],
  cards: [
    { id: 'cards-1', heading: '{cards} ready for a quick look', body: 'These are ones you’re just about to forget, which makes now the best time to see them. You could finish before your food is ready.' },
    { id: 'cards-2', heading: 'Got a few minutes?', body: 'You have {cards} waiting. It’s the kind of studying you can do on a bus or in a queue.' },
    { id: 'cards-3', heading: 'A small win for today', body: '{cards} are due. Go through them once and you’ve done something good for exam-day you.' },
  ],
  weak: [
    { id: 'weak-1', heading: 'Let’s give {topic} another go', body: 'You got {score} last time. That’s useful, because now you know where to look. Read it once more, then try a fresh quiz.' },
    { id: 'weak-2', heading: '{topic} is worth a second look', body: 'Tricky topics often click on the second try. You scored {score} before. Let’s see what a short review does.' },
    { id: 'weak-3', heading: 'A second try usually goes better', body: 'Remember {topic}? You got {score}. Look over the parts you missed, then test yourself again. No pressure.' },
  ],
  today: [
    { id: 'today-1', heading: '{topic} is up next', body: 'We’ve lined up today’s {course} for you. Find a quiet corner, get some water, and start with this one.' },
    { id: 'today-2', heading: 'Your plan for today is ready', body: 'It’s {course} today, starting with {topic}. Start small. Starting is usually the hardest part.' },
    { id: 'today-3', heading: 'A little {course} today?', body: '{topic} is waiting whenever you’re free this evening. One topic is enough for a good day.' },
    { id: 'today-4', heading: 'Ready when you are', body: 'Today’s topic is {topic}. Do what you can, and we’ll move the rest for you if the day gets away.' },
  ],
  start: [
    { id: 'start-1', heading: 'Let’s set up your first course', body: 'Tell us a course you’re taking and we’ll break it into topics, lessons and quizzes. A course title is enough to begin.' },
    { id: 'start-2', heading: 'Which course is bothering you most?', body: 'Start with that one. Add its title or your notes, and we’ll help you see what to study first.' },
    { id: 'start-3', heading: 'Your study space is still empty', body: 'It only takes one course to get going. Add one you have an exam in, and we’ll build a plan you can follow.' },
  ],
  tip: [
    { id: 'tip-recall', fits: 'weak', heading: 'Close the book and say it back', body: 'Reading a page again feels like studying, but it can fool you. The words look familiar, so your brain says “I know this.”\n\nTry this today: read one section, close it, then say or write everything you remember. Then open it and check what you missed.\n\nThe parts you couldn’t remember are exactly what to study next.' },
    { id: 'tip-spacing', heading: 'Four short sessions beat one long night', body: 'If you have four hours for a course this week, don’t spend them all on Saturday. Do one hour on four different days.\n\nEach time you come back after a gap, your brain works a little to remember, and that work is what makes it stick.\n\nPick one topic from earlier this week and give it ten minutes today.' },
    { id: 'tip-sleep', fits: 'exam', heading: 'Sleep is part of studying', body: 'Reading till 4 a.m. before an exam feels serious. But a tired brain struggles to remember what it read.\n\nIf an exam is close, choose the two or three topics most likely to come up, do those well, then sleep.\n\nYou’ll think faster in the hall, and that’s worth more than one extra chapter.' },
    { id: 'tip-teach', heading: 'Teach it to someone who doesn’t know it', body: 'Pick a topic and explain it to a friend, a sibling or the wall. Use simple words, as if they’ve never heard of it.\n\nWhere you get stuck or start using big grammar to escape, that’s the gap.\n\nGo back, read just that part, and explain it again.' },
    { id: 'tip-phone', heading: 'Put your phone in another room', body: 'Not face down. Not on silent. Another room.\n\nWhen it’s near you, part of your mind is waiting for it. If you study on your phone, turn on Do Not Disturb before you start.\n\nTry it for just 25 minutes today and see how far you get.' },
    { id: 'tip-mix', heading: 'Mix your topics a little', body: 'Solving twenty questions of the same type feels smooth, because you already know which method to use. In the exam, nobody tells you.\n\nSo mix them. Do a few from one topic, a few from another, then come back.\n\nIt will feel harder. That’s a good sign.' },
    { id: 'tip-mistakes', fits: 'weak', heading: 'Keep a list of your mistakes', body: 'Every time you miss a question, write one line: what you got wrong, and why. Did you forget it, misread it, or rush it?\n\nAfter a week you’ll see a pattern, and it’s usually just two or three things.\n\nRead that list before a test. It’s the shortest revision note you’ll ever make.' },
    { id: 'tip-cards', fits: 'cards', heading: 'Be honest with your flashcards', body: 'When a card comes up, answer it before you turn it over. Out loud if you can.\n\nIf you only nearly got it, mark it as hard. That’s not failing. It just means you’ll see it again sooner, while it still helps.\n\nFive honest minutes beat twenty minutes of flipping.' },
    { id: 'tip-start', fits: 'away', heading: 'Just do five minutes', body: 'When you don’t feel like studying, don’t promise yourself two hours. Promise five minutes.\n\nOpen the topic. Read one part. If you want to stop after that, stop.\n\nMost times you’ll keep going, because starting was the hard part.' },
    { id: 'tip-first', heading: 'Do the hard one first', body: 'Which course have you been avoiding? Put it first today, while your head is still fresh.\n\nYou don’t have to finish it. Do one topic, then move to something you enjoy.\n\nThe rest of the day feels lighter once it’s out of the way.' },
    { id: 'tip-questions', fits: 'exam', heading: 'Turn your headings into questions', body: 'Open your notes and change each heading into a question. “Causes of inflation” becomes “What causes inflation, and which one matters most?”\n\nNow cover the notes and answer.\n\nYou’ve just made yourself a small test, and you’ll know which parts need work.' },
    { id: 'tip-time', fits: 'exam', heading: 'Practise with a clock on', body: 'Knowing the answer and writing it in time are two different skills.\n\nTake one question, set a timer for the minutes you’d get in the real exam, and write until it rings.\n\nDo it a few times before the day and the hall will feel less strange.' },
    { id: 'tip-class', heading: 'Ten minutes after class', body: 'The best time to look at a lecture again is the same day, while you still remember what the lecturer meant.\n\nSpend ten minutes. Fix the messy parts of your notes, and write one question about what you didn’t get.\n\nIt can save you an hour when exams come.' },
    { id: 'tip-breaks', heading: 'Take real breaks', body: 'Scrolling is not much of a rest for a tired mind. After a study session, stand up. Walk, stretch, drink water, talk to someone.\n\nFive to ten minutes is enough. Then come back for the next one.\n\nYou’ll get more from three focused sessions than from one that never ends.' },
    { id: 'tip-plan', fits: 'away', heading: 'Missed a few days? Don’t double up', body: 'It’s tempting to cram everything you missed into one evening. It rarely works, and it makes tomorrow harder.\n\nDo today’s topic, and let the missed ones spread over the coming days.\n\nMissing a day is normal. Coming back is what counts.' },
    { id: 'tip-group', heading: 'Make study group count', body: 'Group reading can turn into group gist very quickly.\n\nTry this: each person takes one topic, learns it alone, then teaches it to the others and answers their questions.\n\nThirty minutes like that is worth more than a whole afternoon of reading side by side.' },
  ],
}

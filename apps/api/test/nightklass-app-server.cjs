// A local API with one realistic student, for building the mobile app. AI replies are canned, so it
// costs nothing. Uses the same isolated database rule as the browser tests; never used in production.
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55440/nightklass_exam_test node apps/api/test/nightklass-app-server.cjs
//   Sign in: ada@example.test / Study-night-42
require('reflect-metadata')
const { NestFactory } = require('@nestjs/core')
const { hash } = require('bcryptjs')
const { PrismaClient } = require('../../../packages/db/generated/client')

const url = new URL(process.env.DATABASE_URL || 'postgresql://invalid/invalid')
if (url.pathname !== '/nightklass_exam_test' || !['localhost', '127.0.0.1'].includes(url.hostname))
  throw new Error('The app test server requires the isolated local nightklass_exam_test database')
Object.assign(process.env, {
  JWT_SECRET: 'app-test-only-'.repeat(4),
  JWT_REFRESH_SECRET: 'app-test-refresh-only-'.repeat(3),
  API_URL: 'http://127.0.0.1:3101',
  PASSWORD_RESET_URL: 'http://127.0.0.1:3102/reset-password',
  OPENAI_API_KEY: '',
  R2_ACCESS_KEY_ID: '',
  R2_ENDPOINT: '',
})
const prisma = new PrismaClient()
const email = 'ada@example.test'

const LESSON = {
  objectives: ['Explain what $K_m$ and $V_{max}$ mean', 'Use the Michaelis-Menten equation to find a reaction rate'],
  introduction:
    'Enzymes speed up reactions, but only up to a point. **Enzyme kinetics** measures how fast, and what limits them.',
  sections: [
    {
      heading: 'How an enzyme works',
      body: 'A substrate binds the **active site** to form an enzyme-substrate complex. The product then leaves and the enzyme is free again [S1].\n\n- Binding is reversible.\n- Product release is usually the slow step.',
    },
    {
      heading: 'The Michaelis-Menten equation',
      body: 'The rate depends on how much substrate there is:\n\n$$v = \\frac{V_{max}[S]}{K_m + [S]}$$\n\nWhen $[S] = K_m$, the rate is exactly half of $V_{max}$.\n\n| Substrate level | What limits the rate |\n|---|---|\n| Low | How often substrate meets enzyme |\n| High | How fast each enzyme can work |',
    },
    { heading: 'Reading the curve', body: 'A **low** $K_m$ means the enzyme binds its substrate tightly. A high one means it needs more substrate to work well.' },
  ],
  visuals: [
    {
      kind: 'cycle', sectionIndex: 0, title: 'The enzyme cycle', caption: 'The enzyme is reused every time.', alt: 'A cycle of four stages.',
      steps: [
        { label: 'Free enzyme', detail: 'The active site is empty.' },
        { label: 'Substrate binds', detail: 'The substrate fits the active site.' },
        { label: 'Reaction', detail: 'The substrate changes into product.' },
        { label: 'Product leaves', detail: 'The enzyme is ready to go again.' },
      ],
    },
    {
      kind: 'graph', sectionIndex: 1, title: 'Rate against substrate', caption: 'The curve flattens as the enzymes fill up.', alt: 'A curve rising steeply, then levelling off.',
      steps: [
        { label: 'Fast rise', detail: 'With little substrate, adding more speeds things up a lot.' },
        { label: 'Half of $V_{max}$', detail: 'The substrate level here is $K_m$.' },
        { label: 'Levelling off', detail: 'Every enzyme is busy, so the rate stops rising.' },
      ],
      graph: {
        xLabel: 'Substrate [S]', yLabel: 'Rate v',
        lines: [
          { label: 'Rate', fromStep: 0, points: [[0, 0], [10, 33], [20, 50], [40, 67], [60, 75], [80, 80], [100, 83]].map(([x, y]) => ({ x, y })) },
          { label: 'Vmax', fromStep: 2, points: [{ x: 0, y: 100 }, { x: 100, y: 100 }] },
        ],
        markers: [{ label: 'Km', fromStep: 1, x: 20, y: 50 }],
      },
    },
  ],
  workedExamples: [
    {
      title: 'Finding a rate', problem: 'An enzyme has $V_{max} = 100$ and $K_m = 5$ mM. Find $v$ when $[S] = 15$ mM.',
      steps: ['Write the equation: $v = \\frac{V_{max}[S]}{K_m + [S]}$', 'Put the numbers in: $v = \\frac{100 \\times 15}{5 + 15}$'], answer: '$v = 75$',
    },
  ],
  keyTerms: [{ term: '$K_m$', definition: 'The substrate concentration that gives half the maximum rate.' }, { term: 'Active site', definition: 'The part of the enzyme that holds the substrate.' }],
  applications: ['Doctors use enzyme levels in blood to find liver and heart damage.'],
  diagramIdeas: [],
  summary: ['Rate rises with substrate, then levels off at $V_{max}$.', 'A low $K_m$ means tight binding.'],
  examQuestions: [{ question: 'Derive the Michaelis-Menten equation, stating your assumptions.', type: 'essay' }],
}
const QUESTIONS = [
  { type: 'MCQ', questionText: 'What is $K_m$?', options: [['A', 'The substrate level at $\\frac{1}{2}V_{max}$'], ['B', 'The maximum rate'], ['C', 'The enzyme level'], ['D', 'The product level']], correctAnswer: 'A', explanation: 'At $[S] = K_m$, $v = \\frac{1}{2}V_{max}$.' },
  { type: 'MCQ', questionText: 'What does a low Km tell you about an enzyme?', options: [['A', 'It binds its substrate tightly'], ['B', 'It works slowly'], ['C', 'It has no active site'], ['D', 'It is used up in the reaction']], correctAnswer: 'A', explanation: 'Little substrate is needed to reach half the maximum rate.' },
  { type: 'MCQ', questionText: 'Why does the curve level off at high substrate?', options: [['A', 'The enzyme is destroyed'], ['B', 'Every active site is busy'], ['C', 'The substrate runs out'], ['D', 'The product turns back']], correctAnswer: 'B', explanation: 'Once every enzyme is occupied, more substrate cannot speed things up.' },
]

async function seed() {
  if (await prisma.user.findUnique({ where: { email } })) return
  const student = await prisma.user.create({
    data: {
      name: 'Ada Obi', email, passwordHash: await hash('Study-night-42', 12), role: 'STUDENT', status: 'ACTIVE', studyPathway: 'TERTIARY',
      institutionType: 'UNIVERSITY', country: 'Nigeria', programme: 'Biochemistry', currentLevel: 200, currentSemester: 'FIRST', profileCompletedAt: new Date(),
    },
  })
  const day = (offset) => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() + offset); return d }
  const outline = [
    ['BCH 201', 'General Biochemistry', ['Enzyme kinetics', 'Structure of proteins', 'Carbohydrate metabolism', 'Lipids and membranes']],
    ['MTH 201', 'Mathematical Methods', ['Limits and continuity', 'Partial differentiation', 'Multiple integrals']],
    ['GST 211', 'Peace and Conflict Studies', []],
  ]
  for (const [courseCode, title, names] of outline) {
    const course = await prisma.course.create({ data: { ownerId: student.id, title, subject: title, courseCode, level: 200, semester: 'FIRST', targetExamDate: day(45) } })
    const topics = []
    for (const [order, name] of names.entries()) topics.push(await prisma.topic.create({ data: { courseId: course.id, name, order, source: 'OUTLINE' } }))
    if (!topics.length) continue
    const plan = await prisma.studyPlan.create({ data: { studentId: student.id, courseId: course.id, examDate: day(45) } })
    const session = (topic, offset, extra = {}) =>
      prisma.studySession.create({ data: { studyPlanId: plan.id, studentId: student.id, courseId: course.id, topicId: topic.id, scheduledDate: day(offset), estimatedMinutes: 40, ...extra } })
    await session(topics[0], 0)
    for (const back of [1, 2, 4]) await session(topics[1], -back, { status: 'COMPLETED', completedAt: new Date(day(-back).getTime() + 18 * 3600e3) })
    if (courseCode !== 'BCH 201') continue
    await prisma.topic.create({ data: { courseId: course.id, name: 'Inhibition', parentTopicId: topics[0].id, order: 0, source: 'OUTLINE' } })
    await prisma.topicLesson.create({ data: { topicId: topics[0].id, version: 1, mode: 'AI', content: LESSON, createdById: student.id } })
    await prisma.topicMastery.create({ data: { studentId: student.id, topicId: topics[1].id, masteryScore: 38, quizAverage: 40, lastAssessedAt: new Date() } })
    for (const [front, back] of [['What does $K_m$ measure?', 'The substrate level that gives half of $V_{max}$'], ['What holds the substrate?', 'The active site'], ['What bond joins amino acids?', 'A **peptide bond**']])
      await prisma.flashcard.create({ data: { studentId: student.id, front, back, topicId: topics[0].id, courseId: course.id } })
  }
}

async function start() {
  await seed()
  const { AppModule } = require('../dist/app.module')
  const { AiService } = require('../dist/modules/ai/ai.service')
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] })
  require('../dist/configure-app').configureApp(app, ['http://127.0.0.1:3102'])
  app.get(require('../dist/modules/email/email.service').EmailService).deliver = async () => {}
  const slow = (value) => new Promise((r) => setTimeout(() => r(value), 1200))
  const meta = { model: 'app-test', promptVersion: 'app-test' }
  Object.assign(app.get(AiService), {
    generateQuestionsWithMeta: (_text, o) =>
      slow({ ...meta, questions: Array.from({ length: o.count }, (_, i) => ({ ...QUESTIONS[i % 3], questionText: `${QUESTIONS[i % 3].questionText}${i > 2 ? ` (${i + 1})` : ''}`, options: QUESTIONS[i % 3].options.map(([key, text]) => ({ key, text })) })) }),
    suggestCourseTopics: () => slow([{ name: 'What causes conflict', subtopics: ['Land', 'Politics'] }, { name: 'Peace building' }, { name: 'The role of the UN and ECOWAS' }]),
    suggestProgrammeCourses: () => slow([{ courseCode: 'BCH 203', title: 'Metabolism', creditUnits: 3 }, { courseCode: 'CHM 201', title: 'Physical Chemistry', creditUnits: 3 }]),
    generateLesson: () => slow({ ...meta, content: LESSON, lesson: LESSON }),
    explainVisually: () => slow({ ...LESSON.visuals[0], kind: 'process', title: 'Drawn for you', imagePrompt: '' }),
    reviewDrawnVisuals: async (_sections, visuals) => visuals.map((_, i) => i),
    assessCourseMaterial: (_course, _topics, text) =>
      slow(/french/i.test(text) ? { verdict: 'MISMATCH', reason: 'This looks like French grammar, not this course.' } : { verdict: 'MATCH', reason: 'The notes match the course.' }),
    extractTopics: () => slow([{ name: 'Nucleic acids', description: 'DNA and RNA', subtopics: ['DNA', 'RNA'] }, { name: 'Vitamins', subtopics: [] }]),
    extractOutlineFromImage: () => slow({ transcription: '1. Nucleic acids\n2. Vitamins', topics: [{ name: 'Nucleic acids', subtopics: ['DNA', 'RNA'] }, { name: 'Vitamins', subtopics: [] }] }),
    findUncoveredTopics: () => slow([{ name: 'Enzyme cofactors', description: 'Helpers that enzymes need' }]),
    // Words become vector positions, so texts that share words score as similar
    embed: async (texts) => texts.map((text) => { const v = Array(256).fill(0); for (const w of text.toLowerCase().match(/[a-z]{4,}/g) ?? []) v[[...w].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 256, 7)] += 1; return v }),
    chat: () => slow('Think of $K_m$ as **how much substrate it takes** to get the enzyme to half speed.\n\n- Low $K_m$: tight binding\n- High $K_m$: loose binding'),
  })
  await app.listen(3101, '127.0.0.1')
  console.log(`Ready on http://127.0.0.1:3101/api/v1 (${email} / Study-night-42)`)
  const stop = async () => { await app.close(); await prisma.$disconnect(); process.exit(0) }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
}
start().catch((err) => { console.error(err); process.exit(1) })

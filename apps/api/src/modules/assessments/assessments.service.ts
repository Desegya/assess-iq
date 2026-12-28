import { randomInt } from 'node:crypto'
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { AuthUser, UserRole } from '@assessiq/types'
import { CreateAssessmentDto } from './dto/create-assessment.dto'
import { AddQuestionsDto } from './dto/add-questions.dto'
import { UpdateAssessmentDto } from './dto/update-assessment.dto'
import { ResultSettingsDto } from './dto/result-settings.dto'
import { AccessSettingsDto } from './dto/access-settings.dto'
import { AttemptsService } from '../attempts/attempts.service'
import { resultVisibility } from '../attempts/result-visibility'
import { requireBank } from '../questions/question-banks.service'
import { orgScope } from '../../common/org-scope'

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O/1/I
const newAccessCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')

// Default assessment settings applied on creation
const DEFAULT_SETTINGS = {
  shuffleQuestions: false,
  shuffleOptions: false,
  showResultsImmediately: true,
  allowReview: true,
  maxAttempts: 1,
}

// Reusable question select shape
const QUESTION_SELECT = {
  id: true,
  order: true,
  scoreWeight: true,
  question: {
    select: {
      id: true,
      questionText: true,
      questionType: true,
      options: true,
      correctAnswer: true,
      explanation: true,
      difficulty: true,
      status: true,
    },
  },
}

@Injectable()
export class AssessmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attempts: AttemptsService,
  ) {}

  // ─── Create ───────────────────────────────────────────────────────────────

  async create(dto: CreateAssessmentDto, user: AuthUser) {
    if (!user.organizationId) {
      throw new ForbiddenException('You must belong to an organisation')
    }

    // Verify the course belongs to this org
    const course = await this.prisma.course.findFirst({
      where: { id: dto.courseId, organizationId: user.organizationId },
    })
    if (!course) throw new NotFoundException('Course not found')
    const bank = await requireBank(this.prisma, dto.questionBankId, user, dto.courseId)

    return this.prisma.assessment.create({
      data: {
        organizationId: user.organizationId,
        createdById: user.id,
        courseId: dto.courseId,
        questionBankId: bank?.id ?? null,
        title: dto.title,
        description: dto.description ?? null,
        instructions: dto.instructions ?? null,
        durationMinutes: dto.durationMinutes,
        startTime: dto.startTime ? new Date(dto.startTime) : null,
        endTime: dto.endTime ? new Date(dto.endTime) : null,
        settings: DEFAULT_SETTINGS,
        status: 'DRAFT',
        totalQuestions: 0,
        totalMarks: 0,
      },
      include: {
        course: { select: { id: true, title: true } },
        createdBy: { select: { id: true, name: true } },
        questionBank: { select: { id: true, name: true } },
      },
    })
  }

  // ─── List ─────────────────────────────────────────────────────────────────

  async findAll(user: AuthUser, filters: { courseId?: string; status?: string } = {}) {
    if (!user.organizationId) return []

    return this.prisma.assessment.findMany({
      where: {
        organizationId: user.organizationId,
        // Teachers only see their own; admins see all
        ...(user.role === UserRole.TEACHER ? { createdById: user.id } : {}),
        ...(filters.courseId ? { courseId: filters.courseId } : {}),
        ...(filters.status ? { status: filters.status as never } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        course: { select: { id: true, title: true } },
        createdBy: { select: { id: true, name: true } },
        questionBank: { select: { id: true, name: true } },
        _count: { select: { questions: true, attempts: true } },
      },
    })
  }

  // ─── Get published assessments for students ───────────────────────────────

  async findPublished(user: AuthUser) {
    // Students see assessments only for classes they are in (ACTIVE enrollment)
    return this.prisma.assessment.findMany({
      where: {
        status: { in: ['PUBLISHED', 'ACTIVE'] },
        course: { enrollments: { some: { studentId: user.id, status: 'ACTIVE' } } },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, title: true, description: true, durationMinutes: true,
        status: true, totalQuestions: true, startTime: true, endTime: true,
        settings: true, lockedAt: true,
        // Only whether a code is needed: the code itself is staff-only
        accessCode: true,
        course: { select: { id: true, title: true } },
        createdBy: { select: { id: true, name: true } },
        _count: { select: { questions: true } },
      },
    }).then(list => list.map(({ accessCode, lockedAt, ...a }) => ({
      ...a,
      locked: !!lockedAt,
      requiresCode: !!accessCode,
    })))
  }

  // ─── Single ───────────────────────────────────────────────────────────────

  // Includes the answer key, so it is staff-only (see controller) and always
  // scoped to the caller's organisation. A missing organisation never widens
  // the filter: only a super-admin may read across organisations.
  async findOne(id: string, user: AuthUser) {
    const assessment = await this.prisma.assessment.findFirst({
      where: { id, ...orgScope(user, 'Assessment not found') },
      include: {
        course: { select: { id: true, title: true } },
        createdBy: { select: { id: true, name: true } },
        questionBank: { select: { id: true, name: true } },
        questions: {
          orderBy: { order: 'asc' },
          select: QUESTION_SELECT,
        },
        _count: { select: { attempts: true } },
      },
    })
    if (!assessment) throw new NotFoundException('Assessment not found')
    return assessment
  }

  // ─── Add questions ────────────────────────────────────────────────────────

  async addQuestions(id: string, dto: AddQuestionsDto, user: AuthUser) {
    const assessment = await this.findOne(id, user)
    this.assertCanEdit(assessment, user)

    if (assessment.status !== 'DRAFT') {
      throw new BadRequestException('Only DRAFT assessments can be modified')
    }
    this.assertQuestionsOpen(assessment)

    // Verify all questions belong to the assessment's organisation
    const questions = await this.prisma.question.findMany({
      where: {
        id: { in: dto.questionIds },
        organizationId: assessment.organizationId,
      },
      select: { id: true, bankId: true },
    })

    if (questions.length !== dto.questionIds.length) {
      throw new BadRequestException('One or more questions not found')
    }
    const bank = assessment.questionBank
    if (bank && questions.some(q => q.bankId !== bank.id)) {
      throw new BadRequestException(`This test only takes questions from the "${bank.name}" bank`)
    }

    // Get current max order
    const lastOrder = await this.prisma.assessmentQuestion.findFirst({
      where: { assessmentId: id },
      orderBy: { order: 'desc' },
      select: { order: true },
    })
    let nextOrder = (lastOrder?.order ?? 0) + 1

    // Upsert (skip duplicates)
    const existing = await this.prisma.assessmentQuestion.findMany({
      where: { assessmentId: id },
      select: { questionId: true },
    })
    const existingIds = new Set(existing.map(e => e.questionId))
    const newIds = dto.questionIds.filter(qId => !existingIds.has(qId))

    if (newIds.length > 0) {
      await this.prisma.assessmentQuestion.createMany({
        data: newIds.map(questionId => ({
          assessmentId: id,
          questionId,
          order: nextOrder++,
          scoreWeight: 1,
        })),
      })
    }

    // Update totalQuestions / totalMarks
    const count = await this.prisma.assessmentQuestion.count({ where: { assessmentId: id } })
    await this.prisma.assessment.update({
      where: { id },
      data: { totalQuestions: count, totalMarks: count },
    })

    return this.findOne(id, user)
  }

  // ─── Remove a question ────────────────────────────────────────────────────

  async removeQuestion(id: string, questionId: string, user: AuthUser) {
    const assessment = await this.findOne(id, user)
    this.assertCanEdit(assessment, user)

    if (assessment.status !== 'DRAFT') {
      throw new BadRequestException('Only DRAFT assessments can be modified')
    }
    this.assertQuestionsOpen(assessment)

    await this.prisma.assessmentQuestion.deleteMany({
      where: { assessmentId: id, questionId },
    })

    const count = await this.prisma.assessmentQuestion.count({ where: { assessmentId: id } })
    await this.prisma.assessment.update({
      where: { id },
      data: { totalQuestions: count, totalMarks: count },
    })

    return this.findOne(id, user)
  }

  // ─── Publish ──────────────────────────────────────────────────────────────

  async publish(id: string, user: AuthUser) {
    const assessment = await this.findOne(id, user)
    this.assertCanEdit(assessment, user)

    if (assessment.status !== 'DRAFT') {
      throw new BadRequestException('Only DRAFT assessments can be published')
    }
    if (assessment.totalQuestions === 0) {
      throw new BadRequestException('Add at least one question before publishing')
    }

    return this.prisma.assessment.update({
      where: { id },
      data: { status: 'PUBLISHED' },
      select: { id: true, status: true, title: true },
    })
  }

  // ─── Unpublish ────────────────────────────────────────────────────────────

  /**
   * Takes a test back from students. The lecturer keeps the test, its questions and
   * every result. Anyone in the middle of it is submitted with the answers saved so far.
   */
  async unpublish(id: string, user: AuthUser) {
    const assessment = await this.findOne(id, user)
    this.assertCanEdit(assessment, user)

    if (assessment.status === 'DRAFT') {
      throw new BadRequestException('This test is not published')
    }
    if (assessment.status === 'ARCHIVED') {
      throw new BadRequestException('Archived tests cannot be unpublished')
    }

    // Hide it first so nobody can start while open attempts are being closed
    const updated = await this.prisma.assessment.update({
      where: { id },
      data: { status: 'DRAFT' },
      select: { id: true, status: true, title: true },
    })
    const submitted = await this.attempts.closeOpenAttempts(id)
    return { ...updated, submittedInProgress: submitted }
  }

  // ─── Access: open/close times, lock and test code (any status) ───────────

  async updateAccess(id: string, dto: AccessSettingsDto, user: AuthUser) {
    const assessment = await this.findOne(id, user)
    this.assertCanEdit(assessment, user)
    if (assessment.status === 'ARCHIVED') {
      throw new BadRequestException('Archived tests cannot be changed')
    }

    const startTime =
      dto.startTime === undefined ? assessment.startTime : dto.startTime && new Date(dto.startTime)
    const endTime =
      dto.endTime === undefined ? assessment.endTime : dto.endTime && new Date(dto.endTime)
    if (startTime && endTime && endTime <= startTime) {
      throw new BadRequestException('The closing time must be after the opening time')
    }

    let accessCode = assessment.accessCode
    if (dto.requireCode === false) accessCode = null
    else if (dto.newCode || (dto.requireCode && !accessCode)) accessCode = newAccessCode()

    let lockedAt = assessment.lockedAt
    if (dto.locked === true && !lockedAt) lockedAt = new Date()
    if (dto.locked === false) lockedAt = null

    return this.prisma.assessment.update({
      where: { id },
      data: { startTime: startTime ?? null, endTime: endTime ?? null, accessCode, lockedAt },
      select: { id: true, startTime: true, endTime: true, accessCode: true, lockedAt: true },
    })
  }

  // ─── Update ───────────────────────────────────────────────────────────────

  async update(id: string, dto: UpdateAssessmentDto, user: AuthUser) {
    const assessment = await this.findOne(id, user)
    this.assertCanEdit(assessment, user)

    if (assessment.status !== 'DRAFT') {
      throw new BadRequestException('Only DRAFT assessments can be edited')
    }

    // Changing the bank only affects what can be added next; questions already on the test stay
    if (dto.questionBankId) await requireBank(this.prisma, dto.questionBankId, user, assessment.courseId)

    // Merge incoming settings with existing defaults
    const existingSettings = (assessment.settings as Record<string, unknown>) ?? {}
    const newSettings = dto.settings ? { ...existingSettings, ...dto.settings } : undefined

    return this.prisma.assessment.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.description !== undefined && { description: dto.description ?? null }),
        ...(dto.instructions !== undefined && { instructions: dto.instructions ?? null }),
        ...(dto.durationMinutes !== undefined && { durationMinutes: dto.durationMinutes }),
        ...(dto.startTime !== undefined && { startTime: dto.startTime ? new Date(dto.startTime) : null }),
        ...(dto.endTime !== undefined && { endTime: dto.endTime ? new Date(dto.endTime) : null }),
        ...(dto.questionBankId !== undefined && { questionBankId: dto.questionBankId || null }),
        ...(newSettings !== undefined && { settings: newSettings }),
      },
      include: {
        course: { select: { id: true, title: true } },
        createdBy: { select: { id: true, name: true } },
        questionBank: { select: { id: true, name: true } },
        questions: { orderBy: { order: 'asc' }, select: QUESTION_SELECT },
        _count: { select: { attempts: true } },
      },
    })
  }

  // ─── Delete ───────────────────────────────────────────────────────────────

  async delete(id: string, user: AuthUser) {
    const assessment = await this.findOne(id, user)
    this.assertCanEdit(assessment, user)

    if (assessment.status !== 'DRAFT') {
      throw new BadRequestException('Only DRAFT assessments can be deleted')
    }
    if (assessment._count.attempts > 0) {
      throw new BadRequestException('Cannot delete an assessment that already has attempts')
    }

    await this.prisma.assessmentQuestion.deleteMany({ where: { assessmentId: id } })
    await this.prisma.assessment.delete({ where: { id } })

    return { message: 'Assessment deleted' }
  }

  // ─── Result visibility (any status) ──────────────────────────────────────

  async updateResultSettings(id: string, dto: ResultSettingsDto, user: AuthUser) {
    const assessment = await this.findOne(id, user)
    this.assertCanEdit(assessment, user)

    const settings = { ...((assessment.settings as Record<string, unknown>) ?? {}) }
    if (dto.showResultsImmediately !== undefined) settings.showResultsImmediately = dto.showResultsImmediately
    if (dto.allowReview !== undefined) settings.allowReview = dto.allowReview
    if (dto.released === true) settings.resultsReleasedAt = new Date().toISOString()
    if (dto.released === false) {
      // Withholding also stops new submissions from showing results straight away
      settings.resultsReleasedAt = null
      settings.showResultsImmediately = false
    }

    const updated = await this.prisma.assessment.update({
      where: { id },
      data: { settings: settings as never },
      select: { id: true, settings: true },
    })
    return { ...updated, resultVisibility: resultVisibility(updated.settings) }
  }

  // ─── Archive ──────────────────────────────────────────────────────────────

  async archive(id: string, user: AuthUser) {
    const assessment = await this.findOne(id, user)
    this.assertCanEdit(assessment, user)

    return this.prisma.assessment.update({
      where: { id },
      data: { status: 'ARCHIVED' },
      select: { id: true, status: true },
    })
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  // Once students have taken a test, changing its questions would invalidate their marks
  private assertQuestionsOpen(assessment: { _count: { attempts: number } }) {
    if (assessment._count.attempts > 0) {
      throw new BadRequestException(
        "Students have already taken this test, so its questions can't change. Create a new test instead.",
      )
    }
  }

  private assertCanEdit(assessment: { createdById: string }, user: AuthUser) {
    const canEdit =
      assessment.createdById === user.id ||
      user.role === UserRole.ORG_ADMIN ||
      user.role === UserRole.SUPER_ADMIN

    if (!canEdit) throw new ForbiddenException('You cannot modify this assessment')
  }
}

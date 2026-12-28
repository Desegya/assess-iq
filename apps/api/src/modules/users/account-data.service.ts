import { ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common'
import { hashPassword, verifyPassword } from '../../common/passwords'
import { randomBytes } from 'node:crypto'
import { AuthUser } from '@assessiq/types'
import { PrismaService } from '../prisma/prisma.service'
import { SocialIdentityService } from '../auth/social-identity.service'
import { DeleteAccountDto } from './dto/delete-account.dto'
import { StorageService } from '../storage/storage.service'
import { lessonVisualKeys } from '../../common/lesson-visual-keys'

// Exports are complete for realistic accounts; the cap only protects the API
// from pathological sizes and is reported when reached.
const EXPORT_CAP = 5000

/**
 * Self-service data rights for standalone learners.
 *
 * Deletion removes the learner's personal learning content, uploads and exam
 * records, revokes every session and turns the account row into an anonymous
 * tombstone. The tombstone remains only so cost records (AI usage: action,
 * model, token counts, cost — no learning content) and administrator audit
 * entries stay referentially intact. Institutional accounts are excluded: their
 * assessment records belong to the organisation and are handled through it.
 */
@Injectable()
export class AccountDataService {
  private readonly logger = new Logger(AccountDataService.name)
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly social: SocialIdentityService,
  ) {}

  private async standalone(user: AuthUser) {
    if (user.organizationId)
      throw new ForbiddenException(
        'Your account is managed by your institution. Contact your institution administrator to export or delete it.',
      )
    return this.prisma.user.findUniqueOrThrow({ where: { id: user.id } })
  }

  async export(user: AuthUser) {
    const account = await this.standalone(user)
    const take = EXPORT_CAP + 1
    const id = user.id
    const [
      courses,
      documents,
      quizzes,
      flashcards,
      plans,
      sessions,
      studyQuestions,
      availability,
      gpa,
      goals,
      mocks,
      masteries,
      reports,
      aiUsage,
      payments,
      passes,
      identities,
      invites,
      referralEarnings,
      referralPayouts,
      referralBankAccount,
      emailPreferences,
      emailsSent,
    ] = await Promise.all([
      this.prisma.course.findMany({
        where: { ownerId: id },
        take,
        include: { topics: true },
      }),
      this.prisma.document.findMany({
        where: { uploadedById: id },
        take,
        select: {
          id: true,
          fileName: true,
          fileType: true,
          fileSizeBytes: true,
          status: true,
          courseId: true,
          createdAt: true,
        },
      }),
      this.prisma.selfQuizAttempt.findMany({
        where: { studentId: id },
        take,
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.flashcard.findMany({ where: { studentId: id }, take }),
      this.prisma.studyPlan.findMany({ where: { studentId: id }, take }),
      this.prisma.studySession.findMany({ where: { studentId: id }, take }),
      this.prisma.studyQuestion.findMany({ where: { studentId: id }, take }),
      this.prisma.studyAvailability.findMany({ where: { studentId: id }, take }),
      this.prisma.gpaEntry.findMany({ where: { studentId: id }, take }),
      this.prisma.examGoal.findMany({
        where: { studentId: id },
        include: { subjects: true },
        take,
      }),
      this.prisma.examMockAttempt.findMany({
        where: { studentId: id },
        take,
        select: {
          id: true,
          goalId: true,
          status: true,
          startedAt: true,
          submittedAt: true,
          specification: true,
          answers: true,
          result: true,
        },
      }),
      this.prisma.topicMastery.findMany({ where: { studentId: id }, take }),
      this.prisma.examQuestionReport.findMany({ where: { reporterId: id }, take }),
      this.prisma.aIUsageLog.findMany({
        where: { userId: id },
        take,
        select: {
          action: true,
          model: true,
          inputTokens: true,
          outputTokens: true,
          createdAt: true,
        },
      }),
      this.prisma.payment.findMany({
        where: { userId: id },
        take,
        select: {
          reference: true,
          plan: true,
          amountKobo: true,
          discountKobo: true,
          currency: true,
          status: true,
          durationDays: true,
          paidAt: true,
          createdAt: true,
        },
      }),
      this.prisma.premiumPass.findMany({
        where: { userId: id },
        take,
        select: {
          plan: true,
          source: true,
          startsAt: true,
          endsAt: true,
          revokedAt: true,
          createdAt: true,
        },
      }),
      this.prisma.userIdentity.findMany({
        where: { userId: id },
        take,
        select: { provider: true, createdAt: true },
      }),
      // Friends' names and emails are theirs, so only the dates are included
      this.prisma.referral.findMany({ where: { referrerId: id }, take, select: { createdAt: true } }),
      this.prisma.referralEarning.findMany({
        where: { referrerId: id },
        take,
        select: { amountKobo: true, percent: true, availableAt: true, reversedAt: true, createdAt: true },
      }),
      this.prisma.referralPayout.findMany({
        where: { userId: id },
        take,
        select: {
          amountKobo: true,
          status: true,
          reference: true,
          bankName: true,
          accountNumber: true,
          accountName: true,
          createdAt: true,
          paidAt: true,
        },
      }),
      this.prisma.referralBankAccount.findMany({
        where: { userId: id },
        select: { bankName: true, accountNumber: true, accountName: true },
      }),
      this.prisma.emailPreference.findMany({
        where: { userId: id },
        select: { reminders: true, summaries: true, news: true, updatedAt: true },
      }),
      this.prisma.emailSend.findMany({
        where: { userId: id },
        take,
        select: { kind: true, status: true, createdAt: true },
      }),
    ])
    const sections = {
      courses,
      documents,
      quizzes,
      flashcards,
      plans,
      sessions,
      studyQuestions,
      availability,
      gpa,
      goals,
      mocks,
      masteries,
      reports,
      aiUsage,
      payments,
      passes,
      identities,
      invites,
      referralEarnings,
      referralPayouts,
      referralBankAccount,
      emailPreferences,
      emailsSent,
    }
    const truncated = Object.entries(sections)
      .filter(([, rows]) => rows.length > EXPORT_CAP)
      .map(([name]) => name)
    for (const name of truncated)
      (sections as Record<string, unknown[]>)[name] = (sections as Record<string, unknown[]>)[
        name
      ]!.slice(0, EXPORT_CAP)
    const { passwordHash: _p, sessionVersion: _s, ...profile } = account
    return {
      exportedAt: new Date(),
      format: 'nightklass-account-export/1',
      profile,
      ...sections,
      notes: [
        'Uploaded files are listed by name; download originals from your workspace before deleting your account.',
        ...(truncated.length
          ? [
              `Sections capped at ${EXPORT_CAP} records: ${truncated.join(', ')}. Contact support for a complete export.`,
            ]
          : []),
      ],
    }
  }

  private async prove(
    account: { id: string; passwordHash: string },
    { password, social }: Pick<DeleteAccountDto, 'password' | 'social'>,
  ) {
    if (social) {
      const person = await this.social.verify(social.provider, social.idToken)
      const link = await this.prisma.userIdentity.findUnique({
        where: { provider_subject: { provider: person.provider, subject: person.subject } },
      })
      if (link?.userId !== account.id)
        throw new UnauthorizedException('That is a different account. Use the one you sign in with.')
    } else if (!password || !(await verifyPassword(password, account.passwordHash)))
      throw new UnauthorizedException('Password is incorrect')
  }

  async delete(user: AuthUser, proof: Pick<DeleteAccountDto, 'password' | 'social'>) {
    const account = await this.standalone(user)
    if (account.deletedAt) throw new UnauthorizedException('Account is unavailable')
    await this.prove(account, proof)
    if (await this.prisma.nightklassAdmin.findUnique({ where: { userId: user.id } }))
      throw new ForbiddenException(
        'Remove your Nightklass administrator access before deleting this account.',
      )
    const id = user.id
    const identities = await this.prisma.userIdentity.findMany({ where: { userId: id } })
    const files = await this.prisma.document.findMany({
      where: { uploadedById: id },
      select: { fileUrl: true },
    })
    const lessons = await this.prisma.topicLesson.findMany({
      where: { topic: { course: { ownerId: id } } },
      select: { content: true },
    })
    files.push(
      ...lessons.flatMap((lesson) =>
        lessonVisualKeys(lesson.content).map((fileUrl) => ({ fileUrl })),
      ),
    )
    await this.prisma.$transaction(
      async (tx) => {
        // Exam records first: attempts restrict goal deletion; goal subjects restrict course deletion.
        await tx.examMockAttempt.deleteMany({ where: { studentId: id } })
        await tx.examGoal.deleteMany({ where: { studentId: id } })
        await tx.examObjectiveStudyLink.deleteMany({ where: { studentId: id } })
        await tx.examQuestionExposure.deleteMany({ where: { studentId: id } })
        await tx.examQuestionReport.deleteMany({ where: { reporterId: id } })
        await tx.examCohortMember.deleteMany({ where: { userId: id } })
        await tx.selfQuizAttempt.deleteMany({ where: { studentId: id } })
        await tx.flashcard.deleteMany({ where: { studentId: id } })
        await tx.topicMastery.deleteMany({ where: { studentId: id } })
        await tx.studyQuestion.deleteMany({ where: { studentId: id } })
        await tx.studyAction.deleteMany({ where: { userId: id } })
        await tx.offlineCourse.deleteMany({ where: { userId: id } })
        await tx.studySession.deleteMany({ where: { studentId: id } })
        await tx.studyPlan.deleteMany({ where: { studentId: id } })
        await tx.studyAvailability.deleteMany({ where: { studentId: id } })
        await tx.gpaEntry.deleteMany({ where: { studentId: id } })
        await tx.contentReport.deleteMany({ where: { userId: id } })
        await tx.document.deleteMany({ where: { uploadedById: id } })
        await tx.question.deleteMany({ where: { createdById: id } })
        // Courses cascade topics, lessons, outlines and their study records.
        await tx.course.deleteMany({ where: { ownerId: id } })
        await tx.featureUsage.deleteMany({ where: { userId: id } })
        await tx.featureOverride.deleteMany({ where: { userId: id } })
        await tx.referralBankAccount.deleteMany({ where: { userId: id } })
        // Not sent yet, so it never will be. Paid ones stay as payment records.
        await tx.referralPayout.updateMany({
          where: { userId: id, status: 'REQUESTED' },
          data: { status: 'REJECTED', note: 'Account deleted' },
        })
        await tx.refreshToken.deleteMany({ where: { userId: id } })
        await tx.userIdentity.deleteMany({ where: { userId: id } })
        await tx.emailToken.deleteMany({ where: { userId: id } })
        await tx.emailSend.deleteMany({ where: { userId: id } })
        await tx.emailPreference.deleteMany({ where: { userId: id } })
        await tx.user.update({
          where: { id },
          data: {
            name: 'Deleted learner',
            referralCode: null,
            email: `deleted-${id}@deleted.nightklass.invalid`,
            passwordHash: await hashPassword(randomBytes(32).toString('hex')),
            status: 'INACTIVE',
            deletedAt: new Date(),
            sessionVersion: { increment: 1 },
            avatarUrl: null,
            country: null,
            institutionType: null,
            programme: null,
            currentLevel: null,
            currentSemester: null,
            institution: null,
            faculty: null,
            academicSession: null,
            graduationYear: null,
            secondaryStage: null,
            emailVerifiedAt: null,
            lastLoginAt: null,
          },
        })
      },
      { timeout: 30_000 },
    )
    for (const { revokeToken, revokeClient } of identities)
      if (revokeToken && revokeClient) await this.social.appleDisconnect(revokeClient, revokeToken)
    // Storage is not transactional: remove files after the records are gone and
    // log (without the key's contents) anything that needs a manual retry.
    for (const { fileUrl } of files)
      if (fileUrl)
        await this.storage
          .delete(fileUrl)
          .catch(() => this.logger.error(`event=account_file_delete_failed userId=${id}`))
    this.logger.log(`event=account_deleted userId=${id} files=${files.length}`)
    return { deleted: true }
  }
}

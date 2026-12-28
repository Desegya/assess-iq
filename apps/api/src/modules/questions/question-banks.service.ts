import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { AuthUser, UserRole } from '@assessiq/types'
import { PrismaService } from '../prisma/prisma.service'
import { CreateBankDto, MoveQuestionsDto, RenameBankDto } from './dto/question-bank.dto'

/** Lecturers work with their own banks and questions; organisation admins with everyone's in the organisation. */
function mine(user: AuthUser) {
  if (!user.organizationId) throw new ForbiddenException('You must belong to an organisation')
  return {
    organizationId: user.organizationId,
    ...(user.role === UserRole.TEACHER ? { createdById: user.id } : {}),
  }
}

/** The chosen bank, or null when none was chosen. Rejects banks the caller can't use or that belong to another class. */
export async function requireBank(
  prisma: PrismaService,
  bankId: string | null | undefined,
  user: AuthUser,
  courseId?: string | null,
) {
  if (!bankId) return null
  const bank = await prisma.questionBank.findFirst({ where: { id: bankId, ...mine(user) } })
  if (!bank) throw new BadRequestException('Question bank not found')
  if (courseId && bank.courseId !== courseId) {
    throw new BadRequestException(`The "${bank.name}" bank belongs to a different class`)
  }
  return bank
}

const BANK_SELECT = {
  id: true,
  name: true,
  courseId: true,
  _count: { select: { questions: true, assessments: true } },
}

@Injectable()
export class QuestionBanksService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, courseId?: string) {
    if (!user.organizationId) return []
    return this.prisma.questionBank.findMany({
      where: { ...mine(user), ...(courseId ? { courseId } : {}) },
      orderBy: { name: 'asc' },
      select: BANK_SELECT,
    })
  }

  async create(dto: CreateBankDto, user: AuthUser) {
    const { organizationId } = mine(user)
    const course = await this.prisma.course.findFirst({
      where: { id: dto.courseId, organizationId },
      select: { id: true },
    })
    if (!course) throw new NotFoundException('Class not found')
    await this.assertNameFree(dto.name, dto.courseId, user.id)
    return this.prisma.questionBank.create({
      data: { organizationId, courseId: dto.courseId, createdById: user.id, name: dto.name },
      select: BANK_SELECT,
    })
  }

  async rename(id: string, dto: RenameBankDto, user: AuthUser) {
    const bank = await this.find(id, user)
    await this.assertNameFree(dto.name, bank.courseId, bank.createdById, id)
    return this.prisma.questionBank.update({ where: { id }, data: { name: dto.name }, select: BANK_SELECT })
  }

  /** Deletes only the grouping: its questions stay in the class, and tests keep the questions they already have. */
  async remove(id: string, user: AuthUser) {
    await this.find(id, user)
    await this.prisma.questionBank.delete({ where: { id } })
    return { message: 'Question bank deleted' }
  }

  async moveQuestions(dto: MoveQuestionsDto, user: AuthUser) {
    const ids = [...new Set(dto.questionIds)]
    const bank = await requireBank(this.prisma, dto.bankId, user)
    const questions = await this.prisma.question.findMany({
      where: { id: { in: ids }, ...mine(user) },
      select: { courseId: true },
    })
    if (questions.length !== ids.length) throw new BadRequestException('One or more questions not found')
    if (bank && questions.some(q => q.courseId && q.courseId !== bank.courseId)) {
      throw new BadRequestException(`Some of these questions belong to a different class from the "${bank.name}" bank`)
    }
    await this.prisma.question.updateMany({
      where: { id: { in: ids }, ...mine(user) },
      // A question not filed under any class joins the bank's class
      data: bank ? { bankId: bank.id, courseId: bank.courseId } : { bankId: null },
    })
    return { count: ids.length }
  }

  private async find(id: string, user: AuthUser) {
    const bank = await this.prisma.questionBank.findFirst({ where: { id, ...mine(user) } })
    if (!bank) throw new NotFoundException('Question bank not found')
    return bank
  }

  private async assertNameFree(name: string, courseId: string, createdById: string, exceptId?: string) {
    const taken = await this.prisma.questionBank.findFirst({
      where: {
        courseId,
        createdById,
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    })
    if (taken) throw new ConflictException(`This class already has a question bank called "${name}"`)
  }
}

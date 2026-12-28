import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Param, Patch, Post, Req, UseGuards } from '@nestjs/common'
import { Transform } from 'class-transformer'
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator'
import { BulletinAudience, EmailKind } from '@assessiq/db'
import { AuthUser } from '@assessiq/types'
import { NightklassAdminGuard } from '../admin/admin.guard'
import { AiService } from '../ai/ai.service'
import { CurrentUser } from '../auth/decorators/current-user.decorator'
import { RuntimeSettingsService } from '../operations/runtime-settings.service'
import { PrismaService } from '../prisma/prisma.service'
import { StudyEmailsService } from './study-emails.service'
import { lagosClock } from './study-emails.rules'
import { BUILT_IN, SITUATIONS, Situation, unknownBlanks } from './wordings'

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
const AUDIENCES = ['EVERYONE', 'FREE', 'PREMIUM', 'AWAY'] as const
const KINDS = ['REMINDER', 'WEEKLY', 'MONTHLY', 'TIP'] as const

class KindDto {
  @IsIn(KINDS) kind!: EmailKind
}
class SituationDto {
  @IsIn(Object.keys(SITUATIONS)) situation!: Situation
}
class WordingDto {
  @IsOptional() @trim() @IsString() @MinLength(3) @MaxLength(90) heading?: string
  @IsOptional() @trim() @IsString() @MinLength(10) @MaxLength(3000) body?: string
  @IsOptional() @IsBoolean() approved?: boolean
}
class BriefDto {
  @trim() @IsString() @MinLength(10, { message: 'Say a little more about what the bulletin is for' }) @MaxLength(3000) brief!: string
}
class BulletinDto {
  @trim() @IsString() @MinLength(3, { message: 'Add a heading' }) @MaxLength(90) heading!: string
  @trim() @IsString() @MinLength(10, { message: 'Write a little more in the message' }) @MaxLength(10_000) body!: string
  @IsOptional() @trim() @IsString() @MaxLength(40) buttonLabel?: string
  @IsOptional() @trim() @Matches(/^($|\/[^/\s\\]?[^\s\\]*$|https:\/\/[^\s]+$)/, { message: 'The button link must start with / or https://' }) @MaxLength(500) buttonUrl?: string
  @IsIn(AUDIENCES) audience!: BulletinAudience
}

type AdminRequest = { adminRole?: string }
function requireOwner(req: AdminRequest) {
  if (req.adminRole !== 'OWNER') throw new ForbiddenException('Owner access required')
}

@Controller('admin/nightklass/emails')
@UseGuards(NightklassAdminGuard)
export class StudyEmailsAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: StudyEmailsService,
    private readonly settings: RuntimeSettingsService,
    private readonly ai: AiService,
  ) {}

  @Get()
  async overview() {
    const now = new Date()
    const [limit, today, month, off, reach, wordings, bulletins, counts] = await Promise.all([
      this.settings.get<number>('email.dailyLimit'),
      this.prisma.emailSend.count({ where: { createdAt: { gte: lagosClock(now).startsAt }, status: { not: 'FAILED' } } }),
      this.prisma.emailSend.groupBy({ by: ['kind', 'status'], where: { createdAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } }, _count: true }),
      Promise.all((['reminders', 'summaries', 'news'] as const).map((c) => this.prisma.emailPreference.count({ where: { [c]: false } }))),
      Promise.all(AUDIENCES.map((a) => this.prisma.user.count({ where: this.emails.audience('news', a, now) }))),
      this.prisma.emailWording.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }),
      this.prisma.bulletin.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.emailSend.groupBy({ by: ['bulletinId', 'status'], where: { bulletinId: { not: null } }, _count: true }),
    ])
    const total = (kind: string, failed: boolean) => month.filter((m) => m.kind === kind && (m.status === 'FAILED') === failed).reduce((n, m) => n + m._count, 0)
    return {
      today: { sent: today, limit },
      lastMonth: [...KINDS, 'BULLETIN'].map((kind) => ({ kind, sent: total(kind, false), failed: total(kind, true) })),
      turnedOff: { reminders: off[0], summaries: off[1], news: off[2] },
      reach: Object.fromEntries(AUDIENCES.map((a, i) => [a, reach[i]])),
      situations: Object.entries(SITUATIONS).map(([key, s]) => ({ key, blanks: s.blanks, builtIn: BUILT_IN[key as Situation].map(({ heading, body }) => ({ heading, body })) })),
      wordings,
      bulletins: bulletins.map((b) => ({
        ...b,
        sent: counts.filter((c) => c.bulletinId === b.id && c.status !== 'FAILED').reduce((n, c) => n + c._count, 0),
        failed: counts.filter((c) => c.bulletinId === b.id && c.status === 'FAILED').reduce((n, c) => n + c._count, 0),
      })),
    }
  }

  @Post('sample')
  @HttpCode(200)
  sample(@Body() dto: KindDto, @CurrentUser() user: AuthUser, @Req() req: AdminRequest) {
    requireOwner(req)
    return this.emails.sendSample(user.id, dto.kind)
  }

  // ─── AI wordings: drafted here, used only after an owner approves ─────────

  @Post('wordings')
  async suggest(@Body() { situation }: SituationDto, @CurrentUser() user: AuthUser, @Req() req: AdminRequest) {
    requireOwner(req)
    const { blanks, about } = SITUATIONS[situation]
    const existing = [
      ...BUILT_IN[situation].map((w) => w.heading),
      ...(await this.prisma.emailWording.findMany({ where: { situation }, take: 50, select: { heading: true } })).map((w) => w.heading),
    ]
    const drafts = await this.ai.draftEmails(
      `Write 5 ${situation === 'tip' ? 'study tips' : 'versions of a short study reminder, 2 to 3 sentences each'}.
Situation: ${about}
${blanks.length ? `Use these blanks exactly as written, in curly brackets, and no others: ${blanks.map((b) => `{${b}}`).join(' ')}. They are filled in later. Use at least one.` : 'Do not use curly brackets.'}
We already have these headings, so say something different: ${existing.join(' | ')}`,
      5,
      { userId: user.id, relatedEntityId: `email-wording:${situation}` },
    ).catch(aiFailed)
    const usable = drafts.filter((d) => d.heading.length <= 90 && d.body.length <= 3000 && !unknownBlanks(situation, d.heading + d.body).length)
    if (!usable.length) throw new BadRequestException('The AI did not write anything usable. Please try again.')
    await this.prisma.emailWording.createMany({ data: usable.map((d) => ({ situation, ...d })) })
    return { added: usable.length }
  }

  @Patch('wordings/:id')
  async wording(@Param('id') id: string, @Body() dto: WordingDto, @CurrentUser() user: AuthUser, @Req() req: AdminRequest) {
    requireOwner(req)
    const row = await this.prisma.emailWording.findUniqueOrThrow({ where: { id } })
    const text = { heading: dto.heading ?? row.heading, body: dto.body ?? row.body }
    const unknown = unknownBlanks(row.situation as Situation, text.heading + text.body)
    if (unknown.length) throw new BadRequestException(`This reminder cannot fill in {${unknown[0]}}`)
    const [updated] = await this.prisma.$transaction([
      this.prisma.emailWording.update({ where: { id }, data: { ...text, ...(dto.approved === undefined ? {} : { approvedAt: dto.approved ? new Date() : null }) } }),
      this.prisma.nightklassAdminAudit.create({ data: { actorId: user.id, action: dto.approved ? 'email-wording.approve' : 'email-wording.edit', resourceType: 'email-wording', resourceId: id } }),
    ])
    return updated
  }

  @Delete('wordings/:id')
  async removeWording(@Param('id') id: string, @Req() req: AdminRequest) {
    requireOwner(req)
    await this.prisma.emailWording.deleteMany({ where: { id } })
    return { removed: true }
  }

  // ─── Bulletins ────────────────────────────────────────────────────────────

  @Post('bulletins/draft')
  @HttpCode(200)
  async draft(@Body() { brief }: BriefDto, @CurrentUser() user: AuthUser, @Req() req: AdminRequest) {
    requireOwner(req)
    const [draft] = await this.ai
      .draftEmails(`Write one bulletin to our students, 2 to 5 short paragraphs, from this request:\n${brief}`, 1, { userId: user.id, relatedEntityId: 'bulletin' })
      .catch(aiFailed)
    if (!draft) throw new BadRequestException('The AI did not write anything usable. Please try again.')
    return draft
  }

  @Post('bulletins/preview')
  @HttpCode(200)
  preview(@Body() dto: BulletinDto) {
    return { html: this.emails.preview('BULLETIN', this.emails.bulletinContent(clean(dto))).html }
  }

  @Post('bulletins')
  create(@Body() dto: BulletinDto, @Req() req: AdminRequest) {
    requireOwner(req)
    return this.prisma.bulletin.create({ data: clean(dto) })
  }

  @Patch('bulletins/:id')
  async edit(@Param('id') id: string, @Body() dto: BulletinDto, @Req() req: AdminRequest) {
    requireOwner(req)
    const { count } = await this.prisma.bulletin.updateMany({ where: { id, status: 'DRAFT' }, data: clean(dto) })
    if (!count) throw new ConflictException('Only a draft can be changed')
    return this.prisma.bulletin.findUniqueOrThrow({ where: { id } })
  }

  @Delete('bulletins/:id')
  async remove(@Param('id') id: string, @Req() req: AdminRequest) {
    requireOwner(req)
    const { count } = await this.prisma.bulletin.deleteMany({ where: { id, status: 'DRAFT' } })
    if (!count) throw new ConflictException('Only a draft can be deleted')
    return { removed: true }
  }

  @Post('bulletins/:id/test')
  @HttpCode(200)
  async test(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: AdminRequest) {
    requireOwner(req)
    const bulletin = await this.prisma.bulletin.findUniqueOrThrow({ where: { id } })
    return this.emails.sendSample(user.id, 'BULLETIN', this.emails.bulletinContent(bulletin))
  }

  @Post('bulletins/:id/send')
  @HttpCode(200)
  async send(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: AdminRequest) {
    requireOwner(req)
    await this.emails.startBulletin(id, user.id)
    return { sending: true }
  }

  @Post('bulletins/:id/stop')
  @HttpCode(200)
  async stop(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: AdminRequest) {
    requireOwner(req)
    const { count } = await this.prisma.bulletin.updateMany({ where: { id, status: 'SENDING' }, data: { status: 'STOPPED', finishedAt: new Date() } })
    if (!count) throw new ConflictException('This bulletin is not being sent')
    await this.prisma.nightklassAdminAudit.create({ data: { actorId: user.id, action: 'bulletin.stop', resourceType: 'bulletin', resourceId: id } })
    return { stopped: true }
  }
}

function clean({ heading, body, buttonLabel, buttonUrl, audience }: BulletinDto) {
  if (!!buttonLabel !== !!buttonUrl) throw new BadRequestException('A button needs both its words and its link')
  return { heading, body, audience, buttonLabel: buttonLabel || null, buttonUrl: buttonUrl || null }
}
function aiFailed(err: unknown): never {
  // Budget and pause messages are already written for people
  if (err && typeof err === 'object' && 'getStatus' in err) throw err
  throw new BadRequestException('The AI could not write that just now. Please try again.')
}

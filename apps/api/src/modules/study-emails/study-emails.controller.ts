import { Body, Controller, Get, HttpCode, Patch, Post, Query } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator'
import { AuthUser } from '@assessiq/types'
import { CurrentUser } from '../auth/decorators/current-user.decorator'
import { Public } from '../auth/decorators/public.decorator'
import { Choice, CHOICES, StudyEmailsService } from './study-emails.service'

class ChoicesDto {
  @IsOptional() @IsBoolean() reminders?: boolean
  @IsOptional() @IsBoolean() summaries?: boolean
  @IsOptional() @IsBoolean() news?: boolean
}
class LinkChoicesDto extends ChoicesDto {
  @IsString() @MaxLength(100) token!: string
}

const given = ({ reminders, summaries, news }: ChoicesDto) =>
  Object.fromEntries(Object.entries({ reminders, summaries, news }).filter(([, v]) => v !== undefined))

@ApiTags('emails')
@Controller('emails')
export class StudyEmailsController {
  constructor(private readonly emails: StudyEmailsService) {}

  @ApiBearerAuth()
  @Get('choices')
  choices(@CurrentUser() user: AuthUser) {
    return this.emails.choices(user)
  }

  @ApiBearerAuth()
  @Patch('choices')
  choose(@Body() dto: ChoicesDto, @CurrentUser() user: AuthUser) {
    return this.emails.choose(user, given(dto))
  }

  /** The page behind the links in every email. No sign-in. */
  @Public()
  @Post('by-link')
  @HttpCode(200)
  byLink(@Body() dto: LinkChoicesDto) {
    return this.emails.chooseByLink(dto.token, given(dto))
  }

  /** Gmail's and Yahoo's own Unsubscribe button posts here (RFC 8058). */
  @Public()
  @Post('unsubscribe')
  @HttpCode(200)
  async unsubscribe(@Query('token') token = '', @Query('stop') stop = '') {
    const choices = CHOICES.includes(stop as Choice) ? [stop as Choice] : CHOICES
    await this.emails.chooseByLink(String(token), Object.fromEntries(choices.map((c) => [c, false])))
    return { message: 'Unsubscribed' }
  }
}

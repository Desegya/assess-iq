import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common'
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger'
import { AuthUser, UserRole } from '@assessiq/types'
import { CurrentUser } from '../auth/decorators/current-user.decorator'
import { Roles } from '../auth/decorators/roles.decorator'
import { CreateBankDto, MoveQuestionsDto, RenameBankDto } from './dto/question-bank.dto'
import { QuestionBanksService } from './question-banks.service'

@ApiTags('Question banks')
@ApiBearerAuth()
@Roles(UserRole.TEACHER, UserRole.ORG_ADMIN, UserRole.SUPER_ADMIN)
@Controller('question-banks')
export class QuestionBanksController {
  constructor(private readonly banks: QuestionBanksService) {}

  @Get()
  @ApiOperation({ summary: 'List question banks, optionally for one class' })
  @ApiQuery({ name: 'courseId', required: false })
  list(@CurrentUser() user: AuthUser, @Query('courseId') courseId?: string) {
    return this.banks.list(user, courseId)
  }

  @Post()
  @ApiOperation({ summary: 'Create a question bank in a class' })
  create(@Body() dto: CreateBankDto, @CurrentUser() user: AuthUser) {
    return this.banks.create(dto, user)
  }

  @Post('move')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Move questions into a bank, or out of any bank' })
  move(@Body() dto: MoveQuestionsDto, @CurrentUser() user: AuthUser) {
    return this.banks.moveQuestions(dto, user)
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename a question bank' })
  rename(@Param('id') id: string, @Body() dto: RenameBankDto, @CurrentUser() user: AuthUser) {
    return this.banks.rename(id, dto, user)
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a question bank; its questions are kept' })
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.banks.remove(id, user)
  }
}

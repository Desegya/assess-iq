import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { AuthUser } from '@assessiq/types'
import { CurrentUser } from '../auth/decorators/current-user.decorator'
import { KwikevalAdminGuard } from './kwikeval-admin.guard'
import { KwikevalAdminService } from './kwikeval-admin.service'
import {
  KwikevalAccessDto,
  KwikevalAdminQueryDto,
  KwikevalSpendQueryDto,
  KwikevalStatusDto,
} from './kwikeval-admin.dto'

@ApiTags('KwikEval administration')
@ApiBearerAuth()
@Controller('admin/kwikeval')
@UseGuards(KwikevalAdminGuard)
export class KwikevalAdminController {
  constructor(private readonly admin: KwikevalAdminService) {}

  @Get('me') me(@CurrentUser() u: AuthUser) {
    return this.admin.me(u.id)
  }
  @Get('overview') overview() {
    return this.admin.overview()
  }
  @Get('users') users(@Query() q: KwikevalAdminQueryDto) {
    return this.admin.users(q)
  }
  @Get('users/:id') user(@Param('id') id: string) {
    return this.admin.user(id)
  }
  @Patch('users/:id/status') status(@Param('id') id: string, @Body() dto: KwikevalStatusDto, @CurrentUser() u: AuthUser) {
    return this.admin.status(id, dto, u.id)
  }
  @Patch('users/:id/admin-access') access(@Param('id') id: string, @Body() dto: KwikevalAccessDto, @CurrentUser() u: AuthUser) {
    return this.admin.access(id, dto, u.id)
  }
  @Get('access') admins() {
    return this.admin.admins()
  }
  @Get('classes') classes(@Query() q: KwikevalAdminQueryDto) {
    return this.admin.classes(q)
  }
  @Get('classes/:id') classDetail(@Param('id') id: string, @CurrentUser() u: AuthUser) {
    return this.admin.classDetail(id, u.id)
  }
  @Get('ai-spend') aiSpend(@Query() q: KwikevalSpendQueryDto) {
    return this.admin.aiSpend(q)
  }
  @Get('audit') audit(@Query() q: KwikevalAdminQueryDto) {
    return this.admin.auditLogs(q)
  }
}

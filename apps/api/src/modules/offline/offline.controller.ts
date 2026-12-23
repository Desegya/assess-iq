import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common'
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { AuthUser } from '@assessiq/types'
import { CurrentUser } from '../auth/decorators/current-user.decorator'
import { Public } from '../auth/decorators/public.decorator'
import { RuntimeSettingsService } from '../operations/runtime-settings.service'
import { OfflineCoursesService } from './offline-courses.service'
import { SyncDto } from './sync.dto'
import { SyncService } from './sync.service'

@ApiTags('Mobile app')
@ApiBearerAuth()
@Controller()
export class OfflineController {
  constructor(
    private readonly offline: OfflineCoursesService,
    private readonly syncing: SyncService,
    private readonly settings: RuntimeSettingsService,
  ) {}

  @Public()
  @Get('app/config')
  @ApiOperation({ summary: 'Oldest app builds still supported; readable before logging in' })
  async config() {
    const [android, ios] = await Promise.all([
      this.settings.get<number>('app.minimumBuildAndroid'),
      this.settings.get<number>('app.minimumBuildIos'),
    ])
    return { minimumBuild: { android, ios } }
  }

  @Get('offline/courses')
  @ApiOperation({ summary: 'Courses saved for offline study, and how many the plan allows' })
  list(@CurrentUser() user: AuthUser) {
    return this.offline.list(user)
  }

  @Put('offline/courses/:id')
  @ApiOperation({ summary: 'Save a course for offline study and get its contents' })
  save(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.offline.save(id, user)
  }

  @Get('offline/courses/:id')
  @ApiOperation({ summary: 'Current contents of a saved course, to find what changed' })
  contents(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.offline.contents(id, user)
  }

  @Delete('offline/courses/:id')
  @ApiOperation({ summary: 'Stop keeping a course offline, freeing its place' })
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.offline.remove(id, user)
  }

  @Post('offline/sync')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send study done on the phone; safe to repeat' })
  sync(@Body() dto: SyncDto, @CurrentUser() user: AuthUser) {
    return this.syncing.sync(dto, user)
  }
}

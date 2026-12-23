import { FeatureAccess } from '../entitlements/feature.interceptor'
import { AiThrottle } from '../auth/throttle'
import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common'
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger'
import { CurrentUser } from '../auth/decorators/current-user.decorator'
import { AuthUser } from '@assessiq/types'
import { LessonsService } from './lessons.service'
import { LessonAudioService } from './lesson-audio.service'
import { ResourcesService } from './resources.service'
import { RetrievalService } from './retrieval.service'
import { GenerateLessonDto, ReportLessonDto } from './dto/lesson.dto'

@ApiTags('Learning')
@ApiBearerAuth()
@Controller('learning')
export class LearningController {
  constructor(
    private readonly lessons: LessonsService,
    private readonly resources: ResourcesService,
    private readonly retrieval: RetrievalService,
    private readonly audio: LessonAudioService,
  ) {}

  @Get('lessons/:id/speech')
  @ApiOperation({ summary: 'What read-aloud says for a lesson, and whether the Nigerian voice is available' })
  speech(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.audio.overview(id, user)
  }

  @Get('lessons/:id/speech/:blockId/audio')
  @ApiOperation({ summary: 'Stored Nigerian-voice audio for one part of a lesson, or its progress' })
  speechAudio(@Param('id') id: string, @Param('blockId') blockId: string, @CurrentUser() user: AuthUser) {
    return this.audio.blockAudio(id, blockId, user, false)
  }

  @AiThrottle()
  @Post('lessons/:id/speech/:blockId/audio')
  @ApiOperation({ summary: 'Have a lesson or diagram recorded in the Nigerian voice, starting with this part' })
  makeSpeechAudio(@Param('id') id: string, @Param('blockId') blockId: string, @CurrentUser() user: AuthUser) {
    return this.audio.blockAudio(id, blockId, user, true)
  }

  @Get('topics/:topicId/lesson')
  @ApiOperation({ summary: 'Get the latest lesson for a topic, plus its version history' })
  getLesson(@Param('topicId') topicId: string, @CurrentUser() user: AuthUser) {
    return this.lessons.getCurrent(topicId, user)
  }

  @AiThrottle()

  @FeatureAccess('lessons')
  @Post('topics/:topicId/lesson/generate')
  @ApiOperation({ summary: 'Generate a new lesson version (from your material, AI, or both)' })
  generateLesson(@Param('topicId') topicId: string, @Body() dto: GenerateLessonDto, @CurrentUser() user: AuthUser) {
    return this.lessons.generate(topicId, dto, user)
  }

  @Get('lessons/:id')
  @ApiOperation({ summary: 'Get a specific lesson version' })
  getLessonVersion(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.lessons.getVersion(id, user)
  }

  @AiThrottle()
  @Post('lessons/:id/sections/:index/explain')
  @ApiOperation({ summary: 'Explain one part of a lesson with an animated diagram' })
  explain(@Param('id') id: string, @Param('index', ParseIntPipe) index: number, @CurrentUser() user: AuthUser) {
    return this.lessons.explain(id, index, user)
  }

  @Get('lessons/:id/visuals/:speechId/narration')
  @ApiOperation({ summary: 'What is said at each step of an animated diagram' })
  narration(@Param('id') id: string, @Param('speechId') speechId: string, @CurrentUser() user: AuthUser) {
    return this.audio.narration(id, speechId, user)
  }

  @Post('lessons/:id/report')
  @ApiOperation({ summary: 'Report inaccurate lesson content' })
  reportLesson(@Param('id') id: string, @Body() dto: ReportLessonDto, @CurrentUser() user: AuthUser) {
    return this.lessons.report(id, dto.reason, user)
  }

  @AiThrottle()

  @Get('topics/:topicId/resources')
  @ApiQuery({ name: 'refresh', required: false })
  @ApiOperation({ summary: 'Recommended videos and supplementary resources for a topic' })
  getResources(@Param('topicId') topicId: string, @CurrentUser() user: AuthUser, @Query('refresh') refresh?: string) {
    return this.resources.getForTopic(topicId, user, refresh === '1' || refresh === 'true')
  }

  @AiThrottle()

  @Post('documents/:id/map')
  @ApiOperation({ summary: 'Map an uploaded document onto the course outline and find topics it adds' })
  mapDocument(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.retrieval.mapDocument(id, user)
  }
}

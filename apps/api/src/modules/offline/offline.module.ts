import { Module } from '@nestjs/common'
import { CoursesModule } from '../courses/courses.module'
import { StudyModule } from '../study/study.module'
import { OfflineController } from './offline.controller'
import { OfflineCoursesService } from './offline-courses.service'
import { SyncService } from './sync.service'

@Module({
  imports: [CoursesModule, StudyModule],
  controllers: [OfflineController],
  providers: [OfflineCoursesService, SyncService],
})
export class OfflineModule {}

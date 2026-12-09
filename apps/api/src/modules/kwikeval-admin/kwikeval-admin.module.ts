import { Module } from '@nestjs/common'
import { KwikevalAdminController } from './kwikeval-admin.controller'
import { KwikevalAdminGuard } from './kwikeval-admin.guard'
import { KwikevalAdminService } from './kwikeval-admin.service'

@Module({
  controllers: [KwikevalAdminController],
  providers: [KwikevalAdminService, KwikevalAdminGuard],
})
export class KwikevalAdminModule {}

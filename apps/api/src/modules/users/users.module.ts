import { Module } from '@nestjs/common'
import { UsersController } from './users.controller'
import { UsersService } from './users.service'
import { AccountDataService } from './account-data.service'
import { AuthModule } from '../auth/auth.module'
import { StorageModule } from '../storage/storage.module'

@Module({
  imports: [StorageModule, AuthModule],
  controllers: [UsersController],
  providers: [UsersService, AccountDataService],
  exports: [UsersService],
})
export class UsersModule {}

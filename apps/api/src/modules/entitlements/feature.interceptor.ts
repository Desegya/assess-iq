import {
  applyDecorators,
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
  UseInterceptors,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { defer, lastValueFrom } from 'rxjs'
import { EntitlementsService } from './entitlements.service'
import { Feature } from './features'

export const FeatureAccess = (feature: Feature) =>
  applyDecorators(SetMetadata('feature-quota', feature), UseInterceptors(FeatureInterceptor))
@Injectable()
export class FeatureInterceptor implements NestInterceptor {
  constructor(
    private readonly entitlements: EntitlementsService,
    private readonly reflector: Reflector,
  ) {}
  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest()
    if (request.user?.organizationId !== null || request.user?.role !== 'STUDENT')
      return next.handle()
    const feature = this.reflector.get<Feature>('feature-quota', context.getHandler())
    return defer(async () => {
      const key =
        request.headers['idempotency-key'] ??
        (feature === 'mocks' ? request.body?.requestKey : undefined)
      if (key !== undefined && (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(key)))
        throw new BadRequestException('Invalid request key')
      if (feature === 'mocks' && key && (await this.entitlements.mockExists(request.user.id, key)))
        return lastValueFrom(next.handle())
      const reservation = await this.entitlements.reserve(request.user.id, feature, key)
      try {
        const result = await lastValueFrom(next.handle())
        await this.entitlements.finish(reservation.id, true)
        return result
      } catch (error) {
        await this.entitlements.finish(reservation.id, false)
        throw error
      }
    })
  }
}

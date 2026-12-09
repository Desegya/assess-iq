import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

export const KWIKEVAL_ADMIN_REQUIRED = 'KwikEval administrator access required'

/**
 * Opens the KwikEval admin console only. The grant is checked on every request,
 * so revoking it or suspending the account takes effect at once.
 */
@Injectable()
export class KwikevalAdminGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest()
    req.res?.setHeader('Cache-Control', 'no-store')
    if (!req.user?.id) throw new ForbiddenException(KWIKEVAL_ADMIN_REQUIRED)
    const grant = await this.prisma.kwikevalAdmin.findUnique({
      where: { userId: req.user.id },
      include: { user: { select: { status: true, deletedAt: true } } },
    })
    if (!grant || grant.user.status !== 'ACTIVE' || grant.user.deletedAt) {
      throw new ForbiddenException(KWIKEVAL_ADMIN_REQUIRED)
    }
    req.kwikevalAdminRole = grant.role
    return true
  }
}

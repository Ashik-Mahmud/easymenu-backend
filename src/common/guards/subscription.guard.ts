import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PATH_METADATA } from '@nestjs/common/constants';
import { Role, SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { SUBSCRIPTION_EXEMPT_KEY } from '../decorators/subscription-exempt.decorator';

@Injectable()
export class SubscriptionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const controllerPath: unknown = Reflect.getMetadata(
      PATH_METADATA,
      context.getClass(),
    );
    if (
      typeof controllerPath === 'string' &&
      ['auth', 'subscriptions'].includes(
        controllerPath.replace(/^\/+|\/+$/g, ''),
      )
    ) {
      return true;
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const isSubscriptionExempt = this.reflector.getAllAndOverride<boolean>(
      SUBSCRIPTION_EXEMPT_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic || isSubscriptionExempt) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      user?: { hotelId: string | null; role: Role };
    }>();
    const user = request.user;

    if (!user) {
      throw new UnauthorizedException();
    }
    if (user.role === Role.SUPER_ADMIN) {
      return true;
    }
    if (!user.hotelId) {
      throw new ForbiddenException('A hotel subscription is required.');
    }

    const subscription = await this.prisma.subscription.findUnique({
      where: { hotelId: user.hotelId },
      select: { status: true, endDate: true },
    });
    const isCurrent =
      subscription &&
      (subscription.status === SubscriptionStatus.ACTIVE ||
        subscription.status === SubscriptionStatus.TRIALING) &&
      subscription.endDate > new Date();

    if (!isCurrent) {
      throw new ForbiddenException(
        'Subscription expired. Please renew your plan.',
      );
    }

    return true;
  }
}

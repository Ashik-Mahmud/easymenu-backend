import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { LogAction, Role } from '@prisma/client';
import { ActivityLogInterceptor } from '../../common/interceptors/activity-log.interceptor';
import { LogActivity } from '../../common/decorators/activity-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { SubscriptionExempt } from '../../common/decorators/subscription-exempt.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtPayload } from '../auth/auth.types';
import {
  CreateSubscriptionPlanDto,
  RenewSubscriptionDto,
  UpdateSubscriptionPlanDto,
} from './dto/subscription.dto';
import { SubscriptionsService } from './subscriptions.service';

@ApiTags('Subscriptions')
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  /** List active plans for prospective and existing tenants. */
  @Public()
  @Get('plans')
  @ApiOperation({ summary: 'List active subscription plans' })
  @ApiOkResponse({ description: 'Paginated active plans.' })
  listPlans(@Query() query: PaginationDto) {
    return this.subscriptionsService.listPlans(query);
  }

  /** Create a subscription plan for platform administration. */
  @Post('plans')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.SUPER_ADMIN)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.CREATE,
    entityType: 'SubscriptionPlan',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Subscription plan ${data?.name ?? 'Unknown'} created.`;
    },
    recordId: (_req, res) => (res?.data ?? res)?.id,
  })
  @ApiOperation({ summary: 'Create a subscription plan' })
  @ApiCreatedResponse({ description: 'Subscription plan created.' })
  @ApiResponse({ status: 409, description: 'Plan name already exists.' })
  createPlan(@Body() dto: CreateSubscriptionPlanDto) {
    return this.subscriptionsService.createPlan(dto);
  }

  /** Update pricing, limits, or availability of a plan. */
  @Patch('plans/:id')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.SUPER_ADMIN)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'SubscriptionPlan',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Subscription plan ${data?.name ?? req.params.id} updated.`;
    },
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Update a subscription plan' })
  @ApiOkResponse({ description: 'Subscription plan updated.' })
  @ApiResponse({ status: 404, description: 'Plan not found.' })
  updatePlan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSubscriptionPlanDto,
  ) {
    return this.subscriptionsService.updatePlan(id, dto);
  }

  /** Return subscription status and resource usage for the current tenant. */
  @Get('current')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.OWNER, Role.MANAGER)
  @SubscriptionExempt()
  @ApiOperation({ summary: 'Get current subscription and usage' })
  @ApiOkResponse({ description: 'Current plan, remaining days, and usage.' })
  @ApiResponse({ status: 404, description: 'Subscription not found.' })
  getCurrent(@CurrentUser() user: JwtPayload) {
    return this.subscriptionsService.getCurrent(user.hotelId);
  }

  /** Renew or upgrade a tenant subscription and record its payment. */
  @Post('renew')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.SUPER_ADMIN, Role.OWNER)
  @SubscriptionExempt()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.CREATE,
    entityType: 'SaasPayment',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Subscription payment ${data?.payment?.id ?? 'created'} recorded.`;
    },
    recordId: (_req, res) => (res?.data ?? res)?.payment?.id,
  })
  @ApiOperation({ summary: 'Renew or upgrade a subscription' })
  @ApiCreatedResponse({
    description: 'Subscription renewed and payment recorded.',
  })
  @ApiResponse({ status: 400, description: 'Invalid plan or renewal details.' })
  @ApiResponse({
    status: 403,
    description: 'Tenant cannot renew another hotel.',
  })
  @ApiResponse({ status: 404, description: 'Hotel or plan not found.' })
  renew(@CurrentUser() user: JwtPayload, @Body() dto: RenewSubscriptionDto) {
    return this.subscriptionsService.renew(user, dto);
  }
}

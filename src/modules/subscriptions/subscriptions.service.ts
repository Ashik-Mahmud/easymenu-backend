import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PlanBillingCycle,
  Prisma,
  Role,
  SubscriptionStatus,
} from '@prisma/client';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { paginated } from '../../common/utils/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtPayload } from '../auth/auth.types';
import {
  CreateSubscriptionPlanDto,
  RenewSubscriptionDto,
  UpdateSubscriptionPlanDto,
} from './dto/subscription.dto';

const PLAN_SELECT = {
  id: true,
  name: true,
  description: true,
  monthlyPrice: true,
  yearlyPrice: true,
  maxTables: true,
  maxStaff: true,
  hasAnalytics: true,
  isActive: true,
  createdAt: true,
} satisfies Prisma.SubscriptionPlanSelect;

function addBillingPeriod(date: Date, cycle: PlanBillingCycle): Date {
  const result = new Date(date);
  const day = result.getDate();
  result.setDate(1);
  result.setMonth(
    result.getMonth() + (cycle === PlanBillingCycle.MONTHLY ? 1 : 12),
  );
  const lastDay = new Date(
    result.getFullYear(),
    result.getMonth() + 1,
    0,
  ).getDate();
  result.setDate(Math.min(day, lastDay));
  return result;
}

@Injectable()
export class SubscriptionsService {
  constructor(private readonly prisma: PrismaService) {}

  async listPlans(query: PaginationDto, activeOnly = true) {
    const page = query.page;
    const limit = query.limit;
    const where: Prisma.SubscriptionPlanWhereInput = {
      ...(activeOnly ? { isActive: true } : {}),
      ...(query.search
        ? { name: { contains: query.search.trim(), mode: 'insensitive' } }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.subscriptionPlan.findMany({
        where,
        select: PLAN_SELECT,
        orderBy: { monthlyPrice: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.subscriptionPlan.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  async createPlan(dto: CreateSubscriptionPlanDto) {
    return this.prisma.subscriptionPlan.create({
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        monthlyPrice: dto.monthlyPrice,
        yearlyPrice: dto.yearlyPrice,
        maxTables: dto.maxTables,
        maxStaff: dto.maxStaff,
        hasAnalytics: dto.hasAnalytics ?? false,
      },
      select: PLAN_SELECT,
    });
  }

  async updatePlan(id: string, dto: UpdateSubscriptionPlanDto) {
    const data: Prisma.SubscriptionPlanUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.description !== undefined) {
      data.description = dto.description.trim() || null;
    }
    if (dto.monthlyPrice !== undefined) data.monthlyPrice = dto.monthlyPrice;
    if (dto.yearlyPrice !== undefined) data.yearlyPrice = dto.yearlyPrice;
    if (dto.maxTables !== undefined) data.maxTables = dto.maxTables;
    if (dto.maxStaff !== undefined) data.maxStaff = dto.maxStaff;
    if (dto.hasAnalytics !== undefined) data.hasAnalytics = dto.hasAnalytics;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;

    return this.prisma.subscriptionPlan.update({
      where: { id },
      data,
      select: PLAN_SELECT,
    });
  }

  async getCurrent(hotelId: string | null) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');

    const subscription = await this.prisma.subscription.findUnique({
      where: { hotelId },
      select: {
        id: true,
        status: true,
        billingCycle: true,
        startDate: true,
        endDate: true,
        plan: {
          select: {
            id: true,
            name: true,
            maxTables: true,
            maxStaff: true,
            hasAnalytics: true,
          },
        },
      },
    });
    if (!subscription) {
      throw new NotFoundException('Subscription not found.');
    }

    const [tablesUsed, staffUsed] = await this.prisma.$transaction([
      this.prisma.table.count({ where: { hotelId, isActive: true } }),
      this.prisma.user.count({
        where: {
          hotelId,
          deletedAt: null,
          isActive: true,
          role: { in: [Role.MANAGER, Role.CHEF, Role.WAITER] },
        },
      }),
    ]);
    const remainingDays = Math.max(
      0,
      Math.ceil((subscription.endDate.getTime() - Date.now()) / 86_400_000),
    );

    return {
      ...subscription,
      remainingDays,
      usage: {
        tablesUsed,
        maxTables: subscription.plan.maxTables,
        staffUsed,
        maxStaff: subscription.plan.maxStaff,
      },
    };
  }

  async renew(user: JwtPayload, dto: RenewSubscriptionDto) {
    const hotelId = user.role === Role.SUPER_ADMIN ? dto.hotelId : user.hotelId;
    if (!hotelId) {
      throw new BadRequestException(
        'A hotelId is required for platform administrator renewals.',
      );
    }
    if (user.role !== Role.SUPER_ADMIN && dto.hotelId) {
      throw new ForbiddenException('Tenant users cannot choose a hotelId.');
    }

    const plan = await this.prisma.subscriptionPlan.findFirst({
      where: { id: dto.planId, isActive: true },
      select: {
        id: true,
        monthlyPrice: true,
        yearlyPrice: true,
      },
    });
    if (!plan) throw new NotFoundException('Subscription plan not found.');

    const amount =
      dto.billingCycle === PlanBillingCycle.MONTHLY
        ? plan.monthlyPrice
        : plan.yearlyPrice;
    if (!Number.isFinite(amount) || amount < 0) {
      throw new BadRequestException('The selected plan has an invalid price.');
    }

    return this.prisma.$transaction(async (transaction) => {
      const current = await transaction.subscription.findUnique({
        where: { hotelId },
        select: { id: true, status: true, startDate: true, endDate: true },
      });
      const now = new Date();
      const canExtend =
        current &&
        (current.status === SubscriptionStatus.ACTIVE ||
          current.status === SubscriptionStatus.TRIALING) &&
        current.endDate > now;
      const startDate = canExtend ? current.endDate : now;
      const endDate = addBillingPeriod(startDate, dto.billingCycle);

      const subscription = current
        ? await transaction.subscription.update({
            where: { hotelId },
            data: {
              planId: plan.id,
              billingCycle: dto.billingCycle,
              status: SubscriptionStatus.ACTIVE,
              startDate: canExtend ? current.startDate : now,
              endDate,
            },
            select: {
              id: true,
              hotelId: true,
              status: true,
              billingCycle: true,
              startDate: true,
              endDate: true,
              plan: { select: { id: true, name: true } },
            },
          })
        : await transaction.subscription.create({
            data: {
              hotelId,
              planId: plan.id,
              billingCycle: dto.billingCycle,
              status: SubscriptionStatus.ACTIVE,
              startDate: now,
              endDate,
            },
            select: {
              id: true,
              hotelId: true,
              status: true,
              billingCycle: true,
              startDate: true,
              endDate: true,
              plan: { select: { id: true, name: true } },
            },
          });

      const payment = await transaction.saasPayment.create({
        data: {
          subscriptionId: subscription.id,
          amount,
          paymentMethod: dto.paymentMethod.trim(),
          transactionId: dto.transactionId?.trim() || null,
        },
        select: {
          id: true,
          amount: true,
          paymentMethod: true,
          transactionId: true,
          paidAt: true,
        },
      });
      return { subscription, payment };
    });
  }
}

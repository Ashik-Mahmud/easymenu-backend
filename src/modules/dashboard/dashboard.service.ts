import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  OrderStatus,
  PaymentStatus,
  PlanBillingCycle,
  SubscriptionStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtPayload } from '../auth/auth.types';
import { RevenueTrendQueryDto } from './dto/revenue-trend-query.dto';

const ACTIVE_ORDER_STATUSES = [
  OrderStatus.PENDING,
  OrderStatus.CONFIRMED,
  OrderStatus.PREPARING,
  OrderStatus.SERVED,
];

const SUBSCRIPTION_STATUSES = Object.values(SubscriptionStatus);

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(user: JwtPayload, query: RevenueTrendQueryDto) {
    const hotelId = user.hotelId;
    if (!hotelId) {
      throw new ForbiddenException('A hotel account is required.');
    }

    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setUTCHours(0, 0, 0, 0);
    const tomorrowStart = new Date(todayStart);
    tomorrowStart.setUTCDate(tomorrowStart.getUTCDate() + 1);
    const topItemsStart = new Date(todayStart);
    topItemsStart.setUTCDate(topItemsStart.getUTCDate() - 29);
    const days = query.days ?? 7;
    const trendStart = new Date(todayStart);
    trendStart.setUTCDate(trendStart.getUTCDate() - (days - 1));

    const hotel = await this.prisma.hotel.findFirst({
      where: { id: hotelId, deletedAt: null },
      select: { id: true },
    });
    if (!hotel) throw new NotFoundException('Hotel not found.');

    const [
      todaySales,
      todayOrdersCount,
      activeOrdersCount,
      totalTables,
      occupiedTables,
      topSellingGroups,
      revenueRows,
    ] = await Promise.all([
      this.prisma.order.aggregate({
        where: {
          hotelId,
          paymentStatus: PaymentStatus.PAID,
          createdAt: { gte: todayStart, lt: tomorrowStart },
        },
        _sum: { grandTotal: true },
      }),
      this.prisma.order.count({
        where: { hotelId, createdAt: { gte: todayStart, lt: tomorrowStart } },
      }),
      this.prisma.order.count({
        where: { hotelId, status: { in: ACTIVE_ORDER_STATUSES } },
      }),
      this.prisma.table.count({ where: { hotelId, isActive: true } }),
      this.prisma.table.count({
        where: { hotelId, isActive: true, isOccupied: true },
      }),
      this.prisma.orderItem.groupBy({
        by: ['menuItemId'],
        where: {
          order: {
            is: {
              hotelId,
              status: { not: OrderStatus.CANCELLED },
              createdAt: { gte: topItemsStart, lt: tomorrowStart },
            },
          },
          menuItem: { is: { hotelId, deletedAt: null } },
        },
        _sum: { quantity: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 5,
      }),
      this.prisma.$queryRaw<{ day: string; sales: number }[]>`
        SELECT
          to_char(date_trunc('day', "createdAt" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
          COALESCE(SUM("grandTotal"), 0)::double precision AS sales
        FROM "Order"
        WHERE "hotelId" = ${hotelId}::uuid
          AND "paymentStatus" = 'PAID'::"PaymentStatus"
          AND "createdAt" >= ${trendStart}
          AND "createdAt" < ${tomorrowStart}
        GROUP BY 1
        ORDER BY 1
      `,
    ]);

    const menuItems = topSellingGroups.length
      ? await this.prisma.menuItem.findMany({
          where: {
            id: { in: topSellingGroups.map((item) => item.menuItemId) },
            hotelId,
            deletedAt: null,
          },
          select: { id: true, name: true },
        })
      : [];
    const menuItemById = new Map(menuItems.map((item) => [item.id, item]));
    const salesByDay = new Map(
      revenueRows.map((row) => [row.day, Number(row.sales)]),
    );
    const revenueTrend = Array.from({ length: days }, (_, index) => {
      const date = new Date(trendStart);
      date.setUTCDate(date.getUTCDate() + index);
      const day = date.toISOString().slice(0, 10);
      return { date: day, sales: salesByDay.get(day) ?? 0 };
    });

    return {
      todaySales: todaySales._sum.grandTotal ?? 0,
      todayOrdersCount,
      activeOrdersCount,
      tablesSummary: {
        total: totalTables,
        occupied: occupiedTables,
        available: totalTables - occupiedTables,
      },
      topSellingItems: topSellingGroups.flatMap((group) => {
        const menuItem = menuItemById.get(group.menuItemId);
        return menuItem
          ? [
              {
                menuItemId: menuItem.id,
                name: menuItem.name,
                quantitySold: group._sum.quantity ?? 0,
              },
            ]
          : [];
      }),
      revenueTrend,
    };
  }

  async superAdmin() {
    const now = new Date();
    const threeDaysFromNow = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    const [
      totalHotels,
      activeHotels,
      statusGroups,
      activeSubscriptions,
      expiringTrials,
    ] = await Promise.all([
      this.prisma.hotel.count({ where: { deletedAt: null } }),
      this.prisma.hotel.count({
        where: { isActive: true, deletedAt: null },
      }),
      this.prisma.subscription.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.subscription.findMany({
        where: { status: SubscriptionStatus.ACTIVE, endDate: { gt: now } },
        select: {
          billingCycle: true,
          plan: { select: { monthlyPrice: true, yearlyPrice: true } },
        },
      }),
      this.prisma.subscription.findMany({
        where: {
          status: SubscriptionStatus.TRIALING,
          endDate: { gte: now, lte: threeDaysFromNow },
          hotel: { is: { deletedAt: null } },
        },
        select: {
          endDate: true,
          hotel: { select: { id: true, name: true } },
        },
        orderBy: { endDate: 'asc' },
      }),
    ]);

    const subscriptionsByStatus = Object.fromEntries(
      SUBSCRIPTION_STATUSES.map((status) => [
        status,
        statusGroups.find((group) => group.status === status)?._count._all ?? 0,
      ]),
    ) as Record<SubscriptionStatus, number>;
    const estimatedMRR = activeSubscriptions.reduce(
      (total, subscription) =>
        total +
        (subscription.billingCycle === PlanBillingCycle.YEARLY
          ? subscription.plan.yearlyPrice / 12
          : subscription.plan.monthlyPrice),
      0,
    );

    return {
      totalHotels,
      activeHotels,
      subscriptionsByStatus,
      estimatedMRR: Math.round((estimatedMRR + Number.EPSILON) * 100) / 100,
      expiringTrials,
    };
  }
}

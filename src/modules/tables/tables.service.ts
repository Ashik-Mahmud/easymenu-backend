import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { OrderStatus, Prisma, SubscriptionStatus } from '@prisma/client';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { paginated } from '../../common/utils/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateTableDto, UpdateTableDto } from './dto/table.dto';

const TABLE_SELECT = {
  id: true,
  name: true,
  capacity: true,
  qrToken: true,
  isOccupied: true,
  isActive: true,
  createdAt: true,
  _count: {
    select: {
      orders: {
        where: {
          status: {
            in: [
              OrderStatus.PENDING,
              OrderStatus.CONFIRMED,
              OrderStatus.PREPARING,
              OrderStatus.SERVED,
            ],
          },
        },
      },
    },
  },
} satisfies Prisma.TableSelect;

@Injectable()
export class TablesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(hotelId: string | null, dto: CreateTableDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');

    return this.prisma.$transaction(async (transaction) => {
      const hotels = await transaction.$queryRaw<{ id: string }[]>`
        SELECT "id"
        FROM "Hotel"
        WHERE "id" = ${hotelId}::uuid
          AND "isActive" = true
          AND "deletedAt" IS NULL
        FOR UPDATE
      `;
      if (!hotels.length) {
        throw new ForbiddenException('An active hotel is required.');
      }

      const subscription = await transaction.subscription.findUnique({
        where: { hotelId },
        select: {
          status: true,
          endDate: true,
          plan: { select: { maxTables: true } },
        },
      });
      if (
        !subscription ||
        (subscription.status !== SubscriptionStatus.ACTIVE &&
          subscription.status !== SubscriptionStatus.TRIALING) ||
        subscription.endDate <= new Date()
      ) {
        throw new ForbiddenException('An active subscription is required.');
      }

      const currentCount = await transaction.table.count({
        where: { hotelId, isActive: true },
      });
      if (currentCount >= subscription.plan.maxTables) {
        throw new ForbiddenException('Your plan table limit has been reached.');
      }

      return transaction.table.create({
        data: {
          hotelId,
          name: dto.name.trim(),
          capacity: dto.capacity ?? 4,
          qrToken: randomUUID(),
        },
        select: TABLE_SELECT,
      });
    });
  }

  async list(hotelId: string | null, query: PaginationDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');

    const page = query.page;
    const limit = query.limit;
    const where: Prisma.TableWhereInput = {
      hotelId,
      isActive: true,
      ...(query.search
        ? { name: { contains: query.search.trim(), mode: 'insensitive' } }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.table.findMany({
        where,
        select: TABLE_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.table.count({ where }),
    ]);

    return paginated(
      items.map((table) => ({
        ...table,
        activeOrderCount: table._count.orders,
        occupancyStatus: table.isOccupied ? 'OCCUPIED' : 'AVAILABLE',
      })),
      total,
      page,
      limit,
    );
  }

  async update(hotelId: string | null, id: string, dto: UpdateTableDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const data: Prisma.TableUpdateManyMutationInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.capacity !== undefined) data.capacity = dto.capacity;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;

    const result = await this.prisma.table.updateMany({
      where: { id, hotelId },
      data,
    });
    if (!result.count) throw new NotFoundException('Table not found.');
    return this.findTenantTable(hotelId, id);
  }

  async regenerateQr(hotelId: string | null, id: string) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const result = await this.prisma.table.updateMany({
      where: { id, hotelId },
      data: { qrToken: randomUUID() },
    });
    if (!result.count) throw new NotFoundException('Table not found.');
    return this.findTenantTable(hotelId, id);
  }

  async remove(hotelId: string | null, id: string) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const result = await this.prisma.table.updateMany({
      where: { id, hotelId },
      data: { isActive: false },
    });
    if (!result.count) throw new NotFoundException('Table not found.');
    return { id, isActive: false };
  }

  private findTenantTable(hotelId: string, id: string) {
    return this.prisma.table.findFirstOrThrow({
      where: { id, hotelId },
      select: TABLE_SELECT,
    });
  }
}

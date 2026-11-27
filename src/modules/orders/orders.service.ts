import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, PaymentStatus, Prisma } from '@prisma/client';
import { paginated } from '../../common/utils/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import {
  OrderQueryDto,
  PayOrderDto,
  ServiceRequestQueryDto,
} from './dto/order.dto';

const ORDER_DETAILS = {
  id: true,
  invoiceNumber: true,
  status: true,
  paymentStatus: true,
  paymentMethod: true,
  subTotal: true,
  vatAmount: true,
  discount: true,
  grandTotal: true,
  customerNote: true,
  createdAt: true,
  updatedAt: true,
  table: { select: { id: true, name: true } },
  items: {
    select: {
      id: true,
      quantity: true,
      unitPrice: true,
      totalPrice: true,
      menuItem: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.OrderSelect;

const STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.PENDING]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  [OrderStatus.CONFIRMED]: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
  [OrderStatus.PREPARING]: [OrderStatus.SERVED, OrderStatus.CANCELLED],
  [OrderStatus.SERVED]: [OrderStatus.COMPLETED, OrderStatus.CANCELLED],
  [OrderStatus.COMPLETED]: [],
  [OrderStatus.CANCELLED]: [],
};

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(hotelId: string | null, query: OrderQueryDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const page = query.page;
    const limit = query.limit;
    const where: Prisma.OrderWhereInput = {
      hotelId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
      ...(query.tableId ? { tableId: query.tableId } : {}),
      ...(query.search
        ? {
            invoiceNumber: {
              contains: query.search.trim(),
              mode: 'insensitive',
            },
          }
        : {}),
      ...dateFilter(query.startDate, query.endDate),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        select: ORDER_DETAILS,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.order.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  async getOne(hotelId: string | null, id: string) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const order = await this.prisma.order.findFirst({
      where: { id, hotelId },
      select: ORDER_DETAILS,
    });
    if (!order) throw new NotFoundException('Order not found.');
    return order;
  }

  async updateStatus(hotelId: string | null, id: string, status: OrderStatus) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    return this.prisma.$transaction(async (transaction) => {
      const current = await transaction.order.findFirst({
        where: { id, hotelId },
        select: { id: true, status: true, tableId: true },
      });
      if (!current) throw new NotFoundException('Order not found.');
      if (!STATUS_TRANSITIONS[current.status].includes(status)) {
        throw new BadRequestException(
          `Order cannot transition from ${current.status} to ${status}.`,
        );
      }

      const updated = await transaction.order.update({
        where: { id },
        data: { status },
        select: ORDER_DETAILS,
      });
      if (status === OrderStatus.CANCELLED) {
        await this.releaseTableWhenSettled(
          transaction,
          hotelId,
          current.tableId,
        );
      }
      return updated;
    });
  }

  async pay(hotelId: string | null, id: string, dto: PayOrderDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    return this.prisma.$transaction(async (transaction) => {
      const order = await transaction.order.findFirst({
        where: { id, hotelId },
        select: {
          id: true,
          tableId: true,
          paymentStatus: true,
          subTotal: true,
          vatAmount: true,
          discount: true,
        },
      });
      if (!order) throw new NotFoundException('Order not found.');
      if (order.paymentStatus === PaymentStatus.PAID) {
        throw new BadRequestException('This order has already been paid.');
      }

      const discount = dto.discount ?? order.discount;
      const payable = order.subTotal + order.vatAmount - discount;
      if (discount < 0 || payable < 0) {
        throw new BadRequestException(
          'Discount cannot exceed the order subtotal and VAT.',
        );
      }
      const updated = await transaction.order.update({
        where: { id },
        data: {
          discount,
          grandTotal: roundMoney(payable),
          paymentStatus: PaymentStatus.PAID,
          paymentMethod: dto.paymentMethod.trim(),
        },
        select: ORDER_DETAILS,
      });

      await this.releaseTableWhenSettled(
        transaction,
        hotelId,
        order.tableId,
        id,
      );
      return updated;
    });
  }

  async listServiceRequests(
    hotelId: string | null,
    query: ServiceRequestQueryDto,
  ) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const page = query.page;
    const limit = query.limit;
    const where: Prisma.ServiceRequestWhereInput = {
      hotelId,
      ...(query.type ? { type: query.type } : {}),
      ...(query.isResolved !== undefined
        ? { isResolved: query.isResolved }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.serviceRequest.findMany({
        where,
        select: {
          id: true,
          type: true,
          isResolved: true,
          createdAt: true,
          table: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.serviceRequest.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  async resolveServiceRequest(hotelId: string | null, id: string) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const result = await this.prisma.serviceRequest.updateMany({
      where: { id, hotelId },
      data: { isResolved: true },
    });
    if (!result.count) {
      throw new NotFoundException('Service request not found.');
    }
    return this.prisma.serviceRequest.findFirstOrThrow({
      where: { id, hotelId },
      select: {
        id: true,
        type: true,
        isResolved: true,
        createdAt: true,
        table: { select: { id: true, name: true } },
      },
    });
  }

  private async releaseTableWhenSettled(
    transaction: Prisma.TransactionClient,
    hotelId: string,
    tableId: string,
    excludeOrderId?: string,
  ) {
    const unpaidOrders = await transaction.order.count({
      where: {
        hotelId,
        tableId,
        paymentStatus: PaymentStatus.UNPAID,
        status: { not: OrderStatus.CANCELLED },
        ...(excludeOrderId ? { id: { not: excludeOrderId } } : {}),
      },
    });
    if (!unpaidOrders) {
      await transaction.table.updateMany({
        where: { id: tableId, hotelId },
        data: { isOccupied: false },
      });
    }
  }
}

function dateFilter(startDate?: string, endDate?: string) {
  if (!startDate && !endDate) return {};
  const gte = startDate ? new Date(startDate) : undefined;
  const lte = endDate ? new Date(endDate) : undefined;
  if (gte && lte && gte > lte) {
    throw new BadRequestException('startDate must be before endDate.');
  }
  return {
    createdAt: {
      ...(gte ? { gte } : {}),
      ...(lte ? { lte } : {}),
    },
  };
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

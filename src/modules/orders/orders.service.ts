import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { OrderStatus, OrderType, PaymentStatus, Prisma } from '@prisma/client';
import { paginated } from '../../common/utils/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import {
    AddOrderItemsDto,
    CreateOrderDto,
    OrderItemInputDto,
    OrderQueryDto,
    PayOrderDto,
    ServiceRequestQueryDto,
} from './dto/order.dto';
import { nextInvoiceNumber } from './order-invoice';

const ORDER_DETAILS = {
  id: true,
  invoiceNumber: true,
  orderType: true,
  customerName: true,
  customerPhone: true,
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
  table: { select: { id: true, name: true,  } },
  items: {
    select: {
      id: true,
      quantity: true,
      unitPrice: true,
      totalPrice: true,
      menuItem: { select: { id: true, name: true,  } },
      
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
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtimeGateway: RealtimeGateway,
  ) { }

  async create(hotelId: string | null, dto: CreateOrderDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');

    const tableId = dto.tableId?.trim() || null;
    if (dto.orderType === OrderType.DINE_IN && !tableId) {
      throw new BadRequestException('A table is required for dine-in orders.');
    }
    if (dto.orderType === OrderType.TAKEAWAY && tableId) {
      throw new BadRequestException('Takeaway orders cannot have a table.');
    }
    const quantities = aggregateItemQuantities(dto.items);

    const order = await this.prisma.$transaction(async (transaction) => {
      const hotel = await transaction.hotel.findFirst({
        where: { id: hotelId, isActive: true, deletedAt: null },
        select: { vatPercentage: true },
      });
      if (!hotel) throw new NotFoundException('Hotel not found.');

      const table = tableId
        ? await transaction.table.findFirst({
          where: { id: tableId, hotelId, isActive: true },
          select: { id: true },
        })
        : null;
      if (dto.orderType === OrderType.DINE_IN && !table) {
        throw new NotFoundException('Active hotel table not found.');
      }

      const menuItems = await findAvailableMenuItems(
        transaction,
        hotelId,
        quantities,
      );
      const orderItems = Array.from(quantities.entries()).map(
        ([menuItemId, quantity]) => {
          const menuItem = menuItems.get(menuItemId);
          if (!menuItem) {
            throw new BadRequestException(
              'One or more items are unavailable or do not belong to this hotel.',
            );
          }
          return {
            menuItemId,
            quantity,
            unitPrice: menuItem.price,
            totalPrice: roundMoney(menuItem.price * quantity),
          };
        },
      );
      const subTotal = roundMoney(
        orderItems.reduce((sum, item) => sum + item.totalPrice, 0),
      );
      const vatAmount = roundMoney((subTotal * hotel.vatPercentage) / 100);
      const invoiceNumber = await nextInvoiceNumber(
        transaction,
        hotelId,
        new Date(),
      );
      const created = await transaction.order.create({
        data: {
          hotelId,
          tableId: table?.id ?? null,
          orderType: dto.orderType,
          customerName: dto.customerName?.trim() || null,
          customerPhone: dto.customerPhone?.trim() || null,
          customerNote: dto.customerNote?.trim() || null,
          invoiceNumber,
          subTotal,
          vatAmount,
          grandTotal: roundMoney(subTotal + vatAmount),
          items: { create: orderItems },
        },
        select: ORDER_DETAILS,
      });
      if (table) {
        const result = await transaction.table.updateMany({
          where: { id: table.id, hotelId, isActive: true },
          data: { isOccupied: true, isOpenForOrdering: true },
        });
        if (!result.count) {
          throw new NotFoundException('Active hotel table not found.');
        }
      }
      return created;
    });

    this.realtimeGateway.emitNewOrder(hotelId, order);
    return order;
  }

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

  async addItems(hotelId: string | null, id: string, dto: AddOrderItemsDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const quantities = aggregateItemQuantities(dto.items);

    const updated = await this.prisma.$transaction(async (transaction) => {
      const lockedOrder = await transaction.$queryRaw<{ id: string }[]>`
        SELECT "id"
        FROM "Order"
        WHERE "id" = ${id}::uuid AND "hotelId" = ${hotelId}::uuid
        FOR UPDATE
      `;
      if (!lockedOrder.length) throw new NotFoundException('Order not found.');

      const order = await transaction.order.findFirst({
        where: { id, hotelId },
        select: {
          id: true,
          status: true,
          paymentStatus: true,
          discount: true,
          hotel: { select: { vatPercentage: true } },
        },
      });
      if (!order) throw new NotFoundException('Order not found.');
      if (
        order.status === OrderStatus.COMPLETED ||
        order.status === OrderStatus.CANCELLED ||
        order.paymentStatus === PaymentStatus.PAID
      ) {
        throw new BadRequestException(
          'Items cannot be added to a completed, cancelled, or paid order.',
        );
      }

      const menuItems = await findAvailableMenuItems(
        transaction,
        hotelId,
        quantities,
      );
      const existingItems = await transaction.orderItem.findMany({
        where: { orderId: id, menuItemId: { in: [...quantities.keys()] } },
        select: { id: true, menuItemId: true, quantity: true, unitPrice: true },
      });

      for (const [menuItemId, quantity] of quantities) {
        const menuItem = menuItems.get(menuItemId);
        if (!menuItem) {
          throw new BadRequestException(
            'One or more items are unavailable or do not belong to this hotel.',
          );
        }
        const matchingLine = existingItems.find(
          (item) =>
            item.menuItemId === menuItemId && item.unitPrice === menuItem.price,
        );
        if (matchingLine) {
          const newQuantity = matchingLine.quantity + quantity;
          await transaction.orderItem.update({
            where: { id: matchingLine.id },
            data: {
              quantity: newQuantity,
              totalPrice: roundMoney(menuItem.price * newQuantity),
            },
          });
        } else {
          await transaction.orderItem.create({
            data: {
              orderId: id,
              menuItemId,
              quantity,
              unitPrice: menuItem.price,
              totalPrice: roundMoney(menuItem.price * quantity),
            },
          });
        }
      }

      const lineItems = await transaction.orderItem.findMany({
        where: { orderId: id },
        select: { totalPrice: true },
      });
      const subTotal = roundMoney(
        lineItems.reduce((sum, item) => sum + item.totalPrice, 0),
      );
      const vatAmount = roundMoney(
        (subTotal * order.hotel.vatPercentage) / 100,
      );
      const discount = Math.min(
        order.discount,
        roundMoney(subTotal + vatAmount),
      );
      return transaction.order.update({
        where: { id },
        data: {
          subTotal,
          vatAmount,
          discount,
          grandTotal: Math.max(0, roundMoney(subTotal + vatAmount - discount)),
        },
        select: ORDER_DETAILS,
      });
    });

    this.realtimeGateway.emitOrderUpdated(hotelId, updated);
    return updated;
  }

  async updateStatus(hotelId: string | null, id: string, status: OrderStatus) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const updated = await this.prisma.$transaction(async (transaction) => {
      const current = await transaction.order.findFirst({
        where: { id, hotelId },
        select: { id: true, status: true, paymentStatus: true, tableId: true },
      });
      if (!current) throw new NotFoundException('Order not found.');
      if (!STATUS_TRANSITIONS[current.status].includes(status)) {
        throw new BadRequestException(
          `Order cannot transition from ${current.status} to ${status}.`,
        );
      }

      if (
        status === OrderStatus.COMPLETED &&
        current.paymentStatus !== PaymentStatus.PAID
      ) {
        throw new BadRequestException(
          'Unpaid order cannot be marked as completed. Please settle payment first.',
        );
      }

      if (
        status === OrderStatus.CANCELLED &&
        current.paymentStatus === PaymentStatus.PAID
      ) {
        throw new BadRequestException('A paid order cannot be cancelled.');
      }

      const nextStatus =
        status === OrderStatus.SERVED &&
          current.paymentStatus === PaymentStatus.PAID
          ? OrderStatus.COMPLETED
          : status;

      const updated = await transaction.order.update({
        where: { id },
        data: { status: nextStatus },
        select: ORDER_DETAILS,
      });
      if (
        nextStatus === OrderStatus.CANCELLED ||
        nextStatus === OrderStatus.COMPLETED
      ) {
        await this.releaseTableWhenSettled(
          transaction,
          hotelId,
          current.tableId,
        );
      }
      return updated;
    });
    this.realtimeGateway.emitOrderUpdated(hotelId, updated);
    return updated;
  }

  async pay(hotelId: string | null, id: string, dto: PayOrderDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const updated = await this.prisma.$transaction(async (transaction) => {
      const lockedOrder = await transaction.$queryRaw<{ id: string }[]>`
        SELECT "id"
        FROM "Order"
        WHERE "id" = ${id}::uuid
          AND "hotelId" = ${hotelId}::uuid
        FOR UPDATE
      `;
      if (!lockedOrder.length) throw new NotFoundException('Order not found.');

      const order = await transaction.order.findFirst({
        where: { id, hotelId },
        select: {
          id: true,
          tableId: true,
          paymentStatus: true,
          subTotal: true,
          vatAmount: true,
          discount: true,
          status: true,
        },
      });
      if (!order) throw new NotFoundException('Order not found.');
      if (order.status === OrderStatus.CANCELLED) {
        throw new BadRequestException('Cannot pay for a cancelled order.');
      }
      if (order.paymentStatus === PaymentStatus.PAID) {
        throw new BadRequestException('This order has already been paid.');
      }
      if (order.tableId) {
        await transaction.$queryRaw<{ id: string }[]>`
          SELECT "id"
          FROM "Table"
          WHERE "id" = ${order.tableId}::uuid
            AND "hotelId" = ${hotelId}::uuid
          FOR UPDATE
        `;
      }

      const discount = dto.discount ?? order.discount;
      const payable = order.subTotal + order.vatAmount - discount;
      if (discount < 0 || payable < 0) {
        throw new BadRequestException(
          'Discount cannot exceed the order subtotal and VAT.',
        );
      }
      const shouldCompleteNow = order.status === OrderStatus.SERVED;
      const updated = await transaction.order.update({
        where: { id },
        data: {
          discount,
          grandTotal: roundMoney(payable),
          paymentStatus: PaymentStatus.PAID,
          paymentMethod: dto.paymentMethod.trim(),
          ...(shouldCompleteNow ? { status: OrderStatus.COMPLETED } : {}),
        },
        select: ORDER_DETAILS,
      });

      if (shouldCompleteNow) {
        await this.releaseTableWhenSettled(
          transaction,
          hotelId,
          order.tableId,
          id,
          true,
        );
      }
      return updated;
    });
    this.realtimeGateway.emitOrderUpdated(hotelId, updated);
    return updated;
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
    const request = await this.prisma.serviceRequest.findFirstOrThrow({
      where: { id, hotelId },
      select: {
        id: true,
        type: true,
        isResolved: true,
        createdAt: true,
        table: { select: { id: true, name: true } },
      },
    });
    this.realtimeGateway.emitServiceRequestResolved(hotelId, request);
    return request;
  }

  private async releaseTableWhenSettled(
    transaction: Prisma.TransactionClient,
    hotelId: string,
    tableId: string | null,
    excludeOrderId?: string,
    closeOrdering = false,
  ) {
    if (!tableId) return;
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
        data: {
          isOccupied: false,
          ...(closeOrdering ? { isOpenForOrdering: false } : {}),
        },
      });
    }
  }
}

async function findAvailableMenuItems(
  transaction: Prisma.TransactionClient,
  hotelId: string,
  quantities: Map<string, number>,
) {
  const rows = await transaction.menuItem.findMany({
    where: {
      id: { in: [...quantities.keys()] },
      hotelId,
      deletedAt: null,
      isAvailable: true,
      category: { is: { hotelId, isActive: true } },
    },
    select: { id: true, price: true },
  });
  return new Map(rows.map((item) => [item.id, item]));
}

function aggregateItemQuantities(items: OrderItemInputDto[]) {
  const quantities = new Map<string, number>();
  for (const item of items) {
    const quantity = (quantities.get(item.menuItemId) ?? 0) + item.quantity;
    if (quantity > 100) {
      throw new BadRequestException(
        'The combined quantity for a menu item cannot exceed 100.',
      );
    }
    quantities.set(item.menuItemId, quantity);
  }
  return quantities;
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

import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    HttpException,
    HttpStatus,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import {
    OrderStatus,
    OrderType,
    PaymentStatus,
    Prisma,
    SubscriptionStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { nextInvoiceNumber } from '../orders/order-invoice';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import {
    CreatePublicOrderDto,
    CreateServiceRequestDto,
} from './dto/public-menu.dto';

const TABLE_WITH_HOTEL = {
  id: true,
  hotelId: true,
  name: true,
  isActive: true,
  isOpenForOrdering: true,
  hotel: {
    select: {
      id: true,
      name: true,
      slogan: true,
      logoUrl: true,
      phone: true,
      address: true,
      currency: true,
      vatPercentage: true,
      isActive: true,
      requireTableUnlock: true,
      deletedAt: true,
      subscription: {
        select: { status: true, endDate: true },
      },
    },
  },
} satisfies Prisma.TableSelect;

@Injectable()
export class PublicMenuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtimeGateway: RealtimeGateway,
  ) { }

  async getMenu(qrToken: string) {
    const table = await this.prisma.table.findFirst({
      where: {
        qrToken,
        isActive: true,
        hotel: {
          is: {
            isActive: true,
            deletedAt: null,
            subscription: {
              is: {
                status: {
                  in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING],
                },
                endDate: { gt: new Date() },
              },
            },
          },
        },
      },
      select: TABLE_WITH_HOTEL,
    });
    if (!table) {
      throw new NotFoundException(
        'This QR menu is unavailable. Please contact the restaurant.',
      );
    }

    const categories = await this.prisma.category.findMany({
      where: { hotelId: table.hotelId, isActive: true },
      select: {
        id: true,
        name: true,
        sortOrder: true,
        items: {
          where: {
            hotelId: table.hotelId,
            deletedAt: null,
            isAvailable: true,
          },
          select: {
            id: true,
            name: true,
            description: true,
            price: true,
            imageUrl: true,
            preparationTime: true,
            isAvailable: true,
            deletedAt: true,
          },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    const hotel = {
      id: table.hotel.id,
      name: table.hotel.name,
      slogan: table.hotel.slogan,
      logoUrl: table.hotel.logoUrl,
      phone: table.hotel.phone,
      address: table.hotel.address,
      currency: table.hotel.currency,
      vatPercentage: table.hotel.vatPercentage,
      isActive: table.hotel.isActive,
      requireTableUnlock: table.hotel.requireTableUnlock,
    };
    return {
      hotel,
      table: { id: table.id, name: table.name },
      canOrder: !table.hotel.requireTableUnlock || table.isOpenForOrdering,
      categories,
    };
  }

  async createOrder(qrToken: string, dto: CreatePublicOrderDto) {
    const totalQuantity = dto.items.reduce(
      (total, item) => total + item.quantity,
      0,
    );
    if (totalQuantity > 50) {
      throw new BadRequestException(
        'Order quantity exceeds the limit for self-ordering. Please contact a waiter for large group orders.',
      );
    }
    const uniqueMenuItemIds = new Set(dto.items.map((item) => item.menuItemId));
    if (uniqueMenuItemIds.size !== dto.items.length) {
      throw new BadRequestException('Each menu item may only appear once.');
    }

    const order = await this.prisma.$transaction(async (transaction) => {
      const lockedTable = await transaction.$queryRaw<{ id: string }[]>`
        SELECT "id"
        FROM "Table"
        WHERE "qrToken" = ${qrToken}
          AND "isActive" = true
        FOR UPDATE
      `;
      if (!lockedTable.length) {
        throw new NotFoundException('The table QR code is unavailable.');
      }

      const table = await transaction.table.findFirst({
        where: {
          qrToken,
          isActive: true,
          hotel: {
            is: {
              isActive: true,
              deletedAt: null,
              subscription: {
                is: {
                  status: {
                    in: [
                      SubscriptionStatus.ACTIVE,
                      SubscriptionStatus.TRIALING,
                    ],
                  },
                  endDate: { gt: new Date() },
                },
              },
            },
          },
        },
        select: TABLE_WITH_HOTEL,
      });
      if (!table) {
        throw new NotFoundException('The table QR code is unavailable.');
      }
      this.assertTableOpenForOrdering(table);

      const pendingOrders = await transaction.order.count({
        where: {
          hotelId: table.hotelId,
          tableId: table.id,
          status: OrderStatus.PENDING,
        },
      });
      if (pendingOrders >= 2) {
        throw new BadRequestException(
          'You already have pending orders being reviewed. Please wait for staff confirmation.',
        );
      }

      const menuItems = await transaction.menuItem.findMany({
        where: {
          id: { in: [...uniqueMenuItemIds] },
          hotelId: table.hotelId,
          deletedAt: null,
          isAvailable: true,
          category: { is: { hotelId: table.hotelId, isActive: true } },
        },
        select: { id: true, name: true, price: true },
      });
      if (menuItems.length !== uniqueMenuItemIds.size) {
        throw new BadRequestException(
          'One or more items are unavailable or do not belong to this hotel.',
        );
      }

      const itemById = new Map(menuItems.map((item) => [item.id, item]));
      const orderItems = dto.items.map((item) => {
        const menuItem = itemById.get(item.menuItemId);
        if (!menuItem) {
          throw new BadRequestException(
            'A requested menu item is unavailable.',
          );
        }
        return {
          menuItemId: menuItem.id,
          quantity: item.quantity,
          unitPrice: menuItem.price,
          totalPrice: roundMoney(menuItem.price * item.quantity),
        };
      });
      const subTotal = roundMoney(
        orderItems.reduce((sum, item) => sum + item.totalPrice, 0),
      );
      const vatAmount = roundMoney(
        (subTotal * table.hotel.vatPercentage) / 100,
      );
      const grandTotal = roundMoney(subTotal + vatAmount);
      const invoiceNumber = await nextInvoiceNumber(
        transaction,
        table.hotelId,
        new Date(),
      );

      const order = await transaction.order.create({
        data: {
          hotelId: table.hotelId,
          tableId: table.id,
          orderType: OrderType.DINE_IN,
          customerName: dto.customerName?.trim() || null,
          customerPhone: dto.customerPhone?.trim() || null,
          invoiceNumber,
          status: OrderStatus.PENDING,
          paymentStatus: PaymentStatus.UNPAID,
          subTotal,
          vatAmount,
          discount: 0,
          grandTotal,
          customerNote: dto.customerNote?.trim() || null,
          items: { create: orderItems },
        },
        include: {
          items: {
            select: {
              id: true,
              menuItemId: true,
              quantity: true,
              unitPrice: true,
              totalPrice: true,
            },
          },
          table: { select: { id: true, name: true } },
        },
      });

      const occupied = await transaction.table.updateMany({
        where: { id: table.id, hotelId: table.hotelId, isActive: true },
        data: { isOccupied: true },
      });
      if (!occupied.count) {
        throw new NotFoundException('The table is no longer active.');
      }

      await transaction.activityLog.create({
        data: {
          hotelId: table.hotelId,
          action: 'CREATE',
          entityType: 'Order',
          entityId: order.id,
          details: { invoiceNumber, source: 'PUBLIC_QR' },
        },
      });
      return order;
    });
    this.realtimeGateway.emitNewOrder(order.hotelId, order);
    return order;
  }

  async getOrder(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        invoiceNumber: true,
        status: true,
        paymentStatus: true,
        createdAt: true,
        updatedAt: true,
        table: { select: { name: true } },
        grandTotal: true,
        items: {
          select: {
            menuItem: { select: { name: true, id: true } },
            quantity: true,
            unitPrice: true,
            totalPrice: true,
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found.');

    const orderDetails = {
      id: order.id,
      invoiceNumber: order.invoiceNumber,
      status: order.status,
      paymentStatus: order.paymentStatus,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      table: order.table,
      grandTotal: order.grandTotal,
      items: order.items.map((item) => ({
        id: item?.menuItem?.id,
        name: item.menuItem.name,
        quantity: item.quantity,
        price: item.unitPrice,
      })),
    };
    return orderDetails;

  }

  async createServiceRequest(qrToken: string, dto: CreateServiceRequestDto) {
    const serviceRequest = await this.prisma.$transaction(
      async (transaction) => {
        const lockedTable = await transaction.$queryRaw<{ id: string }[]>`
          SELECT "id"
          FROM "Table"
          WHERE "qrToken" = ${qrToken}
            AND "isActive" = true
          FOR UPDATE
        `;
        if (!lockedTable.length) {
          throw new NotFoundException('The table QR code is unavailable.');
        }

        const table = await transaction.table.findFirst({
          where: {
            qrToken,
            isActive: true,
            hotel: {
              is: {
                isActive: true,
                deletedAt: null,
                subscription: {
                  is: {
                    status: {
                      in: [
                        SubscriptionStatus.ACTIVE,
                        SubscriptionStatus.TRIALING,
                      ],
                    },
                    endDate: { gt: new Date() },
                  },
                },
              },
            },
          },
          select: TABLE_WITH_HOTEL,
        });
        if (!table) {
          throw new NotFoundException('The table QR code is unavailable.');
        }
        this.assertTableOpenForOrdering(table);

        const activeRequest = await transaction.serviceRequest.findFirst({
          where: {
            hotelId: table.hotelId,
            tableId: table.id,
            type: dto.type,
            isResolved: false,
          },
          select: { id: true },
        });
        if (activeRequest) {
          throw new ConflictException(
            'A similar request is already active for this table. Staff has been notified.',
          );
        }

        const cooldownStart = new Date(Date.now() - 2 * 60 * 1000);
        const recentResolvedRequest =
          await transaction.serviceRequest.findFirst({
            where: {
              hotelId: table.hotelId,
              tableId: table.id,
              type: dto.type,
              isResolved: true,
              createdAt: { gte: cooldownStart },
            },
            orderBy: { createdAt: 'desc' },
            select: { id: true },
          });
        if (recentResolvedRequest) {
          throw new HttpException(
            'Please wait a moment before sending this request again.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }

        const serviceRequest = await transaction.serviceRequest.create({
          data: {
            hotelId: table.hotelId,
            tableId: table.id,
            type: dto.type,
          },
          select: {
            hotelId: true,
            type: true,
            table: { select: { id: true, name: true } },
            id: true,
          }
        });
        await transaction.activityLog.create({
          data: {
            hotelId: table.hotelId,
            action: 'CREATE',
            entityType: 'ServiceRequest',
            entityId: serviceRequest.id,
            details: { type: serviceRequest.type, source: 'PUBLIC_QR' },
          },
        });
        return serviceRequest;
      },
    );
    this.realtimeGateway.emitServiceRequest(
      serviceRequest.hotelId,
      serviceRequest,
    );
    return serviceRequest;
  }

  private assertTableOpenForOrdering(
    table: Prisma.TableGetPayload<{ select: typeof TABLE_WITH_HOTEL }>,
  ): void {
    if (table.hotel.requireTableUnlock && !table.isOpenForOrdering) {
      throw new ForbiddenException(
        'This table is not open for ordering yet. Please ask a staff member to unlock your table.',
      );
    }
  }
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

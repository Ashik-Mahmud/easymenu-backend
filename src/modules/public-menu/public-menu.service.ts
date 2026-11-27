import {
    BadRequestException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import {
    OrderStatus,
    PaymentStatus,
    Prisma,
    SubscriptionStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
    CreatePublicOrderDto,
    CreateServiceRequestDto,
} from './dto/public-menu.dto';

const TABLE_WITH_HOTEL = {
  id: true,
  hotelId: true,
  name: true,
  isActive: true,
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
      deletedAt: true,
      subscription: {
        select: { status: true, endDate: true },
      },
    },
  },
} satisfies Prisma.TableSelect;

@Injectable()
export class PublicMenuService {
  constructor(private readonly prisma: PrismaService) {}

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
    };
    return {
      hotel,
      table: { id: table.id, name: table.name },
      categories,
    };
  }

  async createOrder(qrToken: string, dto: CreatePublicOrderDto) {
    const uniqueMenuItemIds = new Set(dto.items.map((item) => item.menuItemId));
    if (uniqueMenuItemIds.size !== dto.items.length) {
      throw new BadRequestException('Each menu item may only appear once.');
    }

    return this.prisma.$transaction(async (transaction) => {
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
      const now = new Date();
      const todayStart = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
      );
      const tomorrowStart = new Date(todayStart);
      tomorrowStart.setUTCDate(tomorrowStart.getUTCDate() + 1);
      const datePart = todayStart.toISOString().slice(0, 10).replace(/-/g, '');

      // The advisory lock returns PostgreSQL void, which $queryRaw cannot deserialize.
      await transaction.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtext(${table.hotelId}), hashtext(${datePart}))
      `;
      const dailyOrderCount = await transaction.order.count({
        where: {
          hotelId: table.hotelId,
          createdAt: { gte: todayStart, lt: tomorrowStart },
        },
      });
      const invoiceNumber = `${datePart}-${String(dailyOrderCount + 1).padStart(4, '0')}`;

      const order = await transaction.order.create({
        data: {
          hotelId: table.hotelId,
          tableId: table.id,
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
      },
    });
    if (!order) throw new NotFoundException('Order not found.');
    return order;
  }

  async createServiceRequest(qrToken: string, dto: CreateServiceRequestDto) {
    return this.prisma.$transaction(async (transaction) => {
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
        select: { id: true, hotelId: true },
      });
      if (!table) {
        throw new NotFoundException('The table QR code is unavailable.');
      }

      const serviceRequest = await transaction.serviceRequest.create({
        data: {
          hotelId: table.hotelId,
          tableId: table.id,
          type: dto.type,
        },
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
    });
  }
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

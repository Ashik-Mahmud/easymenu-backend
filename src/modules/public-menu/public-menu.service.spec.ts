import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { PublicMenuService } from './public-menu.service';

describe('PublicMenuService', () => {
  it('rejects a public order whose combined quantity exceeds 50', async () => {
    const prisma = { $transaction: jest.fn() };
    const realtimeGateway = { emitNewOrder: jest.fn() };
    const service = new PublicMenuService(
      prisma as unknown as PrismaService,
      realtimeGateway as unknown as RealtimeGateway,
    );

    await expect(
      service.createOrder('qr-token', {
        items: [
          { menuItemId: 'item-1', quantity: 20 },
          { menuItemId: 'item-2', quantity: 20 },
          { menuItemId: 'item-3', quantity: 11 },
        ],
      }),
    ).rejects.toThrow(
      new BadRequestException(
        'Order quantity exceeds the limit for self-ordering. Please contact a waiter for large group orders.',
      ),
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(realtimeGateway.emitNewOrder).not.toHaveBeenCalled();
  });
});

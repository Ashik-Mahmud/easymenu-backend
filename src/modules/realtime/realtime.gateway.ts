import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
    ConnectedSocket,
    MessageBody,
    OnGatewayConnection,
    OnGatewayDisconnect,
    SubscribeMessage,
    WebSocketGateway,
    WebSocketServer,
} from '@nestjs/websockets';
import { Role } from '@prisma/client';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtPayload } from '../auth/auth.types';

interface JoinOrderPayload {
  orderId?: unknown;
}

@WebSocketGateway({
  namespace: '/realtime',
  cors: { origin: '*' },
})
export class RealtimeGateway
  implements OnGatewayConnection<Socket>, OnGatewayDisconnect<Socket>
{
  @WebSocketServer()
  private server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);
  private readonly hotelBySocketId = new Map<string, string>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    const token = this.getToken(client);
    if (!token) return;

    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token);
      if (payload.tokenType === 'refresh' || typeof payload.sub !== 'string') {
        client.disconnect(true);
        return;
      }
      if (typeof payload.hotelId !== 'string') return;

      const user = await this.prisma.user.findFirst({
        where: {
          id: payload.sub,
          hotelId: payload.hotelId,
          isActive: true,
          deletedAt: null,
          role: {
            in: [Role.OWNER, Role.MANAGER, Role.CHEF, Role.WAITER],
          },
          hotel: { is: { isActive: true, deletedAt: null } },
        },
        select: { id: true, hotelId: true },
      });
      if (!user?.hotelId) {
        client.disconnect(true);
        return;
      }

      this.hotelBySocketId.set(client.id, user.hotelId);
      await client.join(`hotel:${user.hotelId}`);
    } catch (error) {
      this.logger.warn(
        `Rejected an invalid realtime connection (${error instanceof Error ? error.name : 'unknown error'}).`,
      );
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    this.hotelBySocketId.delete(client.id);
  }

  @SubscribeMessage('join:order')
  async joinOrder(
    @MessageBody() payload: JoinOrderPayload,
    @ConnectedSocket() client: Socket,
  ) {
    if (
      typeof payload?.orderId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        payload.orderId,
      )
    ) {
      return { success: false, message: 'A valid orderId is required.' };
    }

    const order = await this.prisma.order.findUnique({
      where: { id: payload.orderId },
      select: { id: true, hotelId: true },
    });
    if (!order) {
      return { success: false, message: 'Order not found.' };
    }
    const hotelId = this.hotelBySocketId.get(client.id);
    if (hotelId && hotelId !== order.hotelId) {
      return { success: false, message: 'Order not found.' };
    }

    await client.join(`order:${order.id}`);
    return { success: true, orderId: order.id };
  }

  emitNewOrder(hotelId: string, order: unknown): void {
    this.server?.to(`hotel:${hotelId}`).emit('order:created', order);
  }

  emitOrderUpdated(hotelId: string, order: { id: string }): void {
    this.server?.to(`hotel:${hotelId}`).emit('order:updated', order);
    this.server?.to(`order:${order.id}`).emit('order:updated', order);
  }

  emitServiceRequest(hotelId: string, request: unknown): void {
    this.server
      ?.to(`hotel:${hotelId}`)
      .emit('service-request:created', request);
  }

  emitServiceRequestResolved(hotelId: string, request: unknown): void {
    this.server
      ?.to(`hotel:${hotelId}`)
      .emit('service-request:resolved', request);
  }

  emitTableUpdated(hotelId: string, table: unknown): void {
    this.server?.to(`hotel:${hotelId}`).emit('table:updated', table);
  }

  private getToken(client: Socket): string | null {
    const authToken: unknown = client.handshake.auth?.token;
    const authorization = client.handshake.headers.authorization;
    const handshakeToken =
      typeof authToken === 'string' && authToken.trim() ? authToken : null;
    const value = handshakeToken
      ? handshakeToken
      : typeof authorization === 'string'
        ? authorization
        : null;
    if (!value) return null;
    return value.replace(/^Bearer\s+/i, '').trim() || null;
  }
}

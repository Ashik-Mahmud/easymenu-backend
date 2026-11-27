import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { LogAction, Role } from '@prisma/client';
import { ActivityLogInterceptor } from '../../common/interceptors/activity-log.interceptor';
import { LogActivity } from '../../common/decorators/activity-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtPayload } from '../auth/auth.types';
import {
  OrderQueryDto,
  PayOrderDto,
  ServiceRequestQueryDto,
  UpdateOrderStatusDto,
} from './dto/order.dto';
import { OrdersService } from './orders.service';

@ApiTags('Orders')
@ApiBearerAuth('JWT-auth')
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  /** List tenant orders with status, payment, table, and date filters. */
  @Get()
  @Roles(Role.OWNER, Role.MANAGER, Role.CHEF, Role.WAITER)
  @ApiOperation({ summary: 'List orders' })
  @ApiOkResponse({ description: 'Paginated orders with order items.' })
  list(@CurrentUser() user: JwtPayload, @Query() query: OrderQueryDto) {
    return this.ordersService.list(user.hotelId, query);
  }

  /** Advance or cancel an order using the supported state transitions. */
  @Patch(':id/status')
  @Roles(Role.OWNER, Role.MANAGER, Role.CHEF, Role.WAITER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'Order',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Order ${req.params.id} status changed to ${data?.status}.`;
    },
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Update order status' })
  @ApiOkResponse({ description: 'Order status updated.' })
  @ApiResponse({ status: 400, description: 'Invalid status transition.' })
  @ApiResponse({ status: 404, description: 'Order not found.' })
  updateStatus(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.ordersService.updateStatus(user.hotelId, id, dto.status);
  }

  /** Record payment and release the table when no unpaid orders remain. */
  @Patch(':id/payment')
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'Order',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Payment recorded for order ${req.params.id}; total ${data?.grandTotal}.`;
    },
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Record order payment' })
  @ApiOkResponse({ description: 'Order payment recorded.' })
  @ApiResponse({ status: 400, description: 'Invalid discount or paid order.' })
  @ApiResponse({ status: 404, description: 'Order not found.' })
  pay(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PayOrderDto,
  ) {
    return this.ordersService.pay(user.hotelId, id, dto);
  }

  /** List service requests for the current hotel. */
  @Get('service-requests')
  @Roles(Role.OWNER, Role.MANAGER, Role.WAITER)
  @ApiOperation({ summary: 'List service requests' })
  @ApiOkResponse({ description: 'Paginated service requests.' })
  listServiceRequests(
    @CurrentUser() user: JwtPayload,
    @Query() query: ServiceRequestQueryDto,
  ) {
    return this.ordersService.listServiceRequests(user.hotelId, query);
  }

  /** Get a tenant order and its line items. */
  @Get(':id')
  @Roles(Role.OWNER, Role.MANAGER, Role.CHEF, Role.WAITER)
  @ApiOperation({ summary: 'Get an order' })
  @ApiOkResponse({ description: 'Order details.' })
  @ApiResponse({ status: 404, description: 'Order not found.' })
  getOne(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.ordersService.getOne(user.hotelId, id);
  }

  /** Mark a tenant service request as resolved. */
  @Patch('service-requests/:id/resolve')
  @Roles(Role.OWNER, Role.MANAGER, Role.WAITER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'ServiceRequest',
    details: (req) => `Service request ${req.params.id} resolved.`,
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Resolve a service request' })
  @ApiOkResponse({ description: 'Service request resolved.' })
  @ApiResponse({ status: 404, description: 'Service request not found.' })
  resolveServiceRequest(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.ordersService.resolveServiceRequest(user.hotelId, id);
  }
}

import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { LogAction } from '@prisma/client';
import { ActivityLogInterceptor } from '../../common/interceptors/activity-log.interceptor';
import { LogActivity } from '../../common/decorators/activity-log.decorator';
import { Public } from '../../common/decorators/public.decorator';
import {
  CreatePublicOrderDto,
  CreateServiceRequestDto,
} from './dto/public-menu.dto';
import { PublicMenuService } from './public-menu.service';

@ApiTags('Public QR Menu')
@Controller('public')
export class PublicMenuController {
  constructor(private readonly publicMenuService: PublicMenuService) {}

  /** Return the live menu associated with an active table QR code. */
  @Public()
  @Get('menu/:qrToken')
  @ApiOperation({ summary: 'Get a public QR menu' })
  @ApiOkResponse({
    description: 'Hotel, table, categories, and available items.',
  })
  @ApiResponse({ status: 404, description: 'QR menu unavailable.' })
  getMenu(@Param('qrToken') qrToken: string) {
    return this.publicMenuService.getMenu(qrToken);
  }

  /** Place a customer order after the server validates items and computes prices. */
  @Public()
  @Post('orders/:qrToken')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.CREATE,
    entityType: 'Order',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Public order ${data?.invoiceNumber ?? 'created'} placed.`;
    },
    recordId: (_req, res) => (res?.data ?? res)?.id,
  })
  @ApiOperation({ summary: 'Place an order from a QR menu' })
  @ApiCreatedResponse({
    description: 'Order placed and assigned an invoice number.',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid or unavailable menu items.',
  })
  @ApiResponse({ status: 404, description: 'QR table unavailable.' })
  @ApiResponse({ status: 429, description: 'Too many order attempts.' })
  createOrder(
    @Param('qrToken') qrToken: string,
    @Body() dto: CreatePublicOrderDto,
  ) {
    return this.publicMenuService.createOrder(qrToken, dto);
  }

  /** Return the customer's current order status without exposing tenant data. */
  @Public()
  @Get('orders/:orderId')
  @ApiOperation({ summary: 'Track a public order' })
  @ApiOkResponse({ description: 'Current order status.' })
  @ApiResponse({ status: 404, description: 'Order not found.' })
  getOrder(@Param('orderId') orderId: string) {
    return this.publicMenuService.getOrder(orderId);
  }

  /** Create a service request for the active table represented by the QR token. */
  @Public()
  @Post('service-requests/:qrToken')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.CREATE,
    entityType: 'ServiceRequest',
    details: (_req, res) => {
      const data = res?.data ?? res;
      return `Public service request ${data?.type ?? 'created'}.`;
    },
    recordId: (_req, res) => (res?.data ?? res)?.id,
  })
  @ApiOperation({ summary: 'Create a table service request' })
  @ApiCreatedResponse({ description: 'Service request created.' })
  @ApiResponse({ status: 404, description: 'QR table unavailable.' })
  @ApiResponse({ status: 429, description: 'Too many service requests.' })
  createServiceRequest(
    @Param('qrToken') qrToken: string,
    @Body() dto: CreateServiceRequestDto,
  ) {
    return this.publicMenuService.createServiceRequest(qrToken, dto);
  }
}

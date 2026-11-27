import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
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
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtPayload } from '../auth/auth.types';
import {
  CreateTableDto,
  UpdateTableDto,
  UpdateTableOrderingStatusDto,
} from './dto/table.dto';
import { TablesService } from './tables.service';

@ApiTags('Tables')
@ApiBearerAuth('JWT-auth')
@Controller('tables')
export class TablesController {
  constructor(private readonly tablesService: TablesService) {}

  /** Create a table with a unique QR token within the tenant's plan limit. */
  @Post()
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.CREATE,
    entityType: 'Table',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Table ${data?.name ?? 'Unknown'} created.`;
    },
    recordId: (_req, res) => (res?.data ?? res)?.id,
  })
  @ApiOperation({ summary: 'Create a table' })
  @ApiCreatedResponse({ description: 'Table created with its QR token.' })
  @ApiResponse({ status: 403, description: 'Plan table limit reached.' })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateTableDto) {
    return this.tablesService.create(user.hotelId, dto);
  }

  /** List active tenant tables with occupancy and open-order counts. */
  @Get()
  @Roles(Role.OWNER, Role.MANAGER, Role.WAITER)
  @ApiOperation({ summary: 'List tables' })
  @ApiOkResponse({ description: 'Paginated tables with active order counts.' })
  list(@CurrentUser() user: JwtPayload, @Query() query: PaginationDto) {
    return this.tablesService.list(user.hotelId, query);
  }

  /** Update a table owned by the authenticated tenant. */
  @Patch(':id')
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'Table',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Table ${data?.name ?? req.params.id} updated.`;
    },
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Update a table' })
  @ApiOkResponse({ description: 'Table updated.' })
  @ApiResponse({ status: 404, description: 'Table not found.' })
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTableDto,
  ) {
    return this.tablesService.update(user.hotelId, id, dto);
  }

  /** Regenerate a tenant table's QR token. */
  @Patch(':id/regenerate-qr')
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'Table',
    details: (req) => `QR token regenerated for table ${req.params.id}.`,
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Regenerate a table QR token' })
  @ApiOkResponse({ description: 'QR token regenerated.' })
  @ApiResponse({ status: 404, description: 'Table not found.' })
  regenerateQr(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tablesService.regenerateQr(user.hotelId, id);
  }

  /** Open or close a table for customer ordering. */
  @Patch(':id/ordering-status')
  @Roles(Role.OWNER, Role.MANAGER, Role.WAITER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'Table',
    details: (_req, res) => {
      const data = res?.data ?? res;
      return `Table ordering ${data?.isOpenForOrdering ? 'opened' : 'closed'}.`;
    },
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Open or close customer ordering for a table' })
  @ApiOkResponse({ description: 'Table ordering status updated.' })
  @ApiResponse({
    status: 404,
    description: 'Active table not found for this hotel.',
  })
  updateOrderingStatus(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTableOrderingStatusDto,
  ) {
    return this.tablesService.updateOrderingStatus(
      user.hotelId,
      id,
      dto.isOpenForOrdering,
    );
  }

  /** Deactivate a table while retaining historical order references. */
  @Delete(':id')
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.DELETE,
    entityType: 'Table',
    details: (req) => `Table ${req.params.id} deactivated.`,
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Deactivate a table' })
  @ApiOkResponse({ description: 'Table deactivated.' })
  @ApiResponse({ status: 404, description: 'Table not found.' })
  remove(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tablesService.remove(user.hotelId, id);
  }
}

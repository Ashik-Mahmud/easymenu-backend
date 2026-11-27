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
import { JwtPayload } from '../auth/auth.types';
import {
  AccountingSummaryQueryDto,
  CreateExpenseDto,
  ExpenseQueryDto,
  UpdateExpenseDto,
} from './dto/accounting.dto';
import { AccountingService } from './accounting.service';

@ApiTags('Accounting')
@ApiBearerAuth('JWT-auth')
@Controller('accounting')
export class AccountingController {
  constructor(private readonly accountingService: AccountingService) {}

  /** Create an expense for the authenticated hotel. */
  @Post('expenses')
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.CREATE,
    entityType: 'Expense',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Expense ${data?.title ?? 'Unknown'} recorded.`;
    },
    recordId: (_req, res) => (res?.data ?? res)?.id,
  })
  @ApiOperation({ summary: 'Create an expense' })
  @ApiCreatedResponse({ description: 'Expense created.' })
  createExpense(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateExpenseDto,
  ) {
    return this.accountingService.createExpense(user.hotelId, dto);
  }

  /** List tenant expenses with category, date, and text filters. */
  @Get('expenses')
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'List expenses' })
  @ApiOkResponse({ description: 'Paginated expenses.' })
  listExpenses(
    @CurrentUser() user: JwtPayload,
    @Query() query: ExpenseQueryDto,
  ) {
    return this.accountingService.listExpenses(user.hotelId, query);
  }

  /** Update an expense belonging to the current hotel. */
  @Patch('expenses/:id')
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'Expense',
    details: (req) => `Expense ${req.params.id} updated.`,
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Update an expense' })
  @ApiOkResponse({ description: 'Expense updated.' })
  @ApiResponse({ status: 404, description: 'Expense not found.' })
  updateExpense(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExpenseDto,
  ) {
    return this.accountingService.updateExpense(user.hotelId, id, dto);
  }

  /** Delete an expense belonging to the current hotel. */
  @Delete('expenses/:id')
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.DELETE,
    entityType: 'Expense',
    details: (req) => `Expense ${req.params.id} deleted.`,
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Delete an expense' })
  @ApiOkResponse({ description: 'Expense deleted.' })
  @ApiResponse({ status: 404, description: 'Expense not found.' })
  removeExpense(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.accountingService.removeExpense(user.hotelId, id);
  }

  /** Return sales, expenses, salaries, and net profit for a date range. */
  @Get('summary')
  @Roles(Role.OWNER)
  @ApiOperation({ summary: 'Get accounting summary' })
  @ApiOkResponse({ description: 'Financial totals for the requested period.' })
  summary(
    @CurrentUser() user: JwtPayload,
    @Query() query: AccountingSummaryQueryDto,
  ) {
    return this.accountingService.summary(user.hotelId, query);
  }
}

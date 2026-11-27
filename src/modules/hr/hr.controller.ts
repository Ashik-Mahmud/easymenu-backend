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
  AttendanceDto,
  AttendanceQueryDto,
  CreateSalaryPaymentDto,
  CreateStaffDto,
  SalaryPaymentQueryDto,
  UpdateStaffDto,
} from './dto/hr.dto';
import { HrService } from './hr.service';

@ApiTags('Human Resources')
@ApiBearerAuth('JWT-auth')
@Controller('hr')
export class HrController {
  constructor(private readonly hrService: HrService) {}

  /** Create a staff member within the hotel's plan limit. */
  @Post('staff')
  @Roles(Role.OWNER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.CREATE,
    entityType: 'User',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Staff member ${data?.name ?? 'Unknown'} created.`;
    },
    recordId: (_req, res) => (res?.data ?? res)?.id,
  })
  @ApiOperation({ summary: 'Create a staff member' })
  @ApiCreatedResponse({ description: 'Staff member created.' })
  @ApiResponse({ status: 403, description: 'Plan staff limit reached.' })
  createStaff(@CurrentUser() user: JwtPayload, @Body() dto: CreateStaffDto) {
    return this.hrService.createStaff(user.hotelId, dto);
  }

  /** List staff assigned to the current hotel. */
  @Get('staff')
  @Roles(Role.OWNER)
  @ApiOperation({ summary: 'List staff' })
  @ApiOkResponse({ description: 'Paginated staff list.' })
  listStaff(@CurrentUser() user: JwtPayload, @Query() query: PaginationDto) {
    return this.hrService.listStaff(user.hotelId, query);
  }

  /** Update a staff member owned by the current hotel. */
  @Patch('staff/:id')
  @Roles(Role.OWNER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'User',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Staff member ${data?.name ?? req.params.id} updated.`;
    },
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Update a staff member' })
  @ApiOkResponse({ description: 'Staff member updated.' })
  @ApiResponse({ status: 404, description: 'Staff member not found.' })
  updateStaff(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStaffDto,
  ) {
    return this.hrService.updateStaff(user.hotelId, id, dto);
  }

  /** Soft-delete a staff member. */
  @Delete('staff/:id')
  @Roles(Role.OWNER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.DELETE,
    entityType: 'User',
    details: (req) => `Staff member ${req.params.id} deactivated.`,
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Soft-delete a staff member' })
  @ApiOkResponse({ description: 'Staff member deactivated.' })
  @ApiResponse({ status: 404, description: 'Staff member not found.' })
  removeStaff(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.hrService.removeStaff(user.hotelId, id);
  }

  /** Record attendance for a staff member of the current hotel. */
  @Post('attendance')
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.CREATE,
    entityType: 'Attendance',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Attendance recorded for staff ${data?.userId ?? 'Unknown'}.`;
    },
    recordId: (_req, res) => (res?.data ?? res)?.id,
  })
  @ApiOperation({ summary: 'Record staff attendance' })
  @ApiCreatedResponse({ description: 'Attendance recorded.' })
  @ApiResponse({ status: 404, description: 'Hotel staff member not found.' })
  createAttendance(
    @CurrentUser() user: JwtPayload,
    @Body() dto: AttendanceDto,
  ) {
    return this.hrService.createAttendance(user.hotelId, dto);
  }

  /** List attendance records scoped through the staff member's hotel. */
  @Get('attendance')
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'List attendance' })
  @ApiOkResponse({ description: 'Paginated attendance records.' })
  listAttendance(
    @CurrentUser() user: JwtPayload,
    @Query() query: AttendanceQueryDto,
  ) {
    return this.hrService.listAttendance(user.hotelId, query);
  }

  /** Record a salary payment for a staff member of the current hotel. */
  @Post('salaries')
  @Roles(Role.OWNER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.CREATE,
    entityType: 'SalaryPayment',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Salary payment recorded for staff ${data?.userId ?? 'Unknown'}.`;
    },
    recordId: (_req, res) => (res?.data ?? res)?.id,
  })
  @ApiOperation({ summary: 'Record a salary payment' })
  @ApiCreatedResponse({ description: 'Salary payment recorded.' })
  @ApiResponse({ status: 404, description: 'Hotel staff member not found.' })
  createSalaryPayment(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateSalaryPaymentDto,
  ) {
    return this.hrService.createSalaryPayment(user.hotelId, dto);
  }

  /** List salary payments by month or staff member. */
  @Get('salaries')
  @Roles(Role.OWNER)
  @ApiOperation({ summary: 'List salary payments' })
  @ApiOkResponse({ description: 'Paginated salary payment records.' })
  listSalaryPayments(
    @CurrentUser() user: JwtPayload,
    @Query() query: SalaryPaymentQueryDto,
  ) {
    return this.hrService.listSalaryPayments(user.hotelId, query);
  }
}

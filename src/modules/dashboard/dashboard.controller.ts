import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtPayload } from '../auth/auth.types';
import { RevenueTrendQueryDto } from './dto/revenue-trend-query.dto';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboard')
@ApiBearerAuth('JWT-auth')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('overview')
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'Get tenant sales and operations overview' })
  @ApiOkResponse({ description: 'Hotel-scoped dashboard analytics.' })
  overview(
    @CurrentUser() user: JwtPayload,
    @Query() query: RevenueTrendQueryDto,
  ) {
    return this.dashboardService.overview(user, query);
  }

  @Get('super-admin')
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Get platform analytics' })
  @ApiOkResponse({ description: 'Super Admin platform analytics.' })
  superAdmin() {
    return this.dashboardService.superAdmin();
  }
}

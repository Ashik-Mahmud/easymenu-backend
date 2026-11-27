import {
    Body,
    Controller,
    Get,
    Param,
    ParseUUIDPipe,
    Patch,
    Query,
    UseGuards,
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
import { LogActivity } from '../../common/decorators/activity-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ActivityLogInterceptor } from '../../common/interceptors/activity-log.interceptor';
import { JwtPayload } from '../auth/auth.types';
import { UpdateHotelDto, UpdateHotelStatusDto } from './dto/hotel.dto';
import { HotelsService } from './hotels.service';

@ApiTags('Hotels')
@ApiBearerAuth('JWT-auth')
@Controller('hotels')
@UseGuards(RolesGuard)
export class HotelsController {
  constructor(private readonly hotelsService: HotelsService) {}

  /** Return the authenticated tenant's hotel and subscription summary. */
  @Get('me')
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'Get my hotel profile' })
  @ApiOkResponse({ description: 'Hotel profile and subscription summary.' })
  @ApiResponse({ status: 403, description: 'A tenant hotel is required.' })
  getMyHotel(@CurrentUser() user: JwtPayload) {
    return this.hotelsService.getMyHotel(user.hotelId);
  }

  /** Update fields on the authenticated tenant's hotel. */
  @Patch('me')
  @Roles(Role.OWNER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'Hotel',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Hotel ${data?.name ?? req.user?.hotelId} was updated.`;
    },
    recordId: (req) => req.user?.hotelId ?? undefined,
  })
  @ApiOperation({ summary: 'Update my hotel profile' })
  @ApiOkResponse({ description: 'Updated hotel profile.' })
  @ApiResponse({ status: 400, description: 'Invalid hotel fields.' })
  @ApiResponse({ status: 404, description: 'Hotel not found.' })
  updateMyHotel(@CurrentUser() user: JwtPayload, @Body() dto: UpdateHotelDto) {
    return this.hotelsService.updateMyHotel(user.hotelId, dto);
  }

  /** List non-deleted hotels for platform administration. */
  @Get()
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'List hotels (platform administrator)' })
  @ApiOkResponse({ description: 'Paginated hotels.' })
  listHotels(@Query() query: PaginationDto) {
    return this.hotelsService.listHotels(query);
  }

  /** Activate or deactivate a hotel. */
  @Patch(':id/status')
  @Roles(Role.SUPER_ADMIN)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'Hotel',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Hotel ${data?.name ?? req.params.id} status changed to ${data?.isActive ? 'active' : 'inactive'}.`;
    },
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Change hotel active status' })
  @ApiOkResponse({ description: 'Hotel status updated.' })
  @ApiResponse({ status: 404, description: 'Hotel not found.' })
  updateHotelStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHotelStatusDto,
  ) {
    return this.hotelsService.updateHotelStatus(id, dto.isActive);
  }
}

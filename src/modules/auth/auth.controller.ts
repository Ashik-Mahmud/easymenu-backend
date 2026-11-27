import {
    Body,
    Controller,
    Get,
    HttpCode,
    HttpStatus,
    Post,
    UseGuards,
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
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { LogAction, Role } from '@prisma/client';
import { LogActivity } from '../../common/decorators/activity-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ActivityLogInterceptor } from '../../common/interceptors/activity-log.interceptor';
import { AuthService } from './auth.service';
import { JwtPayload } from './auth.types';
import { LoginDto } from './dto/login.dto';
import { RegisterHotelDto } from './dto/register-hotel.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) { }

  /***
   * Register a hotel and its owner, and start a 14-day free trial subscription.
   * @param dto - The registration data including hotel and owner details.
   * @returns The created hotel, owner, and trial subscription information.
   */
  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({
    default: { limit: 3, ttl: 60000 },
  })
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.CREATE,
    entityType: 'Hotel',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `User ${data?.user?.name || 'Unknown'} (${data?.user?.phone || 'N/A'}) registered hotel "${data?.hotel?.name || 'Unknown'}".`;
    },
    recordId: (req, res) => (res?.data ?? res)?.hotel?.id
  })
  @Post('register-hotel')
  @ApiOperation({ summary: 'Register a hotel and start a 14-day free trial' })
  @ApiCreatedResponse({
    description: 'Hotel, owner, and trial subscription created.',
  })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid input data.' })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'Conflict. User with the same phone or email already exists.' })
  @ApiResponse({ status: HttpStatus.TOO_MANY_REQUESTS, description: 'Too many registration attempts. Please try again later.' })
  registerHotel(@Body() dto: RegisterHotelDto) {
    return this.authService.registerHotel(dto);
  }
  /**
   * Authenticate a user with a phone number and password.
   * @param dto - The login data including phone number and password.
   * @returns The access token and user profile.
   */
  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.LOGIN,
    entityType: 'User',
    details: (_req, res) => {
      const data = res?.data ?? res;
      return `User ${data?.user?.name ?? 'Unknown'} (${data?.user?.phone ?? 'N/A'}) logged in.`;
    },
    recordId: (_req, res) => (res?.data ?? res)?.user?.id,
  })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with a phone number and password' })
  @ApiOkResponse({ description: 'Access token and user profile.' })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Invalid credentials.' })
  @ApiResponse({ status: HttpStatus.TOO_MANY_REQUESTS, description: 'Too many login attempts.' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  /**
   * Return the authenticated user's profile and current hotel subscription.
   * @param user - Authenticated JWT payload.
   * @returns The current user, hotel, and subscription details.
   */
  @Get('me')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.OWNER, Role.MANAGER, Role.CHEF, Role.WAITER, Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Get the authenticated user and subscription' })
  @ApiOkResponse({ description: 'Current user, hotel, and subscription.' })
  getMe(@CurrentUser() user: JwtPayload) {
    return this.authService.getMe(user.sub);
  }
}

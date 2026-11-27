import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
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
import { ChangePasswordDto } from './dto/change-password.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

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
    recordId: (req, res) => (res?.data ?? res)?.hotel?.id,
  })
  @Post('register-hotel')
  @ApiOperation({ summary: 'Register a hotel and start a 14-day free trial' })
  @ApiCreatedResponse({
    description: 'Hotel, owner, and trial subscription created.',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input data.',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Conflict. User with the same phone or email already exists.',
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Too many registration attempts. Please try again later.',
  })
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
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid credentials.',
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Too many login attempts.',
  })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Patch('change-password')
  @ApiBearerAuth('JWT-auth')
  @Roles(Role.OWNER, Role.MANAGER, Role.CHEF, Role.WAITER, Role.SUPER_ADMIN)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'User',
    details: () => 'User changed their password.',
    recordId: (req) => req.user?.sub,
  })
  @ApiOperation({ summary: 'Change the authenticated user password' })
  @ApiOkResponse({
    description: 'Password changed and refresh tokens revoked.',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Current password is incorrect.',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'The current user role is not permitted.',
  })
  changePassword(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(user.sub, dto).then(() => ({
      message: 'Password changed successfully.',
    }));
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('refresh-token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate an access and refresh token pair' })
  @ApiOkResponse({ description: 'Rotated access and refresh tokens.' })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid refresh token.',
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Too many token refresh attempts.',
  })
  refreshToken(@Body() dto: RefreshTokenDto) {
    return this.authService.refreshTokens(dto);
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request a password reset OTP' })
  @ApiOkResponse({
    description: 'Generic response to prevent phone enumeration.',
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Too many OTP requests.',
  })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Reset a password using a valid OTP' })
  @ApiNoContentResponse({
    description: 'Password reset and refresh tokens revoked.',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'OTP is invalid or expired.',
  })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: 'Too many password reset attempts.',
  })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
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

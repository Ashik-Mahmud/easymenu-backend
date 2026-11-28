import {
    BadRequestException,
    Injectable,
    InternalServerErrorException,
    UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { LogAction, Prisma, Role, SubscriptionStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomInt } from 'node:crypto';
import { SmsService } from '../../common/services/sms.service';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtPayload } from './auth.types';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterHotelDto } from './dto/register-hotel.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

const TRIAL_LENGTH_DAYS = 14;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly smsService: SmsService,
  ) {}

  // Register a hotel and its owner, and start a 14-day free trial subscription.
  async registerHotel(dto: RegisterHotelDto) {
    const password = await bcrypt.hash(dto.password, 12);

    const registration = await this.prisma.$transaction(async (transaction) => {
      const plan = await transaction.subscriptionPlan.findFirst({
        where: { name: 'Free Trial', isActive: true },
        select: { id: true },
      });

      if (!plan) {
        throw new InternalServerErrorException(
          'The Free Trial plan is not available for registration.',
        );
      }

      const slug = await this.createUniqueSlug(transaction, dto.hotelName);
      const hotel = await transaction.hotel.create({
        data: {
          name: dto.hotelName.trim(),
          slogan: dto.slogan?.trim(),
          slug,
          phone: dto.hotelPhone.trim(),
          address: dto.address?.trim(),
        },
        select: {
          id: true,
          name: true,
          slogan: true,
          slug: true,
          address: true,
          phone: true,
          isActive: true,
          createdAt: true,
        },
      });
      const user = await transaction.user.create({
        data: {
          hotelId: hotel.id,
          name: dto.ownerName.trim(),
          phone: dto.ownerPhone.trim(),
          email: dto.email?.trim().toLowerCase() || null,
          password,
          role: Role.OWNER,
        },
        select: {
          id: true,
          hotelId: true,
          name: true,
          phone: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
      });

      const startDate = new Date();
      const endDate = new Date(
        startDate.getTime() + TRIAL_LENGTH_DAYS * 24 * 60 * 60 * 1000,
      );
      const subscription = await transaction.subscription.create({
        data: {
          hotelId: hotel.id,
          planId: plan.id,
          status: SubscriptionStatus.TRIALING,
          startDate,
          endDate,
        },
        select: {
          id: true,
          status: true,
          startDate: true,
          endDate: true,
          plan: { select: { id: true, name: true } },
        },
      });

      return { hotel, user, subscription };
    });

    const payload: JwtPayload = {
      sub: registration.user.id,
      hotelId: registration.user.hotelId,
      role: registration.user.role,
      phone: registration.user.phone,
    };

    return {
      accessToken: await this.jwtService.signAsync(payload),
      ...registration,
    };
  }

  // Authenticate a user with a phone number and password.
  async login(dto: LoginDto) {
    const phone = dto.phone.trim();
    const user = await this.prisma.user.findFirst({
      where: { phone, deletedAt: null },
      select: {
        id: true,
        hotelId: true,
        name: true,
        phone: true,
        email: true,
        role: true,
        isActive: true,
        password: true,
        createdAt: true,
        hotel: {
          select: {
            id: true,
            name: true,
            slug: true,
            phone: true,
            isActive: true,
            deletedAt: true,
          },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid phone or password.');
    }

    const { password, ...profile } = user;
    if (!(await bcrypt.compare(dto.password, password))) {
      throw new UnauthorizedException('Invalid phone or password.');
    }

    if (
      user.hotelId &&
      (!user.hotel?.isActive || user.hotel.deletedAt !== null)
    ) {
      throw new UnauthorizedException('This hotel account is inactive.');
    }

    const payload: JwtPayload = {
      sub: user.id,
      hotelId: user.hotelId,
      role: user.role,
      phone: user.phone,
    };

    const tokens = await this.issueTokens(payload);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { refreshTokenHash: await bcrypt.hash(tokens.refreshToken, 12) },
    });

    return { ...tokens, user: profile };
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, isActive: true, deletedAt: null },
      select: { id: true, password: true },
    });
    if (!user || !(await bcrypt.compare(dto.currentPassword, user.password))) {
      throw new UnauthorizedException('Current password is incorrect.');
    }

    const password = await bcrypt.hash(dto.newPassword, 12);
    const result = await this.prisma.user.updateMany({
      where: {
        id: user.id,
        password: user.password,
        isActive: true,
        deletedAt: null,
      },
      data: { password, refreshTokenHash: null },
    });
    if (!result.count) {
      throw new UnauthorizedException('The user account is unavailable.');
    }
  }

  async refreshTokens(dto: RefreshTokenDto) {
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(dto.refreshToken);
    } catch {
      throw new UnauthorizedException('Invalid refresh token.');
    }
    if (
      payload.tokenType !== 'refresh' ||
      typeof payload.sub !== 'string' ||
      typeof payload.phone !== 'string'
    ) {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    const user = await this.prisma.user.findFirst({
      where: { id: payload.sub, isActive: true, deletedAt: null },
      select: {
        id: true,
        hotelId: true,
        name: true,
        phone: true,
        email: true,
        role: true,
        isActive: true,
        refreshTokenHash: true,
        hotel: { select: { isActive: true, deletedAt: true } },
      },
    });
    if (
      !user?.refreshTokenHash ||
      user.hotelId !== payload.hotelId ||
      (user.hotelId &&
        (!user.hotel?.isActive || user.hotel.deletedAt !== null)) ||
      !(await bcrypt.compare(dto.refreshToken, user.refreshTokenHash))
    ) {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    const currentPayload: JwtPayload = {
      sub: user.id,
      hotelId: user.hotelId,
      role: user.role,
      phone: user.phone,
    };
    const tokens = await this.issueTokens(currentPayload);
    const refreshTokenHash = await bcrypt.hash(tokens.refreshToken, 12);
    const rotated = await this.prisma.$transaction(async (transaction) => {
      const result = await transaction.user.updateMany({
        where: {
          id: user.id,
          refreshTokenHash: user.refreshTokenHash,
          isActive: true,
          deletedAt: null,
        },
        data: { refreshTokenHash },
      });
      if (result.count) {
        await transaction.activityLog.create({
          data: {
            userId: user.id,
            hotelId: user.hotelId,
            action: LogAction.UPDATE,
            entityType: 'User',
            entityId: user.id,
            details: { type: 'REFRESH_TOKEN_ROTATED' },
          },
        });
      }
      return result;
    });
    if (!rotated.count) {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    return tokens;
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<{ message: string }> {
    const phone = dto.phone.trim();
    const user = await this.prisma.user.findFirst({
      where: { phone, isActive: true, deletedAt: null },
      select: { id: true, hotelId: true },
    });
    if (user) {
      const otp = randomInt(0, 1_000_000).toString().padStart(6, '0');
      const codeHash = await bcrypt.hash(otp, 12);
      const now = new Date();
      await this.prisma.$transaction([
        this.prisma.otpCode.updateMany({
          where: { phone, usedAt: null },
          data: { usedAt: now },
        }),
        this.prisma.otpCode.create({
          data: {
            phone,
            codeHash,
            expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
          },
        }),
        this.prisma.activityLog.create({
          data: {
            userId: user.id,
            hotelId: user.hotelId,
            action: LogAction.UPDATE,
            entityType: 'User',
            entityId: user.id,
            details: { type: 'PASSWORD_RESET_OTP_REQUESTED' },
          },
        }),
      ]);
      await this.smsService.sendOtp(phone, otp);
    }

    return {
      message:
        'If an account exists with this phone number, an OTP has been sent.',
    };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const phone = dto.phone.trim();
    const now = new Date();
    const otp = await this.prisma.otpCode.findFirst({
      where: { phone, usedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, codeHash: true },
    });
    if (!otp || !(await bcrypt.compare(dto.otp, otp.codeHash))) {
      throw new BadRequestException('The OTP is invalid or expired.');
    }

    const user = await this.prisma.user.findFirst({
      where: { phone, isActive: true, deletedAt: null },
      select: { id: true, hotelId: true },
    });
    if (!user) {
      throw new BadRequestException('The OTP is invalid or expired.');
    }
    const password = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.$transaction(async (transaction) => {
      const used = await transaction.otpCode.updateMany({
        where: { id: otp.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (!used.count) {
        throw new BadRequestException('The OTP is invalid or expired.');
      }

      const updated = await transaction.user.updateMany({
        where: { id: user.id, isActive: true, deletedAt: null },
        data: { password, refreshTokenHash: null },
      });
      if (!updated.count) {
        throw new BadRequestException('The OTP is invalid or expired.');
      }
      await transaction.activityLog.create({
        data: {
          userId: user.id,
          hotelId: user.hotelId,
          action: LogAction.UPDATE,
          entityType: 'User',
          entityId: user.id,
          details: { type: 'PASSWORD_RESET' },
        },
      });
    });
  }

  private async issueTokens(payload: JwtPayload) {
    const refreshPayload: JwtPayload = { ...payload, tokenType: 'refresh' };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload),
      this.jwtService.signAsync(refreshPayload, { expiresIn: '7d' }),
    ]);
    return { accessToken, refreshToken };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, isActive: true, deletedAt: null },
      select: {
        id: true,
        hotelId: true,
        name: true,
        phone: true,
        email: true,
        role: true,
        baseSalary: true,
        isActive: true,
        createdAt: true,
        hotel: {
          select: {
            id: true,
            name: true,
            slogan: true,
            slug: true,
            logoUrl: true,
            address: true,
            phone: true,
            currency: true,
            vatPercentage: true,
            isActive: true,
            subscription: {
              select: {
                id: true,
                status: true,
                startDate: true,
                endDate: true,
                billingCycle: true,
                plan: {
                  select: {
                    id: true,
                    name: true,
                    monthlyPrice: true,
                    yearlyPrice: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('The user account is unavailable.');
    }

    const subscription = user.hotel?.subscription;
    const hasCurrentSubscription =
      subscription &&
      (subscription.status === SubscriptionStatus.ACTIVE ||
        subscription.status === SubscriptionStatus.TRIALING) &&
      subscription.endDate > new Date();
    const { hotel, ...profile } = user;

    return {
      user: profile,
      hotel: hotel
        ? {
            id: hotel.id,
            name: hotel.name,
            slogan: hotel.slogan,
            slug: hotel.slug,
            logoUrl: hotel.logoUrl,
            address: hotel.address,
            phone: hotel.phone,
            currency: hotel.currency,
            vatPercentage: hotel.vatPercentage,
            isActive: hotel.isActive,
          }
        : null,
      subscription: hasCurrentSubscription ? subscription : null,
    };
  }

  private async createUniqueSlug(
    transaction: Prisma.TransactionClient,
    hotelName: string,
  ): Promise<string> {
    const baseSlug =
      hotelName
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'hotel';
    let slug = baseSlug;
    let suffix = 2;

    while (
      await transaction.hotel.findUnique({
        where: { slug },
        select: { id: true },
      })
    ) {
      slug = `${baseSlug}-${suffix}`;
      suffix += 1;
    }

    return slug;
  }
}

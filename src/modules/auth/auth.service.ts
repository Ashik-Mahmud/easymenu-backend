import {
    Injectable,
    InternalServerErrorException,
    UnauthorizedException
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role, SubscriptionStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtPayload } from './auth.types';
import { LoginDto } from './dto/login.dto';
import { RegisterHotelDto } from './dto/register-hotel.dto';

const TRIAL_LENGTH_DAYS = 14;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) { }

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

    return {
      accessToken: await this.jwtService.signAsync(payload),
      user: profile,
    };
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

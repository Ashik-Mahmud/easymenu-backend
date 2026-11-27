import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterHotelDto } from './dto/register-hotel.dto';
import { JwtPayload } from './auth.types';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async registerHotel(dto: RegisterHotelDto) {
    const password = await bcrypt.hash(dto.password, 12);
    const registration = await this.prisma.$transaction(async (transaction) => {
      const plan = await transaction.subscriptionPlan.findUnique({
        where: { name: 'Free Trial' },
      });
      if (!plan || !plan.isActive) {
        throw new NotFoundException(
          'The Free Trial plan is not available for registration.',
        );
      }

      const slug = await this.createUniqueSlug(transaction, dto.hotelName);
      const hotel = await transaction.hotel.create({
        data: {
          name: dto.hotelName.trim(),
          slogan: dto.slogan?.trim(),
          slug,
          phone: dto.hotelPhone,
          address: dto.address?.trim(),
        },
      });
      const user = await transaction.user.create({
        data: {
          hotelId: hotel.id,
          name: dto.ownerName.trim(),
          phone: dto.ownerPhone,
          email: dto.email?.toLowerCase(),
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
        },
      });

      const startDate = new Date();
      const endDate = new Date(startDate);
      endDate.setDate(endDate.getDate() + 14);
      const subscription = await transaction.subscription.create({
        data: {
          hotelId: hotel.id,
          planId: plan.id,
          status: 'TRIALING',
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

      await transaction.activityLog.create({
        data: {
          hotelId: hotel.id,
          userId: user.id,
          action: 'HOTEL_REGISTERED',
          entityType: 'Hotel',
          entityId: hotel.id,
          details: { slug: hotel.slug },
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
      user: registration.user,
      hotel: registration.hotel,
      subscription: registration.subscription,
    };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findFirst({
      where: { phone: dto.phone, deletedAt: null },
      include: {
        hotel: {
          include: {
            subscription: {
              include: { plan: true },
            },
          },
        },
      },
    });

    if (
      !user ||
      !user.isActive ||
      !(await bcrypt.compare(dto.password, user.password))
    ) {
      throw new UnauthorizedException('Invalid phone or password.');
    }
    if (user.hotelId && !user.hotel?.isActive) {
      throw new UnauthorizedException('This hotel account is inactive.');
    }

    const payload: JwtPayload = {
      sub: user.id,
      hotelId: user.hotelId,
      role: user.role,
      phone: user.phone,
    };

    const { password: _password, ...profile } = user;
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

    return user;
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

    while (await transaction.hotel.findUnique({ where: { slug } })) {
      slug = `${baseSlug}-${suffix}`;
      suffix += 1;
    }

    return slug;
  }
}
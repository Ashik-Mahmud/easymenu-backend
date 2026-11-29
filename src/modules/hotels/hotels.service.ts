import {
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { paginated } from '../../common/utils/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { UpdateHotelDto } from './dto/hotel.dto';

const HOTEL_SELECT = {
  id: true,
  name: true,
  slogan: true,
  slug: true,
  logoUrl: true,
  address: true,
  phone: true,
  currency: true,
  vatPercentage: true,
  requireTableUnlock: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  subscription: {
    select: {
      id: true,
      status: true,
      startDate: true,
      endDate: true,
      billingCycle: true,
      plan: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.HotelSelect;

@Injectable()
export class HotelsService {
  constructor(private readonly prisma: PrismaService) {}

  async getMyHotel(hotelId: string | null) {
    if (!hotelId) {
      throw new ForbiddenException('A hotel account is required.');
    }

    const hotel = await this.prisma.hotel.findFirst({
      where: { id: hotelId, deletedAt: null },
      select: HOTEL_SELECT,
    });
    if (!hotel) {
      throw new NotFoundException('Hotel not found.');
    }
    return hotel;
  }

  async updateMyHotel(hotelId: string | null, dto: UpdateHotelDto) {
    if (!hotelId) {
      throw new ForbiddenException('A hotel account is required.');
    }

    const data: Prisma.HotelUpdateManyMutationInput = {};
    if (dto.name !== undefined) data.name = dto.name?.trim();
    if (dto.slogan !== undefined) data.slogan = dto.slogan?.trim() || null;
    if (dto.logoUrl !== undefined) data.logoUrl = dto.logoUrl?.trim() || null;
    if (dto.address !== undefined) data.address = dto.address?.trim() || null;
    if (dto.phone !== undefined) data.phone = dto.phone?.trim();
    if (dto.currency !== undefined) {
      data.currency = dto.currency?.trim().toUpperCase();
    }
    if (dto.vatPercentage !== undefined) {
      data.vatPercentage = dto.vatPercentage;
    }
    if (dto.requireTableUnlock !== undefined) {
      data.requireTableUnlock = dto.requireTableUnlock;
    }

    const result = await this.prisma.hotel.updateMany({
      where: { id: hotelId, deletedAt: null },
      data,
    });
    if (result.count === 0) {
      throw new NotFoundException('Hotel not found.');
    }
    return this.getMyHotel(hotelId);
  }

  async listHotels(query: PaginationDto) {
    const page = query.page;
    const limit = query.limit;
    const where: Prisma.HotelWhereInput = {
      deletedAt: null,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search.trim(), mode: 'insensitive' } },
              { slug: { contains: query.search.trim(), mode: 'insensitive' } },
              { phone: { contains: query.search.trim() } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.hotel.findMany({
        where,
        select: HOTEL_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.hotel.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  async updateHotelStatus(id: string, isActive: boolean) {
    const result = await this.prisma.hotel.updateMany({
      where: { id, deletedAt: null },
      data: { isActive },
    });
    if (result.count === 0) {
      throw new NotFoundException('Hotel not found.');
    }
    return this.prisma.hotel.findUniqueOrThrow({
      where: { id },
      select: HOTEL_SELECT,
    });
  }
}

import * as bcrypt from 'bcrypt';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role, SubscriptionStatus } from '@prisma/client';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { paginated } from '../../common/utils/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AttendanceDto,
  AttendanceQueryDto,
  CreateSalaryPaymentDto,
  CreateStaffDto,
  SalaryPaymentQueryDto,
  UpdateStaffDto,
} from './dto/hr.dto';

const STAFF_ROLES = [Role.MANAGER, Role.CHEF, Role.WAITER];
const STAFF_SELECT = {
  id: true,
  hotelId: true,
  name: true,
  phone: true,
  email: true,
  role: true,
  baseSalary: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class HrService {
  constructor(private readonly prisma: PrismaService) {}

  async createStaff(hotelId: string | null, dto: CreateStaffDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const password = await bcrypt.hash(dto.password, 12);
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const hotels = await transaction.$queryRaw<{ id: string }[]>`
          SELECT "id"
          FROM "Hotel"
          WHERE "id" = ${hotelId}::uuid
            AND "isActive" = true
            AND "deletedAt" IS NULL
          FOR UPDATE
        `;
        if (!hotels.length) {
          throw new ForbiddenException('An active hotel is required.');
        }

        const subscription = await transaction.subscription.findUnique({
          where: { hotelId },
          select: {
            status: true,
            endDate: true,
            plan: { select: { maxStaff: true } },
          },
        });
        if (
          !subscription ||
          (subscription.status !== SubscriptionStatus.ACTIVE &&
            subscription.status !== SubscriptionStatus.TRIALING) ||
          subscription.endDate <= new Date()
        ) {
          throw new ForbiddenException('An active subscription is required.');
        }

        const staffCount = await transaction.user.count({
          where: {
            hotelId,
            role: { in: STAFF_ROLES },
            isActive: true,
            deletedAt: null,
          },
        });
        if (staffCount >= subscription.plan.maxStaff) {
          throw new ForbiddenException(
            'Your plan staff limit has been reached.',
          );
        }

        return transaction.user.create({
          data: {
            hotelId,
            name: dto.name.trim(),
            phone: dto.phone.trim(),
            email: dto.email?.trim().toLowerCase() || null,
            password,
            role: dto.role,
            baseSalary: dto.baseSalary ?? 0,
          },
          select: STAFF_SELECT,
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'A user with this phone number or email already exists.',
        );
      }
      throw error;
    }
  }

  async listStaff(hotelId: string | null, query: PaginationDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const page = query.page;
    const limit = query.limit;
    const where: Prisma.UserWhereInput = {
      hotelId,
      role: { in: STAFF_ROLES },
      deletedAt: null,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search.trim(), mode: 'insensitive' } },
              { phone: { contains: query.search.trim() } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: STAFF_SELECT,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  async updateStaff(hotelId: string | null, id: string, dto: UpdateStaffDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const data: Prisma.UserUpdateManyMutationInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.phone !== undefined) data.phone = dto.phone.trim();
    if (dto.email !== undefined)
      data.email = dto.email.trim().toLowerCase() || null;
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.baseSalary !== undefined) data.baseSalary = dto.baseSalary;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.password) data.password = await bcrypt.hash(dto.password, 12);

    const result = await this.prisma.user.updateMany({
      where: {
        id,
        hotelId,
        role: { in: STAFF_ROLES },
        deletedAt: null,
      },
      data,
    });
    if (!result.count) throw new NotFoundException('Staff member not found.');
    return this.prisma.user.findFirstOrThrow({
      where: { id, hotelId, deletedAt: null },
      select: STAFF_SELECT,
    });
  }

  async removeStaff(hotelId: string | null, id: string) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const result = await this.prisma.user.updateMany({
      where: {
        id,
        hotelId,
        role: { in: STAFF_ROLES },
        deletedAt: null,
      },
      data: { deletedAt: new Date(), isActive: false },
    });
    if (!result.count) throw new NotFoundException('Staff member not found.');
    return { id, deletedAt: true };
  }

  async createAttendance(hotelId: string | null, dto: AttendanceDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    await this.ensureStaff(hotelId, dto.userId);
    if (
      dto.checkIn &&
      dto.checkOut &&
      new Date(dto.checkIn) > new Date(dto.checkOut)
    ) {
      throw new BadRequestException('checkIn must be before checkOut.');
    }
    return this.prisma.attendance.create({
      data: {
        userId: dto.userId,
        date: new Date(dto.date),
        status: dto.status.trim().toUpperCase(),
        checkIn: dto.checkIn ? new Date(dto.checkIn) : null,
        checkOut: dto.checkOut ? new Date(dto.checkOut) : null,
      },
      select: {
        id: true,
        userId: true,
        date: true,
        status: true,
        checkIn: true,
        checkOut: true,
        user: { select: STAFF_SELECT },
      },
    });
  }

  async listAttendance(hotelId: string | null, query: AttendanceQueryDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const page = query.page;
    const limit = query.limit;
    const start = query.startDate
      ? new Date(`${query.startDate}T00:00:00.000Z`)
      : undefined;
    const end = query.endDate
      ? new Date(`${query.endDate}T23:59:59.999Z`)
      : undefined;
    if (start && end && start > end) {
      throw new BadRequestException('startDate must be before endDate.');
    }
    const where: Prisma.AttendanceWhereInput = {
      user: {
        is: {
          hotelId,
          deletedAt: null,
          ...(query.userId ? { id: query.userId } : {}),
        },
      },
      ...(start || end
        ? {
            date: {
              ...(start ? { gte: start } : {}),
              ...(end ? { lte: end } : {}),
            },
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.attendance.findMany({
        where,
        select: {
          id: true,
          userId: true,
          date: true,
          status: true,
          checkIn: true,
          checkOut: true,
          user: { select: STAFF_SELECT },
        },
        orderBy: { date: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.attendance.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  async createSalaryPayment(
    hotelId: string | null,
    dto: CreateSalaryPaymentDto,
  ) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    await this.ensureStaff(hotelId, dto.userId);
    if ((dto.deduction ?? 0) > dto.amount + (dto.bonus ?? 0)) {
      throw new BadRequestException(
        'Salary deductions cannot exceed the amount and bonus.',
      );
    }
    return this.prisma.salaryPayment.create({
      data: {
        userId: dto.userId,
        amount: dto.amount,
        bonus: dto.bonus ?? 0,
        deduction: dto.deduction ?? 0,
        salaryMonth: dto.salaryMonth.trim(),
      },
      select: {
        id: true,
        userId: true,
        amount: true,
        bonus: true,
        deduction: true,
        salaryMonth: true,
        paidAt: true,
        user: { select: STAFF_SELECT },
      },
    });
  }

  async listSalaryPayments(
    hotelId: string | null,
    query: SalaryPaymentQueryDto,
  ) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const page = query.page;
    const limit = query.limit;
    const where: Prisma.SalaryPaymentWhereInput = {
      user: {
        is: {
          hotelId,
          deletedAt: null,
          ...(query.userId ? { id: query.userId } : {}),
        },
      },
      ...(query.salaryMonth ? { salaryMonth: query.salaryMonth } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.salaryPayment.findMany({
        where,
        select: {
          id: true,
          userId: true,
          amount: true,
          bonus: true,
          deduction: true,
          salaryMonth: true,
          paidAt: true,
          user: { select: STAFF_SELECT },
        },
        orderBy: { paidAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.salaryPayment.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  private async ensureStaff(hotelId: string, userId: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        hotelId,
        role: { in: STAFF_ROLES },
        isActive: true,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!user)
      throw new NotFoundException('Active hotel staff member not found.');
  }
}

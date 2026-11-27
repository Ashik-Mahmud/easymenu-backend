import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { paginated } from '../../common/utils/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AccountingSummaryQueryDto,
  CreateExpenseDto,
  ExpenseQueryDto,
  UpdateExpenseDto,
} from './dto/accounting.dto';

@Injectable()
export class AccountingService {
  constructor(private readonly prisma: PrismaService) {}

  async createExpense(hotelId: string | null, dto: CreateExpenseDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    return this.prisma.expense.create({
      data: {
        hotelId,
        category: dto.category.trim(),
        title: dto.title.trim(),
        amount: dto.amount,
        note: dto.note?.trim() || null,
        expenseDate: dto.expenseDate ? new Date(dto.expenseDate) : new Date(),
      },
    });
  }

  async listExpenses(hotelId: string | null, query: ExpenseQueryDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const page = query.page;
    const limit = query.limit;
    const dateRange = createDateRange(query.startDate, query.endDate);
    const where: Prisma.ExpenseWhereInput = {
      hotelId,
      ...(query.category
        ? { category: { equals: query.category.trim(), mode: 'insensitive' } }
        : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search.trim(), mode: 'insensitive' } },
              {
                category: {
                  contains: query.search.trim(),
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
      ...(dateRange ? { expenseDate: dateRange } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.expense.findMany({
        where,
        orderBy: { expenseDate: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.expense.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  async updateExpense(
    hotelId: string | null,
    id: string,
    dto: UpdateExpenseDto,
  ) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const data: Prisma.ExpenseUpdateManyMutationInput = {};
    if (dto.category !== undefined) data.category = dto.category.trim();
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.amount !== undefined) data.amount = dto.amount;
    if (dto.note !== undefined) data.note = dto.note.trim() || null;
    if (dto.expenseDate !== undefined) {
      data.expenseDate = new Date(dto.expenseDate);
    }

    const result = await this.prisma.expense.updateMany({
      where: { id, hotelId },
      data,
    });
    if (!result.count) throw new NotFoundException('Expense not found.');
    return this.prisma.expense.findFirstOrThrow({ where: { id, hotelId } });
  }

  async removeExpense(hotelId: string | null, id: string) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const result = await this.prisma.expense.deleteMany({
      where: { id, hotelId },
    });
    if (!result.count) throw new NotFoundException('Expense not found.');
    return { id, deleted: true };
  }

  async summary(hotelId: string | null, query: AccountingSummaryQueryDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const { gte, lte } = createSummaryRange(query.startDate, query.endDate);
    const [sales, expenses, salaries] = await this.prisma.$transaction([
      this.prisma.order.aggregate({
        where: {
          hotelId,
          paymentStatus: 'PAID',
          createdAt: { gte, lte },
        },
        _sum: { grandTotal: true },
      }),
      this.prisma.expense.aggregate({
        where: { hotelId, expenseDate: { gte, lte } },
        _sum: { amount: true },
      }),
      this.prisma.salaryPayment.aggregate({
        where: {
          paidAt: { gte, lte },
          user: { hotelId, deletedAt: null },
        },
        _sum: { amount: true, bonus: true, deduction: true },
      }),
    ]);
    const totalSales = sales._sum.grandTotal ?? 0;
    const totalExpenses = expenses._sum.amount ?? 0;
    const totalSalariesPaid =
      (salaries._sum.amount ?? 0) +
      (salaries._sum.bonus ?? 0) -
      (salaries._sum.deduction ?? 0);

    return {
      startDate: gte,
      endDate: lte,
      totalSales: roundMoney(totalSales),
      totalExpenses: roundMoney(totalExpenses),
      totalSalariesPaid: roundMoney(totalSalariesPaid),
      netProfit: roundMoney(totalSales - totalExpenses - totalSalariesPaid),
    };
  }
}

function createDateRange(startDate?: string, endDate?: string) {
  if (!startDate && !endDate) return undefined;
  const gte = startDate ? new Date(startDate) : undefined;
  const lte = endDate ? new Date(endDate) : undefined;
  if (gte && lte && gte > lte) {
    throw new BadRequestException('startDate must be before endDate.');
  }
  return { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) };
}

function createSummaryRange(startDate?: string, endDate?: string) {
  const now = new Date();
  const gte = startDate
    ? new Date(startDate)
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const lte = endDate ? new Date(endDate) : now;
  if (gte > lte) {
    throw new BadRequestException('startDate must be before endDate.');
  }
  return { gte, lte };
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

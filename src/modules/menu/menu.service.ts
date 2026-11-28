import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { paginated } from '../../common/utils/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import {
    CreateCategoryDto,
    CreateMenuItemDto,
    MenuItemQueryDto,
    UpdateCategoryDto,
    UpdateMenuItemDto,
} from './dto/menu.dto';

@Injectable()
export class MenuService {
  constructor(private readonly prisma: PrismaService) {}

  async createCategory(hotelId: string | null, dto: CreateCategoryDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    return this.prisma.category.create({
      data: {
        hotelId,
        name: dto.name.trim(),
        sortOrder: dto.sortOrder ?? 0,
      },
    });
  }

  async listCategories(hotelId: string | null, query: PaginationDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const page = query.page;
    const limit = query.limit;
    const where: Prisma.CategoryWhereInput = {
      hotelId,
      // isActive: true,
      
      ...(query.search
        ? { name: { contains: query.search.trim(), mode: 'insensitive' } }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.category.findMany({
        where,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.category.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  async updateCategory(
    hotelId: string | null,
    id: string,
    dto: UpdateCategoryDto,
  ) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const data: Prisma.CategoryUpdateManyMutationInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.sortOrder !== undefined) data.sortOrder = dto.sortOrder;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    const result = await this.prisma.category.updateMany({
      where: { id, hotelId },
      data,
    });
    if (!result.count) throw new NotFoundException('Category not found.');
    return this.prisma.category.findFirstOrThrow({ where: { id, hotelId } });
  }

  async removeCategory(hotelId: string | null, id: string) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const result = await this.prisma.category.updateMany({
      where: { id, hotelId },
      data: { isActive: false },
    });
    if (!result.count) throw new NotFoundException('Category not found.');
    await this.prisma.menuItem.updateMany({
      where: { hotelId, categoryId: id, deletedAt: null },
      data: { isAvailable: false },
    });
    return { id, isActive: false };
  }

  async createItem(hotelId: string | null, dto: CreateMenuItemDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const category = await this.prisma.category.findFirst({
      where: { id: dto.categoryId, hotelId, isActive: true },
      select: { id: true },
    });
    if (!category) throw new BadRequestException('Active category not found.');

    return this.prisma.menuItem.create({
      data: {
        hotelId,
        categoryId: category.id,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        price: dto.price,
        imageUrl: dto.imageUrl?.trim() || null,
        preparationTime: dto.preparationTime,
      },
    });
  }

  async listItems(hotelId: string | null, query: MenuItemQueryDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const page = query.page;
    const limit = query.limit;
    const where: Prisma.MenuItemWhereInput = {
      hotelId,
      deletedAt: null,
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.isAvailable !== undefined
        ? { isAvailable: query.isAvailable }
        : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search.trim(), mode: 'insensitive' } },
              {
                description: {
                  contains: query.search.trim(),
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.menuItem.findMany({
        where,
        include: { category: { select: { id: true, name: true } } },
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.menuItem.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  async updateItem(hotelId: string | null, id: string, dto: UpdateMenuItemDto) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    if (dto.categoryId) await this.ensureCategory(hotelId, dto.categoryId);

    const data: Prisma.MenuItemUncheckedUpdateManyInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.categoryId !== undefined) data.categoryId = dto.categoryId;
    if (dto.description !== undefined) {
      data.description = dto.description.trim() || null;
    }
    if (dto.price !== undefined) data.price = dto.price;
    if (dto.imageUrl !== undefined) data.imageUrl = dto.imageUrl.trim() || null;
    if (dto.preparationTime !== undefined) {
      data.preparationTime = dto.preparationTime;
    }
    const result = await this.prisma.menuItem.updateMany({
      where: { id, hotelId, deletedAt: null },
      data,
    });
    if (!result.count) throw new NotFoundException('Menu item not found.');
    return this.prisma.menuItem.findFirstOrThrow({
      where: { id, hotelId, deletedAt: null },
      include: { category: { select: { id: true, name: true } } },
    });
  }

  async updateAvailability(
    hotelId: string | null,
    id: string,
    isAvailable: boolean,
  ) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const result = await this.prisma.menuItem.updateMany({
      where: { id, hotelId, deletedAt: null },
      data: { isAvailable },
    });
    if (!result.count) throw new NotFoundException('Menu item not found.');
    return this.prisma.menuItem.findFirstOrThrow({
      where: { id, hotelId, deletedAt: null },
    });
  }

  async removeItem(hotelId: string | null, id: string) {
    if (!hotelId) throw new ForbiddenException('A hotel account is required.');
    const result = await this.prisma.menuItem.updateMany({
      where: { id, hotelId, deletedAt: null },
      data: { deletedAt: new Date(), isAvailable: false },
    });
    if (!result.count) throw new NotFoundException('Menu item not found.');
    return { id, deletedAt: true };
  }

  private async ensureCategory(hotelId: string, categoryId: string) {
    const category = await this.prisma.category.findFirst({
      where: { id: categoryId, hotelId, isActive: true },
      select: { id: true },
    });
    if (!category) throw new BadRequestException('Active category not found.');
  }
}

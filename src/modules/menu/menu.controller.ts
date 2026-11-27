import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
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
import { LogAction, Role } from '@prisma/client';
import { ActivityLogInterceptor } from '../../common/interceptors/activity-log.interceptor';
import { LogActivity } from '../../common/decorators/activity-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { JwtPayload } from '../auth/auth.types';
import {
  CreateCategoryDto,
  CreateMenuItemDto,
  MenuItemQueryDto,
  UpdateCategoryDto,
  UpdateMenuItemDto,
  UpdateAvailabilityDto,
} from './dto/menu.dto';
import { MenuService } from './menu.service';

@ApiTags('Menu')
@ApiBearerAuth('JWT-auth')
@Controller('menu')
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  /** Create a category for this hotel. */
  @Post('categories')
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.CREATE,
    entityType: 'Category',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Menu category ${data?.name ?? 'Unknown'} created.`;
    },
    recordId: (_req, res) => (res?.data ?? res)?.id,
  })
  @ApiOperation({ summary: 'Create a menu category' })
  @ApiCreatedResponse({ description: 'Category created.' })
  createCategory(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateCategoryDto,
  ) {
    return this.menuService.createCategory(user.hotelId, dto);
  }

  /** List active categories for this hotel. */
  @Get('categories')
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'List menu categories' })
  @ApiOkResponse({ description: 'Paginated categories.' })
  listCategories(
    @CurrentUser() user: JwtPayload,
    @Query() query: PaginationDto,
  ) {
    return this.menuService.listCategories(user.hotelId, query);
  }

  /** Update a category owned by this hotel. */
  @Patch('categories/:id')
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'Category',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Menu category ${data?.name ?? req.params.id} updated.`;
    },
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Update a menu category' })
  @ApiOkResponse({ description: 'Category updated.' })
  @ApiResponse({ status: 404, description: 'Category not found.' })
  updateCategory(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.menuService.updateCategory(user.hotelId, id, dto);
  }

  /** Deactivate a category and hide its active items. */
  @Delete('categories/:id')
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.DELETE,
    entityType: 'Category',
    details: (req) => `Menu category ${req.params.id} deactivated.`,
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Deactivate a menu category' })
  @ApiOkResponse({ description: 'Category deactivated.' })
  @ApiResponse({ status: 404, description: 'Category not found.' })
  removeCategory(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.menuService.removeCategory(user.hotelId, id);
  }

  /** Create an item under an active category owned by the tenant. */
  @Post('items')
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.CREATE,
    entityType: 'MenuItem',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Menu item ${data?.name ?? 'Unknown'} created.`;
    },
    recordId: (_req, res) => (res?.data ?? res)?.id,
  })
  @ApiOperation({ summary: 'Create a menu item' })
  @ApiCreatedResponse({ description: 'Menu item created.' })
  @ApiResponse({ status: 400, description: 'Active category not found.' })
  createItem(@CurrentUser() user: JwtPayload, @Body() dto: CreateMenuItemDto) {
    return this.menuService.createItem(user.hotelId, dto);
  }

  /** List tenant menu items with optional category, availability, and search filters. */
  @Get('items')
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'List menu items' })
  @ApiOkResponse({ description: 'Paginated menu items.' })
  listItems(@CurrentUser() user: JwtPayload, @Query() query: MenuItemQueryDto) {
    return this.menuService.listItems(user.hotelId, query);
  }

  /** Update a menu item owned by the tenant. */
  @Patch('items/:id')
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'MenuItem',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Menu item ${data?.name ?? req.params.id} updated.`;
    },
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Update a menu item' })
  @ApiOkResponse({ description: 'Menu item updated.' })
  @ApiResponse({ status: 404, description: 'Menu item not found.' })
  updateItem(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMenuItemDto,
  ) {
    return this.menuService.updateItem(user.hotelId, id, dto);
  }

  /** Soft-delete a menu item. */
  @Delete('items/:id')
  @Roles(Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.DELETE,
    entityType: 'MenuItem',
    details: (req) => `Menu item ${req.params.id} deleted.`,
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Soft-delete a menu item' })
  @ApiOkResponse({ description: 'Menu item deleted.' })
  @ApiResponse({ status: 404, description: 'Menu item not found.' })
  removeItem(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.menuService.removeItem(user.hotelId, id);
  }

  /** Toggle menu item availability, including from the kitchen view. */
  @Patch('items/:id/availability')
  @Roles(Role.OWNER, Role.MANAGER, Role.CHEF)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.UPDATE,
    entityType: 'MenuItem',
    details: (req, res) => {
      const data = res?.data ?? res;
      return `Menu item ${req.params.id} availability set to ${data?.isAvailable}.`;
    },
    recordId: (req) => req.params.id,
  })
  @ApiOperation({ summary: 'Toggle a menu item availability' })
  @ApiOkResponse({ description: 'Availability updated.' })
  @ApiResponse({ status: 404, description: 'Menu item not found.' })
  updateAvailability(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAvailabilityDto,
  ) {
    return this.menuService.updateAvailability(
      user.hotelId,
      id,
      dto.isAvailable,
    );
  }
}

import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  Min,
  Max,
  Matches,
  ValidateNested,
} from 'class-validator';
import {
  OrderStatus,
  OrderType,
  PaymentStatus,
  ServiceRequestType,
} from '@prisma/client';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class OrderQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;

  @ApiPropertyOptional({ enum: PaymentStatus })
  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @ApiPropertyOptional({ example: 'table-uuid' })
  @IsOptional()
  @IsUUID()
  tableId?: string;

  @ApiPropertyOptional({ example: '2026-11-01T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-11-30T23:59:59.999Z' })
  @IsOptional()
  @IsDateString()
  endDate?: string;
}

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: OrderStatus, example: OrderStatus.PREPARING })
  @IsEnum(OrderStatus)
  status!: OrderStatus;
}

export class PayOrderDto {
  @ApiProperty({ example: 'CASH', maxLength: 40 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  paymentMethod!: string;

  @ApiPropertyOptional({ example: 50, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discount?: number;
}

export class OrderItemInputDto {
  @ApiProperty({ example: 'menu-item-uuid' })
  @IsUUID()
  menuItemId!: string;

  @ApiProperty({ example: 2, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  quantity!: number;
}

function trimToNull(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  return value.trim() || null;
}

export class CreateOrderDto {
  @ApiProperty({ enum: OrderType, example: OrderType.DINE_IN })
  @IsEnum(OrderType)
  orderType!: OrderType;

  @ApiPropertyOptional({ example: 'table-uuid' })
  @IsOptional()
  @IsUUID()
  tableId?: string | null;

  @ApiPropertyOptional({ example: 'Nusrat Jahan', maxLength: 120 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimToNull(value))
  @IsString()
  @MaxLength(120)
  customerName?: string | null;

  @ApiPropertyOptional({ example: '+8801712345678' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimToNull(value))
  @Matches(/^\+?[0-9]{8,15}$/)
  customerPhone?: string | null;

  @ApiPropertyOptional({ example: 'No onions, please.' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimToNull(value))
  @IsString()
  @MaxLength(500)
  customerNote?: string | null;

  @ApiProperty({ type: [OrderItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items!: OrderItemInputDto[];
}

export class AddOrderItemsDto {
  @ApiProperty({ type: [OrderItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items!: OrderItemInputDto[];
}

export class ServiceRequestQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ServiceRequestType })
  @IsOptional()
  @IsEnum(ServiceRequestType)
  type?: ServiceRequestType;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  isResolved?: boolean;
}

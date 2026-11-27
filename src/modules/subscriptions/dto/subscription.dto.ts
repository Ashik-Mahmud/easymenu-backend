import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PlanBillingCycle } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  Matches,
} from 'class-validator';

export class CreateSubscriptionPlanDto {
  @ApiProperty({ example: 'Basic', maxLength: 80 })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({ example: 'For small cafes', maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiProperty({ example: 999, minimum: 0 })
  @IsInt()
  @Min(0)
  monthlyPrice!: number;

  @ApiProperty({ example: 9990, minimum: 0 })
  @IsInt()
  @Min(0)
  yearlyPrice!: number;

  @ApiProperty({ example: 15, minimum: 1 })
  @IsInt()
  @Min(1)
  maxTables!: number;

  @ApiProperty({ example: 10, minimum: 1 })
  @IsInt()
  @Min(1)
  maxStaff!: number;

  @ApiPropertyOptional({ example: false, default: false })
  @IsOptional()
  @IsBoolean()
  hasAnalytics?: boolean;
}

export class UpdateSubscriptionPlanDto {
  @ApiPropertyOptional({ example: 'Basic', maxLength: 80 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ example: 'For small cafes', maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiPropertyOptional({ example: 1099, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  monthlyPrice?: number;

  @ApiPropertyOptional({ example: 10990, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  yearlyPrice?: number;

  @ApiPropertyOptional({ example: 20, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  maxTables?: number;

  @ApiPropertyOptional({ example: 15, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  maxStaff?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  hasAnalytics?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class RenewSubscriptionDto {
  @ApiProperty({ example: 'plan-uuid' })
  @IsString()
  @Matches(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  )
  planId!: string;

  @ApiProperty({ enum: PlanBillingCycle, example: PlanBillingCycle.MONTHLY })
  @IsEnum(PlanBillingCycle)
  billingCycle!: PlanBillingCycle;

  @ApiProperty({ example: 'BANK_TRANSFER', maxLength: 60 })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  paymentMethod!: string;

  @ApiPropertyOptional({ example: 'TXN-2026-001' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  transactionId?: string;

  @ApiPropertyOptional({
    example: 'hotel-uuid',
    description: 'Required only for SUPER_ADMIN renewals.',
  })
  @IsOptional()
  @IsString()
  @Matches(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  )
  hotelId?: string;
}

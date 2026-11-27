import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

const staffRoles = [Role.MANAGER, Role.CHEF, Role.WAITER];

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function normalizeOptionalEmail(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  return value.trim().toLowerCase() || null;
}

export class CreateStaffDto {
  @ApiProperty({ example: 'Samira Akter', maxLength: 120 })
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: '+8801812345678' })
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @Matches(/^\+?[0-9]{8,15}$/)
  phone!: string;

  @ApiPropertyOptional({ example: 'samira@cafedhaka.com' })
  @Transform(({ value }: { value: unknown }) => normalizeOptionalEmail(value))
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiProperty({ example: 'WAITER', enum: staffRoles })
  @IsEnum(Role)
  @IsIn(staffRoles)
  role!: Role;

  @ApiProperty({
    example: 'strong-staff-password',
    minLength: 8,
    maxLength: 72,
  })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;

  @ApiPropertyOptional({ example: 18000, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  baseSalary?: number;
}

export class UpdateStaffDto {
  @ApiPropertyOptional({ example: 'Samira Akter', maxLength: 120 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ example: '+8801812345678' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @Matches(/^\+?[0-9]{8,15}$/)
  phone?: string;

  @ApiPropertyOptional({ example: 'samira@cafedhaka.com' })
  @Transform(({ value }: { value: unknown }) => normalizeOptionalEmail(value))
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({ example: 'CHEF', enum: staffRoles })
  @IsOptional()
  @IsEnum(Role)
  @IsIn(staffRoles)
  role?: Role;

  @ApiPropertyOptional({
    example: 'new-strong-password',
    minLength: 8,
    maxLength: 72,
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password?: string;

  @ApiPropertyOptional({ example: 20000, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  baseSalary?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsIn([true, false])
  isActive?: boolean;
}

export class AttendanceDto {
  @ApiProperty({ example: 'staff-user-uuid' })
  @IsUUID()
  userId!: string;

  @ApiProperty({ example: '2026-11-28' })
  @IsDateString()
  date!: string;

  @ApiProperty({
    example: 'PRESENT',
    enum: ['PRESENT', 'ABSENT', 'LATE', 'LEAVE'],
  })
  @IsString()
  @IsIn(['PRESENT', 'ABSENT', 'LATE', 'LEAVE'])
  status!: string;

  @ApiPropertyOptional({ example: '2026-11-28T09:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  checkIn?: string;

  @ApiPropertyOptional({ example: '2026-11-28T18:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  checkOut?: string;
}

export class AttendanceQueryDto extends PaginationDto {
  @ApiPropertyOptional({ example: 'staff-user-uuid' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ example: '2026-11-01' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-11-30' })
  @IsOptional()
  @IsDateString()
  endDate?: string;
}

export class CreateSalaryPaymentDto {
  @ApiProperty({ example: 'staff-user-uuid' })
  @IsUUID()
  userId!: string;

  @ApiProperty({ example: 18000, minimum: 0 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount!: number;

  @ApiPropertyOptional({ example: 1000, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  bonus?: number;

  @ApiPropertyOptional({ example: 500, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  deduction?: number;

  @ApiProperty({ example: '2026-11', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' })
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  salaryMonth!: string;
}

export class SalaryPaymentQueryDto extends PaginationDto {
  @ApiPropertyOptional({ example: '2026-11' })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  salaryMonth?: string;

  @ApiPropertyOptional({ example: 'staff-user-uuid' })
  @IsOptional()
  @IsUUID()
  userId?: string;
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
    IsEmail,
    IsNotEmpty,
    IsOptional,
    IsString,
    Matches,
    MaxLength,
    MinLength,
} from 'class-validator';

export class RegisterHotelDto {
  @ApiProperty({ example: 'Cafe Dhaka', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  hotelName!: string;

  @ApiPropertyOptional({ example: 'Fresh flavors, every day', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  slogan?: string;

  @ApiProperty({ example: '+8801712345678' })
  @IsString()
  @Matches(/^\+?[0-9]{8,15}$/)
  hotelPhone!: string;

  @ApiPropertyOptional({ example: '12 Gulshan Avenue, Dhaka', maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiProperty({ example: 'Ayesha Rahman', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  ownerName!: string;

  @ApiProperty({ example: '+8801812345678' })
  @IsString()
  @Matches(/^\+?[0-9]{8,15}$/)
  ownerPhone!: string;

  @ApiPropertyOptional({ example: 'owner@cafedhaka.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiProperty({ example: 'a-strong-password', minLength: 8, maxLength: 72 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;
}
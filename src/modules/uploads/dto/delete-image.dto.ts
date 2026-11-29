import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MinLength } from 'class-validator';

export class DeleteImageDto {
  @ApiPropertyOptional({ example: 'easymenu/hotel-id/image-id' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  publicId?: string;

  @ApiPropertyOptional({ example: 'easymenu/hotel-id/image-id' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  filename?: string;

  @ApiPropertyOptional({
    example: 'https://res.cloudinary.com/demo/image/upload/v123/image.jpg',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  url?: string;
}

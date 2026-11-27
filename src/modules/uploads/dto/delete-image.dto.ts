import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class DeleteImageDto {
  @ApiProperty({ example: '74c3ec27-8080-48b4-a0dd-b3eb3f888db2.webp' })
  @IsString()
  @Matches(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i,
  )
  filename!: string;
}

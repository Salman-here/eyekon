import {
  IsString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsMongoId,
  IsBoolean,
  Min,
  Max,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateTimelineDto {
  @ApiProperty({ description: 'Timeline name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'Timeline description' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiPropertyOptional({ description: 'Cover image URL' })
  @IsOptional()
  @IsString()
  coverImage?: string;

  @ApiPropertyOptional({ description: 'Timeline category' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ description: 'Whether timeline is public', default: true })
  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @ApiProperty({ description: 'Organization ID' })
  @IsMongoId()
  @IsNotEmpty()
  organizationId: string;

  @ApiProperty({ description: 'Total number of chapters', minimum: 1 })
  @IsNumber()
  @Min(1)
  totalChapters: number;

  @ApiPropertyOptional({
    description: 'Holder discount percentage (0-100)',
    minimum: 0,
    maximum: 100,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  holderDiscount?: number;
}

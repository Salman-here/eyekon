import {
  IsNumber,
  IsNotEmpty,
  IsBoolean,
  IsOptional,
  IsMongoId,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AddChapterDto {
  @ApiProperty({ description: 'Chapter number', minimum: 1 })
  @IsNumber()
  @Min(1)
  chapterNumber: number;

  @ApiProperty({ description: 'Identity ID for this chapter' })
  @IsMongoId()
  @IsNotEmpty()
  identityId: string;

  @ApiPropertyOptional({
    description: 'Requires ownership of previous chapter',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  requiresPrevious?: boolean;
}

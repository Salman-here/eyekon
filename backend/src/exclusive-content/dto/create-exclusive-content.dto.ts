import {
  IsEnum,
  IsMongoId,
  IsOptional,
  IsString,
  IsNumber,
  ValidateIf,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateExclusiveContentDto {
  @ApiProperty({ description: 'Content title' })
  @IsString()
  title: string;

  @ApiPropertyOptional({ description: 'Content description' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    enum: ['text', 'image', 'link', 'video', 'document'],
    description: 'Content type',
  })
  @IsEnum(['text', 'image', 'link', 'video', 'document'])
  type: 'text' | 'image' | 'link' | 'video' | 'document';

  @ApiPropertyOptional({ description: 'Text content (for type: text)' })
  @IsOptional()
  @IsString()
  contentText?: string;

  @ApiPropertyOptional({
    description: 'Content URL (for types: image, link, video, document)',
  })
  @IsOptional()
  @IsString()
  contentUrl?: string;

  @ApiProperty({
    enum: ['timeline', 'edition'],
    description: 'Access control type',
  })
  @IsEnum(['timeline', 'edition'])
  accessType: 'timeline' | 'edition';

  @ApiPropertyOptional({
    description: 'Required identity ID (for edition access type)',
  })
  @ValidateIf((o) => o.accessType === 'edition')
  @IsMongoId()
  requiredIdentityId?: string;

  @ApiPropertyOptional({
    description: 'Required timeline ID (for timeline access type)',
  })
  @ValidateIf((o) => o.accessType === 'timeline')
  @IsMongoId()
  requiredTimelineId?: string;

  @ApiPropertyOptional({
    description: 'Required edition number (for edition access type)',
  })
  @ValidateIf((o) => o.accessType === 'edition')
  @IsNumber()
  requiredEdition?: number;

  @ApiProperty({ description: 'Organization ID' })
  @IsMongoId()
  organizationId: string;
}

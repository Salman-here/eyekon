import {
  IsString,
  IsNotEmpty,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsNumber,
  IsArray,
  ValidateNested,
  IsMongoId,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

class AttributeSchemaDto {
  @ApiProperty({ description: 'Attribute name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({
    enum: ['string', 'number', 'boolean', 'date'],
    description: 'Attribute type',
  })
  @IsEnum(['string', 'number', 'boolean', 'date'])
  type: 'string' | 'number' | 'boolean' | 'date';

  @ApiProperty({ description: 'Is this attribute required' })
  @IsBoolean()
  required: boolean;

  @ApiPropertyOptional({ description: 'Attribute description' })
  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateCredentialTypeDto {
  @ApiProperty({ description: 'Credential type name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'Credential type description' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({ description: 'Organization ID' })
  @IsMongoId()
  @IsNotEmpty()
  organizationId: string;

  @ApiProperty({
    description: 'Credential attributes schema',
    type: [AttributeSchemaDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttributeSchemaDto)
  attributes: AttributeSchemaDto[];

  @ApiProperty({ description: 'Is the credential transferable' })
  @IsBoolean()
  transferable: boolean;

  @ApiProperty({
    enum: ['never', 'date', 'duration'],
    description: 'Expiry type',
  })
  @IsEnum(['never', 'date', 'duration'])
  expiryType: 'never' | 'date' | 'duration';

  @ApiPropertyOptional({
    description: 'Expiry duration in seconds (for duration type)',
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  expiryDuration?: number;
}

import {
  IsEnum,
  IsMongoId,
  IsOptional,
  IsString,
  IsNumber,
  IsDateString,
  IsArray,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateInvitationDto {
  @ApiProperty({
    enum: ['identity', 'credential'],
    description: 'Type of invitation',
  })
  @IsEnum(['identity', 'credential'])
  type: 'identity' | 'credential';

  @ApiProperty({ description: 'ID of the identity or credential type' })
  @IsMongoId()
  targetId: string;

  @ApiPropertyOptional({ description: 'Recipient wallet address' })
  @IsOptional()
  @IsString()
  recipientAddress?: string;

  @ApiPropertyOptional({ description: 'Maximum number of uses', default: 1 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  maxUses?: number;

  @ApiPropertyOptional({ description: 'Expiration date' })
  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @ApiPropertyOptional({ description: 'Template ID for invitation' })
  @IsOptional()
  @IsString()
  templateId?: string;
}

export class CreateBulkInvitationsDto {
  @ApiProperty({
    enum: ['identity', 'credential'],
    description: 'Type of invitation',
  })
  @IsEnum(['identity', 'credential'])
  type: 'identity' | 'credential';

  @ApiProperty({ description: 'ID of the identity or credential type' })
  @IsMongoId()
  targetId: string;

  @ApiProperty({
    description: 'Array of recipient wallet addresses',
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  recipientAddresses: string[];

  @ApiPropertyOptional({ description: 'Maximum number of uses per invitation' })
  @IsOptional()
  @IsNumber()
  @Min(1)
  maxUses?: number;

  @ApiPropertyOptional({ description: 'Expiration date' })
  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @ApiPropertyOptional({ description: 'Template ID for invitations' })
  @IsOptional()
  @IsString()
  templateId?: string;
}

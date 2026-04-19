import {
  IsEnum,
  IsMongoId,
  IsOptional,
  IsString,
  IsBoolean,
  IsObject,
  IsDateString,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateActivityDto {
  @ApiProperty({
    enum: [
      'identity_minted',
      'identity_claimed',
      'credential_issued',
      'credential_revoked',
      'transfer',
      'organization_created',
      'organization_updated',
      'timeline_created',
      'timeline_updated',
      'chapter_completed',
      'timeline_completed',
      'identity_updated',
      'system',
      'identity_purchased',
      'royalty_received',
      'payment_split',
      'withdrawal',
    ],
    description: 'Activity type',
  })
  @IsEnum([
    'identity_minted',
    'identity_claimed',
    'credential_issued',
    'credential_revoked',
    'transfer',
    'organization_created',
    'organization_updated',
    'timeline_created',
    'timeline_updated',
    'chapter_completed',
    'timeline_completed',
    'identity_updated',
    'system',
    'identity_purchased',
    'royalty_received',
    'payment_split',
    'withdrawal',
  ])
  type:
    | 'identity_minted'
    | 'identity_claimed'
    | 'credential_issued'
    | 'credential_revoked'
    | 'transfer'
    | 'organization_created'
    | 'organization_updated'
    | 'timeline_created'
    | 'timeline_updated'
    | 'chapter_completed'
    | 'timeline_completed'
    | 'identity_updated'
    | 'system'
    | 'identity_purchased'
    | 'royalty_received'
    | 'payment_split'
    | 'withdrawal';

  @ApiPropertyOptional({ description: 'Actor user ID' })
  @IsOptional()
  @IsMongoId()
  actorUserId?: string;

  @ApiPropertyOptional({ description: 'Actor wallet address' })
  @IsOptional()
  @IsString()
  actorAddress?: string;

  @ApiPropertyOptional({ description: 'Target user ID' })
  @IsOptional()
  @IsMongoId()
  targetUserId?: string;

  @ApiPropertyOptional({ description: 'Target wallet address' })
  @IsOptional()
  @IsString()
  targetAddress?: string;

  @ApiPropertyOptional({ description: 'Identity ID' })
  @IsOptional()
  @IsMongoId()
  identityId?: string;

  @ApiPropertyOptional({ description: 'Credential ID' })
  @IsOptional()
  @IsMongoId()
  credentialId?: string;

  @ApiPropertyOptional({ description: 'Organization ID' })
  @IsOptional()
  @IsMongoId()
  organizationId?: string;

  @ApiProperty({ description: 'Activity title' })
  @IsString()
  title: string;

  @ApiProperty({ description: 'Activity description' })
  @IsString()
  description: string;

  @ApiPropertyOptional({ description: 'Additional metadata' })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;

  @ApiPropertyOptional({ description: 'Is activity public', default: true })
  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @ApiPropertyOptional({ description: 'Activity timestamp' })
  @IsOptional()
  @IsDateString()
  timestamp?: string;
}

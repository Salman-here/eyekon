import {
  IsEnum,
  IsMongoId,
  IsOptional,
  IsString,
  IsNumber,
  IsDateString,
  IsObject,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateTransactionDto {
  @ApiProperty({
    enum: [
      'identity_purchase',
      'identity_claim',
      'credential_issue',
      'transfer',
      'timeline_creation',
      'chapter_addition',
      'timeline_update',
      'withdrawal_all',
      'withdrawal',
      'royalty_configuration',
      'organization_registration',
      'organization_member_add',
      'organization_member_remove',
      'organization_member_role_update',
      'organization_ownership_transfer',
      'organization_name_update',
      'organization_deactivation',
      'identity_creation',
      'credential_issuance',
      'royalty_payment',
    ],
    description: 'Transaction type',
  })
  @IsEnum([
    'identity_purchase',
    'identity_claim',
    'credential_issue',
    'transfer',
    'timeline_creation',
    'chapter_addition',
    'timeline_update',
    'withdrawal_all',
    'withdrawal',
    'royalty_configuration',
    'organization_registration',
    'organization_member_add',
    'organization_member_remove',
    'organization_member_role_update',
    'organization_ownership_transfer',
    'organization_name_update',
    'organization_deactivation',
    'identity_creation',
    'credential_issuance',
    'royalty_payment',
  ])
  type:
    | 'identity_purchase'
    | 'identity_claim'
    | 'credential_issue'
    | 'transfer'
    | 'timeline_creation'
    | 'chapter_addition'
    | 'timeline_update'
    | 'withdrawal_all'
    | 'withdrawal'
    | 'royalty_configuration'
    | 'organization_registration'
    | 'organization_member_add'
    | 'organization_member_remove'
    | 'organization_member_role_update'
    | 'organization_ownership_transfer'
    | 'organization_name_update'
    | 'organization_deactivation'
    | 'identity_creation'
    | 'credential_issuance'
    | 'royalty_payment';

  @ApiPropertyOptional({ description: 'From wallet address' })
  @IsOptional()
  @IsString()
  fromAddress?: string;

  @ApiProperty({ description: 'To wallet address' })
  @IsString()
  toAddress: string;

  @ApiPropertyOptional({ description: 'From user ID' })
  @IsOptional()
  @IsMongoId()
  fromUserId?: string;

  @ApiPropertyOptional({ description: 'To user ID' })
  @IsOptional()
  @IsMongoId()
  toUserId?: string;

  @ApiProperty({ description: 'Transaction hash' })
  @IsString()
  transactionHash: string;

  @ApiProperty({ description: 'Block number' })
  @IsNumber()
  blockNumber: number;

  @ApiProperty({ description: 'Amount in Wei (as string)' })
  @IsString()
  amount: string;

  @ApiProperty({ description: 'Gas used (as string)' })
  @IsString()
  gasUsed: string;

  @ApiProperty({ description: 'Gas price in Wei (as string)' })
  @IsString()
  gasPriceWei: string;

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

  @ApiPropertyOptional({
    enum: ['pending', 'confirmed', 'failed'],
    description: 'Transaction status',
    default: 'pending',
  })
  @IsOptional()
  @IsEnum(['pending', 'confirmed', 'failed'])
  status?: 'pending' | 'confirmed' | 'failed';

  @ApiPropertyOptional({ description: 'Additional transaction metadata' })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;

  @ApiPropertyOptional({ description: 'Transaction timestamp' })
  @IsOptional()
  @IsDateString()
  timestamp?: string;
}

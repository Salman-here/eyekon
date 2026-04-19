import { IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ClaimIdentityDto {
  @ApiProperty({
    description: 'Wallet address of the claimer',
    example: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb',
  })
  @IsString()
  walletAddress: string;

  @ApiPropertyOptional({
    description: 'Optional invitation hash for invite-only identities',
    example: '0x1234567890abcdef...',
  })
  @IsOptional()
  @IsString()
  invitationHash?: string;
}

export class RecordClaimDto {
  @ApiProperty({
    description: 'Wallet address of the claimer',
    example: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb',
  })
  @IsString()
  walletAddress: string;

  @ApiProperty({
    description: 'Transaction hash from the blockchain claim',
    example: '0x1234567890abcdef...',
  })
  @IsString()
  transactionHash: string;

  @ApiPropertyOptional({
    description: 'Amount paid in wei',
    example: '0',
  })
  @IsOptional()
  @IsString()
  amount?: string;
}

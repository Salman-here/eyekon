import {
  IsString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ConfirmCredentialDto {
  @ApiProperty({ description: 'Blockchain transaction hash' })
  @IsString()
  @IsNotEmpty()
  transactionHash: string;

  @ApiProperty({ description: 'Block number where transaction was mined' })
  @IsNumber()
  @IsNotEmpty()
  blockNumber: number;

  @ApiPropertyOptional({ description: 'Attestation ID from blockchain event (optional, will be extracted if not provided)' })
  @IsOptional()
  @IsString()
  attestationId?: string;
}

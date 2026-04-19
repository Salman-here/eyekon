import {
  IsString,
  IsOptional,
  IsNumber,
  Min,
  IsEthereumAddress,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class MintIdentityDto {
  @ApiPropertyOptional({ description: 'Recipient wallet address (defaults to caller)' })
  @IsOptional()
  @IsEthereumAddress()
  recipientAddress?: string;

  @ApiPropertyOptional({ description: 'Quantity to mint (for ERC1155)', default: 1 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  quantity?: number;
}

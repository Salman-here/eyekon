import { IsEthereumAddress, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LinkWalletDto {
  @ApiProperty({ example: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb' })
  @IsEthereumAddress()
  walletAddress: string;

  @ApiProperty({ example: '0x...' })
  @IsString()
  signature: string;

  @ApiProperty({ example: 'Sign this message to link your wallet...' })
  @IsString()
  message: string;
}

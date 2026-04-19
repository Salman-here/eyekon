import { IsString, IsEthereumAddress } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class WalletConnectDto {
  @ApiProperty({ example: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb' })
  @IsEthereumAddress()
  walletAddress: string;

  @ApiProperty({
    example:
      '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef12',
  })
  @IsString()
  signature: string;

  @ApiProperty({ example: 'Sign this message to authenticate with EYEKON' })
  @IsString()
  message: string;
}

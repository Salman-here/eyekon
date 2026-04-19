import { IsString, IsEthereumAddress, IsBoolean, IsOptional } from 'class-validator';

export class AddWalletDto {
  @IsEthereumAddress()
  walletAddress: string;

  @IsString()
  signature: string;

  @IsString()
  message: string;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

import { IsEthereumAddress } from 'class-validator';

export class SetPrimaryWalletDto {
  @IsEthereumAddress()
  walletAddress: string;
}

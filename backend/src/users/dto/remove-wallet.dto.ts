import { IsEthereumAddress } from 'class-validator';

export class RemoveWalletDto {
  @IsEthereumAddress()
  walletAddress: string;
}

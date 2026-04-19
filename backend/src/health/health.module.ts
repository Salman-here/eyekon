import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller';
import { BlockchainHealthIndicator } from './indicators/blockchain.health';
import { IpfsHealthIndicator } from './indicators/ipfs.health';
import { CloudinaryHealthIndicator } from './indicators/cloudinary.health';
import { Web3Module } from '../web3/web3.module';
import { IpfsModule } from '../ipfs/ipfs.module';
import { CloudinaryModule } from '../cloudinary/cloudinary.module';

@Module({
  imports: [TerminusModule, Web3Module, IpfsModule, CloudinaryModule],
  controllers: [HealthController],
  providers: [
    BlockchainHealthIndicator,
    IpfsHealthIndicator,
    CloudinaryHealthIndicator,
  ],
})
export class HealthModule {}

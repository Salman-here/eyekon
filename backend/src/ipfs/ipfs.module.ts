import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { IpfsService } from './ipfs.service';
import { CacheConfigModule } from '../common/cache/cache.module';

@Module({
  imports: [ConfigModule, CacheConfigModule],
  providers: [IpfsService],
  exports: [IpfsService],
})
export class IpfsModule {}

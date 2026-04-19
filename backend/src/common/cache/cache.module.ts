import { Module, Global } from '@nestjs/common';
import { CacheModule as NestCacheModule } from '@nestjs/common/cache';
import { CacheService } from './cache.service';

@Global()
@Module({
  imports: [
    NestCacheModule.register({
      ttl: 3600, // 1 hour default TTL in seconds
      max: 1000, // Maximum number of items in cache
      isGlobal: true,
    }),
  ],
  providers: [CacheService],
  exports: [CacheService, NestCacheModule],
})
export class CacheConfigModule {}

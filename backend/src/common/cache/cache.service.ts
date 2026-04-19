import { Injectable, Inject } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/common/cache';
import type { Cache } from 'cache-manager';

@Injectable()
export class CacheService {
  constructor(@Inject(CACHE_MANAGER) private cacheManager: Cache) {}

  /**
   * Get value from cache
   */
  async get<T>(key: string): Promise<T | undefined> {
    return await this.cacheManager.get<T>(key);
  }

  /**
   * Set value in cache with optional TTL
   */
  async set<T>(key: string, value: T, ttl?: number): Promise<void> {
    await this.cacheManager.set(key, value, ttl);
  }

  /**
   * Delete value from cache
   */
  async del(key: string): Promise<void> {
    await this.cacheManager.del(key);
  }

  /**
   * Clear all cache
   */
  async reset(): Promise<void> {
    await this.cacheManager.reset();
  }

  /**
   * Get or set pattern - cache-aside pattern
   * If value exists in cache, return it
   * Otherwise, execute the function, cache the result, and return it
   */
  async getOrSet<T>(
    key: string,
    fn: () => Promise<T>,
    ttl?: number,
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== undefined && cached !== null) {
      return cached;
    }

    const value = await fn();
    await this.set(key, value, ttl);
    return value;
  }

  /**
   * Invalidate cache by pattern (prefix)
   */
  async invalidateByPattern(pattern: string): Promise<void> {
    // Note: This is a simple implementation
    // For production, consider using Redis with pattern matching
    const store = this.cacheManager.store as any;
    if (store.keys) {
      const keys = await store.keys();
      const matchingKeys = keys.filter((key: string) => key.startsWith(pattern));
      await Promise.all(matchingKeys.map((key: string) => this.del(key)));
    }
  }

  /**
   * Delete all keys matching a pattern (supports wildcards)
   * Used for cache invalidation with wildcards like "ownership:123:*"
   */
  async delPattern(pattern: string): Promise<void> {
    const store = this.cacheManager.store as any;
    
    // Convert pattern to regex (replace * with .*)
    const regexPattern = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
    
    if (store.keys) {
      const keys = await store.keys();
      const matchingKeys = keys.filter((key: string) => regexPattern.test(key));
      
      if (matchingKeys.length > 0) {
        await Promise.all(matchingKeys.map((key: string) => this.del(key)));
      }
    }
  }
}

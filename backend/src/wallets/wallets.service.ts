import { Injectable, BadRequestException } from '@nestjs/common';
import { Web3Service } from '../web3/web3.service';
import { ethers } from 'ethers';

interface CachedBalance {
  balance: string;
  balanceUSD?: number;
  timestamp: number;
  ttl: number;
}

@Injectable()
export class WalletsService {
  private balanceCache: Map<string, CachedBalance> = new Map();
  private readonly CACHE_TTL = 60 * 1000; // 60 seconds

  constructor(private web3Service: Web3Service) {}

  /**
   * Get wallet balance from blockchain with caching
   */
  async getBalance(
    address: string,
  ): Promise<{ balance: string; balanceETH: string; balanceUSD?: number }> {
    if (!ethers.isAddress(address)) {
      throw new BadRequestException('Invalid wallet address');
    }

    const normalizedAddress = address.toLowerCase();

    // Check cache
    const cached = this.balanceCache.get(normalizedAddress);
    if (cached && Date.now() - cached.timestamp < cached.ttl) {
      return {
        balance: cached.balance,
        balanceETH: ethers.formatEther(cached.balance),
        balanceUSD: cached.balanceUSD,
      };
    }

    // Query blockchain
    const balanceWei = await this.web3Service.getBalance(address);
    const balanceStr = balanceWei.toString();

    // Get USD conversion (optional - would need price oracle)
    const balanceUSD = await this.convertToUSD(balanceWei);

    // Cache the result
    this.balanceCache.set(normalizedAddress, {
      balance: balanceStr,
      balanceUSD,
      timestamp: Date.now(),
      ttl: this.CACHE_TTL,
    });

    return {
      balance: balanceStr,
      balanceETH: ethers.formatEther(balanceWei),
      balanceUSD,
    };
  }

  /**
   * Convert Wei to USD (optional, using price oracle)
   * For now, returns undefined. In production, integrate with Chainlink or similar
   */
  private async convertToUSD(balanceWei: bigint): Promise<number | undefined> {
    // TODO: Integrate with price oracle (e.g., Chainlink)
    // For now, return undefined
    return undefined;
  }

  /**
   * Clear cache for a specific address
   */
  clearCache(address: string): void {
    this.balanceCache.delete(address.toLowerCase());
  }

  /**
   * Clear all cache
   */
  clearAllCache(): void {
    this.balanceCache.clear();
  }

  /**
   * Get multiple wallet balances
   */
  async getBalances(
    addresses: string[],
  ): Promise<
    Array<{
      address: string;
      balance: string;
      balanceETH: string;
      balanceUSD?: number;
    }>
  > {
    const results: Array<{
      address: string;
      balance: string;
      balanceETH: string;
      balanceUSD?: number;
    }> = [];

    for (const address of addresses) {
      try {
        const balance = await this.getBalance(address);
        results.push({
          address,
          ...balance,
        });
      } catch (error) {
        results.push({
          address,
          balance: '0',
          balanceETH: '0',
          balanceUSD: undefined,
        });
      }
    }

    return results;
  }
}

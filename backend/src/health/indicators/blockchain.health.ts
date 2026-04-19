import { Injectable } from '@nestjs/common';
import {
  HealthIndicator,
  HealthIndicatorResult,
  HealthCheckError,
} from '@nestjs/terminus';
import { Web3Service } from '../../web3/web3.service';

@Injectable()
export class BlockchainHealthIndicator extends HealthIndicator {
  constructor(private web3Service: Web3Service) {
    super();
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    try {
      // Try to get the current block number
      const blockNumber = await this.web3Service.getBlockNumber();

      // Get circuit breaker stats
      const circuitBreakerStats = this.web3Service.getCircuitBreakerStats();

      const isHealthy = blockNumber > 0 && circuitBreakerStats.state !== 'open';

      const result = this.getStatus(key, isHealthy, {
        blockNumber,
        circuitBreaker: circuitBreakerStats.state,
        message: isHealthy
          ? 'Blockchain RPC is healthy'
          : 'Blockchain RPC is unhealthy',
      });

      if (isHealthy) {
        return result;
      }

      throw new HealthCheckError('Blockchain check failed', result);
    } catch (error) {
      const result = this.getStatus(key, false, {
        message: error.message || 'Failed to connect to blockchain',
      });
      throw new HealthCheckError('Blockchain check failed', result);
    }
  }
}

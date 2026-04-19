import { Injectable } from '@nestjs/common';
import {
  HealthIndicator,
  HealthIndicatorResult,
  HealthCheckError,
} from '@nestjs/terminus';
import { IpfsService } from '../../ipfs/ipfs.service';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class IpfsHealthIndicator extends HealthIndicator {
  constructor(
    private ipfsService: IpfsService,
    private configService: ConfigService,
  ) {
    super();
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    try {
      // Test authentication instead of listing pins (which may require different permissions)
      const response = await fetch('https://api.pinata.cloud/data/testAuthentication', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${this.configService.get('PINATA_JWT')}`,
        },
      });

      if (!response.ok) {
        throw new Error(`Pinata authentication failed with status ${response.status}`);
      }

      const result = this.getStatus(key, true, {
        message: 'IPFS/Pinata is healthy',
      });

      return result;
    } catch (error) {
      const result = this.getStatus(key, false, {
        message: error.message || 'Failed to connect to IPFS/Pinata',
      });
      throw new HealthCheckError('IPFS check failed', result);
    }
  }
}

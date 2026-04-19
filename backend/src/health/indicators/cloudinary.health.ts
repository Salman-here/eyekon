import { Injectable } from '@nestjs/common';
import {
  HealthIndicator,
  HealthIndicatorResult,
  HealthCheckError,
} from '@nestjs/terminus';
import { CloudinaryService } from '../../cloudinary/cloudinary.service';

@Injectable()
export class CloudinaryHealthIndicator extends HealthIndicator {
  constructor(private cloudinaryService: CloudinaryService) {
    super();
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    try {
      // Check if Cloudinary is configured
      const isConfigured = this.cloudinaryService.isConfigured();

      if (!isConfigured) {
        const result = this.getStatus(key, false, {
          message: 'Cloudinary is not configured',
        });
        throw new HealthCheckError('Cloudinary check failed', result);
      }

      const result = this.getStatus(key, true, {
        message: 'Cloudinary is healthy',
      });

      return result;
    } catch (error) {
      const result = this.getStatus(key, false, {
        message: error.message || 'Failed to check Cloudinary',
      });
      throw new HealthCheckError('Cloudinary check failed', result);
    }
  }
}

import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import {
  HealthCheckService,
  HealthCheck,
  MongooseHealthIndicator,
  HealthCheckResult,
} from '@nestjs/terminus';
import { BlockchainHealthIndicator } from './indicators/blockchain.health';
import { IpfsHealthIndicator } from './indicators/ipfs.health';
import { CloudinaryHealthIndicator } from './indicators/cloudinary.health';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private health: HealthCheckService,
    private mongoose: MongooseHealthIndicator,
    private blockchain: BlockchainHealthIndicator,
    private ipfs: IpfsHealthIndicator,
    private cloudinary: CloudinaryHealthIndicator,
  ) {}

  @Get()
  @HealthCheck()
  @ApiOperation({
    summary: 'Check overall system health',
    description:
      'Returns the health status of all system components including database, blockchain RPC, IPFS, and Cloudinary',
  })
  @ApiResponse({
    status: 200,
    description: 'Health check successful',
    schema: {
      example: {
        status: 'ok',
        info: {
          database: { status: 'up' },
          blockchain: { status: 'up', blockNumber: 12345678 },
          ipfs: { status: 'up' },
          cloudinary: { status: 'up' },
        },
        error: {},
        details: {
          database: { status: 'up' },
          blockchain: { status: 'up', blockNumber: 12345678 },
          ipfs: { status: 'up' },
          cloudinary: { status: 'up' },
        },
      },
    },
  })
  @ApiResponse({
    status: 503,
    description: 'One or more services are unhealthy',
  })
  check(): Promise<HealthCheckResult> {
    return this.health.check([
      () => this.mongoose.pingCheck('database'),
      () => this.blockchain.isHealthy('blockchain'),
      () => this.ipfs.isHealthy('ipfs'),
      () => this.cloudinary.isHealthy('cloudinary'),
    ]);
  }

  @Get('database')
  @HealthCheck()
  @ApiOperation({
    summary: 'Check database health',
    description: 'Returns the health status of the MongoDB database connection',
  })
  @ApiResponse({ status: 200, description: 'Database is healthy' })
  @ApiResponse({ status: 503, description: 'Database is unhealthy' })
  checkDatabase(): Promise<HealthCheckResult> {
    return this.health.check([() => this.mongoose.pingCheck('database')]);
  }

  @Get('blockchain')
  @HealthCheck()
  @ApiOperation({
    summary: 'Check blockchain RPC health',
    description:
      'Returns the health status of the blockchain RPC connection and circuit breaker state',
  })
  @ApiResponse({ status: 200, description: 'Blockchain RPC is healthy' })
  @ApiResponse({ status: 503, description: 'Blockchain RPC is unhealthy' })
  checkBlockchain(): Promise<HealthCheckResult> {
    return this.health.check([() => this.blockchain.isHealthy('blockchain')]);
  }

  @Get('ipfs')
  @HealthCheck()
  @ApiOperation({
    summary: 'Check IPFS/Pinata health',
    description: 'Returns the health status of the IPFS/Pinata connection',
  })
  @ApiResponse({ status: 200, description: 'IPFS is healthy' })
  @ApiResponse({ status: 503, description: 'IPFS is unhealthy' })
  checkIpfs(): Promise<HealthCheckResult> {
    return this.health.check([() => this.ipfs.isHealthy('ipfs')]);
  }

  @Get('cloudinary')
  @HealthCheck()
  @ApiOperation({
    summary: 'Check Cloudinary health',
    description: 'Returns the health status of the Cloudinary configuration',
  })
  @ApiResponse({ status: 200, description: 'Cloudinary is healthy' })
  @ApiResponse({ status: 503, description: 'Cloudinary is unhealthy' })
  checkCloudinary(): Promise<HealthCheckResult> {
    return this.health.check([() => this.cloudinary.isHealthy('cloudinary')]);
  }
}

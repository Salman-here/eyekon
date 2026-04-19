import {
  Injectable,
  InternalServerErrorException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';
import * as CircuitBreaker from 'opossum';
import { createCircuitBreaker } from '../common/utils/circuit-breaker.util';
import { CacheService } from '../common/cache/cache.service';

export interface ERC721Metadata {
  name: string;
  description: string;
  image: string;
  attributes: Array<{ trait_type: string; value: string | number }>;
  external_url?: string;
}

export interface ERC1155Metadata {
  name: string;
  description: string;
  image: string;
  properties: Record<string, any>;
  attributes?: Array<{ trait_type: string; value: string | number }>;
}

export interface IpfsUploadResult {
  ipfsHash: string;
  ipfsUrl: string;
  pinSize: number;
  timestamp: string;
}

@Injectable()
export class IpfsService {
  private readonly pinataApi: AxiosInstance;
  private readonly pinataGateway: string;
  private readonly uploadCircuitBreaker: CircuitBreaker<any, any>;
  private readonly retrieveCircuitBreaker: CircuitBreaker<any, any>;
  private readonly METADATA_CACHE_TTL = 3600; // 1 hour in seconds

  constructor(
    private configService: ConfigService,
    private cacheService: CacheService,
  ) {
    const pinataJwt = this.configService.get<string>('PINATA_JWT');
    
    this.pinataApi = axios.create({
      baseURL: 'https://api.pinata.cloud',
      headers: {
        Authorization: `Bearer ${pinataJwt}`,
      },
    });

    this.pinataGateway = 'https://gateway.pinata.cloud/ipfs';

    // Create circuit breakers for IPFS operations
    this.uploadCircuitBreaker = createCircuitBreaker(
      this.uploadToIPFS.bind(this),
      {
        timeout: 30000, // 30 seconds
        errorThresholdPercentage: 50,
        resetTimeout: 30000,
        name: 'ipfs-upload',
      },
    );

    this.retrieveCircuitBreaker = createCircuitBreaker(
      this.retrieveFromIPFS.bind(this),
      {
        timeout: 30000, // 30 seconds
        errorThresholdPercentage: 50,
        resetTimeout: 30000,
        name: 'ipfs-retrieve',
      },
    );

    // Set fallback for retrieve operations to use cache
    this.retrieveCircuitBreaker.fallback(async (ipfsHash: string, type: string) => {
      // Try to get from cache when IPFS is unavailable
      const cacheKey = `ipfs:${type}:${ipfsHash}`;
      const cached = await this.cacheService.get(cacheKey);
      
      if (cached) {
        console.log(`Returning cached data for ${ipfsHash} (IPFS unavailable)`);
        return cached;
      }
      
      throw new InternalServerErrorException(
        'IPFS service is currently unavailable and no cached data is available.',
      );
    });
  }

  /**
   * Upload JSON metadata to IPFS via Pinata
   */
  async uploadJSON(data: object): Promise<IpfsUploadResult> {
    try {
      return await this.uploadCircuitBreaker.fire(data, 'json');
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to upload JSON to IPFS: ${error.message}`,
      );
    }
  }

  /**
   * Internal method to upload to IPFS
   */
  private async uploadToIPFS(data: any, type: 'json' | 'file'): Promise<IpfsUploadResult> {
    if (type === 'json') {
      const response = await this.pinataApi.post('/pinning/pinJSONToIPFS', {
        pinataContent: data,
        pinataMetadata: {
          name: `metadata_${Date.now()}.json`,
        },
      });

      const ipfsHash = response.data.IpfsHash;
      const ipfsUrl = `${this.pinataGateway}/${ipfsHash}`;

      return {
        ipfsHash,
        ipfsUrl,
        pinSize: response.data.PinSize,
        timestamp: response.data.Timestamp,
      };
    } else {
      // File upload logic
      const { buffer, filename } = data;
      const FormData = require('form-data');
      const formData = new FormData();
      formData.append('file', buffer, filename);
      formData.append(
        'pinataMetadata',
        JSON.stringify({
          name: filename,
        }),
      );

      const response = await this.pinataApi.post(
        '/pinning/pinFileToIPFS',
        formData,
        {
          headers: {
            ...formData.getHeaders(),
          },
        },
      );

      const ipfsHash = response.data.IpfsHash;
      const ipfsUrl = `${this.pinataGateway}/${ipfsHash}`;

      return {
        ipfsHash,
        ipfsUrl,
        pinSize: response.data.PinSize,
        timestamp: response.data.Timestamp,
      };
    }
  }

  /**
   * Upload file to IPFS via Pinata
   */
  async uploadFile(file: Buffer, filename: string): Promise<IpfsUploadResult> {
    try {
      return await this.uploadCircuitBreaker.fire({ buffer: file, filename }, 'file');
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to upload file to IPFS: ${error.message}`,
      );
    }
  }

  /**
   * Retrieve JSON from IPFS with caching
   */
  async getJSON(ipfsHash: string): Promise<object> {
    const cacheKey = `ipfs:json:${ipfsHash}`;
    
    try {
      // Use cache-aside pattern
      return await this.cacheService.getOrSet(
        cacheKey,
        async () => {
          return await this.retrieveCircuitBreaker.fire(ipfsHash, 'json');
        },
        this.METADATA_CACHE_TTL,
      );
    } catch (error) {
      // If circuit breaker is open, try cache one more time
      const cached = await this.cacheService.get(cacheKey);
      if (cached) {
        console.log(`Returning cached JSON for ${ipfsHash} (fallback)`);
        return cached;
      }
      
      throw new InternalServerErrorException(
        `Failed to retrieve JSON from IPFS: ${error.message}`,
      );
    }
  }

  /**
   * Retrieve file from IPFS with caching
   */
  async getFile(ipfsHash: string): Promise<Buffer> {
    const cacheKey = `ipfs:file:${ipfsHash}`;
    
    try {
      // Use cache-aside pattern
      const result = await this.cacheService.getOrSet(
        cacheKey,
        async () => {
          const buffer = await this.retrieveCircuitBreaker.fire(ipfsHash, 'file');
          // Convert buffer to base64 for caching
          return buffer.toString('base64');
        },
        this.METADATA_CACHE_TTL,
      );
      
      // Convert back from base64 to buffer
      return Buffer.from(result as string, 'base64');
    } catch (error) {
      // If circuit breaker is open, try cache one more time
      const cached = await this.cacheService.get<string>(cacheKey);
      if (cached) {
        console.log(`Returning cached file for ${ipfsHash} (fallback)`);
        return Buffer.from(cached, 'base64');
      }
      
      throw new InternalServerErrorException(
        `Failed to retrieve file from IPFS: ${error.message}`,
      );
    }
  }

  /**
   * Internal method to retrieve from IPFS
   */
  private async retrieveFromIPFS(ipfsHash: string, type: 'json' | 'file'): Promise<any> {
    if (type === 'json') {
      const response = await axios.get(`${this.pinataGateway}/${ipfsHash}`);
      return response.data;
    } else {
      const response = await axios.get(`${this.pinataGateway}/${ipfsHash}`, {
        responseType: 'arraybuffer',
      });
      return Buffer.from(response.data);
    }
  }

  /**
   * Pin existing hash to Pinata
   */
  async pinHash(ipfsHash: string): Promise<void> {
    try {
      await this.pinataApi.post('/pinning/pinByHash', {
        hashToPin: ipfsHash,
      });
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to pin hash: ${error.message}`,
      );
    }
  }

  /**
   * Unpin hash from Pinata
   */
  async unpinHash(ipfsHash: string): Promise<void> {
    try {
      await this.pinataApi.delete(`/pinning/unpin/${ipfsHash}`);
    } catch (error) {
      console.error(`Failed to unpin hash: ${error.message}`);
      // Don't throw error, just log it
    }
  }

  /**
   * List all pins
   */
  async listPins(): Promise<any> {
    try {
      const response = await this.pinataApi.get('/data/pinList');
      return response.data;
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to list pins: ${error.message}`,
      );
    }
  }

  /**
   * Format identity metadata as ERC-721 standard
   */
  formatERC721Metadata(identity: any): ERC721Metadata {
    return {
      name: identity.name,
      description: identity.description,
      image: identity.imageUrl,
      attributes: identity.attributes || [],
      external_url: identity.externalUrl,
    };
  }

  /**
   * Format identity metadata as ERC-1155 standard
   */
  formatERC1155Metadata(identity: any): ERC1155Metadata {
    return {
      name: identity.name,
      description: identity.description,
      image: identity.imageUrl,
      properties: identity.properties || {},
      attributes: identity.attributes || [],
    };
  }

  /**
   * Validate metadata against ERC standards
   */
  validateMetadata(
    metadata: object,
    standard: 'ERC721' | 'ERC1155',
  ): boolean {
    try {
      if (standard === 'ERC721') {
        return this.validateERC721Metadata(metadata as ERC721Metadata);
      } else {
        return this.validateERC1155Metadata(metadata as ERC1155Metadata);
      }
    } catch (error) {
      throw new BadRequestException(
        `Invalid metadata format: ${error.message}`,
      );
    }
  }

  /**
   * Validate ERC-721 metadata
   */
  private validateERC721Metadata(metadata: ERC721Metadata): boolean {
    if (!metadata.name || typeof metadata.name !== 'string') {
      throw new Error('Missing or invalid name field');
    }
    if (!metadata.description || typeof metadata.description !== 'string') {
      throw new Error('Missing or invalid description field');
    }
    if (!metadata.image || typeof metadata.image !== 'string') {
      throw new Error('Missing or invalid image field');
    }
    if (metadata.attributes && !Array.isArray(metadata.attributes)) {
      throw new Error('Attributes must be an array');
    }
    return true;
  }

  /**
   * Validate ERC-1155 metadata
   */
  private validateERC1155Metadata(metadata: ERC1155Metadata): boolean {
    if (!metadata.name || typeof metadata.name !== 'string') {
      throw new Error('Missing or invalid name field');
    }
    if (!metadata.description || typeof metadata.description !== 'string') {
      throw new Error('Missing or invalid description field');
    }
    if (!metadata.image || typeof metadata.image !== 'string') {
      throw new Error('Missing or invalid image field');
    }
    if (!metadata.properties || typeof metadata.properties !== 'object') {
      throw new Error('Missing or invalid properties field');
    }
    return true;
  }
}

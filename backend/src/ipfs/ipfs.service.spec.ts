import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { BadRequestException } from '@nestjs/common';
import * as fc from 'fast-check';
import { IpfsService, ERC721Metadata, ERC1155Metadata } from './ipfs.service';
import { CacheService } from '../common/cache/cache.service';

// Mock the circuit breaker utility
jest.mock('../common/utils/circuit-breaker.util', () => ({
  createCircuitBreaker: jest.fn((fn) => ({
    fire: fn,
    fallback: jest.fn(),
    on: jest.fn(),
  })),
}));

describe('IpfsService - Property-Based Tests', () => {
  let service: IpfsService;
  let mockCacheService: any;

  beforeEach(async () => {
    const mockConfigService = {
      get: jest.fn((key: string) => {
        if (key === 'PINATA_JWT') return 'mock-jwt-token';
        return null;
      }),
    };

    mockCacheService = {
      get: jest.fn(),
      set: jest.fn(),
      getOrSet: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IpfsService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
        {
          provide: CacheService,
          useValue: mockCacheService,
        },
      ],
    }).compile();

    service = module.get<IpfsService>(IpfsService);
  });

  describe('Property 21: IPFS metadata round-trip', () => {
    it('should maintain data integrity through format and validate cycle', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            name: fc.string({ minLength: 1, maxLength: 100 }),
            description: fc.string({ minLength: 1, maxLength: 500 }),
            imageUrl: fc.webUrl(),
            attributes: fc.array(
              fc.record({
                trait_type: fc.string({ minLength: 1, maxLength: 50 }),
                value: fc.oneof(
                  fc.string({ minLength: 1, maxLength: 100 }),
                  fc.integer({ min: 0, max: 1000 }),
                ),
              }),
              { maxLength: 10 },
            ),
            externalUrl: fc.option(fc.webUrl(), { nil: undefined }),
          }),
          async (identity) => {
            // Property: Format to ERC721 should preserve all data
            const erc721Metadata = service.formatERC721Metadata(identity);
            
            expect(erc721Metadata.name).toBe(identity.name);
            expect(erc721Metadata.description).toBe(identity.description);
            expect(erc721Metadata.image).toBe(identity.imageUrl);
            expect(erc721Metadata.attributes).toEqual(identity.attributes);
            
            // Property: Formatted metadata should be valid
            const isValid = service.validateMetadata(erc721Metadata, 'ERC721');
            expect(isValid).toBe(true);
          },
        ),
        { numRuns: 20 },
      );
    });

    it('should maintain ERC1155 data integrity', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            name: fc.string({ minLength: 1, maxLength: 100 }),
            description: fc.string({ minLength: 1, maxLength: 500 }),
            imageUrl: fc.webUrl(),
            properties: fc.dictionary(
              fc.string({ minLength: 1, maxLength: 20 }),
              fc.oneof(fc.string(), fc.integer(), fc.boolean()),
              { maxKeys: 10 },
            ),
            attributes: fc.array(
              fc.record({
                trait_type: fc.string({ minLength: 1, maxLength: 50 }),
                value: fc.oneof(
                  fc.string({ minLength: 1, maxLength: 100 }),
                  fc.integer({ min: 0, max: 1000 }),
                ),
              }),
              { maxLength: 10 },
            ),
          }),
          async (identity) => {
            // Property: Format to ERC1155 should preserve all data
            const erc1155Metadata = service.formatERC1155Metadata(identity);
            
            expect(erc1155Metadata.name).toBe(identity.name);
            expect(erc1155Metadata.description).toBe(identity.description);
            expect(erc1155Metadata.image).toBe(identity.imageUrl);
            expect(erc1155Metadata.properties).toEqual(identity.properties);
            
            // Property: Formatted metadata should be valid
            const isValid = service.validateMetadata(erc1155Metadata, 'ERC1155');
            expect(isValid).toBe(true);
          },
        ),
        { numRuns: 20 },
      );
    });
  });

  describe('Property 22: ERC standard metadata compliance', () => {
    it('should validate ERC721 metadata correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            name: fc.string({ minLength: 1, maxLength: 100 }),
            description: fc.string({ minLength: 1, maxLength: 500 }),
            image: fc.webUrl(),
            attributes: fc.array(
              fc.record({
                trait_type: fc.string({ minLength: 1, maxLength: 50 }),
                value: fc.oneof(
                  fc.string({ minLength: 1, maxLength: 100 }),
                  fc.integer(),
                ),
              }),
            ),
          }),
          async (metadata) => {
            // Property: Valid ERC721 metadata should pass validation
            const isValid = service.validateMetadata(metadata, 'ERC721');
            expect(isValid).toBe(true);
          },
        ),
        { numRuns: 20 },
      );
    });

    it('should reject invalid ERC721 metadata', async () => {
      // Property: Missing required fields should fail validation
      const invalidMetadata = {
        name: 'Test',
        // Missing description and image
      };

      expect(() => {
        service.validateMetadata(invalidMetadata as any, 'ERC721');
      }).toThrow();
    });

    it('should validate ERC1155 metadata correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            name: fc.string({ minLength: 1, maxLength: 100 }),
            description: fc.string({ minLength: 1, maxLength: 500 }),
            image: fc.webUrl(),
            properties: fc.dictionary(
              fc.string({ minLength: 1, maxLength: 20 }),
              fc.oneof(fc.string(), fc.integer(), fc.boolean()),
            ),
          }),
          async (metadata) => {
            // Property: Valid ERC1155 metadata should pass validation
            const isValid = service.validateMetadata(metadata, 'ERC1155');
            expect(isValid).toBe(true);
          },
        ),
        { numRuns: 20 },
      );
    });

    it('should reject invalid ERC1155 metadata', async () => {
      // Property: Missing required fields should fail validation
      const invalidMetadata = {
        name: 'Test',
        description: 'Test description',
        // Missing image and properties
      };

      expect(() => {
        service.validateMetadata(invalidMetadata as any, 'ERC1155');
      }).toThrow();
    });
  });

  describe('Property 23: Metadata validation before upload', () => {
    it('should validate all required fields are present', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            name: fc.string({ minLength: 1, maxLength: 100 }),
            description: fc.string({ minLength: 1, maxLength: 500 }),
            image: fc.webUrl(),
            attributes: fc.array(
              fc.record({
                trait_type: fc.string({ minLength: 1, maxLength: 50 }),
                value: fc.string({ minLength: 1, maxLength: 100 }),
              }),
            ),
          }),
          async (metadata) => {
            // Property: Metadata with all required fields should be valid
            const isValid = service.validateMetadata(metadata, 'ERC721');
            expect(isValid).toBe(true);
            
            // Property: Each required field must be present
            expect(metadata.name).toBeDefined();
            expect(metadata.description).toBeDefined();
            expect(metadata.image).toBeDefined();
          },
        ),
        { numRuns: 20 },
      );
    });

    it('should validate field types correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            name: fc.string({ minLength: 1, maxLength: 100 }),
            description: fc.string({ minLength: 1, maxLength: 500 }),
            image: fc.webUrl(),
            attributes: fc.array(
              fc.record({
                trait_type: fc.string({ minLength: 1, maxLength: 50 }),
                value: fc.oneof(fc.string(), fc.integer()),
              }),
            ),
          }),
          async (metadata) => {
            // Property: All fields should have correct types
            expect(typeof metadata.name).toBe('string');
            expect(typeof metadata.description).toBe('string');
            expect(typeof metadata.image).toBe('string');
            expect(Array.isArray(metadata.attributes)).toBe(true);
            
            // Property: Validation should pass for correct types
            const isValid = service.validateMetadata(metadata, 'ERC721');
            expect(isValid).toBe(true);
          },
        ),
        { numRuns: 20 },
      );
    });

    it('should reject metadata with invalid attribute structure', async () => {
      // Property: Attributes must be an array
      const invalidMetadata: any = {
        name: 'Test',
        description: 'Test description',
        image: 'https://example.com/image.png',
        attributes: 'not-an-array', // Invalid
      };

      expect(() => {
        service.validateMetadata(invalidMetadata, 'ERC721');
      }).toThrow('Attributes must be an array');
    });
  });

  describe('Integration: Format and validate workflow', () => {
    it('should handle complete metadata lifecycle', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            name: fc.string({ minLength: 1, maxLength: 100 }),
            description: fc.string({ minLength: 1, maxLength: 500 }),
            imageUrl: fc.webUrl(),
            attributes: fc.array(
              fc.record({
                trait_type: fc.string({ minLength: 1, maxLength: 50 }),
                value: fc.string({ minLength: 1, maxLength: 100 }),
              }),
            ),
          }),
          async (identity) => {
            // Step 1: Format metadata
            const metadata = service.formatERC721Metadata(identity);
            
            // Step 2: Validate metadata
            const isValid = service.validateMetadata(metadata, 'ERC721');
            expect(isValid).toBe(true);
            
            // Property: Formatted and validated metadata should be ready for upload
            expect(metadata).toHaveProperty('name');
            expect(metadata).toHaveProperty('description');
            expect(metadata).toHaveProperty('image');
            expect(metadata).toHaveProperty('attributes');
          },
        ),
        { numRuns: 15 },
      );
    });
  });
});

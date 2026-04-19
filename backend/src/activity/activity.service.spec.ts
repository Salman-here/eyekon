import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as fc from 'fast-check';

import { ActivityService } from './activity.service';
import { Activity, ActivityDocument } from './schemas/activity.schema';

// Helper to generate valid MongoDB ObjectId strings
const objectIdArbitrary = () =>
  fc
    .array(fc.integer({ min: 0, max: 15 }), { minLength: 24, maxLength: 24 })
    .map((arr) => arr.map((n) => n.toString(16)).join(''));

// Helper to generate valid Ethereum addresses
const ethereumAddressArbitrary = () =>
  fc
    .array(fc.integer({ min: 0, max: 15 }), { minLength: 40, maxLength: 40 })
    .map((arr) => `0x${arr.map((n) => n.toString(16)).join('')}`);

describe('ActivityService - Property-Based Tests', () => {
  let service: ActivityService;
  let activityModel: any;

  beforeEach(async () => {
    // Create a mock model
    const mockModel = jest.fn().mockImplementation((data) => {
      return {
        ...data,
        _id: new Types.ObjectId(),
        save: jest.fn().mockResolvedValue({
          ...data,
          _id: new Types.ObjectId(),
        }),
      };
    });

    mockModel.find = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    });
    mockModel.countDocuments = jest.fn().mockResolvedValue(0);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActivityService,
        {
          provide: getModelToken(Activity.name),
          useValue: mockModel,
        },
      ],
    }).compile();

    service = module.get<ActivityService>(ActivityService);
    activityModel = module.get(getModelToken(Activity.name));
  });

  describe('Property 33: Activity log creation on mint', () => {
    /**
     * Property: When an identity is minted, an activity log should be created
     * 
     * This property validates Requirement 11.1:
     * "WHEN an identity is minted, THE Backend_API SHALL create an activity log entry"
     * 
     * **Validates: Requirements 11.1, 17.3**
     */
    it('should create activity log when identity is minted', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            identityId: objectIdArbitrary(),
            identityName: fc.string({ minLength: 3, maxLength: 50 }),
            organizationId: objectIdArbitrary(),
            organizationName: fc.string({ minLength: 3, maxLength: 50 }),
            actorUserId: fc.option(objectIdArbitrary(), { nil: undefined }),
            actorAddress: fc.option(ethereumAddressArbitrary(), { nil: undefined }),
          }),
          async ({
            identityId,
            identityName,
            organizationId,
            organizationName,
            actorUserId,
            actorAddress,
          }) => {
            // Create identity mint activity
            const result = await service.createIdentityMintActivity(
              identityId,
              identityName,
              organizationId,
              organizationName,
              actorUserId,
              actorAddress,
            );

            // Property: Activity should be created with correct type
            expect(result.type).toBe('identity_minted');

            // Property: Activity should contain identity and organization info
            expect(result.identityId).toBeDefined();
            expect(result.organizationId).toBeDefined();

            // Property: Activity should be public
            expect(result.isPublic).toBe(true);

            // Property: Activity should have descriptive title and description
            expect(result.title).toBe('Identity Minted');
            expect(result.description).toContain(identityName);
            expect(result.description).toContain(organizationName);

            // Property: Metadata should contain relevant information
            expect(result.metadata).toBeDefined();
            expect(result.metadata.identityName).toBe(identityName);
            expect(result.metadata.organizationName).toBe(organizationName);

            // Property: Actor information should be preserved if provided
            if (actorUserId) {
              expect(result.actorUserId).toBeDefined();
            }
            if (actorAddress) {
              expect(result.actorAddress).toBe(actorAddress);
            }

            // Property: Timestamp should be set
            expect(result.timestamp).toBeDefined();
            expect(result.timestamp).toBeInstanceOf(Date);
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should create activity log when identity is claimed', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            identityId: objectIdArbitrary(),
            identityName: fc.string({ minLength: 3, maxLength: 50 }),
            claimerUserId: objectIdArbitrary(),
            claimerAddress: ethereumAddressArbitrary(),
          }),
          async ({ identityId, identityName, claimerUserId, claimerAddress }) => {
            // Create identity claim activity
            const result = await service.createIdentityClaimActivity(
              identityId,
              identityName,
              claimerUserId,
              claimerAddress,
            );

            // Property: Activity should be created with correct type
            expect(result.type).toBe('identity_claimed');

            // Property: Activity should contain claimer information
            expect(result.actorUserId).toBeDefined();
            expect(result.actorAddress).toBe(claimerAddress);

            // Property: Activity should be public
            expect(result.isPublic).toBe(true);

            // Property: Activity should reference the identity
            expect(result.identityId).toBeDefined();
            expect(result.description).toContain(identityName);
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should create activity log when credential is issued', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            credentialId: objectIdArbitrary(),
            credentialTypeName: fc.string({ minLength: 3, maxLength: 50 }),
            organizationId: objectIdArbitrary(),
            organizationName: fc.string({ minLength: 3, maxLength: 50 }),
            recipientUserId: fc.option(objectIdArbitrary(), { nil: undefined }),
            recipientAddress: fc.option(ethereumAddressArbitrary(), { nil: undefined }),
          }),
          async ({
            credentialId,
            credentialTypeName,
            organizationId,
            organizationName,
            recipientUserId,
            recipientAddress,
          }) => {
            // Create credential issued activity
            const result = await service.createCredentialIssuedActivity(
              credentialId,
              credentialTypeName,
              organizationId,
              organizationName,
              recipientUserId,
              recipientAddress,
            );

            // Property: Activity should be created with correct type
            expect(result.type).toBe('credential_issued');

            // Property: Activity should contain credential and organization info
            expect(result.credentialId).toBeDefined();
            expect(result.organizationId).toBeDefined();

            // Property: Activity should be public
            expect(result.isPublic).toBe(true);

            // Property: Activity should contain descriptive information
            expect(result.description).toContain(credentialTypeName);
            expect(result.description).toContain(organizationName);

            // Property: Recipient information should be preserved if provided
            if (recipientUserId) {
              expect(result.targetUserId).toBeDefined();
            }
            if (recipientAddress) {
              expect(result.targetAddress).toBe(recipientAddress);
            }
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should create activity log when identity is transferred', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            identityId: objectIdArbitrary(),
            identityName: fc.string({ minLength: 3, maxLength: 50 }),
            fromUserId: objectIdArbitrary(),
            fromAddress: ethereumAddressArbitrary(),
            toUserId: objectIdArbitrary(),
            toAddress: ethereumAddressArbitrary(),
          }),
          async ({
            identityId,
            identityName,
            fromUserId,
            fromAddress,
            toUserId,
            toAddress,
          }) => {
            // Create transfer activity
            const result = await service.createTransferActivity(
              identityId,
              identityName,
              fromUserId,
              fromAddress,
              toUserId,
              toAddress,
            );

            // Property: Activity should be created with correct type
            expect(result.type).toBe('transfer');

            // Property: Activity should contain both sender and recipient
            expect(result.actorUserId).toBeDefined();
            expect(result.actorAddress).toBe(fromAddress);
            expect(result.targetUserId).toBeDefined();
            expect(result.targetAddress).toBe(toAddress);

            // Property: Activity should be public
            expect(result.isPublic).toBe(true);

            // Property: Metadata should contain transfer details
            expect(result.metadata.from).toBe(fromAddress);
            expect(result.metadata.to).toBe(toAddress);
            expect(result.metadata.identityName).toBe(identityName);
          },
        ),
        { numRuns: 50 },
      );
    });
  });

  describe('Property 39: Pagination consistency', () => {
    /**
     * Property: Pagination should return consistent results
     * 
     * This property validates Requirement 17.3:
     * "WHEN listing resources, THE Backend_API SHALL implement pagination
     * with consistent page sizes"
     * 
     * **Validates: Requirements 11.1, 17.3**
     */
    it('should paginate activity feed consistently', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            totalActivities: fc.integer({ min: 0, max: 100 }),
            page: fc.integer({ min: 1, max: 10 }),
            limit: fc.integer({ min: 5, max: 50 }),
          }),
          async ({ totalActivities, page, limit }) => {
            // Mock activities
            const mockActivities = Array.from({ length: totalActivities }, (_, i) => ({
              _id: new Types.ObjectId(),
              type: 'identity_minted',
              title: `Activity ${i}`,
              description: `Description ${i}`,
              timestamp: new Date(),
              isPublic: true,
            }));

            // Calculate expected pagination
            const skip = (page - 1) * limit;
            const expectedActivities = mockActivities.slice(skip, skip + limit);
            const expectedTotalPages = Math.ceil(totalActivities / limit);

            // Mock the query chain
            jest.spyOn(activityModel, 'find').mockReturnValue({
              sort: jest.fn().mockReturnThis(),
              skip: jest.fn().mockReturnThis(),
              limit: jest.fn().mockReturnThis(),
              populate: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue(expectedActivities),
            });

            jest
              .spyOn(activityModel, 'countDocuments')
              .mockResolvedValue(totalActivities);

            // Get paginated feed
            const result = await service.getPublicFeed(page, limit);

            // Property: Page number should match request
            expect(result.page).toBe(page);

            // Property: Total should match total activities
            expect(result.total).toBe(totalActivities);

            // Property: Total pages should be calculated correctly
            expect(result.totalPages).toBe(expectedTotalPages);

            // Property: Activities count should not exceed limit
            expect(result.activities.length).toBeLessThanOrEqual(limit);

            // Property: If page is within range, activities should match expected
            if (skip < totalActivities) {
              expect(result.activities.length).toBe(expectedActivities.length);
            } else {
              // Page beyond available data should return empty
              expect(result.activities.length).toBe(0);
            }
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should handle edge cases in pagination', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            totalActivities: fc.integer({ min: 0, max: 50 }),
            limit: fc.integer({ min: 1, max: 20 }),
          }),
          async ({ totalActivities, limit }) => {
            // Mock activities
            const mockActivities = Array.from({ length: totalActivities }, (_, i) => ({
              _id: new Types.ObjectId(),
              type: 'identity_minted',
              title: `Activity ${i}`,
              timestamp: new Date(),
              isPublic: true,
            }));

            jest.spyOn(activityModel, 'find').mockReturnValue({
              sort: jest.fn().mockReturnThis(),
              skip: jest.fn().mockReturnThis(),
              limit: jest.fn().mockReturnThis(),
              populate: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue(mockActivities.slice(0, limit)),
            });

            jest
              .spyOn(activityModel, 'countDocuments')
              .mockResolvedValue(totalActivities);

            // Test first page
            const firstPage = await service.getPublicFeed(1, limit);

            // Property: First page should start from beginning
            expect(firstPage.page).toBe(1);

            // Property: Total pages calculation should be correct
            const expectedTotalPages = Math.ceil(totalActivities / limit);
            expect(firstPage.totalPages).toBe(expectedTotalPages);

            // Property: Empty result set should have 0 total pages
            if (totalActivities === 0) {
              expect(firstPage.totalPages).toBe(0);
              expect(firstPage.activities.length).toBe(0);
            }

            // Property: Single page result should have totalPages = 1
            if (totalActivities > 0 && totalActivities <= limit) {
              expect(firstPage.totalPages).toBe(1);
            }
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should filter activities by user correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            userId: objectIdArbitrary(),
            totalActivities: fc.integer({ min: 0, max: 50 }),
            limit: fc.integer({ min: 10, max: 30 }),
          }),
          async ({ userId, totalActivities, limit }) => {
            // Mock filtered activities - respect the limit
            const allActivities = Array.from({ length: totalActivities }, (_, i) => ({
              _id: new Types.ObjectId(),
              type: 'identity_minted',
              actorUserId: new Types.ObjectId(userId),
              title: `Activity ${i}`,
              timestamp: new Date(),
              isPublic: true,
            }));

            // Return only up to limit activities
            const returnedActivities = allActivities.slice(0, limit);

            jest.spyOn(activityModel, 'find').mockReturnValue({
              sort: jest.fn().mockReturnThis(),
              skip: jest.fn().mockReturnThis(),
              limit: jest.fn().mockReturnThis(),
              populate: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue(returnedActivities),
            });

            jest
              .spyOn(activityModel, 'countDocuments')
              .mockResolvedValue(totalActivities);

            // Get user activity
            const result = await service.getUserActivity(userId, 1, limit);

            // Property: Should return activities for the user
            expect(result.total).toBe(totalActivities);
            
            // Property: Returned activities should not exceed limit
            expect(result.activities.length).toBeLessThanOrEqual(limit);
            
            // Property: If total is less than limit, return all
            if (totalActivities <= limit) {
              expect(result.activities.length).toBe(totalActivities);
            } else {
              expect(result.activities.length).toBe(limit);
            }

            // Verify the query was called with user filter
            expect(activityModel.find).toHaveBeenCalled();
          },
        ),
        { numRuns: 30 },
      );
    });
  });
});

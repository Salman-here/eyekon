import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as fc from 'fast-check';
import { BadRequestException, ForbiddenException } from '@nestjs/common';

import { TimelinesService } from './timelines.service';
import { Timeline, TimelineDocument } from './schemas/timeline.schema';
import { OrganizationsService } from '../organizations/organizations.service';
import { IdentitiesService } from '../identities/identities.service';
import { Web3Service } from '../web3/web3.service';
import { TransactionsService } from '../transactions/transactions.service';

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

describe('TimelinesService - Property-Based Tests', () => {
  let service: TimelinesService;
  let timelineModel: Model<TimelineDocument>;
  let organizationsService: OrganizationsService;
  let identitiesService: IdentitiesService;
  let web3Service: Web3Service;
  let transactionsService: TransactionsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TimelinesService,
        {
          provide: getModelToken(Timeline.name),
          useValue: {
            new: jest.fn(),
            constructor: jest.fn(),
            find: jest.fn(),
            findById: jest.fn(),
            findByIdAndDelete: jest.fn(),
            countDocuments: jest.fn(),
            create: jest.fn(),
            save: jest.fn(),
            exec: jest.fn(),
          },
        },
        {
          provide: OrganizationsService,
          useValue: {
            findOne: jest.fn(),
            isMemberWithRole: jest.fn(),
          },
        },
        {
          provide: IdentitiesService,
          useValue: {
            findOne: jest.fn(),
            findAll: jest.fn(),
            update: jest.fn(),
            ownsIdentity: jest.fn(),
          },
        },
        {
          provide: Web3Service,
          useValue: {
            getTimelineContract: jest.fn(),
            sendTransaction: jest.fn(),
            getSigner: jest.fn().mockResolvedValue({ address: '0x123' }),
          },
        },
        {
          provide: TransactionsService,
          useValue: {
            create: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<TimelinesService>(TimelinesService);
    timelineModel = module.get<Model<TimelineDocument>>(
      getModelToken(Timeline.name),
    );
    organizationsService = module.get<OrganizationsService>(
      OrganizationsService,
    );
    identitiesService = module.get<IdentitiesService>(IdentitiesService);
    web3Service = module.get<Web3Service>(Web3Service);
    transactionsService = module.get<TransactionsService>(TransactionsService);
  });

  describe('Property 15: Evolution chapter progression', () => {
    /**
     * Property: Users must own previous chapters before claiming subsequent chapters
     * when requiresPreviousChapter is true
     * 
     * This property validates Requirement 4.3:
     * "WHEN a user attempts to claim an evolution identity, THE Backend_API SHALL verify
     * the user owns the previous chapter if required"
     * 
     * **Validates: Requirements 4.3, 4.4**
     */
    it('should enforce chapter ownership requirements for progression', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            timelineId: objectIdArbitrary(),
            userAddress: ethereumAddressArbitrary(),
            totalChapters: fc.integer({ min: 3, max: 10 }),
          }).chain(({ timelineId, userAddress, totalChapters }) =>
            fc.record({
              timelineId: fc.constant(timelineId),
              userAddress: fc.constant(userAddress),
              totalChapters: fc.constant(totalChapters),
              completedUpTo: fc.integer({ min: 0, max: totalChapters }),
            }),
          ),
          async ({ timelineId, userAddress, totalChapters, completedUpTo }) => {
            // Mock timeline
            const mockTimeline = {
              _id: new Types.ObjectId(timelineId),
              name: 'Test Timeline',
              totalChapters,
              holderDiscount: 10,
            };

            jest.spyOn(service, 'findOne').mockResolvedValue(mockTimeline as any);

            // Mock identities for all chapters
            const mockIdentities = Array.from({ length: totalChapters }, (_, i) => ({
              _id: new Types.ObjectId(),
              timelineId: new Types.ObjectId(timelineId),
              chapterNumber: i + 1,
              type: 'evolution',
              requiresPreviousChapter: i > 0, // First chapter doesn't require previous
            }));

            jest.spyOn(identitiesService, 'findAll').mockResolvedValue({
              identities: mockIdentities,
              total: totalChapters,
              page: 1,
              totalPages: 1,
            } as any);

            // Mock ownership - user owns chapters 1 through completedUpTo
            jest
              .spyOn(identitiesService, 'ownsIdentity')
              .mockImplementation(async (identityId: string) => {
                const identity = mockIdentities.find(
                  (i) => i._id.toString() === identityId,
                );
                return (identity?.chapterNumber || 0) <= completedUpTo;
              });

            // Get user progress
            const progress = await service.getUserProgress(
              timelineId,
              userAddress,
            );

            // Property: Completed chapters should be sequential from 1 to completedUpTo
            const expectedCompleted = Array.from(
              { length: completedUpTo },
              (_, i) => i + 1,
            );
            expect(progress.completedChapters.sort((a, b) => a - b)).toEqual(expectedCompleted);

            // Property: Next chapter should be completedUpTo + 1 (if not finished)
            const expectedNext =
              completedUpTo < totalChapters ? completedUpTo + 1 : null;
            expect(progress.nextChapter).toBe(expectedNext);

            // Property: Eligible for discount if next chapter > 1 and owns previous
            if (expectedNext && expectedNext > 1 && completedUpTo >= expectedNext - 1) {
              expect(progress.eligibleForDiscount).toBe(true);
              expect(progress.discountPercentage).toBe(10);
            } else {
              expect(progress.eligibleForDiscount).toBe(false);
            }
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should allow claiming first chapter without previous ownership', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            timelineId: objectIdArbitrary(),
            userAddress: ethereumAddressArbitrary(),
          }),
          async ({ timelineId, userAddress }) => {
            const firstChapterId = new Types.ObjectId().toString();

            // Mock timeline
            const mockTimeline = {
              _id: new Types.ObjectId(timelineId),
              name: 'Test Timeline',
              totalChapters: 5,
              holderDiscount: 10,
            };

            jest.spyOn(service, 'findOne').mockResolvedValue(mockTimeline as any);

            // Mock identities - user owns nothing
            jest.spyOn(identitiesService, 'findAll').mockResolvedValue({
              identities: [
                {
                  _id: new Types.ObjectId(firstChapterId),
                  timelineId: new Types.ObjectId(timelineId),
                  chapterNumber: 1,
                  type: 'evolution',
                },
              ],
              total: 1,
              page: 1,
              totalPages: 1,
            } as any);

            jest.spyOn(identitiesService, 'ownsIdentity').mockResolvedValue(false);

            // Get user progress
            const progress = await service.getUserProgress(
              timelineId,
              userAddress,
            );

            // Property: First chapter should always be the next chapter for new users
            expect(progress.nextChapter).toBe(1);
            expect(progress.completedChapters).toEqual([]);
            expect(progress.eligibleForDiscount).toBe(false);
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should track completed chapters correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            timelineId: objectIdArbitrary(),
            userAddress: ethereumAddressArbitrary(),
            completedChapters: fc.array(fc.integer({ min: 1, max: 5 }), {
              minLength: 1,
              maxLength: 3,
            }),
          }),
          async ({ timelineId, userAddress, completedChapters }) => {
            // Remove duplicates and sort
            const uniqueCompleted = [...new Set(completedChapters)].sort(
              (a, b) => a - b,
            );

            // Mock timeline
            const mockTimeline = {
              _id: new Types.ObjectId(timelineId),
              name: 'Test Timeline',
              totalChapters: 5,
              holderDiscount: 10,
            };

            jest.spyOn(service, 'findOne').mockResolvedValue(mockTimeline as any);

            // Mock identities for all chapters
            const mockIdentities = Array.from({ length: 5 }, (_, i) => ({
              _id: new Types.ObjectId(),
              timelineId: new Types.ObjectId(timelineId),
              chapterNumber: i + 1,
              type: 'evolution',
            }));

            jest.spyOn(identitiesService, 'findAll').mockResolvedValue({
              identities: mockIdentities,
              total: 5,
              page: 1,
              totalPages: 1,
            } as any);

            // Mock ownership - user owns the specified chapters
            jest
              .spyOn(identitiesService, 'ownsIdentity')
              .mockImplementation(async (identityId: string) => {
                const identity = mockIdentities.find(
                  (i) => i._id.toString() === identityId,
                );
                return uniqueCompleted.includes(identity?.chapterNumber || 0);
              });

            // Get user progress
            const progress = await service.getUserProgress(
              timelineId,
              userAddress,
            );

            // Property: Completed chapters should match what user owns
            expect(progress.completedChapters.sort()).toEqual(uniqueCompleted);

            // Property: Next chapter should be the first missing one
            const expectedNext = uniqueCompleted.length === 5 ? null : 
              Array.from({ length: 5 }, (_, i) => i + 1).find(
                (ch) => !uniqueCompleted.includes(ch),
              ) || null;
            expect(progress.nextChapter).toBe(expectedNext);
          },
        ),
        { numRuns: 50 },
      );
    });
  });

  describe('Property 16: Holder discount application', () => {
    /**
     * Property: Users who own the previous chapter should receive the configured
     * holder discount percentage
     * 
     * This property validates Requirement 4.4:
     * "WHEN a user owns the previous chapter, THE Backend_API SHALL apply the
     * configured holder discount to the next chapter price"
     * 
     * **Validates: Requirements 4.3, 4.4**
     */
    it('should calculate correct discount for previous chapter holders', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            timelineId: objectIdArbitrary(),
            userAddress: ethereumAddressArbitrary(),
            chapterNumber: fc.integer({ min: 2, max: 10 }),
            discountPercentage: fc.integer({ min: 0, max: 50 }),
            ownsPrevious: fc.boolean(),
          }),
          async ({
            timelineId,
            userAddress,
            chapterNumber,
            discountPercentage,
            ownsPrevious,
          }) => {
            const previousChapterId = new Types.ObjectId().toString();

            // Mock timeline with discount
            const mockTimeline = {
              _id: new Types.ObjectId(timelineId),
              name: 'Test Timeline',
              totalChapters: 10,
              holderDiscount: discountPercentage,
            };

            jest.spyOn(service, 'findOne').mockResolvedValue(mockTimeline as any);

            // Mock previous chapter identity
            jest.spyOn(identitiesService, 'findAll').mockResolvedValue({
              identities: [
                {
                  _id: new Types.ObjectId(previousChapterId),
                  timelineId: new Types.ObjectId(timelineId),
                  chapterNumber: chapterNumber - 1,
                  type: 'evolution',
                },
              ],
              total: 1,
              page: 1,
              totalPages: 1,
            } as any);

            // Mock ownership
            jest
              .spyOn(identitiesService, 'ownsIdentity')
              .mockResolvedValue(ownsPrevious);

            // Calculate discount
            const discount = await service.calculateHolderDiscount(
              timelineId,
              chapterNumber,
              userAddress,
            );

            // Property: Discount should match timeline discount if user owns previous
            if (ownsPrevious) {
              expect(discount).toBe(discountPercentage);
            } else {
              expect(discount).toBe(0);
            }
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should not apply discount for first chapter', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            timelineId: objectIdArbitrary(),
            userAddress: ethereumAddressArbitrary(),
            discountPercentage: fc.integer({ min: 1, max: 50 }),
          }),
          async ({ timelineId, userAddress, discountPercentage }) => {
            // Mock timeline with discount
            const mockTimeline = {
              _id: new Types.ObjectId(timelineId),
              name: 'Test Timeline',
              totalChapters: 10,
              holderDiscount: discountPercentage,
            };

            jest.spyOn(service, 'findOne').mockResolvedValue(mockTimeline as any);

            // Calculate discount for first chapter
            const discount = await service.calculateHolderDiscount(
              timelineId,
              1,
              userAddress,
            );

            // Property: First chapter should never have a discount
            expect(discount).toBe(0);
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should return zero discount when timeline has no discount configured', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            timelineId: objectIdArbitrary(),
            userAddress: ethereumAddressArbitrary(),
            chapterNumber: fc.integer({ min: 2, max: 10 }),
          }),
          async ({ timelineId, userAddress, chapterNumber }) => {
            // Mock timeline WITHOUT discount
            const mockTimeline = {
              _id: new Types.ObjectId(timelineId),
              name: 'Test Timeline',
              totalChapters: 10,
              holderDiscount: 0, // No discount
            };

            jest.spyOn(service, 'findOne').mockResolvedValue(mockTimeline as any);

            // Calculate discount
            const discount = await service.calculateHolderDiscount(
              timelineId,
              chapterNumber,
              userAddress,
            );

            // Property: Should return 0 when no discount is configured
            expect(discount).toBe(0);
          },
        ),
        { numRuns: 50 },
      );
    });
  });

  describe('Additional Timeline Properties', () => {
    it('should correctly identify timeline holders', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            timelineId: objectIdArbitrary(),
            userAddress: ethereumAddressArbitrary(),
            ownsAnyChapter: fc.boolean(),
          }),
          async ({ timelineId, userAddress, ownsAnyChapter }) => {
            const chapterId = new Types.ObjectId().toString();

            // Mock timeline
            const mockTimeline = {
              _id: new Types.ObjectId(timelineId),
              name: 'Test Timeline',
              totalChapters: 3,
            };

            jest.spyOn(service, 'findOne').mockResolvedValue(mockTimeline as any);

            // Mock chapters
            jest.spyOn(service, 'findOneWithChapters').mockResolvedValue({
              timeline: mockTimeline as any,
              chapters: [
                {
                  chapterNumber: 1,
                  identity: { _id: new Types.ObjectId(chapterId) },
                },
              ],
              stats: { totalChapters: 1, totalHolders: 0, completionRate: 0 },
            });

            // Mock ownership
            jest
              .spyOn(identitiesService, 'ownsIdentity')
              .mockResolvedValue(ownsAnyChapter);

            // Check if user is timeline holder
            const isHolder = await service.isTimelineHolder(
              timelineId,
              userAddress,
            );

            // Property: Should match ownership status
            expect(isHolder).toBe(ownsAnyChapter);
          },
        ),
        { numRuns: 50 },
      );
    });
  });
});

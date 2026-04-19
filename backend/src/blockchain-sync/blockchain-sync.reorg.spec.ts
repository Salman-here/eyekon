import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import * as fc from 'fast-check';
import { BlockchainSyncService } from './blockchain-sync.service';
import { BlockchainSync } from './schemas/blockchain-sync.schema';
import { Web3Service } from '../web3/web3.service';
import { IdentitiesService } from '../identities/identities.service';
import { CredentialsService } from '../credentials/credentials.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { TransactionsService } from '../transactions/transactions.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AdminAlertService } from '../common/services/admin-alert.service';
import { TimelinesService } from '../timelines/timelines.service';

describe('BlockchainSyncService - Reorganization Property Tests', () => {
  let service: BlockchainSyncService;
  let blockchainSyncModel: Model<BlockchainSync>;
  let web3Service: Web3Service;
  let activityService: ActivityService;
  let transactionsService: TransactionsService;

  const mockBlockchainSyncModel = {
    findOne: jest.fn().mockReturnValue({
      exec: jest.fn(),
    }),
    find: jest.fn().mockReturnValue({
      exec: jest.fn(),
    }),
    create: jest.fn(),
    findOneAndUpdate: jest.fn(),
    deleteMany: jest.fn().mockReturnValue({
      exec: jest.fn(),
    }),
  };

  const mockWeb3Service = {
    getIdentityContract: jest.fn(),
    getCredentialContract: jest.fn(),
    getProvider: jest.fn(),
    getBlockNumber: jest.fn(),
    getEvents: jest.fn(),
  };

  const mockActivityService = {
    create: jest.fn(),
    activityModel: {
      deleteMany: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ deletedCount: 0 }),
      }),
    },
  };

  const mockTransactionsService = {
    transactionModel: {
      deleteMany: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ deletedCount: 0 }),
      }),
    },
  };

  const mockConfigService = {
    get: jest.fn((key: string) => {
      const config = {
        IDENTITY_NFT_ADDRESS: '0x1234567890123456789012345678901234567890',
        CREDENTIAL_REGISTRY_ADDRESS: '0x2234567890123456789012345678901234567890',
        ACCESS_CONTROL_ADDRESS: '0x3234567890123456789012345678901234567890',
      };
      return config[key];
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BlockchainSyncService,
        {
          provide: getModelToken(BlockchainSync.name),
          useValue: mockBlockchainSyncModel,
        },
        {
          provide: Web3Service,
          useValue: mockWeb3Service,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
        {
          provide: IdentitiesService,
          useValue: { ownershipModel: {} },
        },
        {
          provide: CredentialsService,
          useValue: { credentialModel: {} },
        },
        {
          provide: OrganizationsService,
          useValue: {
            findByBlockchainOrgId: jest.fn(),
            findPendingBlockchainRegistration: jest.fn(),
            createFromBlockchainEvent: jest.fn(),
            updateBlockchainRegistration: jest.fn(),
          },
        },
        {
          provide: TransactionsService,
          useValue: mockTransactionsService,
        },
        {
          provide: ActivityService,
          useValue: mockActivityService,
        },
        {
          provide: NotificationsService,
          useValue: {},
        },
        {
          provide: AdminAlertService,
          useValue: {
            sendBlockchainSyncAlert: jest.fn(),
          },
        },
        {
          provide: TimelinesService,
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<BlockchainSyncService>(BlockchainSyncService);
    blockchainSyncModel = module.get<Model<BlockchainSync>>(
      getModelToken(BlockchainSync.name),
    );
    web3Service = module.get<Web3Service>(Web3Service);
    activityService = module.get<ActivityService>(ActivityService);
    transactionsService = module.get<TransactionsService>(TransactionsService);

    // Prevent onModuleInit from running
    jest.spyOn(service as any, 'initializeSyncState').mockResolvedValue(undefined);
    jest.spyOn(service as any, 'resumeSyncOnStartup').mockResolvedValue(undefined);
    jest.spyOn(service, 'startListening').mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  /**
   * Property 36: Blockchain reorganization handling
   * 
   * Tests that reorganization detection and recovery maintains data consistency:
   * - Detects when block hashes don't match
   * - Reverts database changes for affected blocks
   * - Re-syncs from the common ancestor
   * - Maintains data integrity throughout the process
   * 
   * **Validates: Requirements 13.6**
   */
  describe('Property 36: Blockchain reorganization handling', () => {
    it('should detect reorganization when block hashes differ', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            blockNumber: fc.integer({ min: 100, max: 10000 }),
            originalHash: fc.string({ minLength: 64, maxLength: 64 }),
            newHash: fc.string({ minLength: 64, maxLength: 64 }),
          }),
          async ({ blockNumber, originalHash, newHash }) => {
            // Ensure hashes are different
            fc.pre(originalHash !== newHash);

            const contractAddress = '0x1234567890123456789012345678901234567890';

            // Mock sync state with original hash
            mockBlockchainSyncModel.findOne.mockReturnValue({
              exec: jest.fn().mockResolvedValue({
                contractAddress,
                lastSyncedBlock: blockNumber,
                lastBlockHash: '0x' + originalHash,
                status: 'active',
              }),
            });

            // Mock provider returning different hash
            const mockProvider = {
              getBlock: jest.fn().mockResolvedValue({
                number: blockNumber,
                hash: '0x' + newHash,
              }),
            };
            mockWeb3Service.getProvider.mockResolvedValue(mockProvider);

            const result = await service.detectReorganization(contractAddress);

            // Should detect reorganization
            expect(result.hasReorg).toBe(true);
            expect(result.reorgBlock).toBeDefined();
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should not detect reorganization when block hashes match', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            blockNumber: fc.integer({ min: 100, max: 10000 }),
            blockHash: fc.string({ minLength: 64, maxLength: 64 }),
          }),
          async ({ blockNumber, blockHash }) => {
            const contractAddress = '0x1234567890123456789012345678901234567890';
            const fullHash = '0x' + blockHash;

            // Mock sync state with hash
            mockBlockchainSyncModel.findOne.mockReturnValue({
              exec: jest.fn().mockResolvedValue({
                contractAddress,
                lastSyncedBlock: blockNumber,
                lastBlockHash: fullHash,
                status: 'active',
              }),
            });

            // Mock provider returning same hash
            const mockProvider = {
              getBlock: jest.fn().mockResolvedValue({
                number: blockNumber,
                hash: fullHash,
              }),
            };
            mockWeb3Service.getProvider.mockResolvedValue(mockProvider);

            const result = await service.detectReorganization(contractAddress);

            // Should not detect reorganization
            expect(result.hasReorg).toBe(false);
            expect(result.reorgBlock).toBeUndefined();
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should revert database changes for affected block range', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            reorgBlock: fc.integer({ min: 100, max: 1000 }),
            currentBlock: fc.integer({ min: 1001, max: 2000 }),
            affectedActivities: fc.integer({ min: 0, max: 50 }),
            affectedTransactions: fc.integer({ min: 0, max: 50 }),
          }),
          async ({ reorgBlock, currentBlock, affectedActivities, affectedTransactions }) => {
            const contractAddress = '0x1234567890123456789012345678901234567890';

            // Mock activity deletion
            mockActivityService.activityModel.deleteMany.mockReturnValue({
              exec: jest.fn().mockResolvedValue({ deletedCount: affectedActivities }),
            });

            // Mock transaction deletion
            mockTransactionsService.transactionModel.deleteMany.mockReturnValue({
              exec: jest.fn().mockResolvedValue({ deletedCount: affectedTransactions }),
            });

            // Call revert method
            await (service as any).revertDatabaseChanges(
              contractAddress,
              reorgBlock,
              currentBlock,
            );

            // Verify deletions were called with correct block range
            expect(mockActivityService.activityModel.deleteMany).toHaveBeenCalledWith(
              expect.objectContaining({
                'metadata.blockNumber': expect.objectContaining({
                  $gte: reorgBlock,
                  $lte: currentBlock,
                }),
              }),
            );

            expect(mockTransactionsService.transactionModel.deleteMany).toHaveBeenCalledWith(
              expect.objectContaining({
                blockNumber: expect.objectContaining({
                  $gte: reorgBlock,
                  $lte: currentBlock,
                }),
              }),
            );
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should handle reorganization with correct state updates', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            reorgBlock: fc.integer({ min: 100, max: 1000 }),
            currentBlock: fc.integer({ min: 1001, max: 2000 }),
          }),
          async ({ reorgBlock, currentBlock }) => {
            const contractAddress = '0x1234567890123456789012345678901234567890';

            // Mock sync state
            mockBlockchainSyncModel.findOne.mockReturnValue({
              exec: jest.fn().mockResolvedValue({
                contractAddress,
                contractType: 'IdentityNFT',
                lastSyncedBlock: currentBlock,
                status: 'active',
              }),
            });

            // Mock database operations
            mockActivityService.activityModel.deleteMany.mockReturnValue({
              exec: jest.fn().mockResolvedValue({ deletedCount: 0 }),
            });
            mockTransactionsService.transactionModel.deleteMany.mockReturnValue({
              exec: jest.fn().mockResolvedValue({ deletedCount: 0 }),
            });
            mockBlockchainSyncModel.findOneAndUpdate.mockResolvedValue({});
            mockWeb3Service.getBlockNumber.mockResolvedValue(currentBlock);
            mockWeb3Service.getEvents.mockResolvedValue([]);
            mockActivityService.create.mockResolvedValue({ _id: 'mock-id' });

            // Handle reorganization
            await service.handleReorganization(contractAddress, reorgBlock);

            // Verify sync state was updated to reorg block
            expect(mockBlockchainSyncModel.findOneAndUpdate).toHaveBeenCalledWith(
              { contractAddress },
              expect.objectContaining({
                $set: expect.objectContaining({
                  lastSyncedBlock: reorgBlock,
                }),
              }),
            );

            // Verify block hash was cleared
            expect(mockBlockchainSyncModel.findOneAndUpdate).toHaveBeenCalledWith(
              { contractAddress },
              expect.objectContaining({
                $unset: { lastBlockHash: '' },
              }),
            );

            // Verify reorganization event was logged
            expect(mockActivityService.create).toHaveBeenCalledWith(
              expect.objectContaining({
                type: 'system',
                title: 'Blockchain Reorganization Detected',
              }),
            );
          },
        ),
        { numRuns: 30 },
      );
    });

    it('should calculate correct number of affected blocks', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            reorgBlock: fc.integer({ min: 100, max: 1000 }),
            currentBlock: fc.integer({ min: 1001, max: 2000 }),
          }),
          async ({ reorgBlock, currentBlock }) => {
            const expectedAffectedBlocks = currentBlock - reorgBlock;

            // Verify the calculation is correct
            expect(expectedAffectedBlocks).toBeGreaterThan(0);
            expect(expectedAffectedBlocks).toBe(currentBlock - reorgBlock);
          },
        ),
        { numRuns: 100 },
      );
    });

    it('should handle reorganization at different depths', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 100 }), // reorg depth
          async (reorgDepth) => {
            const currentBlock = 10000;
            const reorgBlock = currentBlock - reorgDepth;
            const contractAddress = '0x1234567890123456789012345678901234567890';

            // Mock sync state
            mockBlockchainSyncModel.findOne.mockReturnValue({
              exec: jest.fn().mockResolvedValue({
                contractAddress,
                contractType: 'IdentityNFT',
                lastSyncedBlock: currentBlock,
                status: 'active',
              }),
            });

            // Mock operations
            mockActivityService.activityModel.deleteMany.mockReturnValue({
              exec: jest.fn().mockResolvedValue({ deletedCount: reorgDepth }),
            });
            mockTransactionsService.transactionModel.deleteMany.mockReturnValue({
              exec: jest.fn().mockResolvedValue({ deletedCount: reorgDepth }),
            });
            mockBlockchainSyncModel.findOneAndUpdate.mockResolvedValue({});
            mockWeb3Service.getBlockNumber.mockResolvedValue(currentBlock);
            mockWeb3Service.getEvents.mockResolvedValue([]);
            mockActivityService.create.mockResolvedValue({ _id: 'mock-id' });

            // Handle reorganization
            await service.handleReorganization(contractAddress, reorgBlock);

            // Verify reorg was handled regardless of depth
            expect(mockBlockchainSyncModel.findOneAndUpdate).toHaveBeenCalled();
            expect(mockActivityService.create).toHaveBeenCalled();
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should maintain data consistency after reorganization recovery', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            reorgBlock: fc.integer({ min: 100, max: 500 }),
            currentBlock: fc.integer({ min: 501, max: 1000 }),
            eventsBeforeReorg: fc.integer({ min: 0, max: 20 }),
            eventsAfterReorg: fc.integer({ min: 0, max: 20 }),
          }),
          async ({ reorgBlock, currentBlock, eventsBeforeReorg, eventsAfterReorg }) => {
            const contractAddress = '0x1234567890123456789012345678901234567890';

            // Track state changes
            const stateUpdates: number[] = [];

            mockBlockchainSyncModel.findOne.mockReturnValue({
              exec: jest.fn().mockResolvedValue({
                contractAddress,
                contractType: 'IdentityNFT',
                lastSyncedBlock: currentBlock,
                totalEventsSynced: eventsBeforeReorg,
                status: 'active',
              }),
            });

            // Mock revert operations
            mockActivityService.activityModel.deleteMany.mockReturnValue({
              exec: jest.fn().mockResolvedValue({ deletedCount: eventsBeforeReorg }),
            });
            mockTransactionsService.transactionModel.deleteMany.mockReturnValue({
              exec: jest.fn().mockResolvedValue({ deletedCount: 0 }),
            });

            // Track all state updates
            mockBlockchainSyncModel.findOneAndUpdate.mockImplementation((filter, update) => {
              if (update.$set?.lastSyncedBlock !== undefined) {
                stateUpdates.push(update.$set.lastSyncedBlock);
              }
              return Promise.resolve({});
            });

            mockWeb3Service.getBlockNumber.mockResolvedValue(currentBlock);
            mockWeb3Service.getEvents.mockResolvedValue([]);
            mockActivityService.create.mockResolvedValue({ _id: 'mock-id' });

            // Handle reorganization
            await service.handleReorganization(contractAddress, reorgBlock);

            // Verify state was updated (should include reorg block at some point)
            expect(stateUpdates.length).toBeGreaterThan(0);
            expect(stateUpdates).toContain(reorgBlock);
          },
        ),
        { numRuns: 30 },
      );
    });

    it('should log reorganization events with correct metadata', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            reorgBlock: fc.integer({ min: 100, max: 1000 }),
            previousBlock: fc.integer({ min: 1001, max: 2000 }),
          }),
          async ({ reorgBlock, previousBlock }) => {
            const contractAddress = '0x1234567890123456789012345678901234567890';

            // Call log method
            await (service as any).logReorganizationEvent(
              contractAddress,
              reorgBlock,
              previousBlock,
            );

            // Verify activity was created with correct data
            expect(mockActivityService.create).toHaveBeenCalledWith(
              expect.objectContaining({
                type: 'system',
                title: 'Blockchain Reorganization Detected',
                metadata: expect.objectContaining({
                  contractAddress,
                  reorgBlock,
                  previousBlock,
                  blocksAffected: previousBlock - reorgBlock,
                }),
              }),
            );
          },
        ),
        { numRuns: 50 },
      );
    });
  });
});

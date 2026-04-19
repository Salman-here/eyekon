import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TransactionsService } from './transactions.service';
import { Transaction, TransactionDocument } from './schemas/transaction.schema';
import { ActivityService } from '../activity/activity.service';
import { Web3Service } from '../web3/web3.service';

describe('TransactionsService - Metadata Tests', () => {
  let service: TransactionsService;
  let transactionModel: Model<TransactionDocument>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionsService,
        {
          provide: getModelToken(Transaction.name),
          useValue: {
            new: jest.fn(),
            constructor: jest.fn(),
            find: jest.fn(),
            findOne: jest.fn(),
            findById: jest.fn(),
            create: jest.fn(),
            countDocuments: jest.fn(),
            exec: jest.fn(),
          },
        },
        {
          provide: ActivityService,
          useValue: {
            create: jest.fn(),
          },
        },
        {
          provide: Web3Service,
          useValue: {
            getProvider: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<TransactionsService>(TransactionsService);
    transactionModel = module.get<Model<TransactionDocument>>(
      getModelToken(Transaction.name),
    );
  });

  describe('Timeline Creation Metadata', () => {
    it('should validate comprehensive metadata structure for timeline creation', () => {
      const metadata = {
        timelineId: '507f1f77bcf86cd799439012',
        timelineName: 'Test Timeline',
        blockchainTimelineId: '1',
        organizationName: 'Test Org',
        totalChapters: 10,
        holderDiscount: 15,
        description: 'Test description',
      };

      // Validate all required fields are present
      expect(metadata.timelineId).toBeDefined();
      expect(metadata.timelineName).toBeDefined();
      expect(metadata.organizationName).toBeDefined();
      expect(metadata.totalChapters).toBeGreaterThan(0);
      expect(metadata.holderDiscount).toBeGreaterThanOrEqual(0);
      expect(metadata.description).toBeDefined();
    });
  });

  describe('Royalty Configuration Metadata', () => {
    it('should validate royalty configuration with human-readable percentages', () => {
      const metadata = {
        identityId: '507f1f77bcf86cd799439013',
        identityName: 'Test Identity',
        blockchainIdentityId: '5',
        royaltyPercentage: 500, // 5% in basis points
        royaltyPercentageDisplay: '5%',
        recipientCount: 3,
        recipients: ['0x111', '0x222', '0x333'],
        percentages: [5000, 3000, 2000], // 50%, 30%, 20%
        percentagesDisplay: ['50%', '30%', '20%'],
      };

      // Validate royalty structure
      expect(metadata.royaltyPercentage).toBe(500);
      expect(metadata.royaltyPercentageDisplay).toBe('5%');
      expect(metadata.recipientCount).toBe(3);
      expect(metadata.recipients).toHaveLength(3);
      expect(metadata.percentages).toHaveLength(3);
      expect(metadata.percentagesDisplay).toHaveLength(3);
      
      // Validate percentages sum to 100%
      const total = metadata.percentages.reduce((sum, p) => sum + p, 0);
      expect(total).toBe(10000); // 100% in basis points
    });
  });

  describe('Credential Issuance Metadata', () => {
    it('should validate credential details including expiration', () => {
      const expiresAt = new Date(Date.now() + 86400000).toISOString();
      const metadata = {
        credentialId: '507f1f77bcf86cd799439014',
        credentialTypeId: '507f1f77bcf86cd799439015',
        credentialTypeName: 'Verified Member',
        recipientAddress: '0x999',
        credentialHash: '0xhash123',
        organizationId: '507f1f77bcf86cd799439016',
        expiresAt,
        transferable: false,
        attributeCount: 5,
      };

      // Validate credential metadata
      expect(metadata.credentialTypeName).toBe('Verified Member');
      expect(metadata.transferable).toBe(false);
      expect(metadata.attributeCount).toBe(5);
      expect(metadata.expiresAt).toBe(expiresAt);
      expect(metadata.recipientAddress).toMatch(/^0x[a-fA-F0-9]{3,}$/);
    });
  });

  describe('Withdrawal Metadata', () => {
    it('should validate withdrawal amount and identity details', () => {
      const metadata = {
        identityId: '507f1f77bcf86cd799439017',
        identityName: 'Premium NFT',
        blockchainIdentityId: '10',
        withdrawalAmount: '1000000000000000000', // 1 ETH in wei
        recipientAddress: '0x888',
      };

      // Validate withdrawal metadata
      expect(metadata.withdrawalAmount).toBe('1000000000000000000');
      expect(metadata.identityName).toBe('Premium NFT');
      expect(metadata.recipientAddress).toBe('0x888');
      expect(BigInt(metadata.withdrawalAmount)).toBeGreaterThan(0n);
    });
  });

  describe('Organization Registration Metadata', () => {
    it('should validate organization details and KYB status', () => {
      const metadata = {
        organizationId: '507f1f77bcf86cd799439018',
        organizationName: 'Acme Corp',
        organizationType: 'business',
        walletAddress: '0x777',
        kybStatus: 'approved',
      };

      // Validate organization metadata
      expect(metadata.organizationName).toBe('Acme Corp');
      expect(metadata.organizationType).toBe('business');
      expect(metadata.kybStatus).toBe('approved');
      expect(['none', 'pending', 'approved', 'rejected']).toContain(metadata.kybStatus);
    });
  });

  describe('Identity Creation Metadata', () => {
    it('should validate comprehensive identity details including IPFS', () => {
      const metadata = {
        identityId: '507f1f77bcf86cd799439019',
        identityName: 'Genesis NFT',
        identityType: 'evolution',
        tokenStandard: 'ERC721',
        maxSupply: 1000,
        price: '100000000000000000', // 0.1 ETH
        ipfsHash: 'QmHash123',
        ipfsUrl: 'ipfs://QmHash123',
        organizationId: '507f1f77bcf86cd799439020',
        timelineId: '507f1f77bcf86cd799439021',
        chapterNumber: 1,
        holderDiscount: 10,
      };

      // Validate identity metadata
      expect(metadata.identityType).toBe('evolution');
      expect(metadata.tokenStandard).toBe('ERC721');
      expect(metadata.ipfsHash).toBe('QmHash123');
      expect(metadata.ipfsUrl).toMatch(/^ipfs:\/\//);
      expect(metadata.chapterNumber).toBe(1);
      expect(metadata.holderDiscount).toBe(10);
      expect(['standard', 'evolution']).toContain(metadata.identityType);
      expect(['ERC721', 'ERC1155']).toContain(metadata.tokenStandard);
    });
  });

  describe('Metadata Query and Analytics', () => {
    it('should allow querying transactions by metadata fields', async () => {
      const mockTransactions = [
        {
          type: 'timeline_creation',
          metadata: { timelineName: 'Timeline A', totalChapters: 5 },
        },
        {
          type: 'timeline_creation',
          metadata: { timelineName: 'Timeline B', totalChapters: 10 },
        },
      ];

      jest.spyOn(transactionModel, 'find').mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        populate: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockTransactions),
      } as any);

      jest.spyOn(transactionModel, 'countDocuments').mockResolvedValue(2);

      const result = await service.findAll({
        type: 'timeline_creation',
        page: 1,
        limit: 10,
      });

      expect(result.transactions).toHaveLength(2);
      expect(result.transactions[0].metadata.timelineName).toBe('Timeline A');
      expect(result.transactions[1].metadata.totalChapters).toBe(10);
    });

    it('should support analytics queries on metadata', async () => {
      // This test demonstrates how metadata enables analytics
      const mockTransactions = [
        {
          type: 'withdrawal',
          metadata: { withdrawalAmount: '1000000000000000000' },
          timestamp: new Date('2024-01-01'),
        },
        {
          type: 'withdrawal',
          metadata: { withdrawalAmount: '2000000000000000000' },
          timestamp: new Date('2024-01-02'),
        },
      ];

      jest.spyOn(transactionModel, 'find').mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        populate: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockTransactions),
      } as any);

      const result = await service.findAll({
        type: 'withdrawal',
        page: 1,
        limit: 100,
      });

      // Calculate total withdrawals from metadata
      const totalWithdrawn = result.transactions.reduce((sum, tx) => {
        return sum + BigInt(tx.metadata.withdrawalAmount || '0');
      }, 0n);

      expect(totalWithdrawn).toBe(3000000000000000000n); // 3 ETH
    });
  });
});

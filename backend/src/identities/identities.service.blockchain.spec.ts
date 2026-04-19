import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { IdentitiesService } from './identities.service';
import { Identity } from './schemas/identity.schema';
import { IdentityOwnership } from './schemas/identity-ownership.schema';
import { User } from '../auth/schemas/user.schema';
import { CacheService } from '../common/cache/cache.service';
import { Web3Service } from '../web3/web3.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { NotificationsService } from '../notifications/notifications.service';
import { IpfsService } from '../ipfs/ipfs.service';
import { TransactionsService } from '../transactions/transactions.service';
import { Types } from 'mongoose';

describe('IdentitiesService - Blockchain Queries', () => {
  let service: IdentitiesService;
  let web3Service: jest.Mocked<Web3Service>;
  let cacheService: jest.Mocked<CacheService>;
  let identityModel: any;
  let ownershipModel: any;
  let userModel: any;

  const mockIdentityContract = {
    balanceOfIdentity: jest.fn(),
  };

  const mockIdentity = {
    _id: new Types.ObjectId(),
    blockchainIdentityId: '1',
    blockchainSyncStatus: 'synced',
    name: 'Test Identity',
  };

  const mockUser = {
    _id: new Types.ObjectId(),
    walletAddresses: [
      { address: '0x1234567890123456789012345678901234567890', isPrimary: true },
    ],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IdentitiesService,
        {
          provide: getModelToken(Identity.name),
          useValue: {
            findById: jest.fn(),
            findOne: jest.fn(),
          },
        },
        {
          provide: getModelToken(IdentityOwnership.name),
          useValue: {
            findOne: jest.fn(),
          },
        },
        {
          provide: getModelToken(User.name),
          useValue: {
            findById: jest.fn(),
            findOne: jest.fn(),
          },
        },
        {
          provide: 'DatabaseConnection',
          useValue: {},
        },
        {
          provide: Web3Service,
          useValue: {
            getIdentityContract: jest.fn(() => mockIdentityContract),
          },
        },
        {
          provide: CacheService,
          useValue: {
            get: jest.fn(),
            set: jest.fn(),
            del: jest.fn(),
            delPattern: jest.fn(),
            getOrSet: jest.fn(),
          },
        },
        {
          provide: OrganizationsService,
          useValue: {},
        },
        {
          provide: NotificationsService,
          useValue: {},
        },
        {
          provide: IpfsService,
          useValue: {},
        },
        {
          provide: TransactionsService,
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<IdentitiesService>(IdentitiesService);
    web3Service = module.get(Web3Service);
    cacheService = module.get(CacheService);
    identityModel = module.get(getModelToken(Identity.name));
    ownershipModel = module.get(getModelToken(IdentityOwnership.name));
    userModel = module.get(getModelToken(User.name));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('ownsIdentity', () => {
    const identityId = mockIdentity._id.toString();
    const userAddress = '0x1234567890123456789012345678901234567890';

    it('should query blockchain for ownership when identity is synced', async () => {
      // Arrange
      identityModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockIdentity),
      });
      mockIdentityContract.balanceOfIdentity.mockResolvedValue(1n);

      // Act
      const result = await service.ownsIdentity(identityId, userAddress);

      // Assert
      expect(result).toBe(true);
      expect(mockIdentityContract.balanceOfIdentity).toHaveBeenCalledWith(
        userAddress,
        mockIdentity.blockchainIdentityId
      );
      expect(identityModel.findById).toHaveBeenCalledWith(identityId);
    });

    it('should return false when blockchain balance is zero', async () => {
      // Arrange
      identityModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockIdentity),
      });
      mockIdentityContract.balanceOfIdentity.mockResolvedValue(0n);

      // Act
      const result = await service.ownsIdentity(identityId, userAddress);

      // Assert
      expect(result).toBe(false);
      expect(mockIdentityContract.balanceOfIdentity).toHaveBeenCalled();
    });

    it('should fall back to database when identity is not synced', async () => {
      // Arrange
      const unsyncedIdentity = {
        ...mockIdentity,
        blockchainSyncStatus: 'pending',
        blockchainIdentityId: null,
      };
      identityModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(unsyncedIdentity),
      });
      ownershipModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ tokenId: '1', ownerAddress: userAddress.toLowerCase() }),
      });

      // Act
      const result = await service.ownsIdentity(identityId, userAddress);

      // Assert
      expect(result).toBe(true);
      expect(mockIdentityContract.balanceOfIdentity).not.toHaveBeenCalled();
      expect(ownershipModel.findOne).toHaveBeenCalled();
    });

    it('should return false when identity not found', async () => {
      // Arrange
      identityModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      // Act
      const result = await service.ownsIdentity(identityId, userAddress);

      // Assert
      expect(result).toBe(false);
      expect(mockIdentityContract.balanceOfIdentity).not.toHaveBeenCalled();
    });

    it('should return false for invalid identity ID', async () => {
      // Act
      const result = await service.ownsIdentity('invalid-id', userAddress);

      // Assert
      expect(result).toBe(false);
      expect(identityModel.findById).not.toHaveBeenCalled();
    });

    it('should throw error when blockchain query fails', async () => {
      // Arrange
      identityModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockIdentity),
      });
      mockIdentityContract.balanceOfIdentity.mockRejectedValue(
        new Error('Network error')
      );

      // Act & Assert
      await expect(service.ownsIdentity(identityId, userAddress)).rejects.toThrow(
        'Failed to verify ownership on blockchain'
      );
    });
  });

  describe('ownsIdentityWithCache', () => {
    const identityId = mockIdentity._id.toString();
    const userAddress = '0x1234567890123456789012345678901234567890';
    const cacheKey = `ownership:${identityId}:${userAddress.toLowerCase()}`;

    it('should return cached result when available', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(true);

      // Act
      const result = await service.ownsIdentityWithCache(identityId, userAddress);

      // Assert
      expect(result).toBe(true);
      expect(cacheService.get).toHaveBeenCalledWith(cacheKey);
      expect(identityModel.findById).not.toHaveBeenCalled();
    });

    it('should query blockchain and cache result when cache miss', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(null);
      identityModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockIdentity),
      });
      mockIdentityContract.balanceOfIdentity.mockResolvedValue(1n);

      // Act
      const result = await service.ownsIdentityWithCache(identityId, userAddress);

      // Assert
      expect(result).toBe(true);
      expect(cacheService.get).toHaveBeenCalledWith(cacheKey);
      expect(cacheService.set).toHaveBeenCalledWith(cacheKey, true, 60);
      expect(mockIdentityContract.balanceOfIdentity).toHaveBeenCalled();
    });

    it('should cache false results', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(null);
      identityModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockIdentity),
      });
      mockIdentityContract.balanceOfIdentity.mockResolvedValue(0n);

      // Act
      const result = await service.ownsIdentityWithCache(identityId, userAddress);

      // Assert
      expect(result).toBe(false);
      expect(cacheService.set).toHaveBeenCalledWith(cacheKey, false, 60);
    });
  });

  describe('invalidateOwnershipCache', () => {
    const identityId = mockIdentity._id.toString();

    it('should invalidate all ownership cache entries for an identity', async () => {
      // Arrange
      const pattern = `ownership:${identityId}:*`;

      // Act
      await service.invalidateOwnershipCache(identityId);

      // Assert
      expect(cacheService.delPattern).toHaveBeenCalledWith(pattern);
    });
  });

  describe('findUserByWalletAddress', () => {
    const walletAddress = '0x1234567890123456789012345678901234567890';
    const cacheKey = `user:wallet:${walletAddress.toLowerCase()}`;

    it('should return cached user when available', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(mockUser);

      // Act
      const result = await service.findUserByWalletAddress(walletAddress);

      // Assert
      expect(result).toEqual(mockUser);
      expect(cacheService.get).toHaveBeenCalledWith(cacheKey);
      expect(userModel.findOne).not.toHaveBeenCalled();
    });

    it('should query database and cache result when cache miss', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(null);
      userModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockUser),
      });

      // Act
      const result = await service.findUserByWalletAddress(walletAddress);

      // Assert
      expect(result).toEqual(mockUser);
      expect(userModel.findOne).toHaveBeenCalledWith({
        walletAddress: walletAddress.toLowerCase(),
      });
      expect(cacheService.set).toHaveBeenCalledWith(cacheKey, mockUser, 3600);
    });

    it('should return null when user not found', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(null);
      userModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      // Act
      const result = await service.findUserByWalletAddress(walletAddress);

      // Assert
      expect(result).toBeNull();
      expect(cacheService.set).toHaveBeenCalledWith(cacheKey, null, 300);
    });

    it('should return null for empty wallet address', async () => {
      // Act
      const result = await service.findUserByWalletAddress('');

      // Assert
      expect(result).toBeNull();
      expect(userModel.findOne).not.toHaveBeenCalled();
    });
  });

  describe('Performance', () => {
    it('should complete ownership check within acceptable time', async () => {
      // Arrange
      const identityId = mockIdentity._id.toString();
      const userAddress = '0x1234567890123456789012345678901234567890';
      identityModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockIdentity),
      });
      mockIdentityContract.balanceOfIdentity.mockResolvedValue(1n);

      // Act
      const startTime = Date.now();
      await service.ownsIdentity(identityId, userAddress);
      const endTime = Date.now();

      // Assert
      const duration = endTime - startTime;
      expect(duration).toBeLessThan(1000); // Should complete within 1 second
    });

    it('should complete cached ownership check very quickly', async () => {
      // Arrange
      const identityId = mockIdentity._id.toString();
      const userAddress = '0x1234567890123456789012345678901234567890';
      cacheService.get.mockResolvedValue(true);

      // Act
      const startTime = Date.now();
      await service.ownsIdentityWithCache(identityId, userAddress);
      const endTime = Date.now();

      // Assert
      const duration = endTime - startTime;
      expect(duration).toBeLessThan(50); // Cached should be very fast (<50ms)
    });
  });
});

import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { OrganizationsService } from './organizations.service';
import { Organization } from './schemas/organization.schema';
import { OrganizationMember } from './schemas/organization-member.schema';
import { Identity } from '../identities/schemas/identity.schema';
import { Credential } from '../credentials/schemas/credential.schema';
import { User } from '../auth/schemas/user.schema';
import { CacheService } from '../common/cache/cache.service';
import { Web3Service } from '../web3/web3.service';
import { TransactionsService } from '../transactions/transactions.service';
import { Types } from 'mongoose';
import { ethers } from 'ethers';

describe('OrganizationsService - Blockchain Queries', () => {
  let service: OrganizationsService;
  let web3Service: jest.Mocked<Web3Service>;
  let cacheService: jest.Mocked<CacheService>;
  let organizationModel: any;
  let memberModel: any;
  let userModel: any;

  const mockAccessControlContract = {
    getMemberRole: jest.fn(),
    ORG_OWNER_ROLE: jest.fn(),
    ORG_ADMIN_ROLE: jest.fn(),
    ORG_MEMBER_ROLE: jest.fn(),
  };

  const mockOrganization = {
    _id: new Types.ObjectId(),
    blockchainOrgId: '1',
    blockchainSyncStatus: 'synced',
    name: 'Test Organization',
    ownerUserId: new Types.ObjectId(),
  };

  const mockUser = {
    _id: new Types.ObjectId(),
    walletAddresses: [
      { address: '0x1234567890123456789012345678901234567890', isPrimary: true },
    ],
  };

  const OWNER_ROLE = ethers.id('ORG_OWNER_ROLE');
  const ADMIN_ROLE = ethers.id('ORG_ADMIN_ROLE');
  const MEMBER_ROLE = ethers.id('ORG_MEMBER_ROLE');
  const ZERO_HASH = ethers.ZeroHash;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrganizationsService,
        {
          provide: getModelToken(Organization.name),
          useValue: {
            findById: jest.fn(),
            findOne: jest.fn(),
          },
        },
        {
          provide: getModelToken(OrganizationMember.name),
          useValue: {
            findOne: jest.fn(),
          },
        },
        {
          provide: getModelToken(Identity.name),
          useValue: {},
        },
        {
          provide: getModelToken(Credential.name),
          useValue: {},
        },
        {
          provide: getModelToken(User.name),
          useValue: {
            findById: jest.fn(),
            findOne: jest.fn(),
          },
        },
        {
          provide: Web3Service,
          useValue: {
            getAccessControlContract: jest.fn(() => mockAccessControlContract),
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
          provide: TransactionsService,
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<OrganizationsService>(OrganizationsService);
    web3Service = module.get(Web3Service);
    cacheService = module.get(CacheService);
    organizationModel = module.get(getModelToken(Organization.name));
    memberModel = module.get(getModelToken(OrganizationMember.name));
    userModel = module.get(getModelToken(User.name));

    // Setup role constants
    mockAccessControlContract.ORG_OWNER_ROLE.mockResolvedValue(OWNER_ROLE);
    mockAccessControlContract.ORG_ADMIN_ROLE.mockResolvedValue(ADMIN_ROLE);
    mockAccessControlContract.ORG_MEMBER_ROLE.mockResolvedValue(MEMBER_ROLE);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('isMember', () => {
    const organizationId = mockOrganization._id.toString();
    const userId = mockUser._id.toString();
    const userAddress = '0x1234567890123456789012345678901234567890';

    beforeEach(() => {
      // Setup user wallet lookup
      userModel.findById.mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockUser),
        }),
      });
    });

    it('should query blockchain for membership when organization is synced', async () => {
      // Arrange
      organizationModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockOrganization),
      });
      mockAccessControlContract.getMemberRole.mockResolvedValue(MEMBER_ROLE);

      // Act
      const result = await service.isMember(organizationId, userId);

      // Assert
      expect(result).toBe(true);
      expect(mockAccessControlContract.getMemberRole).toHaveBeenCalledWith(
        mockOrganization.blockchainOrgId,
        userAddress
      );
    });

    it('should return false when blockchain role is zero hash', async () => {
      // Arrange
      organizationModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockOrganization),
      });
      mockAccessControlContract.getMemberRole.mockResolvedValue(ZERO_HASH);

      // Act
      const result = await service.isMember(organizationId, userId);

      // Assert
      expect(result).toBe(false);
      expect(mockAccessControlContract.getMemberRole).toHaveBeenCalled();
    });

    it('should fall back to database when organization is not synced', async () => {
      // Arrange
      const unsyncedOrg = {
        ...mockOrganization,
        blockchainSyncStatus: 'pending',
        blockchainOrgId: null,
      };
      organizationModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(unsyncedOrg),
      });
      memberModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ role: 'member' }),
      });

      // Act
      const result = await service.isMember(organizationId, userId);

      // Assert
      expect(result).toBe(true);
      expect(mockAccessControlContract.getMemberRole).not.toHaveBeenCalled();
      expect(memberModel.findOne).toHaveBeenCalled();
    });

    it('should return false when user has no wallet address', async () => {
      // Arrange
      userModel.findById.mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({ ...mockUser, walletAddresses: [] }),
        }),
      });

      // Act
      const result = await service.isMember(organizationId, userId);

      // Assert
      expect(result).toBe(false);
      expect(mockAccessControlContract.getMemberRole).not.toHaveBeenCalled();
    });

    it('should return false when organization not found', async () => {
      // Arrange
      organizationModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      // Act
      const result = await service.isMember(organizationId, userId);

      // Assert
      expect(result).toBe(false);
      expect(mockAccessControlContract.getMemberRole).not.toHaveBeenCalled();
    });

    it('should return false for invalid IDs', async () => {
      // Act
      const result = await service.isMember('invalid-id', 'invalid-user-id');

      // Assert
      expect(result).toBe(false);
      expect(organizationModel.findById).not.toHaveBeenCalled();
    });

    it('should throw error when blockchain query fails', async () => {
      // Arrange
      organizationModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockOrganization),
      });
      mockAccessControlContract.getMemberRole.mockRejectedValue(
        new Error('Network error')
      );

      // Act & Assert
      await expect(service.isMember(organizationId, userId)).rejects.toThrow(
        'Failed to verify membership on blockchain'
      );
    });
  });

  describe('isMemberWithRole', () => {
    const organizationId = mockOrganization._id.toString();
    const userId = mockUser._id.toString();
    const userAddress = '0x1234567890123456789012345678901234567890';

    beforeEach(() => {
      // Setup user wallet lookup
      userModel.findById.mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockUser),
        }),
      });
    });

    it('should verify owner role from blockchain', async () => {
      // Arrange
      organizationModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockOrganization),
      });
      mockAccessControlContract.getMemberRole.mockResolvedValue(OWNER_ROLE);

      // Act
      const result = await service.isMemberWithRole(
        organizationId,
        userId,
        ['owner', 'admin']
      );

      // Assert
      expect(result).toBe(true);
      expect(mockAccessControlContract.getMemberRole).toHaveBeenCalledWith(
        mockOrganization.blockchainOrgId,
        userAddress
      );
    });

    it('should verify admin role from blockchain', async () => {
      // Arrange
      organizationModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockOrganization),
      });
      mockAccessControlContract.getMemberRole.mockResolvedValue(ADMIN_ROLE);

      // Act
      const result = await service.isMemberWithRole(
        organizationId,
        userId,
        ['owner', 'admin']
      );

      // Assert
      expect(result).toBe(true);
    });

    it('should return false when role does not match allowed roles', async () => {
      // Arrange
      organizationModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockOrganization),
      });
      mockAccessControlContract.getMemberRole.mockResolvedValue(MEMBER_ROLE);

      // Act
      const result = await service.isMemberWithRole(
        organizationId,
        userId,
        ['owner', 'admin']
      );

      // Assert
      expect(result).toBe(false);
    });

    it('should return false when user has no role', async () => {
      // Arrange
      organizationModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockOrganization),
      });
      mockAccessControlContract.getMemberRole.mockResolvedValue(ZERO_HASH);

      // Act
      const result = await service.isMemberWithRole(
        organizationId,
        userId,
        ['owner']
      );

      // Assert
      expect(result).toBe(false);
    });

    it('should fall back to database when organization is not synced', async () => {
      // Arrange
      const unsyncedOrg = {
        ...mockOrganization,
        blockchainSyncStatus: 'pending',
        blockchainOrgId: null,
      };
      organizationModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(unsyncedOrg),
      });
      memberModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ role: 'admin' }),
      });

      // Act
      const result = await service.isMemberWithRole(
        organizationId,
        userId,
        ['owner', 'admin']
      );

      // Assert
      expect(result).toBe(true);
      expect(mockAccessControlContract.getMemberRole).not.toHaveBeenCalled();
      expect(memberModel.findOne).toHaveBeenCalled();
    });

    it('should handle unknown blockchain roles gracefully', async () => {
      // Arrange
      organizationModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockOrganization),
      });
      const unknownRole = ethers.id('UNKNOWN_ROLE');
      mockAccessControlContract.getMemberRole.mockResolvedValue(unknownRole);

      // Act
      const result = await service.isMemberWithRole(
        organizationId,
        userId,
        ['owner']
      );

      // Assert
      expect(result).toBe(false);
    });
  });

  describe('isMemberWithCache', () => {
    const organizationId = mockOrganization._id.toString();
    const userId = mockUser._id.toString();
    const cacheKey = `membership:${organizationId}:${userId}`;

    beforeEach(() => {
      userModel.findById.mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockUser),
        }),
      });
    });

    it('should return cached result when available', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(true);

      // Act
      const result = await service.isMemberWithCache(organizationId, userId);

      // Assert
      expect(result).toBe(true);
      expect(cacheService.get).toHaveBeenCalledWith(cacheKey);
      expect(organizationModel.findById).not.toHaveBeenCalled();
    });

    it('should query blockchain and cache result when cache miss', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(null);
      organizationModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockOrganization),
      });
      mockAccessControlContract.getMemberRole.mockResolvedValue(MEMBER_ROLE);

      // Act
      const result = await service.isMemberWithCache(organizationId, userId);

      // Assert
      expect(result).toBe(true);
      expect(cacheService.get).toHaveBeenCalledWith(cacheKey);
      expect(cacheService.set).toHaveBeenCalledWith(cacheKey, true, 60);
      expect(mockAccessControlContract.getMemberRole).toHaveBeenCalled();
    });

    it('should cache false results', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(null);
      organizationModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockOrganization),
      });
      mockAccessControlContract.getMemberRole.mockResolvedValue(ZERO_HASH);

      // Act
      const result = await service.isMemberWithCache(organizationId, userId);

      // Assert
      expect(result).toBe(false);
      expect(cacheService.set).toHaveBeenCalledWith(cacheKey, false, 60);
    });
  });

  describe('invalidateMembershipCache', () => {
    const organizationId = mockOrganization._id.toString();

    it('should invalidate all membership cache entries for an organization', async () => {
      // Arrange
      const pattern = `membership:${organizationId}:*`;

      // Act
      await service.invalidateMembershipCache(organizationId);

      // Assert
      expect(cacheService.delPattern).toHaveBeenCalledWith(pattern);
    });
  });

  describe('findByBlockchainOrgId', () => {
    const blockchainOrgId = '1';
    const cacheKey = `org:blockchain:${blockchainOrgId}`;

    it('should return cached organization when available', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(mockOrganization);

      // Act
      const result = await service.findByBlockchainOrgId(blockchainOrgId);

      // Assert
      expect(result).toEqual(mockOrganization);
      expect(cacheService.get).toHaveBeenCalledWith(cacheKey);
      expect(organizationModel.findOne).not.toHaveBeenCalled();
    });

    it('should query database and cache result when cache miss', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(null);
      organizationModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockOrganization),
      });

      // Act
      const result = await service.findByBlockchainOrgId(blockchainOrgId);

      // Assert
      expect(result).toEqual(mockOrganization);
      expect(organizationModel.findOne).toHaveBeenCalledWith({
        blockchainOrgId,
      });
      expect(cacheService.set).toHaveBeenCalledWith(cacheKey, mockOrganization, 3600);
    });

    it('should return null when organization not found', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(null);
      organizationModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      // Act
      const result = await service.findByBlockchainOrgId(blockchainOrgId);

      // Assert
      expect(result).toBeNull();
    });
  });

  describe('Performance', () => {
    const organizationId = mockOrganization._id.toString();
    const userId = mockUser._id.toString();

    beforeEach(() => {
      userModel.findById.mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockUser),
        }),
      });
    });

    it('should complete membership check within acceptable time', async () => {
      // Arrange
      organizationModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockOrganization),
      });
      mockAccessControlContract.getMemberRole.mockResolvedValue(MEMBER_ROLE);

      // Act
      const startTime = Date.now();
      await service.isMember(organizationId, userId);
      const endTime = Date.now();

      // Assert
      const duration = endTime - startTime;
      expect(duration).toBeLessThan(1000); // Should complete within 1 second
    });

    it('should complete cached membership check very quickly', async () => {
      // Arrange
      cacheService.get.mockResolvedValue(true);

      // Act
      const startTime = Date.now();
      await service.isMemberWithCache(organizationId, userId);
      const endTime = Date.now();

      // Assert
      const duration = endTime - startTime;
      expect(duration).toBeLessThan(50); // Cached should be very fast (<50ms)
    });
  });
});

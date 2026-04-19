import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as fc from 'fast-check';
import { OrganizationsService } from './organizations.service';
import {
  Organization,
  OrganizationDocument,
} from './schemas/organization.schema';
import {
  OrganizationMember,
  OrganizationMemberDocument,
} from './schemas/organization-member.schema';
import { Identity } from '../identities/schemas/identity.schema';
import { Credential } from '../credentials/schemas/credential.schema';
import { User } from '../auth/schemas/user.schema';
import { CacheService } from '../common/cache/cache.service';
import { Web3Service } from '../web3/web3.service';
import { TransactionsService } from '../transactions/transactions.service';
import { ForbiddenException } from '@nestjs/common';

// Helper to generate valid MongoDB ObjectId strings
const objectIdArbitrary = () =>
  fc
    .array(fc.integer({ min: 0, max: 15 }), { minLength: 24, maxLength: 24 })
    .map((arr) => arr.map((n) => n.toString(16)).join(''));

describe('OrganizationsService - Property-Based Tests', () => {
  let service: OrganizationsService;
  let mockOrganizationModel: any;
  let mockMemberModel: any;
  let mockCacheService: any;

  beforeEach(async () => {
    mockCacheService = {
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
      delPattern: jest.fn(),
      getOrSet: jest.fn((key, factory) => factory()),
    };

    mockOrganizationModel = jest.fn();
    mockOrganizationModel.findById = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: '507f1f77bcf86cd799439011',
        blockchainOrgId: null, // Not synced to blockchain
        blockchainSyncStatus: 'not_registered', // Use database fallback
      }),
    });

    mockMemberModel = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrganizationsService,
        {
          provide: getModelToken(Organization.name),
          useValue: mockOrganizationModel,
        },
        {
          provide: getModelToken(OrganizationMember.name),
          useValue: mockMemberModel,
        },
        {
          provide: getModelToken(Identity.name),
          useValue: {
            countDocuments: jest.fn().mockResolvedValue(0),
          },
        },
        {
          provide: getModelToken(Credential.name),
          useValue: {
            countDocuments: jest.fn().mockResolvedValue(0),
          },
        },
        {
          provide: getModelToken(User.name),
          useValue: {
            findById: jest.fn().mockReturnValue({
              select: jest.fn().mockReturnValue({
                exec: jest.fn().mockResolvedValue({
                  walletAddresses: [{ address: '0x1234567890123456789012345678901234567890', isPrimary: true }],
                }),
              }),
            }),
            findOne: jest.fn(),
          },
        },
        {
          provide: CacheService,
          useValue: mockCacheService,
        },
        {
          provide: Web3Service,
          useValue: {
            getAccessControlContract: jest.fn().mockReturnValue({
              getMemberRole: jest.fn().mockImplementation(async (orgId, walletAddress) => {
                // Return role based on test data
                return '0x0000000000000000000000000000000000000000000000000000000000000001'; // Mock role hash
              }),
              ORG_OWNER_ROLE: jest.fn().mockResolvedValue('0x0000000000000000000000000000000000000000000000000000000000000001'),
              ORG_ADMIN_ROLE: jest.fn().mockResolvedValue('0x0000000000000000000000000000000000000000000000000000000000000002'),
              ORG_MEMBER_ROLE: jest.fn().mockResolvedValue('0x0000000000000000000000000000000000000000000000000000000000000003'),
            }),
            sendTransaction: jest.fn(),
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

    service = module.get<OrganizationsService>(OrganizationsService);
  });

  describe('Property 28: Organization creation with owner', () => {
    /**
     * **Validates: Requirements 6.1**
     * 
     * Property: For any user creating an organization, the system should create 
     * the organization with that user assigned the "owner" role.
     */
    it('should always create organization with creator as owner', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            name: fc.string({ minLength: 1, maxLength: 100 }),
            description: fc.string({ maxLength: 500 }),
            userId: objectIdArbitrary(),
          }),
          async ({ name, description, userId }) => {
            // Mock organization constructor and save
            const mockOrgId = new Types.ObjectId();
            const mockOrgInstance = {
              _id: mockOrgId,
              name,
              description,
              ownerUserId: new Types.ObjectId(userId),
              save: jest.fn().mockResolvedValue({
                _id: mockOrgId,
                name,
                description,
                ownerUserId: new Types.ObjectId(userId),
              }),
            };

            // Mock member constructor and save
            const mockMemberInstance = {
              organizationId: mockOrgId,
              userId: new Types.ObjectId(userId),
              role: 'owner',
              addedBy: new Types.ObjectId(userId),
              save: jest.fn().mockResolvedValue({
                organizationId: mockOrgId,
                userId: new Types.ObjectId(userId),
                role: 'owner',
                addedBy: new Types.ObjectId(userId),
              }),
            };

            // Setup model constructors
            mockOrganizationModel.mockReturnValue(mockOrgInstance);
            mockMemberModel.mockReturnValue(mockMemberInstance);

            // Create organization
            const result = await service.create({ name, description }, userId);

            // Property 1: Organization should be created with the provided user as owner
            expect(result.ownerUserId.toString()).toBe(userId);

            // Property 2: A membership record should be created with role "owner"
            expect(mockMemberInstance.save).toHaveBeenCalled();
            expect(mockMemberInstance.role).toBe('owner');
            expect(mockMemberInstance.userId.toString()).toBe(userId);
            expect(mockMemberInstance.organizationId).toBe(mockOrgId);

            // Property 3: The user who added the member should be the same as the owner
            expect(mockMemberInstance.addedBy.toString()).toBe(userId);
          },
        ),
        { numRuns: 20 },
      );
    });
  });

  describe('Property 9: Non-admin member restrictions', () => {
    /**
     * **Validates: Requirements 6.6**
     * 
     * Property: For any organization member with role "member" (not "owner" or "admin"), 
     * attempts to mint identities or issue credentials should be rejected.
     */
    it('should reject operations by non-admin members', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            organizationId: objectIdArbitrary(),
            userId: objectIdArbitrary(),
            role: fc.constantFrom('member' as const),
          }),
          async ({ organizationId, userId, role }) => {
            // Mock member with "member" role
            const mockMember = {
              organizationId: new Types.ObjectId(organizationId),
              userId: new Types.ObjectId(userId),
              role: role,
            };

            mockMemberModel.findOne = jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue(mockMember),
            });

            // Property: checkPermission should throw ForbiddenException for non-admin roles
            // when checking for admin or owner permissions
            await expect(
              service.checkPermission(organizationId, userId, ['owner', 'admin']),
            ).rejects.toThrow(ForbiddenException);

            // Property: The error message should indicate lack of permission
            try {
              await service.checkPermission(organizationId, userId, ['owner', 'admin']);
            } catch (error) {
              expect(error.message).toContain('permission');
            }
          },
        ),
        { numRuns: 20 },
      );
    });

    it('should allow operations by admin members', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            organizationId: objectIdArbitrary(),
            userId: objectIdArbitrary(),
            role: fc.constantFrom('admin' as const, 'owner' as const),
          }),
          async ({ organizationId, userId, role }) => {
            // Mock member with admin or owner role
            const mockMember = {
              organizationId: new Types.ObjectId(organizationId),
              userId: new Types.ObjectId(userId),
              role: role,
            };

            mockMemberModel.findOne = jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue(mockMember),
            });

            // Property: checkPermission should NOT throw for admin/owner roles
            await expect(
              service.checkPermission(organizationId, userId, ['owner', 'admin']),
            ).resolves.not.toThrow();
          },
        ),
        { numRuns: 20 },
      );
    });

    it('should correctly identify member roles for permission checks', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            organizationId: objectIdArbitrary(),
            userId: objectIdArbitrary(),
            role: fc.constantFrom('owner' as const, 'admin' as const, 'member' as const),
          }),
          async ({ organizationId, userId, role }) => {
            // Mock member with specified role
            const mockMember = {
              organizationId: new Types.ObjectId(organizationId),
              userId: new Types.ObjectId(userId),
              role: role,
            };

            mockMemberModel.findOne = jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue(mockMember),
            });

            // Property: isMemberWithRole should return true only if role matches
            const hasOwnerRole = await service.isMemberWithRole(
              organizationId,
              userId,
              ['owner'],
            );
            const hasAdminRole = await service.isMemberWithRole(
              organizationId,
              userId,
              ['admin'],
            );
            const hasMemberRole = await service.isMemberWithRole(
              organizationId,
              userId,
              ['member'],
            );

            // Verify role-based access
            if (role === 'owner') {
              expect(hasOwnerRole).toBe(true);
              expect(hasAdminRole).toBe(false);
              expect(hasMemberRole).toBe(false);
            } else if (role === 'admin') {
              expect(hasOwnerRole).toBe(false);
              expect(hasAdminRole).toBe(true);
              expect(hasMemberRole).toBe(false);
            } else if (role === 'member') {
              expect(hasOwnerRole).toBe(false);
              expect(hasAdminRole).toBe(false);
              expect(hasMemberRole).toBe(true);
            }

            // Property: isMemberWithRole should return true for multiple allowed roles
            const hasAdminOrOwner = await service.isMemberWithRole(
              organizationId,
              userId,
              ['owner', 'admin'],
            );
            expect(hasAdminOrOwner).toBe(role === 'owner' || role === 'admin');
          },
        ),
        { numRuns: 30 },
      );
    });
  });
});

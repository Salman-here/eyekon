import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as fc from 'fast-check';

import { AnalyticsService } from './analytics.service';
import { Identity } from '../identities/schemas/identity.schema';
import { IdentityOwnership } from '../identities/schemas/identity-ownership.schema';
import { CredentialType } from '../credentials/schemas/credential-type.schema';
import { Credential } from '../credentials/schemas/credential.schema';
import { Transaction } from '../transactions/schemas/transaction.schema';
import { User } from '../auth/schemas/user.schema';
import { Organization } from '../organizations/schemas/organization.schema';

// Helper to generate valid MongoDB ObjectId strings
const objectIdArbitrary = () =>
  fc
    .array(fc.integer({ min: 0, max: 15 }), { minLength: 24, maxLength: 24 })
    .map((arr) => arr.map((n) => n.toString(16)).join(''));

describe('AnalyticsService - Property-Based Tests', () => {
  let service: AnalyticsService;
  let identityModel: any;
  let ownershipModel: any;
  let credentialTypeModel: any;
  let credentialModel: any;
  let transactionModel: any;
  let userModel: any;
  let organizationModel: any;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnalyticsService,
        {
          provide: getModelToken(Identity.name),
          useValue: {
            findById: jest.fn(),
            find: jest.fn(),
            countDocuments: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            }),
          },
        },
        {
          provide: getModelToken(IdentityOwnership.name),
          useValue: {
            find: jest.fn(),
          },
        },
        {
          provide: getModelToken(CredentialType.name),
          useValue: {
            findById: jest.fn(),
            countDocuments: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            }),
          },
        },
        {
          provide: getModelToken(Credential.name),
          useValue: {
            find: jest.fn(),
            countDocuments: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            }),
          },
        },
        {
          provide: getModelToken(Transaction.name),
          useValue: {
            find: jest.fn(),
            countDocuments: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            }),
          },
        },
        {
          provide: getModelToken(User.name),
          useValue: {
            countDocuments: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            }),
          },
        },
        {
          provide: getModelToken(Organization.name),
          useValue: {
            countDocuments: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            }),
          },
        },
      ],
    }).compile();

    service = module.get<AnalyticsService>(AnalyticsService);
    identityModel = module.get(getModelToken(Identity.name));
    ownershipModel = module.get(getModelToken(IdentityOwnership.name));
    credentialTypeModel = module.get(getModelToken(CredentialType.name));
    credentialModel = module.get(getModelToken(Credential.name));
    transactionModel = module.get(getModelToken(Transaction.name));
    userModel = module.get(getModelToken(User.name));
    organizationModel = module.get(getModelToken(Organization.name));
  });

  describe('Property 26: Claim rate calculation', () => {
    /**
     * Property: Claim rate should be calculated correctly as (supply / maxSupply) * 100
     * 
     * This property validates Requirement 12.3:
     * "WHEN calculating identity analytics, THE Backend_API SHALL compute
     * the claim rate as the percentage of supply claimed"
     * 
     * **Validates: Requirements 12.3**
     */
    it('should calculate claim rate correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            identityId: objectIdArbitrary(),
            supply: fc.integer({ min: 0, max: 1000 }),
            maxSupply: fc.integer({ min: 1, max: 1000 }),
            totalClaims: fc.integer({ min: 0, max: 1000 }),
          }).chain(({ identityId, supply, maxSupply, totalClaims }) =>
            fc.record({
              identityId: fc.constant(identityId),
              supply: fc.constant(Math.min(supply, maxSupply)),
              maxSupply: fc.constant(maxSupply),
              totalClaims: fc.constant(totalClaims),
            }),
          ),
          async ({ identityId, supply, maxSupply, totalClaims }) => {
            // Mock identity
            const mockIdentity = {
              _id: new Types.ObjectId(identityId),
              supply,
              maxSupply,
              totalClaims,
            };

            jest.spyOn(identityModel, 'findById').mockReturnValue({
              exec: jest.fn().mockResolvedValue(mockIdentity),
            });

            // Mock ownerships
            jest.spyOn(ownershipModel, 'find').mockReturnValue({
              sort: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue([]),
            });

            // Get analytics
            const result = await service.getIdentityAnalytics(identityId);

            // Property: Claim rate should be (supply / maxSupply) * 100
            const expectedClaimRate = (supply / maxSupply) * 100;
            const roundedExpected = Math.round(expectedClaimRate * 100) / 100;

            expect(result.claimRate).toBe(roundedExpected);

            // Property: Claim rate should be between 0 and 100
            expect(result.claimRate).toBeGreaterThanOrEqual(0);
            expect(result.claimRate).toBeLessThanOrEqual(100);

            // Property: If supply equals maxSupply, claim rate should be 100
            if (supply === maxSupply) {
              expect(result.claimRate).toBe(100);
            }

            // Property: If supply is 0, claim rate should be 0
            if (supply === 0) {
              expect(result.claimRate).toBe(0);
            }
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should handle unlimited supply (maxSupply = 0) correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            identityId: objectIdArbitrary(),
            supply: fc.integer({ min: 0, max: 1000 }),
            totalClaims: fc.integer({ min: 0, max: 1000 }),
          }),
          async ({ identityId, supply, totalClaims }) => {
            // Mock identity with unlimited supply
            const mockIdentity = {
              _id: new Types.ObjectId(identityId),
              supply,
              maxSupply: 0, // Unlimited
              totalClaims,
            };

            jest.spyOn(identityModel, 'findById').mockReturnValue({
              exec: jest.fn().mockResolvedValue(mockIdentity),
            });

            jest.spyOn(ownershipModel, 'find').mockReturnValue({
              sort: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue([]),
            });

            // Get analytics
            const result = await service.getIdentityAnalytics(identityId);

            // Property: Unlimited supply should have 100% claim rate
            expect(result.claimRate).toBe(100);
          },
        ),
        { numRuns: 30 },
      );
    });

    it('should calculate unique holders correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            identityId: objectIdArbitrary(),
            ownerAddresses: fc.array(
              fc.string({ minLength: 42, maxLength: 42 }),
              { minLength: 1, maxLength: 50 },
            ),
          }),
          async ({ identityId, ownerAddresses }) => {
            // Mock identity
            const mockIdentity = {
              _id: new Types.ObjectId(identityId),
              supply: ownerAddresses.length,
              maxSupply: 100,
              totalClaims: ownerAddresses.length,
            };

            jest.spyOn(identityModel, 'findById').mockReturnValue({
              exec: jest.fn().mockResolvedValue(mockIdentity),
            });

            // Mock ownerships with potentially duplicate addresses
            const mockOwnerships = ownerAddresses.map((address, i) => ({
              _id: new Types.ObjectId(),
              identityId: new Types.ObjectId(identityId),
              ownerAddress: address,
              editionNumber: i + 1,
              mintedAt: new Date(),
            }));

            jest.spyOn(ownershipModel, 'find').mockReturnValue({
              sort: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue(mockOwnerships),
            });

            // Get analytics
            const result = await service.getIdentityAnalytics(identityId);

            // Property: Unique holders should equal unique addresses
            const uniqueAddresses = new Set(ownerAddresses);
            expect(result.uniqueHolders).toBe(uniqueAddresses.size);

            // Property: Unique holders should never exceed total claims
            expect(result.uniqueHolders).toBeLessThanOrEqual(
              ownerAddresses.length,
            );

            // Property: Total claims should match ownership count
            expect(result.totalClaims).toBe(ownerAddresses.length);
          },
        ),
        { numRuns: 50 },
      );
    });
  });

  describe('Property: Credential analytics accuracy', () => {
    /**
     * Property: Credential analytics should accurately count active and revoked credentials
     */
    it('should count active and revoked credentials correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            credentialTypeId: objectIdArbitrary(),
            activeCount: fc.integer({ min: 0, max: 100 }),
            revokedCount: fc.integer({ min: 0, max: 100 }),
          }),
          async ({ credentialTypeId, activeCount, revokedCount }) => {
            const totalIssued = activeCount + revokedCount;

            // Mock credential type
            const mockCredentialType = {
              _id: new Types.ObjectId(credentialTypeId),
              totalIssued,
            };

            jest.spyOn(credentialTypeModel, 'findById').mockReturnValue({
              exec: jest.fn().mockResolvedValue(mockCredentialType),
            });

            // Mock credentials
            const mockCredentials = [
              ...Array.from({ length: activeCount }, (_, i) => ({
                _id: new Types.ObjectId(),
                credentialTypeId: new Types.ObjectId(credentialTypeId),
                status: 'active',
                issuedAt: new Date(),
              })),
              ...Array.from({ length: revokedCount }, (_, i) => ({
                _id: new Types.ObjectId(),
                credentialTypeId: new Types.ObjectId(credentialTypeId),
                status: 'revoked',
                issuedAt: new Date(),
              })),
            ];

            jest.spyOn(credentialModel, 'find').mockReturnValue({
              sort: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue(mockCredentials),
            });

            // Get analytics
            const result = await service.getCredentialAnalytics(
              credentialTypeId,
            );

            // Property: Active count should match active credentials
            expect(result.activeCredentials).toBe(activeCount);

            // Property: Revoked count should match revoked credentials
            expect(result.revokedCount).toBe(revokedCount);

            // Property: Total issued should equal sum of active and revoked
            expect(result.totalIssued).toBe(activeCount + revokedCount);

            // Property: Active + revoked should equal total
            expect(result.activeCredentials + result.revokedCount).toBe(
              totalIssued,
            );
          },
        ),
        { numRuns: 50 },
      );
    });
  });

  describe('Property: Organization earnings calculation', () => {
    /**
     * Property: Organization earnings should be sum of all transaction amounts
     */
    it('should calculate total earnings correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            organizationId: objectIdArbitrary(),
            transactionAmounts: fc.array(
              fc.bigInt({ min: 0n, max: 1000000000000000000n }),
              { minLength: 0, maxLength: 20 },
            ),
          }),
          async ({ organizationId, transactionAmounts }) => {
            const orgId = new Types.ObjectId(organizationId);

            // Mock counts
            jest.spyOn(identityModel, 'countDocuments').mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            });
            jest.spyOn(credentialTypeModel, 'countDocuments').mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            });
            jest.spyOn(credentialModel, 'countDocuments').mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            });

            // Mock transactions
            const mockTransactions = transactionAmounts.map((amount) => ({
              _id: new Types.ObjectId(),
              organizationId: orgId,
              amount: amount.toString(),
              status: 'confirmed',
              fromUserId: new Types.ObjectId(),
              toUserId: new Types.ObjectId(),
            }));

            jest.spyOn(transactionModel, 'find').mockReturnValue({
              exec: jest.fn().mockResolvedValue(mockTransactions),
            });

            // Mock identities for engagement metrics
            jest.spyOn(identityModel, 'find').mockReturnValue({
              exec: jest.fn().mockResolvedValue([]),
            });

            // Get analytics
            const result = await service.getOrganizationDashboard(
              organizationId,
            );

            // Property: Total earnings should equal sum of all amounts
            const expectedTotal = transactionAmounts.reduce(
              (sum, amount) => sum + amount,
              0n,
            );
            expect(result.totalEarnings).toBe(expectedTotal.toString());

            // Property: Total earnings should never be negative
            expect(BigInt(result.totalEarnings)).toBeGreaterThanOrEqual(0n);

            // Property: If no transactions, earnings should be 0
            if (transactionAmounts.length === 0) {
              expect(result.totalEarnings).toBe('0');
            }
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should count unique active users correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            organizationId: objectIdArbitrary(),
            userIds: fc.array(objectIdArbitrary(), {
              minLength: 0,
              maxLength: 50,
            }),
          }),
          async ({ organizationId, userIds }) => {
            const orgId = new Types.ObjectId(organizationId);

            // Mock counts
            jest.spyOn(identityModel, 'countDocuments').mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            });
            jest.spyOn(credentialTypeModel, 'countDocuments').mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            });
            jest.spyOn(credentialModel, 'countDocuments').mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            });

            // Mock transactions with potentially duplicate users
            const mockTransactions = userIds.map((userId, i) => ({
              _id: new Types.ObjectId(),
              organizationId: orgId,
              amount: '1000',
              status: 'confirmed',
              fromUserId: i % 2 === 0 ? new Types.ObjectId(userId) : null,
              toUserId: i % 2 === 1 ? new Types.ObjectId(userId) : null,
            }));

            jest.spyOn(transactionModel, 'find').mockReturnValue({
              exec: jest.fn().mockResolvedValue(mockTransactions),
            });

            jest.spyOn(identityModel, 'find').mockReturnValue({
              exec: jest.fn().mockResolvedValue([]),
            });

            // Get analytics
            const result = await service.getOrganizationDashboard(
              organizationId,
            );

            // Property: Active users should be count of unique user IDs
            const uniqueUsers = new Set(userIds);
            expect(result.activeUsers).toBe(uniqueUsers.size);

            // Property: Active users should never exceed transaction count
            expect(result.activeUsers).toBeLessThanOrEqual(userIds.length);
          },
        ),
        { numRuns: 50 },
      );
    });
  });

  describe('Property: Platform analytics aggregation', () => {
    /**
     * Property: Platform analytics should aggregate all data correctly
     */
    it('should calculate platform-wide transaction volume correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            transactionAmounts: fc.array(
              fc.bigInt({ min: 0n, max: 1000000000000000000n }),
              { minLength: 0, maxLength: 30 },
            ),
          }),
          async ({ transactionAmounts }) => {
            // Mock counts
            jest.spyOn(userModel, 'countDocuments').mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            });
            jest.spyOn(organizationModel, 'countDocuments').mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            });
            jest.spyOn(identityModel, 'countDocuments').mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            });
            jest.spyOn(credentialModel, 'countDocuments').mockReturnValue({
              exec: jest.fn().mockResolvedValue(0),
            });

            // Mock transactions
            const mockTransactions = transactionAmounts.map((amount) => ({
              _id: new Types.ObjectId(),
              amount: amount.toString(),
              status: 'confirmed',
              fromUserId: new Types.ObjectId(),
              toUserId: new Types.ObjectId(),
            }));

            jest.spyOn(transactionModel, 'find').mockReturnValue({
              exec: jest.fn().mockResolvedValue(mockTransactions),
            });

            // Get analytics
            const result = await service.getPlatformAnalytics();

            // Property: Transaction volume should equal sum of all amounts
            const expectedVolume = transactionAmounts.reduce(
              (sum, amount) => sum + amount,
              0n,
            );
            expect(result.transactionVolume).toBe(expectedVolume.toString());

            // Property: Transaction volume should never be negative
            expect(BigInt(result.transactionVolume)).toBeGreaterThanOrEqual(0n);
          },
        ),
        { numRuns: 50 },
      );
    });
  });
});

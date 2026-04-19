import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as fc from 'fast-check';
import { BadRequestException } from '@nestjs/common';

import { InvitationsService } from './invitations.service';
import { Invitation, InvitationDocument } from './schemas/invitation.schema';
import { NotificationsService } from '../notifications/notifications.service';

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

// Helper to generate UUID-like tokens
const tokenArbitrary = () =>
  fc.uuid();

describe('InvitationsService - Property-Based Tests', () => {
  let service: InvitationsService;
  let invitationModel: any;
  let notificationsService: NotificationsService;

  beforeEach(async () => {
    // Create a mock model constructor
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

    // Add static methods to the mock
    mockModel.find = jest.fn();
    mockModel.findOne = jest.fn();
    mockModel.findById = jest.fn();
    mockModel.countDocuments = jest.fn();
    mockModel.create = jest.fn();
    mockModel.exec = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvitationsService,
        {
          provide: getModelToken(Invitation.name),
          useValue: mockModel,
        },
        {
          provide: NotificationsService,
          useValue: {
            create: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<InvitationsService>(InvitationsService);
    invitationModel = module.get(getModelToken(Invitation.name));
    notificationsService = module.get<NotificationsService>(
      NotificationsService,
    );
  });

  describe('Property 29: Invitation token uniqueness', () => {
    /**
     * Property: Each invitation should have a unique token
     * 
     * This property validates Requirement 7.1:
     * "WHEN an invitation is created, THE Backend_API SHALL generate a unique token"
     * 
     * **Validates: Requirements 7.1, 7.5, 7.8**
     */
    it('should generate unique tokens for each invitation', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            organizationId: objectIdArbitrary(),
            createdBy: objectIdArbitrary(),
            targetId: objectIdArbitrary(),
            recipientCount: fc.integer({ min: 2, max: 10 }),
          }),
          async ({ organizationId, createdBy, targetId, recipientCount }) => {
            const tokens = new Set<string>();

            // Create multiple invitations
            const recipientAddresses = Array.from(
              { length: recipientCount },
              (_, i) => `0x${i.toString(16).padStart(40, '0')}`,
            );

            const bulkDto = {
              type: 'identity' as const,
              targetId,
              recipientAddresses,
              maxUses: 1,
            };

            const result = await service.createBulk(
              bulkDto,
              organizationId,
              createdBy,
            );

            // Collect all tokens from the result
            for (const invitation of result.invitations) {
              tokens.add(invitation.token);
            }

            // Property: All tokens should be unique
            expect(tokens.size).toBe(recipientCount);
            expect(result.count).toBe(recipientCount);

            // Property: Each invitation should have a token
            for (const invitation of result.invitations) {
              expect(invitation.token).toBeDefined();
              expect(typeof invitation.token).toBe('string');
              expect(invitation.token.length).toBeGreaterThan(0);
            }
          },
        ),
        { numRuns: 30 },
      );
    });
  });

  describe('Property 30: Invitation claim idempotence', () => {
    /**
     * Property: An invitation with maxUses=1 should only be claimable once
     * 
     * This property validates Requirement 7.5:
     * "WHEN an invitation is claimed, THE Backend_API SHALL mark it as used
     * and prevent further claims if maxUses is reached"
     * 
     * **Validates: Requirements 7.1, 7.5, 7.8**
     */
    it('should prevent multiple claims of single-use invitations', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            token: tokenArbitrary(),
            targetId: objectIdArbitrary(),
            userAddress: ethereumAddressArbitrary(),
          }),
          async ({ token, targetId, userAddress }) => {
            // Mock invitation with maxUses=1
            const mockInvitation = {
              _id: new Types.ObjectId(),
              token,
              type: 'identity',
              targetId: new Types.ObjectId(targetId),
              status: 'active',
              maxUses: 1,
              usedCount: 0,
              claimedBy: [],
              claimedAt: [],
              save: jest.fn().mockImplementation(function () {
                return Promise.resolve(this);
              }),
            };

            jest
              .spyOn(invitationModel, 'findOne')
              .mockReturnValue({
                exec: jest.fn().mockResolvedValue(mockInvitation),
              } as any);

            // First claim - should be valid
            const firstValidation = await service.validateInvitation(
              token,
              userAddress,
            );

            expect(firstValidation.isValid).toBe(true);

            // Simulate claim by incrementing usedCount
            mockInvitation.usedCount = 1;

            // Second claim attempt - should be invalid
            const secondValidation = await service.validateInvitation(
              token,
              userAddress,
            );

            // Property: Should reject second claim
            expect(secondValidation.isValid).toBe(false);
            expect(secondValidation.reason).toContain('fully used');
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should allow multiple claims for multi-use invitations', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            token: tokenArbitrary(),
            targetId: objectIdArbitrary(),
            maxUses: fc.integer({ min: 2, max: 10 }),
            currentUses: fc.integer({ min: 0, max: 5 }),
          }).chain(({ token, targetId, maxUses, currentUses }) =>
            fc.record({
              token: fc.constant(token),
              targetId: fc.constant(targetId),
              maxUses: fc.constant(maxUses),
              currentUses: fc.constant(Math.min(currentUses, maxUses - 1)),
            }),
          ),
          async ({ token, targetId, maxUses, currentUses }) => {
            // Mock invitation with multiple uses
            const mockInvitation = {
              _id: new Types.ObjectId(),
              token,
              type: 'identity',
              targetId: new Types.ObjectId(targetId),
              status: 'active',
              maxUses,
              usedCount: currentUses,
              claimedBy: [],
              claimedAt: [],
              save: jest.fn().mockImplementation(function () {
                return Promise.resolve(this);
              }),
            };

            jest
              .spyOn(invitationModel, 'findOne')
              .mockReturnValue({
                exec: jest.fn().mockResolvedValue(mockInvitation),
              } as any);

            // Validation should succeed if usedCount < maxUses
            const validation = await service.validateInvitation(
              token,
              '0x123',
            );

            // Property: Should be valid if not fully used
            if (currentUses < maxUses) {
              expect(validation.isValid).toBe(true);
            } else {
              expect(validation.isValid).toBe(false);
            }
          },
        ),
        { numRuns: 50 },
      );
    });
  });

  describe('Property 31: Invitation expiry enforcement', () => {
    /**
     * Property: Expired invitations should be rejected
     * 
     * This property validates Requirement 7.8:
     * "WHEN an invitation expires, THE Backend_API SHALL mark it as expired
     * and reject any claim attempts"
     * 
     * **Validates: Requirements 7.1, 7.5, 7.8**
     */
    it('should reject expired invitations', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            token: tokenArbitrary(),
            targetId: objectIdArbitrary(),
            userAddress: ethereumAddressArbitrary(),
            hoursAgo: fc.integer({ min: 1, max: 720 }), // 1 hour to 30 days ago
          }),
          async ({ token, targetId, userAddress, hoursAgo }) => {
            const expiresAt = new Date(Date.now() - hoursAgo * 3600000);

            // Mock expired invitation
            const mockInvitation = {
              _id: new Types.ObjectId(),
              token,
              type: 'identity',
              targetId: new Types.ObjectId(targetId),
              status: 'active',
              maxUses: 1,
              usedCount: 0,
              expiresAt,
              claimedBy: [],
              claimedAt: [],
              save: jest.fn().mockImplementation(function () {
                this.status = 'expired';
                return Promise.resolve(this);
              }),
            };

            jest
              .spyOn(invitationModel, 'findOne')
              .mockReturnValue({
                exec: jest.fn().mockResolvedValue(mockInvitation),
              } as any);

            // Validate expired invitation
            const validation = await service.validateInvitation(
              token,
              userAddress,
            );

            // Property: Should reject expired invitations
            expect(validation.isValid).toBe(false);
            expect(validation.reason).toContain('expired');

            // Property: Status should be updated to expired
            expect(mockInvitation.save).toHaveBeenCalled();
            expect(mockInvitation.status).toBe('expired');
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should accept non-expired invitations', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            token: tokenArbitrary(),
            targetId: objectIdArbitrary(),
            userAddress: ethereumAddressArbitrary(),
            hoursFromNow: fc.integer({ min: 1, max: 720 }), // 1 hour to 30 days from now
          }),
          async ({ token, targetId, userAddress, hoursFromNow }) => {
            const expiresAt = new Date(Date.now() + hoursFromNow * 3600000);

            // Mock non-expired invitation
            const mockInvitation = {
              _id: new Types.ObjectId(),
              token,
              type: 'identity',
              targetId: new Types.ObjectId(targetId),
              status: 'active',
              maxUses: 1,
              usedCount: 0,
              expiresAt,
              claimedBy: [],
              claimedAt: [],
              save: jest.fn().mockImplementation(function () {
                return Promise.resolve(this);
              }),
            };

            jest
              .spyOn(invitationModel, 'findOne')
              .mockReturnValue({
                exec: jest.fn().mockResolvedValue(mockInvitation),
              } as any);

            // Validate non-expired invitation
            const validation = await service.validateInvitation(
              token,
              userAddress,
            );

            // Property: Should accept non-expired invitations
            expect(validation.isValid).toBe(true);
            expect(mockInvitation.status).toBe('active');
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should accept invitations with no expiry date', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            token: tokenArbitrary(),
            targetId: objectIdArbitrary(),
            userAddress: ethereumAddressArbitrary(),
          }),
          async ({ token, targetId, userAddress }) => {
            // Mock invitation with no expiry
            const mockInvitation = {
              _id: new Types.ObjectId(),
              token,
              type: 'identity',
              targetId: new Types.ObjectId(targetId),
              status: 'active',
              maxUses: 1,
              usedCount: 0,
              expiresAt: undefined, // No expiry
              claimedBy: [],
              claimedAt: [],
              save: jest.fn().mockImplementation(function () {
                return Promise.resolve(this);
              }),
            };

            jest
              .spyOn(invitationModel, 'findOne')
              .mockReturnValue({
                exec: jest.fn().mockResolvedValue(mockInvitation),
              } as any);

            // Validate invitation with no expiry
            const validation = await service.validateInvitation(
              token,
              userAddress,
            );

            // Property: Should accept invitations with no expiry
            expect(validation.isValid).toBe(true);
          },
        ),
        { numRuns: 50 },
      );
    });
  });
});

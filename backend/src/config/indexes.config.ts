/**
 * Database indexes configuration for performance optimization
 * These indexes should be created on the respective schemas
 */

export const USER_INDEXES = [
  { fields: { email: 1 }, options: { unique: true } },
  { fields: { 'walletAddresses.address': 1 }, options: {} },
  { fields: { kycStatus: 1 }, options: {} },
];

export const ORGANIZATION_INDEXES = [
  { fields: { name: 1 }, options: {} },
  { fields: { ownerUserId: 1 }, options: {} },
  { fields: { kybStatus: 1 }, options: {} },
  { fields: { parentOrganizationId: 1 }, options: {} },
];

export const ORGANIZATION_MEMBER_INDEXES = [
  { fields: { organizationId: 1, userId: 1 }, options: { unique: true } },
  { fields: { userId: 1 }, options: {} },
  { fields: { role: 1 }, options: {} },
];

export const IDENTITY_INDEXES = [
  { fields: { name: 1 }, options: {} },
  { fields: { organizationId: 1 }, options: {} },
  { fields: { type: 1 }, options: {} },
  { fields: { timelineId: 1, chapterNumber: 1 }, options: {} },
  { fields: { visibility: 1 }, options: {} },
  { fields: { ipfsHash: 1 }, options: {} },
];

export const IDENTITY_OWNERSHIP_INDEXES = [
  { fields: { identityId: 1, ownerAddress: 1 }, options: {} },
  { fields: { tokenId: 1 }, options: { unique: true } },
  { fields: { ownerAddress: 1 }, options: {} },
  { fields: { ownerUserId: 1 }, options: {} },
];

export const CREDENTIAL_INDEXES = [
  { fields: { credentialTypeId: 1 }, options: {} },
  { fields: { issuerOrganizationId: 1 }, options: {} },
  { fields: { recipientAddress: 1 }, options: {} },
  { fields: { recipientUserId: 1 }, options: {} },
  { fields: { attestationId: 1 }, options: { unique: true } },
  { fields: { status: 1 }, options: {} },
  { fields: { expiresAt: 1 }, options: {} },
];

export const TRANSACTION_INDEXES = [
  { fields: { transactionHash: 1 }, options: { unique: true } },
  { fields: { fromAddress: 1 }, options: {} },
  { fields: { toAddress: 1 }, options: {} },
  { fields: { fromUserId: 1 }, options: {} },
  { fields: { toUserId: 1 }, options: {} },
  { fields: { type: 1 }, options: {} },
  { fields: { status: 1 }, options: {} },
  { fields: { timestamp: -1 }, options: {} },
  { fields: { organizationId: 1, timestamp: -1 }, options: {} },
];

export const ACTIVITY_INDEXES = [
  { fields: { timestamp: -1 }, options: {} },
  { fields: { actorUserId: 1, timestamp: -1 }, options: {} },
  { fields: { type: 1 }, options: {} },
  { fields: { isPublic: 1, timestamp: -1 }, options: {} },
];

export const NOTIFICATION_INDEXES = [
  { fields: { userId: 1, createdAt: -1 }, options: {} },
  { fields: { userId: 1, isRead: 1 }, options: {} },
  { fields: { createdAt: -1 }, options: {} },
];

export const INVITATION_INDEXES = [
  { fields: { token: 1 }, options: { unique: true } },
  { fields: { targetId: 1 }, options: {} },
  { fields: { organizationId: 1 }, options: {} },
  { fields: { status: 1 }, options: {} },
  { fields: { recipientAddress: 1 }, options: {} },
  { fields: { expiresAt: 1 }, options: {} },
];

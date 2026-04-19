import { faker } from '@faker-js/faker';
import { Types } from 'mongoose';

export const createInvitationFactory = (overrides: any = {}) => ({
  _id: new Types.ObjectId(),
  organizationId: new Types.ObjectId(),
  identityId: new Types.ObjectId(),
  credentialTypeId: null,
  token: faker.string.alphanumeric(32),
  maxUses: faker.number.int({ min: 1, max: 100 }),
  usedCount: 0,
  expiresAt: faker.date.future(),
  createdBy: new Types.ObjectId(),
  createdAt: new Date(),
  ...overrides,
});

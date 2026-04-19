import { faker } from '@faker-js/faker';
import { Types } from 'mongoose';

export const createOrganizationFactory = (overrides: any = {}) => ({
  _id: new Types.ObjectId(),
  name: faker.company.name(),
  description: faker.company.catchPhrase(),
  logoUrl: faker.image.url(),
  website: faker.internet.url(),
  ownerUserId: new Types.ObjectId(),
  kybStatus: 'none',
  kybSubmittedAt: null,
  kybReviewedAt: null,
  parentOrganizationId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

export const createOrganizationMemberFactory = (overrides: any = {}) => ({
  _id: new Types.ObjectId(),
  organizationId: new Types.ObjectId(),
  userId: new Types.ObjectId(),
  role: faker.helpers.arrayElement(['owner', 'admin', 'member']),
  addedBy: new Types.ObjectId(),
  createdAt: new Date(),
  ...overrides,
});

import { faker } from '@faker-js/faker';
import { Types } from 'mongoose';

export const createUserFactory = (overrides: any = {}) => ({
  _id: new Types.ObjectId(),
  email: faker.internet.email().toLowerCase(),
  name: faker.person.fullName(),
  passwordHash: faker.string.alphanumeric(60),
  bio: faker.lorem.sentence(),
  avatarUrl: faker.image.avatar(),
  walletAddresses: [],
  primaryIdentityId: null,
  kycStatus: 'none',
  kycSubmittedAt: null,
  kycReviewedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

export const createWalletAddressFactory = (overrides: any = {}) => ({
  address: faker.finance.ethereumAddress().toLowerCase(),
  isPrimary: false,
  addedAt: new Date(),
  ...overrides,
});

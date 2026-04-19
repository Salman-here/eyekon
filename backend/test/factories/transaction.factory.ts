import { faker } from '@faker-js/faker';
import { Types } from 'mongoose';

export const createTransactionFactory = (overrides: any = {}) => ({
  _id: new Types.ObjectId(),
  transactionHash: `0x${faker.string.hexadecimal({ length: 64, casing: 'lower' })}`,
  type: faker.helpers.arrayElement(['mint', 'transfer', 'credential_issue', 'credential_revoke']),
  fromAddress: faker.finance.ethereumAddress().toLowerCase(),
  toAddress: faker.finance.ethereumAddress().toLowerCase(),
  amount: faker.finance.amount({ min: 0, max: 10, dec: 4 }),
  identityId: new Types.ObjectId(),
  credentialId: null,
  organizationId: new Types.ObjectId(),
  status: faker.helpers.arrayElement(['pending', 'confirmed', 'failed']),
  confirmations: faker.number.int({ min: 0, max: 12 }),
  blockNumber: faker.number.int({ min: 1000000, max: 9999999 }),
  gasUsed: faker.number.int({ min: 21000, max: 500000 }).toString(),
  gasPrice: faker.finance.amount({ min: 1, max: 100, dec: 9 }),
  timestamp: new Date(),
  createdAt: new Date(),
  ...overrides,
});

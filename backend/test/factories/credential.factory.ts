import { faker } from '@faker-js/faker';
import { Types } from 'mongoose';

export const createCredentialTypeFactory = (overrides: any = {}) => ({
  _id: new Types.ObjectId(),
  name: faker.commerce.productName(),
  description: faker.commerce.productDescription(),
  organizationId: new Types.ObjectId(),
  schema: {
    type: 'object',
    properties: {
      name: { type: 'string' },
      value: { type: 'string' },
    },
  },
  isTransferable: faker.datatype.boolean(),
  expiryDuration: faker.number.int({ min: 86400, max: 31536000 }),
  createdAt: new Date(),
  ...overrides,
});

export const createCredentialFactory = (overrides: any = {}) => ({
  _id: new Types.ObjectId(),
  credentialTypeId: new Types.ObjectId(),
  issuerOrganizationId: new Types.ObjectId(),
  recipientAddress: faker.finance.ethereumAddress().toLowerCase(),
  recipientUserId: new Types.ObjectId(),
  data: {
    name: faker.person.fullName(),
    value: faker.lorem.sentence(),
  },
  attestationId: `0x${faker.string.hexadecimal({ length: 64, casing: 'lower' })}`,
  isRevoked: false,
  revokedAt: null,
  revocationReason: null,
  expiresAt: faker.date.future(),
  createdAt: new Date(),
  ...overrides,
});

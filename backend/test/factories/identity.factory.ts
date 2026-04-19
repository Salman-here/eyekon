import { faker } from '@faker-js/faker';
import { Types } from 'mongoose';

export const createIdentityFactory = (overrides: any = {}) => ({
  _id: new Types.ObjectId(),
  name: faker.commerce.productName(),
  description: faker.commerce.productDescription(),
  imageUrl: faker.image.url(),
  organizationId: new Types.ObjectId(),
  type: faker.helpers.arrayElement(['standard', 'evolution']),
  visibility: faker.helpers.arrayElement(['public', 'private', 'invite_only']),
  maxSupply: faker.number.int({ min: 100, max: 10000 }),
  currentSupply: 0,
  price: faker.finance.amount({ min: 0, max: 1, dec: 4 }),
  metadataUri: `ipfs://${faker.string.alphanumeric(46)}`,
  contractAddress: faker.finance.ethereumAddress(),
  tokenId: faker.number.int({ min: 1, max: 1000000 }).toString(),
  isERC1155: faker.datatype.boolean(),
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

export const createIdentityOwnershipFactory = (overrides: any = {}) => ({
  _id: new Types.ObjectId(),
  identityId: new Types.ObjectId(),
  walletAddress: faker.finance.ethereumAddress().toLowerCase(),
  userId: new Types.ObjectId(),
  editionNumber: faker.number.int({ min: 1, max: 1000 }),
  mintedAt: new Date(),
  transactionHash: `0x${faker.string.hexadecimal({ length: 64, casing: 'lower' })}`,
  createdAt: new Date(),
  ...overrides,
});

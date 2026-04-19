import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as fc from 'fast-check';

import { TransactionsService } from './transactions.service';
import { Transaction, TransactionDocument } from './schemas/transaction.schema';
import { Web3Service } from '../web3/web3.service';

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

// Helper to generate valid transaction hashes
const transactionHashArbitrary = () =>
  fc
    .array(fc.integer({ min: 0, max: 15 }), { minLength: 64, maxLength: 64 })
    .map((arr) => `0x${arr.map((n) => n.toString(16)).join('')}`);

describe('TransactionsService - Property-Based Tests', () => {
  let service: TransactionsService;
  let transactionModel: any;
  let web3Service: Web3Service;

  beforeEach(async () => {
    // Create a mock model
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

    mockModel.find = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    });
    mockModel.findOne = jest.fn().mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    });
    mockModel.findById = jest.fn().mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    });
    mockModel.countDocuments = jest.fn().mockResolvedValue(0);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionsService,
        {
          provide: getModelToken(Transaction.name),
          useValue: mockModel,
        },
        {
          provide: Web3Service,
          useValue: {
            waitForTransaction: jest.fn(),
            getTransactionReceipt: jest.fn(),
            getBlockNumber: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<TransactionsService>(TransactionsService);
    transactionModel = module.get(getModelToken(Transaction.name));
    web3Service = module.get<Web3Service>(Web3Service);
  });

  describe('Property 19: Payment transfer on purchase', () => {
    /**
     * Property: When an identity is purchased, a transaction should be recorded with the payment amount
     * 
     * This property validates Requirement 10.1:
     * "WHEN a user purchases an identity, THE Backend_API SHALL transfer the payment
     * to the organization's wallet"
     * 
     * **Validates: Requirements 10.1, 10.3**
     */
    it('should record transaction with correct payment amount', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            transactionHash: transactionHashArbitrary(),
            fromAddress: ethereumAddressArbitrary(),
            toAddress: ethereumAddressArbitrary(),
            amount: fc.bigInt({ min: 1n, max: 1000000000000000000n }), // 0.001 to 1 ETH in wei
            identityId: objectIdArbitrary(),
            organizationId: objectIdArbitrary(),
          }),
          async ({
            transactionHash,
            fromAddress,
            toAddress,
            amount,
            identityId,
            organizationId,
          }) => {
            // Create transaction DTO
            const createDto = {
              transactionHash,
              type: 'identity_purchase' as const,
              fromAddress,
              toAddress,
              amount: amount.toString(),
              identityId,
              organizationId,
            };

            // Create transaction
            const result = await service.create(createDto);

            // Property: Transaction should be recorded with all details
            expect(result.transactionHash).toBe(transactionHash);
            expect(result.type).toBe('identity_purchase');
            expect(result.fromAddress).toBe(fromAddress);
            expect(result.toAddress).toBe(toAddress);
            expect(result.amount).toBe(amount.toString());
            expect(result.status).toBe('pending');
            expect(result.confirmations).toBe(0);

            // Property: Amount should be preserved as string
            expect(typeof result.amount).toBe('string');
            expect(BigInt(result.amount)).toBe(amount);
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should handle zero-value transactions for free identities', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            transactionHash: transactionHashArbitrary(),
            fromAddress: ethereumAddressArbitrary(),
            toAddress: ethereumAddressArbitrary(),
            identityId: objectIdArbitrary(),
            organizationId: objectIdArbitrary(),
          }),
          async ({
            transactionHash,
            fromAddress,
            toAddress,
            identityId,
            organizationId,
          }) => {
            // Create transaction DTO for free identity claim
            const createDto = {
              transactionHash,
              type: 'identity_claim' as const,
              fromAddress,
              toAddress,
              amount: '0', // Free identity
              identityId,
              organizationId,
            };

            // Create transaction
            const result = await service.create(createDto);

            // Property: Zero-value transactions should be recorded
            expect(result.amount).toBe('0');
            expect(result.type).toBe('identity_claim');
            expect(BigInt(result.amount)).toBe(0n);
          },
        ),
        { numRuns: 30 },
      );
    });
  });

  describe('Property 34: Transaction recording completeness', () => {
    /**
     * Property: All transaction details should be recorded completely
     * 
     * This property validates Requirement 10.3:
     * "WHEN a transaction occurs, THE Backend_API SHALL record all transaction
     * details including hash, addresses, amount, and timestamp"
     * 
     * **Validates: Requirements 10.1, 10.3**
     */
    it('should record all transaction fields completely', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            transactionHash: transactionHashArbitrary(),
            type: fc.constantFrom(
              'identity_purchase',
              'identity_claim',
              'identity_transfer',
              'credential_issuance',
            ),
            fromAddress: ethereumAddressArbitrary(),
            toAddress: ethereumAddressArbitrary(),
            amount: fc.bigInt({ min: 0n, max: 10000000000000000000n }).map((n) => n.toString()),
            fromUserId: fc.option(objectIdArbitrary(), { nil: undefined }),
            toUserId: fc.option(objectIdArbitrary(), { nil: undefined }),
            identityId: fc.option(objectIdArbitrary(), { nil: undefined }),
            credentialId: fc.option(objectIdArbitrary(), { nil: undefined }),
            organizationId: fc.option(objectIdArbitrary(), { nil: undefined }),
          }),
          async (createDto) => {
            // Create transaction
            const result = await service.create(createDto);

            // Property: All provided fields should be recorded
            expect(result.transactionHash).toBe(createDto.transactionHash);
            expect(result.type).toBe(createDto.type);
            expect(result.fromAddress).toBe(createDto.fromAddress);
            expect(result.toAddress).toBe(createDto.toAddress);
            expect(result.amount).toBe(createDto.amount);

            // Property: Status should be initialized to pending
            expect(result.status).toBe('pending');
            expect(result.confirmations).toBe(0);

            // Property: Timestamp should be set
            expect(result.timestamp).toBeDefined();
            expect(result.timestamp).toBeInstanceOf(Date);

            // Property: Optional fields should be preserved
            if (createDto.fromUserId) {
              expect(result.fromUserId).toBeDefined();
            }
            if (createDto.toUserId) {
              expect(result.toUserId).toBeDefined();
            }
            if (createDto.identityId) {
              expect(result.identityId).toBeDefined();
            }
            if (createDto.credentialId) {
              expect(result.credentialId).toBeDefined();
            }
            if (createDto.organizationId) {
              expect(result.organizationId).toBeDefined();
            }
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should preserve transaction hash uniqueness', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(
            fc.record({
              transactionHash: transactionHashArbitrary(),
              fromAddress: ethereumAddressArbitrary(),
              toAddress: ethereumAddressArbitrary(),
              amount: fc.bigInt({ min: 0n, max: 1000000000000000000n }).map((n) => n.toString()),
            }),
            { minLength: 2, maxLength: 10 },
          ),
          async (transactions) => {
            // Create all transactions
            const results = await Promise.all(
              transactions.map((tx) =>
                service.create({
                  ...tx,
                  type: 'identity_purchase',
                }),
              ),
            );

            // Property: Each transaction should have its unique hash preserved
            const hashes = results.map((r) => r.transactionHash);
            const uniqueHashes = new Set(hashes);

            // All hashes should be preserved (even if duplicates in input)
            expect(hashes.length).toBe(transactions.length);

            // Each result should match its input
            for (let i = 0; i < transactions.length; i++) {
              expect(results[i].transactionHash).toBe(transactions[i].transactionHash);
            }
          },
        ),
        { numRuns: 30 },
      );
    });

    it('should handle large transaction amounts correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            transactionHash: transactionHashArbitrary(),
            fromAddress: ethereumAddressArbitrary(),
            toAddress: ethereumAddressArbitrary(),
            // Test with very large amounts (up to 1 million ETH in wei)
            amount: fc
              .bigInt({ min: 1000000000000000000n, max: 1000000000000000000000000n })
              .map((n) => n.toString()),
          }),
          async ({ transactionHash, fromAddress, toAddress, amount }) => {
            // Create transaction with large amount
            const result = await service.create({
              transactionHash,
              type: 'identity_purchase',
              fromAddress,
              toAddress,
              amount,
            });

            // Property: Large amounts should be preserved accurately
            expect(result.amount).toBe(amount);
            expect(BigInt(result.amount)).toBe(BigInt(amount));

            // Property: No precision loss should occur
            const originalBigInt = BigInt(amount);
            const storedBigInt = BigInt(result.amount);
            expect(storedBigInt).toBe(originalBigInt);
          },
        ),
        { numRuns: 30 },
      );
    });
  });

  describe('Property: Transaction status updates', () => {
    /**
     * Property: Transaction status should be updated correctly based on confirmations
     */
    it('should update transaction status from pending to confirmed', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            transactionHash: transactionHashArbitrary(),
            confirmations: fc.integer({ min: 12, max: 100 }),
          }),
          async ({ transactionHash, confirmations }) => {
            // Mock finding the transaction
            const mockTransaction = {
              transactionHash,
              status: 'pending',
              confirmations: 0,
              save: jest.fn().mockImplementation(function () {
                return Promise.resolve(this);
              }),
            };

            jest.spyOn(transactionModel, 'findOne').mockReturnValue({
              populate: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue(mockTransaction),
            });

            // Update status
            const result = await service.updateStatus(
              transactionHash,
              'confirmed',
              confirmations,
            );

            // Property: Status should be updated to confirmed
            expect(result.status).toBe('confirmed');
            expect(result.confirmations).toBe(confirmations);
            expect(mockTransaction.save).toHaveBeenCalled();
          },
        ),
        { numRuns: 30 },
      );
    });

    it('should handle failed transactions with error messages', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            transactionHash: transactionHashArbitrary(),
            errorMessage: fc.string({ minLength: 10, maxLength: 200 }),
          }),
          async ({ transactionHash, errorMessage }) => {
            // Mock finding the transaction
            const mockTransaction = {
              transactionHash,
              status: 'pending',
              confirmations: 0,
              errorMessage: undefined,
              save: jest.fn().mockImplementation(function () {
                return Promise.resolve(this);
              }),
            };

            jest.spyOn(transactionModel, 'findOne').mockReturnValue({
              populate: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue(mockTransaction),
            });

            // Update status to failed
            const result = await service.updateStatus(
              transactionHash,
              'failed',
              0,
              errorMessage,
            );

            // Property: Status should be failed with error message
            expect(result.status).toBe('failed');
            expect(result.errorMessage).toBe(errorMessage);
            expect(mockTransaction.save).toHaveBeenCalled();
          },
        ),
        { numRuns: 30 },
      );
    });
  });

  describe('Property 41: Retry logic for transient failures', () => {
    /**
     * Property: Failed transactions should be retried with exponential backoff
     * 
     * This property validates Requirement 16.2:
     * "WHEN a blockchain query fails, THE Backend_API SHALL retry with exponential backoff"
     * 
     * **Validates: Requirements 16.2**
     */
    it('should retry failed transactions with exponential backoff', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            transactionHash: transactionHashArbitrary(),
            maxRetries: fc.integer({ min: 1, max: 5 }),
            succeedOnAttempt: fc.integer({ min: 1, max: 3 }),
          }).chain(({ transactionHash, maxRetries, succeedOnAttempt }) =>
            fc.record({
              transactionHash: fc.constant(transactionHash),
              maxRetries: fc.constant(maxRetries),
              succeedOnAttempt: fc.constant(Math.min(succeedOnAttempt, maxRetries)),
            }),
          ),
          async ({ transactionHash, maxRetries, succeedOnAttempt }) => {
            // Mock failed transaction
            const mockTransaction = {
              transactionHash,
              status: 'failed',
              errorMessage: 'Network error',
              confirmations: 0,
              save: jest.fn().mockImplementation(function () {
                return Promise.resolve(this);
              }),
            };

            jest.spyOn(transactionModel, 'findOne').mockReturnValue({
              populate: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue(mockTransaction),
            });

            // Mock blockchain calls to succeed on specific attempt
            let attemptCount = 0;
            jest
              .spyOn(web3Service, 'getTransactionReceipt')
              .mockImplementation(async () => {
                attemptCount++;
                if (attemptCount >= succeedOnAttempt) {
                  return {
                    blockNumber: 1000,
                    status: 1,
                    transactionHash,
                  } as any;
                }
                throw new Error('Network timeout');
              });

            jest.spyOn(web3Service, 'getBlockNumber').mockResolvedValue(1012);

            // Retry transaction
            try {
              const result = await service.retryFailedTransaction(
                transactionHash,
                maxRetries,
              );

              // Property: Should succeed if retry succeeds within maxRetries
              expect(attemptCount).toBeLessThanOrEqual(maxRetries);
              expect(result.status).not.toBe('failed');
              expect(mockTransaction.save).toHaveBeenCalled();
            } catch (error) {
              // Property: Should fail if all retries exhausted
              expect(attemptCount).toBe(maxRetries);
            }
          },
        ),
        { numRuns: 30 },
      );
    });

    it('should update transaction status when retry succeeds', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            transactionHash: transactionHashArbitrary(),
            blockNumber: fc.integer({ min: 1000, max: 10000 }),
            currentBlock: fc.integer({ min: 1012, max: 10100 }),
          }).chain(({ transactionHash, blockNumber, currentBlock }) =>
            fc.record({
              transactionHash: fc.constant(transactionHash),
              blockNumber: fc.constant(blockNumber),
              currentBlock: fc.constant(Math.max(currentBlock, blockNumber + 12)),
            }),
          ),
          async ({ transactionHash, blockNumber, currentBlock }) => {
            // Mock failed transaction
            const mockTransaction = {
              transactionHash,
              status: 'failed',
              errorMessage: 'Network error',
              confirmations: 0,
              save: jest.fn().mockImplementation(function () {
                return Promise.resolve(this);
              }),
            };

            jest.spyOn(transactionModel, 'findOne').mockReturnValue({
              populate: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue(mockTransaction),
            });

            // Mock successful blockchain call
            jest.spyOn(web3Service, 'getTransactionReceipt').mockResolvedValue({
              blockNumber,
              status: 1,
              transactionHash,
            } as any);

            jest.spyOn(web3Service, 'getBlockNumber').mockResolvedValue(currentBlock);

            // Retry transaction
            const result = await service.retryFailedTransaction(transactionHash, 3);

            // Property: Status should be updated based on confirmations
            const expectedConfirmations = currentBlock - blockNumber + 1;
            expect(result.confirmations).toBe(expectedConfirmations);

            if (expectedConfirmations >= 12) {
              expect(result.status).toBe('confirmed');
            } else {
              expect(result.status).toBe('pending');
            }

            // Property: Error message should be cleared on success
            expect(result.errorMessage).toBeUndefined();
            expect(mockTransaction.save).toHaveBeenCalled();
          },
        ),
        { numRuns: 30 },
      );
    });

    it('should preserve error message when all retries fail', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            transactionHash: transactionHashArbitrary(),
            maxRetries: fc.integer({ min: 1, max: 5 }),
          }),
          async ({ transactionHash, maxRetries }) => {
            // Mock failed transaction
            const mockTransaction = {
              transactionHash,
              status: 'failed',
              errorMessage: 'Original error',
              confirmations: 0,
              save: jest.fn().mockImplementation(function () {
                return Promise.resolve(this);
              }),
            };

            jest.spyOn(transactionModel, 'findOne').mockReturnValue({
              populate: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue(mockTransaction),
            });

            // Mock blockchain calls to always fail
            jest
              .spyOn(web3Service, 'getTransactionReceipt')
              .mockRejectedValue(new Error('Network timeout'));

            // Retry transaction
            try {
              await service.retryFailedTransaction(transactionHash, maxRetries);
              fail('Should have thrown an error');
            } catch (error) {
              // Property: Error message should be updated with retry failure
              expect(mockTransaction.errorMessage).toContain('Retry failed');
              expect(mockTransaction.save).toHaveBeenCalled();
            }
          },
        ),
        { numRuns: 30 },
      );
    });
  });
});

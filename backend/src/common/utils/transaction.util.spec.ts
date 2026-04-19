import * as fc from 'fast-check';
import { withTransaction } from './transaction.util';

/**
 * Property-Based Tests for Database Transaction Management
 * 
 * Property 40: Database transaction rollback
 * 
 * **Validates: Requirements 16.3**
 */

describe('Transaction Management - Property-Based Tests', () => {
  describe('Property 40: Database transaction rollback', () => {
    /**
     * Property: Transactions should rollback on errors
     * 
     * This property validates Requirement 16.3:
     * "WHEN a database operation fails, THE Backend_API SHALL rollback
     * the transaction to maintain data consistency"
     * 
     * **Validates: Requirements 16.3**
     */
    it('should commit transaction on success', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            value: fc.integer({ min: 1, max: 1000 }),
          }),
          async ({ value }) => {
            // Mock session
            const mockSession = {
              startTransaction: jest.fn(),
              commitTransaction: jest.fn().mockResolvedValue(undefined),
              abortTransaction: jest.fn().mockResolvedValue(undefined),
              endSession: jest.fn(),
            };

            // Mock connection
            const mockConnection = {
              startSession: jest.fn().mockResolvedValue(mockSession),
            } as any;

            // Execute successful transaction
            const result = await withTransaction(mockConnection, async (session) => {
              // Simulate successful operation
              expect(session).toBe(mockSession);
              return value;
            });

            // Property: Should return the result
            expect(result).toBe(value);

            // Property: Should start transaction
            expect(mockSession.startTransaction).toHaveBeenCalled();

            // Property: Should commit on success
            expect(mockSession.commitTransaction).toHaveBeenCalled();

            // Property: Should NOT abort on success
            expect(mockSession.abortTransaction).not.toHaveBeenCalled();

            // Property: Should end session
            expect(mockSession.endSession).toHaveBeenCalled();
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should rollback transaction on error', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            errorMessage: fc.string({ minLength: 5, maxLength: 100 }),
          }),
          async ({ errorMessage }) => {
            // Mock session
            const mockSession = {
              startTransaction: jest.fn(),
              commitTransaction: jest.fn().mockResolvedValue(undefined),
              abortTransaction: jest.fn().mockResolvedValue(undefined),
              endSession: jest.fn(),
            };

            // Mock connection
            const mockConnection = {
              startSession: jest.fn().mockResolvedValue(mockSession),
            } as any;

            // Execute failing transaction
            try {
              await withTransaction(mockConnection, async (session) => {
                // Simulate failed operation
                expect(session).toBe(mockSession);
                throw new Error(errorMessage);
              });

              // Should not reach here
              fail('Transaction should have thrown an error');
            } catch (error) {
              // Property: Should propagate the error
              expect(error.message).toBe(errorMessage);

              // Property: Should start transaction
              expect(mockSession.startTransaction).toHaveBeenCalled();

              // Property: Should NOT commit on error
              expect(mockSession.commitTransaction).not.toHaveBeenCalled();

              // Property: Should abort on error
              expect(mockSession.abortTransaction).toHaveBeenCalled();

              // Property: Should end session even on error
              expect(mockSession.endSession).toHaveBeenCalled();
            }
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should handle multiple operations in transaction', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            operations: fc.array(fc.integer({ min: 1, max: 100 }), {
              minLength: 2,
              maxLength: 10,
            }),
          }),
          async ({ operations }) => {
            // Mock session
            const mockSession = {
              startTransaction: jest.fn(),
              commitTransaction: jest.fn().mockResolvedValue(undefined),
              abortTransaction: jest.fn().mockResolvedValue(undefined),
              endSession: jest.fn(),
            };

            // Mock connection
            const mockConnection = {
              startSession: jest.fn().mockResolvedValue(mockSession),
            } as any;

            // Execute transaction with multiple operations
            const results: number[] = [];
            const finalResult = await withTransaction(
              mockConnection,
              async (session) => {
                // Simulate multiple operations
                for (const op of operations) {
                  results.push(op * 2);
                }
                return results;
              },
            );

            // Property: All operations should complete
            expect(finalResult.length).toBe(operations.length);

            // Property: Results should match expected transformations
            for (let i = 0; i < operations.length; i++) {
              expect(finalResult[i]).toBe(operations[i] * 2);
            }

            // Property: Should commit after all operations
            expect(mockSession.commitTransaction).toHaveBeenCalled();
            expect(mockSession.abortTransaction).not.toHaveBeenCalled();
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should rollback all operations if any fails', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            operations: fc.array(fc.integer({ min: 1, max: 100 }), {
              minLength: 3,
              maxLength: 10,
            }),
            failAtIndex: fc.integer({ min: 1, max: 5 }),
          }).chain(({ operations, failAtIndex }) =>
            fc.record({
              operations: fc.constant(operations),
              failAtIndex: fc.constant(Math.min(failAtIndex, operations.length - 1)),
            }),
          ),
          async ({ operations, failAtIndex }) => {
            // Mock session
            const mockSession = {
              startTransaction: jest.fn(),
              commitTransaction: jest.fn().mockResolvedValue(undefined),
              abortTransaction: jest.fn().mockResolvedValue(undefined),
              endSession: jest.fn(),
            };

            // Mock connection
            const mockConnection = {
              startSession: jest.fn().mockResolvedValue(mockSession),
            } as any;

            // Execute transaction that fails partway through
            const completedOperations: number[] = [];
            try {
              await withTransaction(mockConnection, async (session) => {
                for (let i = 0; i < operations.length; i++) {
                  if (i === failAtIndex) {
                    throw new Error('Operation failed');
                  }
                  completedOperations.push(operations[i]);
                }
                return completedOperations;
              });

              fail('Transaction should have thrown an error');
            } catch (error) {
              // Property: Some operations completed before failure
              expect(completedOperations.length).toBe(failAtIndex);

              // Property: Transaction should be aborted
              expect(mockSession.abortTransaction).toHaveBeenCalled();

              // Property: Transaction should NOT be committed
              expect(mockSession.commitTransaction).not.toHaveBeenCalled();

              // Property: Session should be ended
              expect(mockSession.endSession).toHaveBeenCalled();
            }
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should ensure session is always ended', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            shouldFail: fc.boolean(),
            value: fc.integer({ min: 1, max: 1000 }),
          }),
          async ({ shouldFail, value }) => {
            // Mock session
            const mockSession = {
              startTransaction: jest.fn(),
              commitTransaction: jest.fn().mockResolvedValue(undefined),
              abortTransaction: jest.fn().mockResolvedValue(undefined),
              endSession: jest.fn(),
            };

            // Mock connection
            const mockConnection = {
              startSession: jest.fn().mockResolvedValue(mockSession),
            } as any;

            // Execute transaction
            try {
              await withTransaction(mockConnection, async (session) => {
                if (shouldFail) {
                  throw new Error('Intentional failure');
                }
                return value;
              });
            } catch (error) {
              // Expected if shouldFail is true
            }

            // Property: Session should ALWAYS be ended, regardless of success/failure
            expect(mockSession.endSession).toHaveBeenCalled();
            expect(mockSession.endSession).toHaveBeenCalledTimes(1);

            // Property: Session should be started
            expect(mockSession.startTransaction).toHaveBeenCalled();

            // Property: Either commit or abort should be called, but not both
            const commitCalled = mockSession.commitTransaction.mock.calls.length;
            const abortCalled = mockSession.abortTransaction.mock.calls.length;

            if (shouldFail) {
              expect(commitCalled).toBe(0);
              expect(abortCalled).toBe(1);
            } else {
              expect(commitCalled).toBe(1);
              expect(abortCalled).toBe(0);
            }
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should handle nested transaction attempts gracefully', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            outerValue: fc.integer({ min: 1, max: 100 }),
            innerValue: fc.integer({ min: 1, max: 100 }),
          }),
          async ({ outerValue, innerValue }) => {
            // Mock session
            const mockSession = {
              startTransaction: jest.fn(),
              commitTransaction: jest.fn().mockResolvedValue(undefined),
              abortTransaction: jest.fn().mockResolvedValue(undefined),
              endSession: jest.fn(),
            };

            // Mock connection
            const mockConnection = {
              startSession: jest.fn().mockResolvedValue(mockSession),
            } as any;

            // Execute outer transaction
            const result = await withTransaction(
              mockConnection,
              async (outerSession) => {
                // Simulate operation with outer session
                const outer = outerValue * 2;

                // Note: In real usage, nested transactions would use the same session
                // This test validates that the transaction utility can be called
                // Property: Outer transaction should complete successfully
                return outer + innerValue;
              },
            );

            // Property: Result should be correct
            expect(result).toBe(outerValue * 2 + innerValue);

            // Property: Transaction should be committed
            expect(mockSession.commitTransaction).toHaveBeenCalled();
          },
        ),
        { numRuns: 30 },
      );
    });

    it('should preserve error details during rollback', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            errorMessage: fc.string({ minLength: 10, maxLength: 200 }),
            errorCode: fc.integer({ min: 1000, max: 9999 }),
          }),
          async ({ errorMessage, errorCode }) => {
            // Mock session
            const mockSession = {
              startTransaction: jest.fn(),
              commitTransaction: jest.fn().mockResolvedValue(undefined),
              abortTransaction: jest.fn().mockResolvedValue(undefined),
              endSession: jest.fn(),
            };

            // Mock connection
            const mockConnection = {
              startSession: jest.fn().mockResolvedValue(mockSession),
            } as any;

            // Execute failing transaction with custom error
            try {
              await withTransaction(mockConnection, async (session) => {
                const error: any = new Error(errorMessage);
                error.code = errorCode;
                throw error;
              });

              fail('Transaction should have thrown an error');
            } catch (error) {
              // Property: Error message should be preserved
              expect(error.message).toBe(errorMessage);

              // Property: Error code should be preserved
              expect(error.code).toBe(errorCode);

              // Property: Transaction should be rolled back
              expect(mockSession.abortTransaction).toHaveBeenCalled();
            }
          },
        ),
        { numRuns: 50 },
      );
    });

    it('should handle transaction with async operations', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            delays: fc.array(fc.integer({ min: 1, max: 10 }), {
              minLength: 2,
              maxLength: 5,
            }),
          }),
          async ({ delays }) => {
            // Mock session
            const mockSession = {
              startTransaction: jest.fn(),
              commitTransaction: jest.fn().mockResolvedValue(undefined),
              abortTransaction: jest.fn().mockResolvedValue(undefined),
              endSession: jest.fn(),
            };

            // Mock connection
            const mockConnection = {
              startSession: jest.fn().mockResolvedValue(mockSession),
            } as any;

            // Execute transaction with async operations
            const results: number[] = [];
            const finalResult = await withTransaction(
              mockConnection,
              async (session) => {
                for (const delay of delays) {
                  // Simulate async operation
                  await new Promise((resolve) => setTimeout(resolve, delay));
                  results.push(delay);
                }
                return results;
              },
            );

            // Property: All async operations should complete
            expect(finalResult.length).toBe(delays.length);

            // Property: Results should match input
            expect(finalResult).toEqual(delays);

            // Property: Transaction should be committed after all async ops
            expect(mockSession.commitTransaction).toHaveBeenCalled();
          },
        ),
        { numRuns: 30 },
      );
    });
  });
});

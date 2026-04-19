import { Connection } from 'mongoose';

/**
 * Execute a function within a database transaction
 * Automatically commits on success and rolls back on error
 */
export async function withTransaction<T>(
  connection: Connection,
  fn: (session: any) => Promise<T>,
): Promise<T> {
  const session = await connection.startSession();
  session.startTransaction();

  try {
    const result = await fn(session);
    await session.commitTransaction();
    return result;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
}

/**
 * Transaction options for Mongoose operations
 */
export interface TransactionOptions {
  session?: any;
}

import mongoose from 'mongoose';

/**
 * Clear all collections in the test database
 */
export async function clearDatabase(): Promise<void> {
  const collections = mongoose.connection.collections;
  
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
}

/**
 * Clear specific collection
 */
export async function clearCollection(collectionName: string): Promise<void> {
  const collection = mongoose.connection.collections[collectionName];
  
  if (collection) {
    await collection.deleteMany({});
  }
}

/**
 * Drop all collections
 */
export async function dropDatabase(): Promise<void> {
  const collections = mongoose.connection.collections;
  
  for (const key in collections) {
    await collections[key].drop();
  }
}

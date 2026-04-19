module.exports = {
  /**
   * Create indexes for all collections
   * @param db {import('mongodb').Db}
   * @param client {import('mongodb').MongoClient}
   * @returns {Promise<void>}
   */
  async up(db, client) {
    console.log('Creating indexes...');

    // Helper function to create index if it doesn't exist
    const createIndexSafe = async (collection, keys, options = {}) => {
      try {
        await db.collection(collection).createIndex(keys, options);
      } catch (error) {
        // Error code 85 = IndexOptionsConflict, 86 = IndexKeySpecsConflict
        // Also check for message containing "already exists" or "same name"
        if (
          error.code === 85 || 
          error.code === 86 ||
          error.message.includes('already exists') ||
          error.message.includes('same name')
        ) {
          // Index already exists or conflicts, skip
          console.log(`Index already exists for ${collection}, skipping...`);
        } else {
          // Re-throw other errors
          throw error;
        }
      }
    };

    // Users collection
    await createIndexSafe('users', { email: 1 }, { unique: true });
    await createIndexSafe('users', { 'walletAddresses.address': 1 });
    await createIndexSafe('users', { kycStatus: 1 });

    // Organizations collection
    await createIndexSafe('organizations', { name: 1 });
    await createIndexSafe('organizations', { ownerUserId: 1 });
    await createIndexSafe('organizations', { kybStatus: 1 });
    await createIndexSafe('organizations', { parentOrganizationId: 1 });

    // Organization Members collection
    await createIndexSafe('organizationmembers', { organizationId: 1, userId: 1 }, { unique: true });
    await createIndexSafe('organizationmembers', { userId: 1 });

    // Identities collection
    await createIndexSafe('identities', { organizationId: 1 });
    await createIndexSafe('identities', { type: 1 });
    await createIndexSafe('identities', { visibility: 1 });
    await createIndexSafe('identities', { contractAddress: 1, tokenId: 1 });

    // Identity Ownership collection
    await createIndexSafe('identityownerships', { identityId: 1 });
    await createIndexSafe('identityownerships', { ownerAddress: 1 });
    await createIndexSafe('identityownerships', { tokenId: 1 });

    // Credentials collection
    await createIndexSafe('credentials', { recipientAddress: 1 });
    await createIndexSafe('credentials', { issuerOrgId: 1 });
    await createIndexSafe('credentials', { attestationId: 1 }, { unique: true });
    await createIndexSafe('credentials', { status: 1 });
    await createIndexSafe('credentials', { expiresAt: 1 });

    // Credential Types collection
    await createIndexSafe('credentialtypes', { organizationId: 1 });
    await createIndexSafe('credentialtypes', { name: 1 });

    // Invitations collection
    await createIndexSafe('invitations', { token: 1 }, { unique: true });
    await createIndexSafe('invitations', { senderOrgId: 1 });
    await createIndexSafe('invitations', { recipientEmail: 1 });
    await createIndexSafe('invitations', { status: 1 });
    await createIndexSafe('invitations', { expiresAt: 1 });

    // Exclusive Content collection
    await createIndexSafe('exclusivecontents', { organizationId: 1 });
    await createIndexSafe('exclusivecontents', { requiredIdentityId: 1 });
    await createIndexSafe('exclusivecontents', { requiredTimelineId: 1 });
    await createIndexSafe('exclusivecontents', { accessType: 1 });

    // Transactions collection
    await createIndexSafe('transactions', { transactionHash: 1 }, { unique: true });
    await createIndexSafe('transactions', { fromAddress: 1 });
    await createIndexSafe('transactions', { toAddress: 1 });
    await createIndexSafe('transactions', { fromUserId: 1 });
    await createIndexSafe('transactions', { toUserId: 1 });
    await createIndexSafe('transactions', { type: 1 });
    await createIndexSafe('transactions', { status: 1 });
    await createIndexSafe('transactions', { timestamp: -1 });

    // Activity collection
    await createIndexSafe('activities', { type: 1 });
    await createIndexSafe('activities', { actorAddress: 1 });
    await createIndexSafe('activities', { timestamp: -1 });
    await createIndexSafe('activities', { isPublic: 1 });

    // Notifications collection
    await createIndexSafe('notifications', { userId: 1 });
    await createIndexSafe('notifications', { type: 1 });
    await createIndexSafe('notifications', { read: 1 });
    await createIndexSafe('notifications', { createdAt: -1 });

    // Timelines collection
    await createIndexSafe('timelines', { organizationId: 1 });
    await createIndexSafe('timelines', { name: 1 });

    // Blockchain Sync collection
    await createIndexSafe('blockchainssyncs', { contractAddress: 1 }, { unique: true });
    await createIndexSafe('blockchainssyncs', { contractType: 1 });
    await createIndexSafe('blockchainssyncs', { status: 1 });

    console.log('Indexes created successfully');
  },

  /**
   * Drop all indexes (except _id)
   * @param db {import('mongodb').Db}
   * @param client {import('mongodb').MongoClient}
   * @returns {Promise<void>}
   */
  async down(db, client) {
    console.log('Dropping indexes...');

    const collections = [
      'users',
      'organizations',
      'organizationmembers',
      'identities',
      'identityownerships',
      'credentials',
      'credentialtypes',
      'invitations',
      'exclusivecontents',
      'transactions',
      'activities',
      'notifications',
      'timelines',
      'blockchainssyncs',
    ];

    for (const collectionName of collections) {
      try {
        await db.collection(collectionName).dropIndexes();
        console.log(`Dropped indexes for ${collectionName}`);
      } catch (error) {
        console.log(`No indexes to drop for ${collectionName}`);
      }
    }

    console.log('Indexes dropped successfully');
  }
};

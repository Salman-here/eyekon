#!/usr/bin/env node

/**
 * Database Index Verification Script
 * 
 * This script verifies that all required indexes are present in the database
 * and provides performance metrics for each collection.
 */

const mongoose = require('mongoose');
require('dotenv').config();

// Expected indexes for each collection
const EXPECTED_INDEXES = {
  users: [
    { keys: { email: 1 }, unique: true },
    { keys: { 'walletAddresses.address': 1 } },
    { keys: { kycStatus: 1 } },
    { keys: { role: 1 } },
  ],
  organizations: [
    { keys: { name: 1 } },
    { keys: { ownerUserId: 1 } },
    { keys: { kybStatus: 1 } },
  ],
  organizationmembers: [
    { keys: { organizationId: 1, userId: 1 }, unique: true },
    { keys: { userId: 1 } },
  ],
  identities: [
    { keys: { name: 1 } },
    { keys: { organizationId: 1 } },
    { keys: { type: 1 } },
    { keys: { timelineId: 1 } },
    { keys: { visibility: 1 } },
    { keys: { ipfsHash: 1 } },
    { keys: { blockchainIdentityId: 1 } },
    { keys: { timelineId: 1, chapterNumber: 1 } }, // Compound
    { keys: { organizationId: 1, type: 1 } }, // Compound
  ],
  credentials: [
    { keys: { credentialTypeId: 1 } },
    { keys: { issuerOrganizationId: 1 } },
    { keys: { recipientAddress: 1 } },
    { keys: { recipientUserId: 1 } },
    { keys: { attestationId: 1 }, unique: true },
    { keys: { status: 1 } },
    { keys: { expiresAt: 1 } },
    { keys: { recipientAddress: 1, status: 1 } }, // Compound
    { keys: { issuerOrganizationId: 1, status: 1 } }, // Compound
  ],
  credentialtypes: [
    { keys: { organizationId: 1 } },
    { keys: { name: 1 } },
  ],
  transactions: [
    { keys: { transactionHash: 1 }, unique: true },
    { keys: { fromAddress: 1 } },
    { keys: { toAddress: 1 } },
    { keys: { fromUserId: 1 } },
    { keys: { toUserId: 1 } },
    { keys: { type: 1 } },
    { keys: { status: 1 } },
    { keys: { timestamp: -1 } },
    { keys: { identityId: 1 } },
    { keys: { credentialId: 1 } },
    { keys: { organizationId: 1 } },
    { keys: { organizationId: 1, timestamp: -1 } }, // Compound
  ],
  notifications: [
    { keys: { userId: 1 } },
    { keys: { createdAt: -1 } },
    { keys: { userId: 1, createdAt: -1 } }, // Compound (from schema)
  ],
  activities: [
    { keys: { type: 1 } },
    { keys: { createdAt: -1 } },
  ],
  timelines: [
    { keys: { organizationId: 1 } },
    { keys: { name: 1 } },
  ],
  invitations: [
    { keys: { token: 1 }, unique: true },
    { keys: { status: 1 } },
    { keys: { expiresAt: 1 } },
  ],
  exclusivecontents: [
    { keys: { organizationId: 1 } },
    { keys: { requiredIdentityId: 1 } },
  ],
  refreshtokens: [
    { keys: { userId: 1 } },
    { keys: { token: 1 } },
    { keys: { expiresAt: 1 } },
  ],
  blockchainssyncs: [
    { keys: { contractAddress: 1 }, unique: true },
    { keys: { contractType: 1 } },
  ],
};

// Helper function to compare index keys
function indexKeysMatch(expected, actual) {
  const expectedKeys = Object.keys(expected);
  const actualKeys = Object.keys(actual);
  
  if (expectedKeys.length !== actualKeys.length) {
    return false;
  }
  
  for (const key of expectedKeys) {
    if (expected[key] !== actual[key]) {
      return false;
    }
  }
  
  return true;
}

// Verify indexes for a collection
async function verifyCollectionIndexes(db, collectionName) {
  const expectedIndexes = EXPECTED_INDEXES[collectionName] || [];
  
  if (expectedIndexes.length === 0) {
    return {
      collection: collectionName,
      status: 'skipped',
      message: 'No expected indexes defined',
    };
  }
  
  try {
    const collection = db.collection(collectionName);
    const actualIndexes = await collection.indexes();
    
    const results = {
      collection: collectionName,
      status: 'success',
      expected: expectedIndexes.length,
      found: actualIndexes.length - 1, // Exclude _id index
      missing: [],
      extra: [],
      details: [],
    };
    
    // Check for missing indexes
    for (const expectedIndex of expectedIndexes) {
      const found = actualIndexes.some(actualIndex => {
        const keysMatch = indexKeysMatch(expectedIndex.keys, actualIndex.key);
        const uniqueMatch = !expectedIndex.unique || actualIndex.unique === true;
        return keysMatch && uniqueMatch;
      });
      
      if (!found) {
        results.missing.push(expectedIndex);
        results.status = 'warning';
      } else {
        results.details.push({
          keys: expectedIndex.keys,
          status: 'found',
        });
      }
    }
    
    // Check for extra indexes (excluding _id)
    for (const actualIndex of actualIndexes) {
      if (actualIndex.name === '_id_') continue;
      
      const expected = expectedIndexes.some(expectedIndex => {
        return indexKeysMatch(expectedIndex.keys, actualIndex.key);
      });
      
      if (!expected) {
        results.extra.push(actualIndex);
      }
    }
    
    return results;
  } catch (error) {
    return {
      collection: collectionName,
      status: 'error',
      message: error.message,
    };
  }
}

// Get collection statistics
async function getCollectionStats(db, collectionName) {
  try {
    const collection = db.collection(collectionName);
    
    // Use collStats command instead of stats() method
    const stats = await db.command({ collStats: collectionName });
    
    return {
      collection: collectionName,
      count: stats.count,
      size: stats.size,
      avgObjSize: stats.avgObjSize || 0,
      storageSize: stats.storageSize,
      totalIndexSize: stats.totalIndexSize,
      indexSizes: stats.indexSizes,
    };
  } catch (error) {
    return {
      collection: collectionName,
      error: error.message,
    };
  }
}

// Format bytes to human-readable
function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

// Main verification function
async function verifyIndexes() {
  console.log('🔍 Database Index Verification\n');
  console.log('Connecting to MongoDB...');
  
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const db = mongoose.connection.db;
    
    console.log('✅ Connected to MongoDB\n');
    console.log('=' .repeat(80));
    console.log('INDEX VERIFICATION');
    console.log('='.repeat(80) + '\n');
    
    const collections = Object.keys(EXPECTED_INDEXES);
    const results = [];
    
    for (const collectionName of collections) {
      const result = await verifyCollectionIndexes(db, collectionName);
      results.push(result);
      
      // Print result
      const statusIcon = result.status === 'success' ? '✅' : 
                        result.status === 'warning' ? '⚠️' : 
                        result.status === 'error' ? '❌' : '⏭️';
      
      console.log(`${statusIcon} ${collectionName}`);
      
      if (result.status === 'success') {
        console.log(`   Expected: ${result.expected}, Found: ${result.found}`);
      } else if (result.status === 'warning') {
        console.log(`   Expected: ${result.expected}, Found: ${result.found}`);
        if (result.missing.length > 0) {
          console.log(`   Missing indexes: ${result.missing.length}`);
          result.missing.forEach(idx => {
            console.log(`     - ${JSON.stringify(idx.keys)}`);
          });
        }
      } else if (result.status === 'error') {
        console.log(`   Error: ${result.message}`);
      } else {
        console.log(`   ${result.message}`);
      }
      
      console.log('');
    }
    
    // Summary
    console.log('='.repeat(80));
    console.log('SUMMARY');
    console.log('='.repeat(80) + '\n');
    
    const successCount = results.filter(r => r.status === 'success').length;
    const warningCount = results.filter(r => r.status === 'warning').length;
    const errorCount = results.filter(r => r.status === 'error').length;
    
    console.log(`✅ Success: ${successCount}/${collections.length}`);
    console.log(`⚠️  Warnings: ${warningCount}/${collections.length}`);
    console.log(`❌ Errors: ${errorCount}/${collections.length}\n`);
    
    // Collection statistics
    console.log('='.repeat(80));
    console.log('COLLECTION STATISTICS');
    console.log('='.repeat(80) + '\n');
    
    for (const collectionName of collections) {
      const stats = await getCollectionStats(db, collectionName);
      
      if (stats.error) {
        console.log(`❌ ${collectionName}: ${stats.error}\n`);
        continue;
      }
      
      console.log(`📊 ${collectionName}`);
      console.log(`   Documents: ${stats.count.toLocaleString()}`);
      console.log(`   Data Size: ${formatBytes(stats.size)}`);
      console.log(`   Index Size: ${formatBytes(stats.totalIndexSize)}`);
      console.log(`   Storage Size: ${formatBytes(stats.storageSize)}`);
      
      if (stats.count > 0) {
        console.log(`   Avg Doc Size: ${formatBytes(stats.avgObjSize)}`);
        const indexRatio = ((stats.totalIndexSize / stats.size) * 100).toFixed(2);
        console.log(`   Index/Data Ratio: ${indexRatio}%`);
      }
      
      console.log('');
    }
    
    // Performance recommendations
    console.log('='.repeat(80));
    console.log('PERFORMANCE RECOMMENDATIONS');
    console.log('='.repeat(80) + '\n');
    
    let hasRecommendations = false;
    
    for (const collectionName of collections) {
      const stats = await getCollectionStats(db, collectionName);
      
      if (stats.error) continue;
      
      const recommendations = [];
      
      // Check index/data ratio
      if (stats.count > 0) {
        const indexRatio = (stats.totalIndexSize / stats.size) * 100;
        if (indexRatio > 50) {
          recommendations.push(`High index/data ratio (${indexRatio.toFixed(2)}%) - consider removing unused indexes`);
        }
      }
      
      // Check for large collections without indexes
      if (stats.count > 10000 && stats.totalIndexSize < 1000) {
        recommendations.push('Large collection with minimal indexes - consider adding indexes for common queries');
      }
      
      if (recommendations.length > 0) {
        hasRecommendations = true;
        console.log(`⚠️  ${collectionName}:`);
        recommendations.forEach(rec => console.log(`   - ${rec}`));
        console.log('');
      }
    }
    
    if (!hasRecommendations) {
      console.log('✅ No performance issues detected\n');
    }
    
    // Final verdict
    console.log('='.repeat(80));
    console.log('FINAL VERDICT');
    console.log('='.repeat(80) + '\n');
    
    if (warningCount === 0 && errorCount === 0) {
      console.log('✅ All indexes are correctly configured!');
      console.log('✅ Database is production-ready from an indexing perspective.\n');
      process.exit(0);
    } else if (errorCount === 0) {
      console.log('⚠️  Some indexes are missing but database is functional.');
      console.log('⚠️  Run migrations to create missing indexes.\n');
      process.exit(1);
    } else {
      console.log('❌ Critical errors found in index verification.');
      console.log('❌ Please review errors and fix before proceeding.\n');
      process.exit(1);
    }
    
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
}

// Run verification
verifyIndexes();

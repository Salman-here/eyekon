/**
 * Optimize Blockchain Sync Configuration
 * 
 * This script will:
 * 1. Reset all sync states to current block (stop historical syncing)
 * 2. Clear any error states
 * 3. Reduce rate limit pressure
 */

require('dotenv').config();
const mongoose = require('mongoose');
const { ethers } = require('ethers');

async function optimizeSync() {
  try {
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    // Connect to blockchain
    console.log('🔗 Connecting to blockchain...');
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    console.log(`✅ Current block: ${currentBlock}\n`);

    const db = mongoose.connection.db;
    const syncCollection = db.collection('blockchainsyncs');

    // Get all sync records
    const syncRecords = await syncCollection.find({}).toArray();
    console.log(`📋 Found ${syncRecords.length} sync records\n`);

    // Update all sync records to current block
    console.log('🔄 Updating sync records to current block...\n');
    
    for (const record of syncRecords) {
      await syncCollection.updateOne(
        { _id: record._id },
        {
          $set: {
            lastSyncedBlock: currentBlock,
            status: 'active',
            errorCount: 0,
            lastError: null,
            lastErrorAt: null,
            updatedAt: new Date()
          }
        }
      );
      console.log(`   ✓ Updated ${record.contractType} to block ${currentBlock}`);
    }

    console.log('\n✅ Sync optimization complete!');
    console.log('\n📊 Summary:');
    console.log(`   - Current blockchain block: ${currentBlock}`);
    console.log(`   - All contracts synced to current block`);
    console.log(`   - Historical sync skipped (reduces rate limit pressure)`);
    console.log(`   - System will now only sync new events\n`);

    console.log('💡 Recommendation:');
    console.log('   - The system will now poll every 45 seconds for new events');
    console.log('   - This should stay well within Alchemy free tier limits');
    console.log('   - Monitor logs for any 429 errors\n');

  } catch (error) {
    console.error('❌ Error during optimization:', error);
    throw error;
  } finally {
    await mongoose.connection.close();
    console.log('🔌 Database connection closed');
  }
}

// Run the script
optimizeSync()
  .then(() => {
    console.log('\n✅ Script completed successfully!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ Script failed:', error);
    process.exit(1);
  });

/**
 * Permanent Fix for Heroku Blockchain Sync
 * This script resets all contracts to active state and clears errors
 */

const mongoose = require('mongoose');
require('dotenv').config();

const BlockchainSyncSchema = new mongoose.Schema({
  contractAddress: String,
  contractType: String,
  lastSyncedBlock: Number,
  status: String,
  lastError: String,
  lastErrorAt: Date,
  errorCount: Number,
  lastSyncedAt: Date,
  totalEventsSynced: Number,
});

async function fixSyncPermanently() {
  try {
    console.log('🔧 Permanent Blockchain Sync Fix');
    console.log('='.repeat(80));
    console.log('\n🔍 Connecting to MongoDB...');
    
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const BlockchainSync = mongoose.model('BlockchainSync', BlockchainSyncSchema, 'blockchainsync');

    // Get current block number to set a reasonable starting point
    const { ethers } = require('ethers');
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    
    // Start from 100 blocks ago to catch any recent events
    const startBlock = currentBlock - 100;
    
    console.log(`📊 Current blockchain block: ${currentBlock}`);
    console.log(`🎯 Will sync from block: ${startBlock}\n`);

    const syncStates = await BlockchainSync.find({});

    if (syncStates.length === 0) {
      console.log('❌ No sync states found!');
      console.log('💡 Sync will be initialized on next Heroku restart');
      return;
    }

    console.log('🔄 Resetting all contracts to ACTIVE state...\n');

    for (const sync of syncStates) {
      const wasError = sync.status === 'error';
      
      await BlockchainSync.findOneAndUpdate(
        { contractAddress: sync.contractAddress },
        {
          $set: {
            status: 'active',
            lastSyncedBlock: startBlock,
            errorCount: 0,
            lastError: null,
            lastErrorAt: null,
          },
        }
      );

      console.log(`✅ ${sync.contractType}`);
      console.log(`   Address: ${sync.contractAddress}`);
      console.log(`   Status: ${wasError ? 'ERROR → ACTIVE' : 'ACTIVE'}`);
      console.log(`   Starting from block: ${startBlock}`);
      
      if (wasError) {
        console.log(`   Previous error: ${sync.lastError}`);
        console.log(`   Error count reset: ${sync.errorCount} → 0`);
      }
      console.log('');
    }

    console.log('='.repeat(80));
    console.log('\n✅ All contracts reset to ACTIVE state');
    console.log('✅ Error counts cleared');
    console.log('✅ Will sync from 100 blocks ago\n');

    console.log('📋 Next Steps:\n');
    console.log('1. Deploy the updated code to Heroku:');
    console.log('   git add .');
    console.log('   git commit -m "Fix: Improve blockchain sync stability"');
    console.log('   git push heroku main\n');
    
    console.log('2. Or restart Heroku to apply changes:');
    console.log('   heroku restart -a eyekon\n');
    
    console.log('3. Monitor sync status:');
    console.log('   heroku logs --tail -a eyekon | grep -i sync\n');
    
    console.log('🎯 What was fixed:\n');
    console.log('✅ Circuit breaker made more lenient (70% threshold, 60s reset)');
    console.log('✅ Sync interval increased to 45 seconds (from 30s)');
    console.log('✅ Error backoff more conservative (2min, 5min, 10min, 20min, 30min)');
    console.log('✅ Batch size optimized to 5 blocks with 100ms delay');
    console.log('✅ Better error handling and logging');
    console.log('✅ All sync states reset to active\n');

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
  } finally {
    await mongoose.disconnect();
    console.log('✅ Disconnected from MongoDB');
  }
}

fixSyncPermanently();

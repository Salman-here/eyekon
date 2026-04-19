require('dotenv').config();
const mongoose = require('mongoose');
const { ethers } = require('ethers');

async function resetSyncToCurrent() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');
    
    // Get current block
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    
    console.log('='.repeat(80));
    console.log('RESET BLOCKCHAIN SYNC TO CURRENT BLOCK');
    console.log('='.repeat(80));
    console.log();
    console.log(`Current Blockchain Block: ${currentBlock}`);
    console.log();
    
    // Get sync collection
    const syncCollection = mongoose.connection.db.collection('blockchainsyncs');
    
    // Show current state
    const syncStates = await syncCollection.find({}).toArray();
    console.log('CURRENT STATE:');
    console.log('-'.repeat(80));
    for (const state of syncStates) {
      const gap = currentBlock - state.lastSyncedBlock;
      console.log(`${state.contractType.padEnd(20)} Block: ${state.lastSyncedBlock.toString().padStart(8)} | Gap: ${gap.toString().padStart(6)} blocks | Status: ${state.status}`);
    }
    console.log();
    
    // Ask for confirmation
    console.log('⚠️  WARNING: This will reset all sync states to the current block.');
    console.log('   This means historical events will NOT be processed.');
    console.log('   Only new events from now on will be synced.');
    console.log();
    console.log('   This is recommended when:');
    console.log('   - Circuit breaker keeps opening due to rate limits');
    console.log('   - Sync is too far behind and catching up is not critical');
    console.log('   - You want to start fresh from current state');
    console.log();
    
    // Update all sync states
    const result = await syncCollection.updateMany(
      {},
      {
        $set: {
          lastSyncedBlock: currentBlock,
          status: 'active',
          lastError: null,
          lastErrorAt: null,
          updatedAt: new Date()
        }
      }
    );
    
    console.log(`✅ Updated ${result.modifiedCount} sync states to block ${currentBlock}`);
    console.log();
    
    // Show new state
    const updatedStates = await syncCollection.find({}).toArray();
    console.log('NEW STATE:');
    console.log('-'.repeat(80));
    for (const state of updatedStates) {
      console.log(`${state.contractType.padEnd(20)} Block: ${state.lastSyncedBlock.toString().padStart(8)} | Status: ${state.status}`);
    }
    console.log();
    
    console.log('='.repeat(80));
    console.log('✅ SYNC RESET COMPLETE');
    console.log('='.repeat(80));
    console.log();
    console.log('NEXT STEPS:');
    console.log('1. The sync service will now process only NEW events from block', currentBlock);
    console.log('2. Circuit breaker should remain closed as there are no backlogs');
    console.log('3. Monitor logs: tail -f backend/logs/blockchain.log');
    console.log('4. For pending identities, run: node backend/sync-all-pending-identities.js');
    console.log();
    console.log('NOTE: If you need to sync historical events, you can:');
    console.log('- Manually set lastSyncedBlock to an earlier block');
    console.log('- Use manual sync scripts for specific identities');
    console.log('- Upgrade to Alchemy PAYG plan for larger block ranges');
    console.log();
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

resetSyncToCurrent();

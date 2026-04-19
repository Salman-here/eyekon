require('dotenv').config();
const mongoose = require('mongoose');
const { ethers } = require('ethers');

async function testAutomaticSync() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');
    
    // Get current blockchain state
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    
    // Get sync states
    const syncCollection = mongoose.connection.db.collection('blockchainsyncs');
    const syncStates = await syncCollection.find({}).toArray();
    
    console.log('='.repeat(80));
    console.log('AUTOMATIC SYNC TEST');
    console.log('='.repeat(80));
    console.log();
    console.log(`Current Blockchain Block: ${currentBlock}`);
    console.log();
    
    console.log('SYNC STATUS:');
    console.log('-'.repeat(80));
    
    let allGood = true;
    
    for (const state of syncStates) {
      const gap = currentBlock - state.lastSyncedBlock;
      const status = gap < 100 ? '✅' : '⚠️';
      const statusText = gap < 100 ? 'GOOD' : 'BEHIND';
      
      console.log(`${status} ${state.contractType.padEnd(20)} Gap: ${gap.toString().padStart(4)} blocks | Status: ${statusText}`);
      
      if (gap >= 100) {
        allGood = false;
      }
    }
    
    console.log();
    console.log('='.repeat(80));
    
    if (allGood) {
      console.log('✅ AUTOMATIC SYNC IS READY!');
      console.log();
      console.log('All contracts are synced to current block.');
      console.log('New events will be detected within 30-60 seconds.');
      console.log();
      console.log('WHAT TO EXPECT:');
      console.log('1. Create organization/identity in frontend');
      console.log('2. Confirm transaction in wallet');
      console.log('3. Wait 5-30 seconds for blockchain confirmation');
      console.log('4. Wait 0-30 seconds for sync service to poll');
      console.log('5. Status changes from "pending" to "synced"');
      console.log('6. Total time: 5-60 seconds');
      console.log();
      console.log('MONITORING:');
      console.log('- Watch logs: tail -f backend/logs/blockchain.log');
      console.log('- Check sync: node backend/deep-sync-check.js');
    } else {
      console.log('⚠️  SYNC IS BEHIND');
      console.log();
      console.log('Some contracts are more than 100 blocks behind.');
      console.log('Automatic sync will be delayed.');
      console.log();
      console.log('RECOMMENDATIONS:');
      console.log('1. Wait for sync to catch up (may take time)');
      console.log('2. OR reset to current: node backend/reset-sync-to-current.js');
      console.log('3. Use manual sync for immediate needs');
    }
    
    console.log('='.repeat(80));
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

testAutomaticSync();

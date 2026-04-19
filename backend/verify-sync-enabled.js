require('dotenv').config();
const mongoose = require('mongoose');
const { ethers } = require('ethers');

const MONGODB_URI = process.env.MONGODB_URI;
const RPC_URL = process.env.POLYGON_RPC_URL;

async function verifySyncEnabled() {
  try {
    console.log('\n=== BLOCKCHAIN SYNC VERIFICATION ===\n');
    
    // Check environment variable
    const syncEnabled = process.env.ENABLE_BLOCKCHAIN_SYNC;
    console.log(`✓ ENABLE_BLOCKCHAIN_SYNC: ${syncEnabled}`);
    
    if (syncEnabled === 'false') {
      console.log('\n❌ BLOCKCHAIN SYNC IS DISABLED!');
      console.log('   Set ENABLE_BLOCKCHAIN_SYNC=true in .env file\n');
      return;
    }
    
    console.log('✓ Blockchain sync is ENABLED\n');
    
    // Connect to MongoDB
    await mongoose.connect(MONGODB_URI);
    console.log('✓ Connected to MongoDB\n');
    
    // Get current blockchain block
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    console.log(`Current blockchain block: ${currentBlock}\n`);
    
    // Check sync status
    const BlockchainSync = mongoose.model('BlockchainSync', new mongoose.Schema({
      contractAddress: String,
      contractType: String,
      lastSyncedBlock: Number,
      status: String,
      lastError: String,
      lastErrorAt: Date,
      totalEventsSynced: Number,
    }), 'blockchainsyncs');
    
    const syncStates = await BlockchainSync.find({}).sort({ contractType: 1 });
    
    console.log('=== SYNC STATUS ===\n');
    
    let allSynced = true;
    for (const state of syncStates) {
      const blocksBehind = currentBlock - state.lastSyncedBlock;
      const isSynced = blocksBehind < 100; // Within 100 blocks is considered synced
      
      console.log(`${state.contractType}:`);
      console.log(`  Last synced block: ${state.lastSyncedBlock}`);
      console.log(`  Blocks behind: ${blocksBehind}`);
      console.log(`  Status: ${state.status}`);
      console.log(`  Events synced: ${state.totalEventsSynced || 0}`);
      
      if (state.lastError) {
        console.log(`  ⚠️  Last error: ${state.lastError}`);
        console.log(`  Error time: ${state.lastErrorAt}`);
      }
      
      if (isSynced) {
        console.log(`  ✓ SYNCED`);
      } else {
        console.log(`  ⏳ SYNCING... (${blocksBehind} blocks behind)`);
        allSynced = false;
      }
      console.log('');
    }
    
    if (allSynced) {
      console.log('✅ All contracts are synced!\n');
    } else {
      console.log('⏳ Sync in progress. Check again in 30 seconds.\n');
    }
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

verifySyncEnabled();

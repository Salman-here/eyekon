require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI;

async function checkSyncErrors() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB\n');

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
    
    console.log('=== BLOCKCHAIN SYNC ERROR DETAILS ===\n');
    
    for (const state of syncStates) {
      console.log(`${state.contractType}:`);
      console.log(`  Address: ${state.contractAddress}`);
      console.log(`  Last synced block: ${state.lastSyncedBlock}`);
      console.log(`  Status: ${state.status}`);
      console.log(`  Events synced: ${state.totalEventsSynced || 0}`);
      
      if (state.lastError) {
        console.log(`  ❌ Last error: ${state.lastError}`);
        console.log(`  Error time: ${state.lastErrorAt}`);
      } else {
        console.log(`  ✓ No errors recorded`);
      }
      console.log('');
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

checkSyncErrors();

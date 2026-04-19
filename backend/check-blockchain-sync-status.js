require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon-credential-hub';

async function checkSyncStatus() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const BlockchainSync = mongoose.model('BlockchainSync', new mongoose.Schema({
      contractAddress: String,
      contractType: String,
      lastSyncedBlock: Number,
      status: String,
      lastError: String,
      lastErrorAt: Date,
      totalEventsSynced: Number,
    }), 'blockchain_syncs');

    const syncStates = await BlockchainSync.find({}).sort({ contractType: 1 });

    console.log('=== BLOCKCHAIN SYNC STATUS ===\n');
    
    for (const state of syncStates) {
      console.log(`Contract: ${state.contractType}`);
      console.log(`Address: ${state.contractAddress}`);
      console.log(`Status: ${state.status}`);
      console.log(`Last Synced Block: ${state.lastSyncedBlock}`);
      console.log(`Total Events Synced: ${state.totalEventsSynced || 0}`);
      
      if (state.lastError) {
        console.log(`❌ Last Error: ${state.lastError}`);
        console.log(`   Error Time: ${state.lastErrorAt}`);
      }
      
      console.log('---\n');
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

checkSyncStatus();

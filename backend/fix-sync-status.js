require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI;

async function fixSyncStatus() {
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

    console.log('=== FIXING SYNC STATUS ===\n');
    
    // Update all contracts to 'active' status and clear errors
    const result = await BlockchainSync.updateMany(
      {},
      {
        $set: { 
          status: 'active'
        },
        $unset: { 
          lastError: '',
          lastErrorAt: ''
        }
      }
    );

    console.log(`✅ Updated ${result.modifiedCount} contracts to 'active' status\n`);
    
    // Show current state
    const syncStates = await BlockchainSync.find({}).sort({ contractType: 1 });
    
    console.log('Current state:');
    for (const state of syncStates) {
      console.log(`  ${state.contractType}: Block ${state.lastSyncedBlock}, Status: ${state.status}`);
    }
    
    console.log('\n✅ Done! Sync should resume automatically within 30 seconds.');
    console.log('   Monitor with: heroku logs --tail | grep BlockchainSyncService\n');

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

fixSyncStatus();

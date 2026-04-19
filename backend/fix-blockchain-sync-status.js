require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon-credential-hub';

async function fixSyncStatus() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const collection = mongoose.connection.db.collection('blockchainsyncs');
    
    // Get current state
    const states = await collection.find({}).toArray();
    console.log('=== CURRENT STATE ===\n');
    states.forEach(state => {
      console.log(`${state.contractType}: ${state.status} (Block: ${state.lastSyncedBlock})`);
      if (state.lastError) {
        console.log(`  Error: ${state.lastError}`);
      }
    });

    console.log('\n=== FIXING SYNC STATUS ===\n');
    
    // Reset all to active status and clear errors
    const result = await collection.updateMany(
      {},
      {
        $set: {
          status: 'active',
          lastError: null,
          lastErrorAt: null
        }
      }
    );

    console.log(`✅ Updated ${result.modifiedCount} sync states to active\n`);

    // Verify
    const updatedStates = await collection.find({}).toArray();
    console.log('=== UPDATED STATE ===\n');
    updatedStates.forEach(state => {
      console.log(`${state.contractType}: ${state.status} (Block: ${state.lastSyncedBlock})`);
    });

    console.log('\n✅ Blockchain sync status fixed!');
    console.log('💡 The sync service will now resume processing events on the next poll cycle (every 30 seconds)');

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

fixSyncStatus();

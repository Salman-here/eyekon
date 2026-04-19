require('dotenv').config();
const mongoose = require('mongoose');

const BlockchainSyncSchema = new mongoose.Schema({
  contractAddress: { type: String, required: true, unique: true },
  contractType: { type: String, required: true },
  lastSyncedBlock: { type: Number, default: 0 },
  lastBlockHash: { type: String },
  status: { type: String, enum: ['active', 'paused', 'error'], default: 'active' },
  totalEventsSynced: { type: Number, default: 0 },
  lastError: { type: String },
  lastErrorAt: { type: Date },
}, { timestamps: true });

async function checkTimelineSync() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    const BlockchainSync = mongoose.model('BlockchainSync', BlockchainSyncSchema);

    // Check all sync states
    const allSyncs = await BlockchainSync.find({}).sort({ contractType: 1 });
    
    console.log('\n📊 All Contract Sync States:');
    console.log('='.repeat(80));
    
    for (const sync of allSyncs) {
      console.log(`\n${sync.contractType}:`);
      console.log(`  Address: ${sync.contractAddress}`);
      console.log(`  Last Synced Block: ${sync.lastSyncedBlock}`);
      console.log(`  Status: ${sync.status}`);
      console.log(`  Total Events: ${sync.totalEventsSynced}`);
      if (sync.lastError) {
        console.log(`  ❌ Last Error: ${sync.lastError}`);
        console.log(`  Error Time: ${sync.lastErrorAt}`);
      }
    }

    // Check specifically for Timeline
    const timelineAddress = process.env.TIMELINE_ADDRESS;
    console.log(`\n\n🔍 Checking Timeline Contract: ${timelineAddress}`);
    console.log('='.repeat(80));
    
    const timelineSync = await BlockchainSync.findOne({ 
      contractAddress: timelineAddress 
    });

    if (timelineSync) {
      console.log('✅ Timeline sync state EXISTS');
      console.log(JSON.stringify(timelineSync, null, 2));
    } else {
      console.log('❌ Timeline sync state NOT FOUND');
      console.log('This means Timeline was never initialized in the database');
      console.log('\nTo fix: Restart your Heroku app to trigger initialization');
    }

    await mongoose.disconnect();
    console.log('\n✅ Disconnected from MongoDB');
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

checkTimelineSync();

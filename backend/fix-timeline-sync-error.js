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

async function fixTimelineSync() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    const BlockchainSync = mongoose.model('BlockchainSync', BlockchainSyncSchema);
    const timelineAddress = process.env.TIMELINE_ADDRESS;

    console.log(`\n🔧 Fixing Timeline sync error for: ${timelineAddress}`);
    
    const result = await BlockchainSync.findOneAndUpdate(
      { contractAddress: timelineAddress },
      {
        $set: {
          status: 'active',
          lastError: null,
          lastErrorAt: null,
        }
      },
      { new: true }
    );

    if (result) {
      console.log('✅ Timeline sync status reset to active');
      console.log(`   Current block: ${result.lastSyncedBlock}`);
      console.log(`   Status: ${result.status}`);
      console.log('\n📝 Timeline will resume syncing on next poll cycle (within 30 seconds)');
    } else {
      console.log('❌ Timeline sync state not found');
    }

    await mongoose.disconnect();
    console.log('\n✅ Done');
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

fixTimelineSync();

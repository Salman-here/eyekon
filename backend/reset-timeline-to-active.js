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
  errorCount: { type: Number, default: 0 },
}, { timestamps: true });

async function resetTimeline() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    const BlockchainSync = mongoose.model('BlockchainSync', BlockchainSyncSchema);
    const timelineAddress = process.env.TIMELINE_ADDRESS;

    console.log(`\n🔧 Resetting Timeline to active status...`);
    
    const result = await BlockchainSync.findOneAndUpdate(
      { contractAddress: timelineAddress },
      {
        $set: {
          status: 'active',
          lastError: null,
          lastErrorAt: null,
          errorCount: 0,
        }
      },
      { new: true }
    );

    if (result) {
      console.log('✅ Timeline reset complete');
      console.log(`   Contract: ${result.contractType}`);
      console.log(`   Status: ${result.status}`);
      console.log(`   Block: ${result.lastSyncedBlock}`);
      console.log(`   Error Count: ${result.errorCount}`);
      console.log('\n📝 Timeline will resume syncing on next cycle (within 30 seconds)');
    } else {
      console.log('❌ Timeline not found');
    }

    await mongoose.disconnect();
    console.log('\n✅ Done');
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

resetTimeline();

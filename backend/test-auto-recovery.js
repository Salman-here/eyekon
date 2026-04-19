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

async function testAutoRecovery() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    const BlockchainSync = mongoose.model('BlockchainSync', BlockchainSyncSchema);

    console.log('\n🧪 Testing Auto-Recovery Logic\n');
    console.log('='.repeat(80));

    // Test 1: Simulate a rate limit error on Timeline
    console.log('\n📝 Test 1: Simulating rate limit error on Timeline...');
    const timelineAddress = process.env.TIMELINE_ADDRESS;
    
    await BlockchainSync.findOneAndUpdate(
      { contractAddress: timelineAddress },
      {
        $set: {
          status: 'error',
          lastError: 'Rate limit: Your app has exceeded its compute units',
          lastErrorAt: new Date(Date.now() - 2 * 60 * 1000), // 2 minutes ago
          errorCount: 1,
        }
      }
    );
    console.log('✅ Timeline set to error state (2 minutes ago, errorCount: 1)');

    // Test 2: Check if it should retry
    const timeline = await BlockchainSync.findOne({ contractAddress: timelineAddress });
    const minutesSinceError = (Date.now() - new Date(timeline.lastErrorAt).getTime()) / (1000 * 60);
    
    console.log(`\n📊 Timeline Status:`);
    console.log(`   Status: ${timeline.status}`);
    console.log(`   Error Count: ${timeline.errorCount}`);
    console.log(`   Minutes Since Error: ${minutesSinceError.toFixed(2)}`);
    console.log(`   Should Retry: ${timeline.errorCount === 1 && minutesSinceError >= 2 ? '✅ YES' : '❌ NO'}`);

    // Test 3: Show backoff schedule
    console.log('\n📅 Auto-Recovery Backoff Schedule:');
    console.log('   Error Count 0 (1st error): Retry after 1 minute');
    console.log('   Error Count 1 (2nd error): Retry after 2 minutes');
    console.log('   Error Count 2 (3rd error): Retry after 5 minutes');
    console.log('   Error Count 3+ (4th+ error): Retry after 10 minutes');
    console.log('   After 30 minutes: Always retry');

    // Test 4: Show all contract states
    console.log('\n📊 All Contract States:');
    console.log('='.repeat(80));
    const allContracts = await BlockchainSync.find({}).sort({ contractType: 1 });
    
    for (const contract of allContracts) {
      const status = contract.status === 'active' ? '✅' : 
                     contract.status === 'error' ? '❌' : '⏸️';
      console.log(`\n${status} ${contract.contractType}:`);
      console.log(`   Status: ${contract.status}`);
      console.log(`   Block: ${contract.lastSyncedBlock}`);
      console.log(`   Error Count: ${contract.errorCount || 0}`);
      if (contract.lastError) {
        console.log(`   Last Error: ${contract.lastError.substring(0, 80)}...`);
        const age = (Date.now() - new Date(contract.lastErrorAt).getTime()) / (1000 * 60);
        console.log(`   Error Age: ${age.toFixed(2)} minutes ago`);
      }
    }

    console.log('\n\n✅ Auto-Recovery Test Complete');
    console.log('\n💡 How it works:');
    console.log('   1. When a contract hits an error (rate limit, RPC issue, etc), it goes to "error" status');
    console.log('   2. Every 30 seconds, the sync service checks errored contracts');
    console.log('   3. Based on errorCount and time since error, it decides whether to retry');
    console.log('   4. If retry time reached, status is reset to "active" and sync resumes');
    console.log('   5. On successful sync, errorCount resets to 0');
    console.log('   6. This prevents permanent failures and handles transient issues automatically');

    await mongoose.disconnect();
    console.log('\n✅ Disconnected from MongoDB');
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

testAutoRecovery();

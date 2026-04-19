const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const mongoose = require('mongoose');

const BlockchainSyncSchema = new mongoose.Schema({
  contractAddress: String,
  contractType: String,
  lastSyncedBlock: Number,
  status: String,
  totalEventsSynced: Number,
  lastSyncedAt: Date,
}, { timestamps: true });

async function checkSyncStatus() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected!\n');

    const BlockchainSync = mongoose.model('BlockchainSync', BlockchainSyncSchema, 'blockchainsyncs');

    const states = await BlockchainSync.find({}).sort({ contractType: 1 });
    
    console.log('=== BLOCKCHAIN SYNC STATUS ===\n');
    
    if (states.length === 0) {
      console.log('❌ No sync states found!');
    } else {
      states.forEach(state => {
        const statusIcon = state.status === 'active' ? '✅' : state.status === 'syncing' ? '🔄' : '❌';
        console.log(`${statusIcon} ${state.contractType || 'Unknown'}`);
        console.log(`   Address: ${state.contractAddress || 'N/A'}`);
        console.log(`   Block: ${state.lastSyncedBlock || 0}`);
        console.log(`   Status: ${state.status || 'unknown'}`);
        console.log(`   Events: ${state.totalEventsSynced || 0}`);
        console.log(`   Last Sync: ${state.lastSyncedAt ? state.lastSyncedAt.toISOString() : 'Never'}`);
        console.log('');
      });
      
      const activeCount = states.filter(s => s.status === 'active').length;
      const syncingCount = states.filter(s => s.status === 'syncing').length;
      const errorCount = states.filter(s => s.status === 'error').length;
      
      console.log('=== SUMMARY ===');
      console.log(`Total Contracts: ${states.length}`);
      console.log(`Active: ${activeCount}`);
      console.log(`Syncing: ${syncingCount}`);
      console.log(`Error: ${errorCount}`);
      
      if (activeCount === states.length) {
        console.log('\n✅ All contracts are ACTIVE and syncing!');
      } else if (errorCount > 0) {
        console.log('\n❌ Some contracts have errors!');
      } else {
        console.log('\n🔄 Some contracts are still initializing...');
      }
    }

    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkSyncStatus();

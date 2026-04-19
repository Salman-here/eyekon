/**
 * Reset blockchain sync to current block on Heroku
 * Run with: heroku run node heroku-reset-sync.js --app eyekon
 */

const mongoose = require('mongoose');
const { ethers } = require('ethers');

const MONGODB_URI = process.env.MONGODB_URI;
const RPC_URL = process.env.RPC_URL || process.env.POLYGON_RPC_URL;

const BlockchainSyncSchema = new mongoose.Schema({
  contractAddress: String,
  contractType: String,
  lastSyncedBlock: Number,
  status: String,
  totalEventsSynced: Number,
  lastSyncedAt: Date,
  lastError: String,
  lastErrorAt: Date,
}, { timestamps: true });

async function resetSync() {
  try {
    console.log('🔄 RESETTING BLOCKCHAIN SYNC TO CURRENT BLOCK\n');
    
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected\n');

    console.log('Connecting to blockchain...');
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    console.log(`✅ Current block: ${currentBlock}\n`);

    const BlockchainSync = mongoose.model('BlockchainSync', BlockchainSyncSchema, 'blockchainsyncs');
    
    const syncStates = await BlockchainSync.find({});
    console.log(`Found ${syncStates.length} contracts to reset\n`);

    for (const state of syncStates) {
      console.log(`Resetting ${state.contractType}...`);
      await BlockchainSync.findOneAndUpdate(
        { contractAddress: state.contractAddress },
        {
          $set: {
            lastSyncedBlock: currentBlock,
            status: 'syncing',
            lastError: null,
            lastErrorAt: null,
            lastSyncedAt: new Date(),
          }
        }
      );
      console.log(`  ✅ Reset to block ${currentBlock}`);
    }

    console.log('\n✅ ALL CONTRACTS RESET TO CURRENT BLOCK');
    console.log('⚠️  Historical events will not be synced');
    console.log('💡 Restart dyno to start syncing new events: heroku restart --app eyekon\n');

    await mongoose.disconnect();
    process.exit(0);

  } catch (error) {
    console.error('❌ Error:', error);
    await mongoose.disconnect();
    process.exit(1);
  }
}

resetSync();

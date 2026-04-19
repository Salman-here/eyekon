const mongoose = require('mongoose');
const { ethers } = require('ethers');

const MONGODB_URI = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';
const RPC_URL = 'https://polygon-amoy.g.alchemy.com/v2/M6ssyv-dxC2o8zDhfCghZ';

async function resetToCurrentBlock() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB\n');

    // Get current block from blockchain
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    const startBlock = currentBlock - 100; // Start from 100 blocks ago (about 3 minutes)
    
    console.log(`Current block: ${currentBlock}`);
    console.log(`Setting sync to start from block: ${startBlock}\n`);

    const BlockchainSync = mongoose.model('BlockchainSync', new mongoose.Schema({
      contractAddress: String,
      contractType: String,
      lastSyncedBlock: Number,
      status: String,
      lastError: String,
      lastErrorAt: Date,
    }), 'blockchainsyncs');

    // Update all contracts to start from current block
    const result = await BlockchainSync.updateMany(
      {},
      {
        $set: { 
          lastSyncedBlock: startBlock,
          status: 'active'
        },
        $unset: { 
          lastError: '',
          lastErrorAt: ''
        }
      }
    );

    console.log(`✅ Updated ${result.modifiedCount} contracts\n`);
    
    console.log('Final state:');
    const all = await BlockchainSync.find({});
    all.forEach(record => {
      console.log(`${record.contractType}: Block ${record.lastSyncedBlock}, Status: ${record.status}`);
    });

    await mongoose.disconnect();
    console.log('\n✅ Done! Restart backend to pick up changes.');
    console.log('Your organization transaction will be detected within 30 seconds.');
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

resetToCurrentBlock();

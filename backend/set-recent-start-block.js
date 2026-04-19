const mongoose = require('mongoose');
const { ethers } = require('ethers');

const MONGODB_URI = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';
const RPC_URL = 'https://polygon-amoy.g.alchemy.com/v2/M6ssyv-dxC2o8zDhfCghZ';

async function setRecentStartBlock() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB');

    // Get current block from blockchain
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    
    // Start from 50,000 blocks ago (about 1 day on Polygon)
    // This ensures we catch transactions from the last 24 hours
    const startBlock = Math.max(0, currentBlock - 50000);
    
    console.log(`Current block: ${currentBlock}`);
    console.log(`Setting start block to: ${startBlock}`);

    const BlockchainSync = mongoose.model('BlockchainSync', new mongoose.Schema({}, { strict: false, collection: 'blockchainsync' }));
    
    // Update all contracts to start from recent block
    const result = await BlockchainSync.updateMany(
      {},
      { $set: { lastSyncedBlock: startBlock } }
    );
    
    console.log(`\n✅ Updated ${result.modifiedCount} contracts to start from block ${startBlock}`);
    console.log(`\nThis will scan the last ~10,000 blocks (about 5 hours of history)`);
    console.log(`Backend will now catch up in a few minutes instead of days!`);

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

setRecentStartBlock();

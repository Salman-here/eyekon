require('dotenv').config();
const mongoose = require('mongoose');
const { ethers } = require('ethers');

async function resetAccessControlSync() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');
    
    // Get current block
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    
    console.log(`Current Block: ${currentBlock}\n`);
    
    // Update AccessControl sync state
    const syncCollection = mongoose.connection.db.collection('blockchainsyncs');
    
    const result = await syncCollection.updateOne(
      { contractType: 'AccessControl' },
      {
        $set: {
          lastSyncedBlock: currentBlock,
          status: 'active',
          lastError: null,
          lastErrorAt: null,
          updatedAt: new Date()
        }
      }
    );
    
    console.log(`✅ Updated AccessControl sync to block ${currentBlock}`);
    console.log();
    console.log('AccessControl will now sync new organization registrations automatically!');
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

resetAccessControlSync();

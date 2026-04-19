require('dotenv').config();
const mongoose = require('mongoose');
const { ethers } = require('ethers');

async function fixAllSyncCollections() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');
    
    // Get current block
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    
    console.log(`Current Block: ${currentBlock}\n`);
    
    // Update ALL sync collections
    const collections = [
      'blockchainssyncs',
      'blockchainsyncs',
      'blockchain_syncs',
      'blockchainsync',
      'blockchainsyncstates'
    ];
    
    for (const collectionName of collections) {
      try {
        const collection = mongoose.connection.db.collection(collectionName);
        const count = await collection.countDocuments();
        
        if (count > 0) {
          console.log(`Updating collection: ${collectionName} (${count} documents)`);
          
          const result = await collection.updateMany(
            {},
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
          
          console.log(`  ✅ Updated ${result.modifiedCount} documents\n`);
        }
      } catch (err) {
        console.log(`  ⚠️  Error updating ${collectionName}: ${err.message}\n`);
      }
    }
    
    console.log('✅ All sync collections updated to block', currentBlock);
    console.log('\n🎯 Automatic sync is now ready!');
    console.log('   New events will sync within 30-60 seconds.');
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

fixAllSyncCollections();
